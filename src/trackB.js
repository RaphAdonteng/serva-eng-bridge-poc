// Track B: EBOM-to-MBOM Alignment and Review (docs/mvp_source.md Section 8, prompt.md Section 6).
//
// Comparison grain (prompt.md 6.1): (parent item, MBOM variant/branch). Branch is simplified to a
// single default value for this POC (see docs/data_dictionary.md Section 6 — no branch column exists
// in the sample extracts). "2BB EBOM revision" is approximated as the parent item's revision in the
// item master (staging_item.revision), since the flat BOM extract has no EBOM-header revision field
// of its own — documented in docs/data_dictionary.md.
//
// Status precedence when computing (first match wins), reflecting docs/mvp_source.md Section 8.2:
//   1. Manually Deferred      — reviewer override, recorded in audit_log; sticks until reversed
//   2. Item Blocker           — parent or any component missing from acumatica_item
//   3. Validation or Import Failed — simulated: a 2BB EBOM line under this parent has qty_per = 0.00
//   4. MBOM Missing           — no acumatica_mbom rows exist for (parent, branch)
//   5. EBOM Revision Ahead    — an MBOM exists, but its revision differs from the 2BB side
//   6. In Sync                — an MBOM exists and revisions match
const { DEFAULT_BRANCH } = require('./mockAcumatica');

function entityKey(parentItem, branch) {
  return `${parentItem}|${branch}`;
}

function getLatestTrackBDecision(db, parentItem, branch) {
  return db.prepare(
    "SELECT * FROM audit_log WHERE track = 'B' AND entity_key = ? ORDER BY id DESC LIMIT 1"
  ).get(entityKey(parentItem, branch)) || null;
}

function listEbomParents(db) {
  return db.prepare('SELECT DISTINCT parent_item FROM staging_bom_line ORDER BY parent_item').all().map((r) => r.parent_item);
}

function classifyParent(db, parentItem, branch = DEFAULT_BRANCH) {
  const ebomLines = db.prepare('SELECT * FROM staging_bom_line WHERE parent_item = ?').all(parentItem);
  if (ebomLines.length === 0) return null;

  const latestDecision = getLatestTrackBDecision(db, parentItem, branch);
  if (latestDecision && latestDecision.action === 'Manually Deferred') {
    return {
      parentItem,
      branch,
      status: 'Manually Deferred',
      reason: latestDecision.reason,
      followUpDate: latestDecision.follow_up_date,
      ebomLines,
      mbomLines: db.prepare('SELECT * FROM acumatica_mbom WHERE parent_item = ? AND branch = ?').all(parentItem, branch),
      latestDecision,
    };
  }

  const parentItemRecord = db.prepare('SELECT * FROM staging_item WHERE item_number = ?').get(parentItem);
  const parentInAcumatica = db.prepare('SELECT * FROM acumatica_item WHERE item_number = ?').get(parentItem);
  const missingComponents = ebomLines
    .map((l) => l.child_item)
    .filter((child, idx, arr) => arr.indexOf(child) === idx)
    .filter((child) => !db.prepare('SELECT 1 FROM acumatica_item WHERE item_number = ?').get(child));

  const mbomLines = db.prepare('SELECT * FROM acumatica_mbom WHERE parent_item = ? AND branch = ?').all(parentItem, branch);

  let status;
  let detail = {};

  if (!parentInAcumatica || missingComponents.length > 0) {
    status = 'Item Blocker';
    detail = {
      parentMissing: !parentInAcumatica,
      missingComponents,
    };
  } else {
    const suspiciousLines = ebomLines.filter((l) => l.suspicious_qty === 1);
    if (suspiciousLines.length > 0) {
      status = 'Validation or Import Failed';
      detail = {
        reason: 'One or more EBOM lines have a qty_per of 0.00, which fails Acumatica import validation (simulated).',
        suspiciousLines: suspiciousLines.map((l) => ({ childItem: l.child_item, bomLineNo: l.bom_line_no })),
      };
    } else if (mbomLines.length === 0) {
      status = 'MBOM Missing';
    } else {
      const ebomRevision = parentItemRecord?.revision || null;
      const mbomRevisions = [...new Set(mbomLines.map((l) => l.mbom_revision))];
      const revisionMatches = mbomRevisions.length === 1 && mbomRevisions[0] === ebomRevision;
      if (!revisionMatches) {
        status = 'EBOM Revision Ahead';
        detail = { ebomRevision, mbomRevisions };
      } else {
        status = 'In Sync';
      }
    }
  }

  return {
    parentItem,
    branch,
    status,
    detail,
    ebomLines,
    mbomLines,
    parentItemRecord,
    parentInAcumatica,
    latestDecision,
  };
}

// The 2BB sample extract has ~1,250 distinct BOM items but the mock Acumatica dataset (deliberately,
// per prompt.md Section 7) only covers a small curated subset. Without scoping, every parent with zero
// footprint in that subset would trivially classify as "Item Blocker", drowning the demo in noise that
// isn't a real blocker so much as "this parent was never part of the migration scope in this sample."
// The default queue is scoped to parents with at least some existing footprint in the mock Acumatica
// data (the parent item itself, an existing MBOM, or at least one recognized component) — mirroring how
// a real Track B queue would only track EBOMs already staged for the Acumatica migration effort.
function hasAcumaticaFootprint(db, parentItem, branch) {
  const parentInAcumatica = db.prepare('SELECT 1 FROM acumatica_item WHERE item_number = ?').get(parentItem);
  if (parentInAcumatica) return true;
  const hasMbom = db.prepare('SELECT 1 FROM acumatica_mbom WHERE parent_item = ? AND branch = ? LIMIT 1').get(parentItem, branch);
  if (hasMbom) return true;
  const hasKnownComponent = db.prepare(`
    SELECT 1 FROM staging_bom_line l
    JOIN acumatica_item ai ON ai.item_number = l.child_item
    WHERE l.parent_item = ? LIMIT 1
  `).get(parentItem);
  return Boolean(hasKnownComponent);
}

function getComparisonQueue(db, branch = DEFAULT_BRANCH) {
  return listEbomParents(db)
    .filter((p) => hasAcumaticaFootprint(db, p, branch))
    .map((p) => classifyParent(db, p, branch))
    .filter(Boolean);
}

// Line-level diff between the 2BB EBOM and the mock Acumatica MBOM for one parent — used for the
// detail view and to prefill a draft MBOM (prompt.md Section 6.3).
function buildLineDiff(classification) {
  const { ebomLines, mbomLines } = classification;
  const mbomByChild = new Map(mbomLines.map((l) => [l.component_item, l]));
  const seen = new Set();
  const diff = [];

  for (const ebomLine of ebomLines) {
    const mbomLine = mbomByChild.get(ebomLine.child_item);
    seen.add(ebomLine.child_item);
    if (!mbomLine) {
      diff.push({ componentItem: ebomLine.child_item, inEbom: true, inMbom: false, ebomQty: ebomLine.qty_per, mbomQty: null, qtyMismatch: false });
    } else {
      diff.push({
        componentItem: ebomLine.child_item,
        inEbom: true,
        inMbom: true,
        ebomQty: ebomLine.qty_per,
        mbomQty: mbomLine.qty_per,
        qtyMismatch: Number(ebomLine.qty_per) !== Number(mbomLine.qty_per),
      });
    }
  }
  for (const mbomLine of mbomLines) {
    if (!seen.has(mbomLine.component_item)) {
      diff.push({ componentItem: mbomLine.component_item, inEbom: false, inMbom: true, ebomQty: null, mbomQty: mbomLine.qty_per, qtyMismatch: false });
    }
  }
  return diff;
}

// Draft MBOM prefill (prompt.md 6.3) — only fields directly available from 2BB; everything else is
// left for the reviewer, and the result is explicitly labeled reviewer-editable by the caller (UI).
function buildDraftMbom(db, parentItem, branch = DEFAULT_BRANCH) {
  const classification = classifyParent(db, parentItem, branch);
  if (!classification) return null;
  const parentRevision = classification.parentItemRecord?.revision || null;
  return {
    parentItem,
    branch,
    ebomRevision: parentRevision,
    lines: classification.ebomLines.map((l) => ({
      parentItem: l.parent_item,
      componentItem: l.child_item,
      qtyPer: l.qty_per,
      uom: l.uom,
      lineRef: l.line_ref,
      ebomRevision: parentRevision,
    })),
  };
}

function recordTrackBDecision(db, { parentItem, branch = DEFAULT_BRANCH, action, reason, followUpDate, reviewer }) {
  if (!reviewer) throw new Error('A reviewer name is required to record a decision.');
  if (action === 'Manually Deferred' && (!reason || !followUpDate)) {
    throw new Error('Manually Deferred requires a reason and a follow-up date.');
  }
  db.prepare(`
    INSERT INTO audit_log (track, entity_key, action, reason, follow_up_date, owner_or_question, reviewer, decided_at)
    VALUES ('B', ?, ?, ?, ?, NULL, ?, ?)
  `).run(entityKey(parentItem, branch), action, reason || null, followUpDate || null, reviewer, new Date().toISOString());
}

module.exports = {
  listEbomParents,
  classifyParent,
  getComparisonQueue,
  buildLineDiff,
  buildDraftMbom,
  recordTrackBDecision,
  getLatestTrackBDecision,
};
