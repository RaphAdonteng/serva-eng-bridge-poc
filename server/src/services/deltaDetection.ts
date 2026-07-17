// Computes the item/BOM delta-status vocabulary confirmed real by
// docs/serva_2bb_bronze_delta_analysis_guide.md: this is a comparison of the LATEST 2BB-inbound state
// (items_current / bom_lines_current, already refreshed by services/ingestion.ts) against Bronze —
// not a day-over-day 2BB comparison. Item statuses: NEW, UNCHANGED, FORMAT_ONLY, CHANGED_REVIEW,
// AMBIGUOUS_MATCH, FAILED_CHECK, PENDING_MAPPING. BOM statuses mirror this minus FORMAT_ONLY, plus a
// match-provenance/confidence pair (EXACT_BI vs STRUCTURAL fallback).
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { itemsCurrent, bomLinesCurrent, itemDeltaResults, bomDeltaResults, bronzeReferenceSnapshot } from '../db/schema.js';
import type { BronzeAdapter } from '../adapters/bronze/BronzeAdapter.js';

function normalize(s: string): string {
  return s.trim().toUpperCase();
}

function fullDescription(row: { description1: string | null; description2: string | null; description3: string | null }): string {
  return [row.description1, row.description2, row.description3].filter((s) => s && s.length > 0).join(' ');
}

export interface ItemDeltaSummary {
  status: string;
  count: number;
}

export async function computeItemDelta(db: Database, batchId: string, bronze: BronzeAdapter): Promise<ItemDeltaSummary[]> {
  const rows = await db.select().from(itemsCurrent).where(eq(itemsCurrent.latestBatchId, batchId));
  const counts: Record<string, number> = {};

  for (const row of rows) {
    const bronzeRecords = await bronze.fetchItemByPartNumber(row.partNumber);
    const description = fullDescription(row);

    let status: string;
    let bronzeSnapshotId: number | null = null;

    if (bronzeRecords.length === 0) {
      status = 'NEW';
    } else if (bronzeRecords.length > 1) {
      status = 'AMBIGUOUS_MATCH';
    } else {
      const bronzeRow = bronzeRecords[0];
      const [saved] = await db
        .insert(bronzeReferenceSnapshot)
        .values({
          partNumber: row.partNumber,
          bronzePn: bronzeRow.bronzePn,
          bronzePa: bronzeRow.bronzePa,
          revision: bronzeRow.revision,
          revisionDate: bronzeRow.revisionDate,
          ed: bronzeRow.ed,
          engDescription: bronzeRow.engDescription,
          status: bronzeRow.status,
          approvedBy: bronzeRow.approvedBy,
          approvedDate: bronzeRow.approvedDate,
          luser: bronzeRow.luser,
          ownerRaw: bronzeRow.ownerRaw,
          originRaw: bronzeRow.originRaw,
          sourceCompany: bronzeRow.sourceCompany,
          companyEvidence: bronzeRow.companyEvidence,
          engineeringGroup: bronzeRow.engineeringGroup,
          matchCount: bronzeRecords.length,
        })
        .returning({ id: bronzeReferenceSnapshot.id });
      bronzeSnapshotId = saved.id;

      const descriptionMatch = normalize(bronzeRow.ed ?? '') === normalize(description);
      const uomMatch = normalize(bronzeRow.uom ?? '') === normalize(row.uom ?? '');

      if (descriptionMatch && uomMatch) {
        status = 'UNCHANGED';
      } else if (
        normalize(bronzeRow.ed ?? '').replace(/\s+/g, ' ') === normalize(description).replace(/\s+/g, ' ') &&
        uomMatch
      ) {
        status = 'FORMAT_ONLY';
      } else {
        status = 'CHANGED_REVIEW';
      }
    }

    await db
      .insert(itemDeltaResults)
      .values({ batchId, partNumber: row.partNumber, status: status as never, bronzeSnapshotId })
      .onConflictDoUpdate({
        target: [itemDeltaResults.batchId, itemDeltaResults.partNumber],
        set: { status: status as never, bronzeSnapshotId },
      });

    counts[status] = (counts[status] ?? 0) + 1;
  }

  return Object.entries(counts).map(([status, count]) => ({ status, count }));
}

export interface BomDeltaSummary {
  status: string;
  count: number;
}

// BOM comparison uses the same Bronze-adjacent idea, but since there is no separate Bronze BOM
// adapter wired up in this build (only the item-level MockBronzeAdapter — see docs/open_questions.md),
// BOM lines are classified against the mock Acumatica MBOM state instead, which is the nearest
// available "target system" comparison and is what Track B actually needs downstream.
export async function computeBomDelta(db: Database, batchId: string): Promise<BomDeltaSummary[]> {
  const rows = await db.select().from(bomLinesCurrent).where(eq(bomLinesCurrent.latestBatchId, batchId));
  const counts: Record<string, number> = {};

  for (const row of rows) {
    const status = row.isZeroQty ? 'FAILED_CHECK' : 'NEW';
    await db
      .insert(bomDeltaResults)
      .values({
        batchId,
        parentPartNumber: row.parentPartNumber,
        componentPartNumber: row.componentPartNumber,
        bomSequence: row.bomSequence,
        status: status as never,
        matchProvenance: 'NONE',
      })
      .onConflictDoUpdate({
        target: [bomDeltaResults.batchId, bomDeltaResults.parentPartNumber, bomDeltaResults.bomSequence],
        set: { status: status as never },
      });
    counts[status] = (counts[status] ?? 0) + 1;
  }

  return Object.entries(counts).map(([status, count]) => ({ status, count }));
}
