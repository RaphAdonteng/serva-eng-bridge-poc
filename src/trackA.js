// Track A: Engineering Item Review and Import (docs/mvp_source.md Section 6, prompt.md Section 5).
//
// Candidate selection is OR-based (prompt.md 5.1). For this POC:
//   Rule 1 (created/changed by an approved Serva user AND released/approved in 2BB):
//     every item is assumed Serva-created (prompt.md's stated fallback, no source_group flag added);
//     "released/approved" is derived from staging_item.status_code === 'C' (see docs/data_dictionary.md
//     Section 2 for why — status_code only has two observed values, C and A).
//   Rule 2 (referenced as child or parent on a released EBOM line):
//     every BOM line is treated as released (no release-status column exists in the extract).
//   Rule 3 (manually requested via lookup): not automatic — see lookupItem()/promoteException().
//   Rule 4 (exists in Acumatica but description/revision/classification mismatch):
//     compared against acumatica_item.
const REQUIRED_OUTPUT_FIELDS = ['item_number', 'description', 'uom'];
const DECISIONS = ['Approve', 'Reject', 'Defer', 'Needs Clarification', 'Promote Exception'];

function classifyItem(db, itemNumber) {
  const item = db.prepare('SELECT * FROM staging_item WHERE item_number = ?').get(itemNumber);
  if (!item) return null;

  const onEbom = db.prepare(
    'SELECT 1 FROM staging_bom_line WHERE parent_item = ? OR child_item = ? LIMIT 1'
  ).get(itemNumber, itemNumber);

  const acumaticaMatch = db.prepare('SELECT * FROM acumatica_item WHERE item_number = ?').get(itemNumber);

  const matchedRules = [];
  if (item.status_code === 'C') matchedRules.push('released_serva');
  if (onEbom) matchedRules.push('on_released_ebom');

  let mismatchDetails = [];
  if (acumaticaMatch) {
    if ((acumaticaMatch.description || '') !== (item.description || '')) {
      mismatchDetails.push(`description differs: 2BB="${item.description}" vs Acumatica="${acumaticaMatch.description}"`);
    }
    if ((acumaticaMatch.revision || '') !== (item.revision || '')) {
      mismatchDetails.push(`revision differs: 2BB="${item.revision}" vs Acumatica="${acumaticaMatch.revision}"`);
    }
    if (mismatchDetails.length > 0) matchedRules.push('acumatica_mismatch');
  }

  return {
    itemNumber,
    description: item.description,
    revision: item.revision,
    uom: item.uom,
    statusCode: item.status_code,
    isCandidate: matchedRules.length > 0,
    matchedRules,
    acumaticaMatch: acumaticaMatch || null,
    mismatchDetails,
  };
}

function listAllItems(db) {
  return db.prepare('SELECT item_number FROM staging_item ORDER BY item_number').all().map((r) => r.item_number);
}

function getLatestDecision(db, track, entityKey) {
  return db.prepare(
    'SELECT * FROM audit_log WHERE track = ? AND entity_key = ? ORDER BY id DESC LIMIT 1'
  ).get(track, entityKey) || null;
}

function getCandidateQueue(db) {
  return listAllItems(db)
    .map((itemNumber) => classifyItem(db, itemNumber))
    .filter((c) => c.isCandidate)
    .map((c) => ({ ...c, latestDecision: getLatestDecision(db, 'A', c.itemNumber) }));
}

function getExcludedQueue(db) {
  return listAllItems(db)
    .map((itemNumber) => classifyItem(db, itemNumber))
    .filter((c) => !c.isCandidate)
    .map((c) => ({ ...c, latestDecision: getLatestDecision(db, 'A', c.itemNumber) }));
}

function lookupItem(db, itemNumber) {
  const classification = classifyItem(db, itemNumber);
  if (!classification) return null;
  return { ...classification, latestDecision: getLatestDecision(db, 'A', itemNumber) };
}

function validateDecisionInput(decision, { reason, followUpDate, ownerOrQuestion }) {
  const errors = [];
  if (!DECISIONS.includes(decision)) errors.push(`Unknown decision "${decision}"`);
  if (decision === 'Reject' && !reason) errors.push('Reject requires a reason.');
  if (decision === 'Defer' && (!reason || !followUpDate)) errors.push('Defer requires a reason and a follow-up date.');
  if (decision === 'Needs Clarification' && !ownerOrQuestion) errors.push('Needs Clarification requires an assigned owner or question.');
  if (decision === 'Promote Exception' && !reason) errors.push('Promote Exception requires an override reason.');
  return errors;
}

function recordDecision(db, { itemNumber, decision, reason, followUpDate, ownerOrQuestion, reviewer }) {
  if (!reviewer) throw new Error('A reviewer name is required to record a decision.');
  const errors = validateDecisionInput(decision, { reason, followUpDate, ownerOrQuestion });
  if (errors.length > 0) throw new Error(errors.join(' '));

  db.prepare(`
    INSERT INTO audit_log (track, entity_key, action, reason, follow_up_date, owner_or_question, reviewer, decided_at)
    VALUES ('A', ?, ?, ?, ?, ?, ?, ?)
  `).run(itemNumber, decision, reason || null, followUpDate || null, ownerOrQuestion || null, reviewer, new Date().toISOString());
}

// Applies "sensible mock defaults" for required-Acumatica-field validation (prompt.md Section 5.4).
// Returns { row, missingFields } — missingFields lists fields the source data genuinely lacked and
// that were NOT silently defaulted (item_number, description, uom); everything else gets a default.
function deriveOutputRow(db, itemNumber) {
  const item = db.prepare('SELECT * FROM staging_item WHERE item_number = ?').get(itemNumber);
  if (!item) return null;
  const acumaticaMatch = db.prepare('SELECT * FROM acumatica_item WHERE item_number = ?').get(itemNumber);

  const row = {
    item_number: item.item_number,
    description: item.description,
    item_type: acumaticaMatch?.item_class || 'PURCHASED',
    revision: item.revision,
    uom: item.uom,
    item_class: acumaticaMatch?.item_class || 'PURCHASED',
    posting_class: acumaticaMatch?.posting_class || 'RAW MATERIALS',
    stock_non_stock: acumaticaMatch?.stock_type || 'Stock',
    active_status: acumaticaMatch?.active_status || 'Active',
  };

  const missingFields = REQUIRED_OUTPUT_FIELDS.filter((f) => !row[f] || String(row[f]).trim() === '');
  return { row, missingFields };
}

module.exports = {
  DECISIONS,
  classifyItem,
  getCandidateQueue,
  getExcludedQueue,
  lookupItem,
  recordDecision,
  getLatestDecision,
  deriveOutputRow,
};
