// Track B: EBOM-to-MBOM Alignment and Review (docs/mvp_source.md §8, prompt-new.md §6).
//
// "2BB EBOM revision" is approximated as the parent item's itemField12Unknown value in items_current
// (the same simplification the original POC made) — the flat 2BB extract has no EBOM-header-level
// revision field of its own, and this field's real business meaning is unconfirmed
// (docs/data_dictionary.md, docs/open_questions.md). Branch is simplified to a single default value
// ('1550') — no branch column exists in the sample extracts.
//
// Status precedence (first match wins), per docs/mvp_source.md §8.2:
//   1. Manually Deferred      — reviewer override, recorded in audit_log; sticks until reversed
//   2. Item Blocker           — parent or any component missing from acumatica_items
//   3. Validation or Import Failed — a 2BB BOM line under this parent has qty_per = 0.00 (simulated
//      Acumatica import validation failure — there is no real Acumatica import engine to fail against)
//   4. MBOM Missing           — no acumatica_mboms rows exist for (parent, branch)
//   5. EBOM Revision Ahead    — an MBOM exists, but its revision differs from the 2BB side
//   6. In Sync                — an MBOM exists and revisions match
import { eq, and, or, sql, desc } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import type { RoleName } from '../auth/AuthProvider.js';
import {
  bomLinesCurrent,
  itemsCurrent,
  acumaticaItems,
  acumaticaMboms,
  auditLog,
  reviewQueue,
  bomCycleDetections,
  bomDeltaResults,
  importBatches,
  mbomManufacturingSteps,
} from '../db/schema.js';

export const DEFAULT_BRANCH = '1550';

export type SyncStatus =
  | 'In Sync'
  | 'MBOM Missing'
  | 'EBOM Revision Ahead'
  | 'Item Blocker'
  | 'Validation or Import Failed'
  | 'Manually Deferred';

export interface TrackBClassification {
  parentPartNumber: string;
  branch: string;
  status: SyncStatus;
  detail: Record<string, unknown>;
  ebomLines: (typeof bomLinesCurrent.$inferSelect)[];
  mbomLines: (typeof acumaticaMboms.$inferSelect)[];
  ebomRevision: string | null;
  latestDecision: { reason: string | null; followUpDate: string | null; actor: string } | null;
}

function entityKey(parentPartNumber: string, branch: string): string {
  return `${parentPartNumber}|${branch}`;
}

async function getLatestTrackBDecision(db: Database, parentPartNumber: string, branch: string) {
  const [row] = await db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.track, 'B'), eq(auditLog.entityKey, entityKey(parentPartNumber, branch))))
    .orderBy(sql`${auditLog.id} DESC`)
    .limit(1);
  return row ?? null;
}

export async function listEbomParents(db: Database): Promise<string[]> {
  const rows = await db.selectDistinct({ p: bomLinesCurrent.parentPartNumber }).from(bomLinesCurrent);
  return rows.map((r) => r.p);
}

// The real sample has ~1,250+ distinct BOM items but the mock Acumatica dataset only covers a small
// curated subset (deliberately, per prompt-new.md §7's spirit). Without scoping, every parent with
// zero footprint in that subset would trivially classify as "Item Blocker" — noise, not a real
// blocker. The default queue is scoped to parents with SOME existing footprint in the mock Acumatica
// data, mirroring how a real Track B queue only tracks EBOMs already staged for migration.
async function hasAcumaticaFootprint(db: Database, parentPartNumber: string, branch: string): Promise<boolean> {
  const [parent] = await db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, parentPartNumber)).limit(1);
  if (parent) return true;
  const [mbom] = await db
    .select()
    .from(acumaticaMboms)
    .where(and(eq(acumaticaMboms.parentItemNumber, parentPartNumber), eq(acumaticaMboms.branch, branch)))
    .limit(1);
  if (mbom) return true;
  const [known] = await db
    .select()
    .from(bomLinesCurrent)
    .innerJoin(acumaticaItems, eq(acumaticaItems.itemNumber, bomLinesCurrent.componentPartNumber))
    .where(eq(bomLinesCurrent.parentPartNumber, parentPartNumber))
    .limit(1);
  return Boolean(known);
}

export async function classifyParent(db: Database, parentPartNumber: string, branch = DEFAULT_BRANCH): Promise<TrackBClassification | null> {
  const ebomLines = await db.select().from(bomLinesCurrent).where(eq(bomLinesCurrent.parentPartNumber, parentPartNumber));
  if (ebomLines.length === 0) return null;

  const [parentItem] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, parentPartNumber));
  const ebomRevision = parentItem?.itemField12Unknown ?? null;

  const latestDecisionRow = await getLatestTrackBDecision(db, parentPartNumber, branch);
  const mbomLines = await db
    .select()
    .from(acumaticaMboms)
    .where(and(eq(acumaticaMboms.parentItemNumber, parentPartNumber), eq(acumaticaMboms.branch, branch)));

  if (latestDecisionRow && latestDecisionRow.action === 'Manually Deferred') {
    return {
      parentPartNumber,
      branch,
      status: 'Manually Deferred',
      detail: { reason: latestDecisionRow.reason, followUpDate: latestDecisionRow.followUpDate },
      ebomLines,
      mbomLines,
      ebomRevision,
      latestDecision: { reason: latestDecisionRow.reason, followUpDate: latestDecisionRow.followUpDate, actor: latestDecisionRow.actor },
    };
  }

  const [parentInAcumatica] = await db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, parentPartNumber));
  const componentPartNumbers = [...new Set(ebomLines.map((l) => l.componentPartNumber))];
  const missingComponents: string[] = [];
  for (const componentPartNumber of componentPartNumbers) {
    const [comp] = await db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, componentPartNumber));
    if (!comp) missingComponents.push(componentPartNumber);
  }

  let status: SyncStatus;
  let detail: Record<string, unknown> = {};

  const [unresolvedCycle] = await db
    .select()
    .from(bomCycleDetections)
    .where(and(eq(bomCycleDetections.rootPartNumber, parentPartNumber), eq(bomCycleDetections.resolved, false)))
    .limit(1);

  if (!parentInAcumatica || missingComponents.length > 0) {
    status = 'Item Blocker';
    detail = { parentMissing: !parentInAcumatica, missingComponents };
  } else if (unresolvedCycle) {
    status = 'Validation or Import Failed';
    detail = {
      reason: 'A cyclic BOM structure was detected during import sequencing and quarantined rather than imported.',
      cyclePath: unresolvedCycle.cyclePath,
    };
  } else {
    const suspiciousLines = ebomLines.filter((l) => l.isZeroQty);
    if (suspiciousLines.length > 0) {
      status = 'Validation or Import Failed';
      detail = {
        reason: 'One or more EBOM lines have a qty_per of 0.00, which fails Acumatica import validation (simulated).',
        suspiciousLines: suspiciousLines.map((l) => ({ componentPartNumber: l.componentPartNumber, bomSequence: l.bomSequence })),
      };
    } else if (mbomLines.length === 0) {
      status = 'MBOM Missing';
    } else {
      const mbomRevisions = [...new Set(mbomLines.map((l) => l.mbomRevision))];
      const revisionMatches = mbomRevisions.length === 1 && mbomRevisions[0] === ebomRevision;
      if (!revisionMatches) {
        status = 'EBOM Revision Ahead';
        detail = { ebomRevision, mbomRevisions };
      } else {
        status = 'In Sync';
      }
    }
  }

  return { parentPartNumber, branch, status, detail, ebomLines, mbomLines, ebomRevision, latestDecision: null };
}

export interface GetQueueOptions {
  branch?: string;
  viewerRole?: RoleName;
}

// Engineering-gates-Manufacturer visibility: a Manufacturer's Track B queue excludes any parent that
// is itself a Track A candidate (a genuine open concern per trackA.classifyItem) but hasn't been
// explicitly marked Ready for Manufacturing yet (a distinct, later step than Approve — see
// trackA.markReadyForManufacturing). Parents that were never flagged as Track A candidates in the
// first place (nothing for Engineering to review) are unaffected — the gate only withholds items
// with an actual unresolved concern, not everything by default. Enforced here as a query-level
// filter, not a route guard — a Manufacturer CAN reach the endpoint, but ungated records are
// filtered out of the result set, not blocked at the door.
export async function getComparisonQueue(db: Database, options: GetQueueOptions = {}): Promise<TrackBClassification[]> {
  const branch = options.branch ?? DEFAULT_BRANCH;
  const parents = await listEbomParents(db);
  const scoped = await Promise.all(parents.map(async (p) => ((await hasAcumaticaFootprint(db, p, branch)) ? p : null)));
  const inScope = scoped.filter((p): p is string => Boolean(p));

  const classifications = (await Promise.all(inScope.map((p) => classifyParent(db, p, branch)))).filter(
    (c): c is TrackBClassification => Boolean(c),
  );

  if (options.viewerRole !== 'manufacturer') return classifications;

  const { classifyItem } = await import('./trackA.js');
  const gated: TrackBClassification[] = [];
  for (const c of classifications) {
    const itemClassification = await classifyItem(db, c.parentPartNumber);
    if (!itemClassification || !itemClassification.isCandidate) {
      gated.push(c); // nothing for Engineering to review — not held back
      continue;
    }
    const [parentItem] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, c.parentPartNumber));
    const [review] = parentItem ? await db.select().from(reviewQueue).where(eq(reviewQueue.itemId, parentItem.itemId)).limit(1) : [];
    if (review?.readyForManufacturingAt != null) gated.push(c);
  }
  return gated;
}

export interface LineDiffEntry {
  componentPartNumber: string;
  inEbom: boolean;
  inMbom: boolean;
  ebomQty: number | null;
  mbomQty: number | null;
  qtyMismatch: boolean;
}

export function buildLineDiff(classification: TrackBClassification): LineDiffEntry[] {
  const { ebomLines, mbomLines } = classification;
  const mbomByComponent = new Map(mbomLines.map((l) => [l.componentItemNumber, l]));
  const seen = new Set<string>();
  const diff: LineDiffEntry[] = [];

  for (const ebomLine of ebomLines) {
    const mbomLine = mbomByComponent.get(ebomLine.componentPartNumber);
    seen.add(ebomLine.componentPartNumber);
    const ebomQty = Number(ebomLine.quantityPer);
    if (!mbomLine) {
      diff.push({ componentPartNumber: ebomLine.componentPartNumber, inEbom: true, inMbom: false, ebomQty, mbomQty: null, qtyMismatch: false });
    } else {
      const mbomQty = mbomLine.quantityPer ? Number(mbomLine.quantityPer) : null;
      diff.push({ componentPartNumber: ebomLine.componentPartNumber, inEbom: true, inMbom: true, ebomQty, mbomQty, qtyMismatch: mbomQty !== null && ebomQty !== mbomQty });
    }
  }
  for (const mbomLine of mbomLines) {
    if (!seen.has(mbomLine.componentItemNumber)) {
      diff.push({ componentPartNumber: mbomLine.componentItemNumber, inEbom: false, inMbom: true, ebomQty: null, mbomQty: mbomLine.quantityPer ? Number(mbomLine.quantityPer) : null, qtyMismatch: false });
    }
  }
  return diff;
}

export interface DraftMbomLine {
  parentPartNumber: string;
  componentPartNumber: string;
  qtyPer: number;
  uom: string | null;
  ebomRevision: string | null;
}

// Draft MBOM prefill (prompt-new.md §6.2): only fields directly available from 2BB. Manufacturing-
// specific fields stay reviewer-controlled and blank — the caller (route/UI) must label this
// reviewer-editable, not final.
export function buildDraftMbom(classification: TrackBClassification): { parentPartNumber: string; branch: string; ebomRevision: string | null; lines: DraftMbomLine[] } {
  return {
    parentPartNumber: classification.parentPartNumber,
    branch: classification.branch,
    ebomRevision: classification.ebomRevision,
    lines: classification.ebomLines.map((l) => ({
      parentPartNumber: l.parentPartNumber,
      componentPartNumber: l.componentPartNumber,
      qtyPer: Number(l.quantityPer),
      uom: l.uom,
      ebomRevision: classification.ebomRevision,
    })),
  };
}

export interface RecordTrackBDecisionInput {
  parentPartNumber: string;
  branch?: string;
  action: 'Manually Deferred' | 'Resume Review' | 'Ready for Export' | 'Not Ready';
  reason?: string;
  followUpDate?: string;
  reviewer: string;
}

export async function recordTrackBDecision(db: Database, input: RecordTrackBDecisionInput) {
  if (!input.reviewer) throw new Error('A reviewer identity is required to record a decision.');
  if (input.action === 'Manually Deferred' && (!input.reason || !input.followUpDate)) {
    throw new Error('Manually Deferred requires a reason and a follow-up date.');
  }
  const branch = input.branch ?? DEFAULT_BRANCH;
  await db.insert(auditLog).values({
    track: 'B',
    entityType: 'bom_parent',
    entityKey: entityKey(input.parentPartNumber, branch),
    action: input.action,
    actor: input.reviewer,
    reason: input.reason ?? null,
    followUpDate: input.followUpDate ?? null,
  });
}

export type ExportReadiness = 'ready' | 'not_ready';

// "Mark MBOMs as ready for Export to Acumatica or Not Ready" — a hard gate on Import Execution
// (services/importExecution.ts), not just an informational label. Reuses audit_log as the single
// source of truth exactly like "Manually Deferred" already does, via its own targeted query rather
// than the "latest row overall" one so the two concerns never cross-contaminate. Defaults to
// 'not_ready' (nothing exports until explicitly marked, matching the MVP doc's "never automatic").
export async function getExportReadiness(db: Database, parentPartNumber: string, branch = DEFAULT_BRANCH): Promise<ExportReadiness> {
  const [row] = await db
    .select()
    .from(auditLog)
    .where(
      and(
        eq(auditLog.track, 'B'),
        eq(auditLog.entityKey, entityKey(parentPartNumber, branch)),
        or(eq(auditLog.action, 'Ready for Export'), eq(auditLog.action, 'Not Ready')),
      ),
    )
    .orderBy(desc(auditLog.id))
    .limit(1);
  return row?.action === 'Ready for Export' ? 'ready' : 'not_ready';
}

export interface BomRevisionEntry {
  batchId: string;
  sourceDate: string;
  status: string;
  matchProvenance: string;
  matchConfidence: string | null;
  fieldDiffs: unknown;
}

// See all revisions of the EBOM for comparison (docs) — bom_delta_results already accumulates one
// row per batch this parent appeared in; this reads that history back in order.
export async function getBomRevisionHistory(db: Database, parentPartNumber: string): Promise<BomRevisionEntry[]> {
  const rows = await db
    .select({
      batchId: bomDeltaResults.batchId,
      sourceDate: importBatches.sourceDate,
      status: bomDeltaResults.status,
      matchProvenance: bomDeltaResults.matchProvenance,
      matchConfidence: bomDeltaResults.matchConfidence,
      fieldDiffs: bomDeltaResults.fieldDiffs,
    })
    .from(bomDeltaResults)
    .innerJoin(importBatches, eq(importBatches.batchId, bomDeltaResults.batchId))
    .where(eq(bomDeltaResults.parentPartNumber, parentPartNumber))
    .orderBy(desc(importBatches.sourceDate));

  return rows;
}

export interface ManufacturingStepInput {
  operationSequence: string;
  workCenter: string;
  description?: string;
  setupRunMinutes?: number;
}

// Manufacturer-entered manufacturing-process steps for converting an EBOM into an MBOM (docs) — the
// bridge never auto-authors routing/work-center data (docs/mvp_source.md §2/§12), so these rows only
// exist once a human enters them.
export async function listManufacturingSteps(db: Database, parentPartNumber: string, branch = DEFAULT_BRANCH) {
  return db
    .select()
    .from(mbomManufacturingSteps)
    .where(and(eq(mbomManufacturingSteps.parentPartNumber, parentPartNumber), eq(mbomManufacturingSteps.branch, branch)))
    .orderBy(mbomManufacturingSteps.operationSequence);
}

export async function addManufacturingStep(db: Database, parentPartNumber: string, branch: string | undefined, input: ManufacturingStepInput, actor: string) {
  const resolvedBranch = branch ?? DEFAULT_BRANCH;
  const [row] = await db
    .insert(mbomManufacturingSteps)
    .values({
      parentPartNumber,
      branch: resolvedBranch,
      operationSequence: input.operationSequence,
      workCenter: input.workCenter,
      description: input.description ?? null,
      setupRunMinutes: input.setupRunMinutes != null ? String(input.setupRunMinutes) : null,
      createdBy: actor,
    })
    .returning();

  await db.insert(auditLog).values({
    track: 'B',
    entityType: 'mbom_manufacturing_step',
    entityKey: entityKey(parentPartNumber, resolvedBranch),
    action: 'Add Manufacturing Step',
    actor,
    afterState: input,
  });

  return row;
}

export async function removeManufacturingStep(db: Database, id: number, actor: string) {
  const [row] = await db.select().from(mbomManufacturingSteps).where(eq(mbomManufacturingSteps.id, id));
  if (!row) throw new Error('Manufacturing step not found.');

  await db.delete(mbomManufacturingSteps).where(eq(mbomManufacturingSteps.id, id));

  await db.insert(auditLog).values({
    track: 'B',
    entityType: 'mbom_manufacturing_step',
    entityKey: entityKey(row.parentPartNumber, row.branch),
    action: 'Remove Manufacturing Step',
    actor,
    beforeState: { operationSequence: row.operationSequence, workCenter: row.workCenter },
  });
}
