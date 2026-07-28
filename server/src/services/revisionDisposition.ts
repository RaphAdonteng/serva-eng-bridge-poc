// Revision-impact disposition (item-bridge Jul 27 Serva call): what to actually do about a detected
// revision change — distinct from trackA.ts's Decision (that's "is this item record ready to
// proceed"; this is "what happens to inventory/manufacturing because the revision changed"). Kept as
// its own service/table rather than folded into review_queue's Decision, since a part can go through
// this more than once across its life and each one carries its own type-specific fields.
import { desc, eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { revisionDispositions, auditLog, type roleNameEnum } from '../db/schema.js';
import { notifyRole } from './notifications.js';

export const REVISION_DISPOSITIONS = ['no_impact', 'use_up_stock', 'scrap', 'send_for_rework'] as const;
export type RevisionDisposition = (typeof REVISION_DISPOSITIONS)[number];

const REVISION_DISPOSITION_LABELS: Record<RevisionDisposition, string> = {
  no_impact: 'No Impact',
  use_up_stock: 'Use Up Stock',
  scrap: 'Scrap',
  send_for_rework: 'Send for Rework',
};

export const REWORK_REFERENCE_TYPES = ['work_order', 'outside_process_po'] as const;
export type ReworkReferenceType = (typeof REWORK_REFERENCE_TYPES)[number];

type RoleName = (typeof roleNameEnum.enumValues)[number];

export interface RecordRevisionDispositionInput {
  partNumber: string;
  disposition: RevisionDisposition;
  reason?: string;
  ncrLocation?: string;
  reworkReferenceType?: ReworkReferenceType;
  reworkReferenceNumber?: string;
  notifyRoles?: RoleName[];
  decidedBy: string;
}

// Same shape as trackA.ts's validateDecisionInput — "this disposition requires that field."
function validateRevisionDisposition(disposition: RevisionDisposition, input: { reason?: string; ncrLocation?: string; reworkReferenceType?: string; reworkReferenceNumber?: string }): string[] {
  const errors: string[] = [];
  if (disposition === 'scrap' && !input.reason) errors.push('Scrap requires an ECR reason.');
  if (disposition === 'scrap' && !input.ncrLocation) errors.push('Scrap requires an NCR location.');
  if (disposition === 'send_for_rework' && !input.reworkReferenceType) errors.push('Send for Rework requires a reference type (work order or outside-process PO).');
  if (disposition === 'send_for_rework' && !input.reworkReferenceNumber) errors.push('Send for Rework requires a reference number.');
  return errors;
}

export async function recordRevisionDisposition(db: Database, input: RecordRevisionDispositionInput) {
  if (!input.decidedBy) throw new Error('A reviewer identity is required to record a revision disposition.');
  const errors = validateRevisionDisposition(input.disposition, input);
  if (errors.length > 0) throw new Error(errors.join(' '));

  const notifyRoles = input.notifyRoles ?? [];

  const [row] = await db
    .insert(revisionDispositions)
    .values({
      partNumber: input.partNumber,
      disposition: input.disposition,
      reason: input.reason ?? null,
      ncrLocation: input.ncrLocation ?? null,
      reworkReferenceType: input.reworkReferenceType ?? null,
      reworkReferenceNumber: input.reworkReferenceNumber ?? null,
      notifyRoles,
      decidedBy: input.decidedBy,
    })
    .returning();

  const label = REVISION_DISPOSITION_LABELS[input.disposition];
  await db.insert(auditLog).values({
    track: 'A',
    entityType: 'item',
    entityKey: input.partNumber,
    action: label,
    actor: input.decidedBy,
    reason: input.reason ?? null,
    afterState: { disposition: input.disposition, ncrLocation: input.ncrLocation ?? null, reworkReferenceType: input.reworkReferenceType ?? null, reworkReferenceNumber: input.reworkReferenceNumber ?? null },
  });

  const message = `${input.partNumber}: revision disposition "${label}" recorded by ${input.decidedBy}.`;
  for (const role of notifyRoles) {
    await notifyRole(db, role, { type: 'REVISION_DISPOSITION', entityType: 'item', entityKey: input.partNumber, message });
  }

  return row;
}

export async function getRevisionDispositionHistory(db: Database, partNumber: string) {
  return db.select().from(revisionDispositions).where(eq(revisionDispositions.partNumber, partNumber)).orderBy(desc(revisionDispositions.decidedAt));
}
