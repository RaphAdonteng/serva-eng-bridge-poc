// Track A: Engineering Item Review and Import (docs/mvp_source.md §6, prompt-new.md §5).
//
// Candidate selection is OR-based (prompt-new.md §5.1, restated from the source doc):
//   Rule 1 (released/approved-by-Serva-engineer): reinterpreted here against the REAL confirmed delta
//     vocabulary rather than the original POC's guessed status_code meaning — an item whose latest
//     Bronze-comparison delta status is anything other than a clean UNCHANGED/FORMAT_ONLY match is
//     "delta-worthy" and needs review. This avoids encoding business meaning onto Item fields 6/12,
//     which docs/serva_2bb_bronze_delta_analysis_guide.md explicitly warns are unconfirmed.
//   Rule 2 (referenced on a released EBOM line): item appears as parent or component in bom_lines_current.
//   Rule 3 (manually requested via lookup): not automatic — see lookupItem()/promoteException() below.
//   Rule 4 (exists in Acumatica but mismatched): description/revision differs vs. acumatica_items.
import { eq, or, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { itemsCurrent, itemDeltaResults, bomLinesCurrent, acumaticaItems, reviewQueue, auditLog } from '../db/schema.js';
import { validateRecord, buildItemCandidate } from './validationEngine.js';

export const DECISIONS = ['Approve', 'Reject', 'Defer', 'Needs Clarification', 'Promote Exception'] as const;
export type Decision = (typeof DECISIONS)[number];

const DELTA_WORTHY_STATUSES = new Set(['NEW', 'CHANGED_REVIEW', 'AMBIGUOUS_MATCH', 'FAILED_CHECK', 'PENDING_MAPPING']);

export interface ItemClassification {
  partNumber: string;
  itemId: string;
  description: string;
  uom: string | null;
  deltaStatus: string | null;
  isCandidate: boolean;
  matchedRules: string[];
  acumaticaMatch: { description: string | null; revision: string | null } | null;
  mismatchDetails: string[];
}

function fullDescription(row: { description1: string | null; description2: string | null; description3: string | null }): string {
  return [row.description1, row.description2, row.description3].filter((s) => s && s.length > 0).join(' ');
}

export async function classifyItem(db: Database, partNumber: string): Promise<ItemClassification | null> {
  const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, partNumber));
  if (!item) return null;

  const [latestDelta] = await db
    .select()
    .from(itemDeltaResults)
    .where(eq(itemDeltaResults.partNumber, partNumber))
    .orderBy(sql`${itemDeltaResults.detectedAt} DESC`)
    .limit(1);

  const [onEbom] = await db
    .select()
    .from(bomLinesCurrent)
    .where(or(eq(bomLinesCurrent.parentPartNumber, partNumber), eq(bomLinesCurrent.componentPartNumber, partNumber)))
    .limit(1);

  const [acumaticaMatch] = await db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, partNumber));

  const matchedRules: string[] = [];
  if (latestDelta && DELTA_WORTHY_STATUSES.has(latestDelta.status)) matchedRules.push('bronze_delta_worthy');
  if (onEbom) matchedRules.push('on_released_ebom');

  const mismatchDetails: string[] = [];
  const description = fullDescription(item);
  if (acumaticaMatch) {
    if ((acumaticaMatch.description || '') !== description) {
      mismatchDetails.push(`description differs: 2BB="${description}" vs Acumatica="${acumaticaMatch.description}"`);
    }
    if ((acumaticaMatch.revision || '') !== (item.itemField12Unknown || '')) {
      mismatchDetails.push(`revision differs: 2BB="${item.itemField12Unknown}" vs Acumatica="${acumaticaMatch.revision}"`);
    }
    if (mismatchDetails.length > 0) matchedRules.push('acumatica_mismatch');
  }

  return {
    partNumber,
    itemId: item.itemId,
    description,
    uom: item.uom,
    deltaStatus: latestDelta?.status ?? null,
    isCandidate: matchedRules.length > 0,
    matchedRules,
    acumaticaMatch: acumaticaMatch ? { description: acumaticaMatch.description, revision: acumaticaMatch.revision } : null,
    mismatchDetails,
  };
}

async function listAllPartNumbers(db: Database): Promise<string[]> {
  const rows = await db.select({ partNumber: itemsCurrent.partNumber }).from(itemsCurrent);
  return rows.map((r) => r.partNumber);
}

export async function getLatestReviewRow(db: Database, partNumber: string) {
  const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, partNumber));
  if (!item) return null;
  const [row] = await db.select().from(reviewQueue).where(eq(reviewQueue.itemId, item.itemId)).orderBy(sql`${reviewQueue.id} DESC`).limit(1);
  return row ?? null;
}

export async function getCandidateQueue(db: Database) {
  const partNumbers = await listAllPartNumbers(db);
  const classifications = await Promise.all(partNumbers.map((pn) => classifyItem(db, pn)));
  const candidates = classifications.filter((c): c is ItemClassification => Boolean(c && c.isCandidate));
  return Promise.all(
    candidates.map(async (c) => ({ ...c, latestDecision: await getLatestReviewRow(db, c.partNumber) })),
  );
}

export async function getExcludedQueue(db: Database) {
  const partNumbers = await listAllPartNumbers(db);
  const classifications = await Promise.all(partNumbers.map((pn) => classifyItem(db, pn)));
  const excluded = classifications.filter((c): c is ItemClassification => Boolean(c && !c.isCandidate));
  return Promise.all(
    excluded.map(async (c) => ({ ...c, latestDecision: await getLatestReviewRow(db, c.partNumber) })),
  );
}

export async function lookupItem(db: Database, partNumber: string) {
  const classification = await classifyItem(db, partNumber);
  if (!classification) return null;
  return { ...classification, latestDecision: await getLatestReviewRow(db, partNumber) };
}

function validateDecisionInput(decision: Decision, input: { reason?: string; followUpDate?: string; ownerOrQuestion?: string }): string[] {
  const errors: string[] = [];
  if (decision === 'Reject' && !input.reason) errors.push('Reject requires a reason.');
  if (decision === 'Defer' && (!input.reason || !input.followUpDate)) errors.push('Defer requires a reason and a follow-up date.');
  if (decision === 'Needs Clarification' && !input.ownerOrQuestion) errors.push('Needs Clarification requires an assigned owner or question.');
  if (decision === 'Promote Exception' && !input.reason) errors.push('Promote Exception requires an override reason.');
  return errors;
}

const DECISION_TO_STATUS: Record<Decision, string> = {
  Approve: 'approved',
  Reject: 'rejected',
  Defer: 'deferred',
  'Needs Clarification': 'needs_clarification',
  'Promote Exception': 'promoted_exception',
};

export interface RecordDecisionInput {
  partNumber: string;
  decision: Decision;
  reason?: string;
  followUpDate?: string;
  ownerOrQuestion?: string;
  reviewer: string;
}

export async function recordDecision(db: Database, input: RecordDecisionInput) {
  if (!input.reviewer) throw new Error('A reviewer identity is required to record a decision.');
  const errors = validateDecisionInput(input.decision, input);
  if (errors.length > 0) throw new Error(errors.join(' '));

  const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, input.partNumber));
  if (!item) throw new Error(`Item "${input.partNumber}" was not found.`);

  // Required-field validation runs here regardless of what the client already checked (prompt-new.md
  // §5.2: "must run and surface inline before a record can be marked Approved") — an incomplete
  // record never silently passes through to import.
  if (input.decision === 'Approve') {
    const candidate = await buildItemCandidate(db, input.partNumber);
    const outcome = candidate ? await validateRecord(db, 'ITEM', candidate) : null;
    if (!outcome || !outcome.canApprove) {
      const missing = outcome?.results.filter((r) => r.requirementLevel === 'hard_required' && r.status !== 'pass').map((r) => r.targetField) ?? ['unknown'];
      throw new Error(`Cannot approve: missing required field(s): ${missing.join(', ')}`);
    }
  }

  const [latestDelta] = await db
    .select()
    .from(itemDeltaResults)
    .where(eq(itemDeltaResults.partNumber, input.partNumber))
    .orderBy(sql`${itemDeltaResults.detectedAt} DESC`)
    .limit(1);

  const status = DECISION_TO_STATUS[input.decision];
  const now = new Date();

  const [existing] = await db.select().from(reviewQueue).where(eq(reviewQueue.itemId, item.itemId)).limit(1);
  if (existing) {
    await db
      .update(reviewQueue)
      .set({
        status: status as never,
        assignedReviewer: input.reviewer,
        decisionReason: input.reason ?? null,
        ownerOrQuestion: input.ownerOrQuestion ?? null,
        followUpDate: input.followUpDate ?? null,
        engineeringApprovedAt: input.decision === 'Approve' ? now : existing.engineeringApprovedAt,
        decidedAt: now,
      })
      .where(eq(reviewQueue.id, existing.id));
  } else {
    await db.insert(reviewQueue).values({
      itemId: item.itemId,
      batchId: item.latestBatchId,
      deltaStatus: (latestDelta?.status ?? 'PENDING_MAPPING') as never,
      inclusionReasons: [],
      status: status as never,
      assignedReviewer: input.reviewer,
      decisionReason: input.reason ?? null,
      ownerOrQuestion: input.ownerOrQuestion ?? null,
      followUpDate: input.followUpDate ?? null,
      engineeringApprovedAt: input.decision === 'Approve' ? now : null,
      decidedAt: now,
    });
  }

  await db.insert(auditLog).values({
    track: 'A',
    entityType: 'item',
    entityKey: input.partNumber,
    action: input.decision,
    actor: input.reviewer,
    reason: input.reason ?? null,
    followUpDate: input.followUpDate ?? null,
    ownerOrQuestion: input.ownerOrQuestion ?? null,
  });
}
