// Ingests one daily batch: archives raw rows forever (lineage/audit), validates against control
// counts (a mismatch is logged as a warning, matching the original POC's behavior — not a hard
// failure), and refreshes the materialized items_current/bom_lines_current "last known state" tables.
// Absence of a part from today's batch is never treated as a deletion (confirmed real-world fact —
// the daily feed is not guaranteed to be a full snapshot).
import { eq, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import type { Database } from '../db/client.js';
import { importBatches, rawItemBatchRows, rawBomBatchRows, itemsCurrent, bomLinesCurrent } from '../db/schema.js';
import type { DataLakeAdapter } from '../adapters/dataLake/DataLakeAdapter.js';

export interface IngestionReport {
  batchId: string;
  itemCount: number;
  bomCount: number;
  declaredItemCount: number | null;
  declaredBomCount: number | null;
  itemControlMismatch: boolean;
  bomControlMismatch: boolean;
}

function normalizedHash(description: string, uom: string): string {
  const normalized = `${description.trim().toUpperCase()}|${uom.trim().toUpperCase()}`;
  return crypto.createHash('sha1').update(normalized).digest('hex');
}

export async function runIngestion(db: Database, adapter: DataLakeAdapter, batchId: string): Promise<IngestionReport> {
  const [itemRows, bomRows, controlCounts] = await Promise.all([
    adapter.fetchItemBatch(batchId),
    adapter.fetchBomBatch(batchId),
    adapter.fetchControlCounts(batchId),
  ]);

  const sourceExtractId = itemRows[0]?.sourceExtractId ?? bomRows[0]?.sourceExtractId ?? 'UNKNOWN';
  const sourceDate = toIsoDate(itemRows[0]?.sourceDate ?? bomRows[0]?.sourceDate);
  const itemControlMismatch = controlCounts.itemCount !== null && controlCounts.itemCount !== itemRows.length;
  const bomControlMismatch = controlCounts.bomCount !== null && controlCounts.bomCount !== bomRows.length;

  await db
    .insert(importBatches)
    .values({
      batchId,
      sourceExtractId,
      sourceDate,
      declaredItemCount: controlCounts.itemCount,
      actualItemCount: itemRows.length,
      declaredBomCount: controlCounts.bomCount,
      actualBomCount: bomRows.length,
      itemControlMismatch,
      bomControlMismatch,
      status: 'COMPLETE',
    })
    .onConflictDoUpdate({
      target: importBatches.batchId,
      set: {
        actualItemCount: itemRows.length,
        actualBomCount: bomRows.length,
        itemControlMismatch,
        bomControlMismatch,
      },
    });

  if (itemRows.length > 0) {
    await db
      .insert(rawItemBatchRows)
      .values(
        itemRows.map((row) => ({
          batchId,
          sourceRowNumber: row.sourceRowNumber,
          partNumber: row.partNumber,
          itemField6Unknown: row.itemField6Unknown,
          description1: row.description1,
          description2: row.description2,
          description3: row.description3,
          uom: row.uom,
          itemField12Unknown: row.itemField12Unknown,
          rawLine: row.rawLine,
        })),
      )
      .onConflictDoNothing();
  }

  if (bomRows.length > 0) {
    await db
      .insert(rawBomBatchRows)
      .values(
        bomRows.map((row) => ({
          batchId,
          sourceRowNumber: row.sourceRowNumber,
          parentPartNumber: row.parentPartNumber,
          componentPartNumber: row.componentPartNumber,
          bomSequence: row.bomSequence,
          quantityPer: String(row.quantityPer),
          uom: row.uom,
          bomReferenceUnknown: row.bomReferenceUnknown,
          isZeroQty: row.quantityPer === 0,
          rawLine: row.rawLine,
        })),
      )
      .onConflictDoNothing();
  }

  await refreshCurrentState(db, batchId, itemRows, bomRows);

  return {
    batchId,
    itemCount: itemRows.length,
    bomCount: bomRows.length,
    declaredItemCount: controlCounts.itemCount,
    declaredBomCount: controlCounts.bomCount,
    itemControlMismatch,
    bomControlMismatch,
  };
}

async function refreshCurrentState(
  db: Database,
  batchId: string,
  itemRows: Awaited<ReturnType<DataLakeAdapter['fetchItemBatch']>>,
  bomRows: Awaited<ReturnType<DataLakeAdapter['fetchBomBatch']>>,
): Promise<void> {
  for (const row of itemRows) {
    const description = [row.description1, row.description2, row.description3].filter((s) => s).join(' ');
    const hash = normalizedHash(description, row.uom);

    await db
      .insert(itemsCurrent)
      .values({
        partNumber: row.partNumber,
        latestBatchId: batchId,
        description1: row.description1,
        description2: row.description2,
        description3: row.description3,
        uom: row.uom,
        itemField6Unknown: row.itemField6Unknown,
        itemField12Unknown: row.itemField12Unknown,
        normalizedKeyHash: hash,
        firstSeenBatchId: batchId,
        lastSeenBatchId: batchId,
      })
      .onConflictDoNothing(); // first insert for a genuinely new part number

    // Update path for a part number seen before (natural key isn't a DB-level unique constraint when
    // ambiguous, so this runs as an explicit UPDATE rather than relying on ON CONFLICT).
    await db
      .update(itemsCurrent)
      .set({
        latestBatchId: batchId,
        description1: row.description1,
        description2: row.description2,
        description3: row.description3,
        uom: row.uom,
        itemField6Unknown: row.itemField6Unknown,
        itemField12Unknown: row.itemField12Unknown,
        normalizedKeyHash: hash,
        lastSeenBatchId: batchId,
        updatedAt: new Date(),
      })
      .where(sql`${itemsCurrent.partNumber} = ${row.partNumber} AND ${itemsCurrent.latestBatchId} != ${batchId}`);
  }

  for (const row of bomRows) {
    await db
      .insert(bomLinesCurrent)
      .values({
        parentPartNumber: row.parentPartNumber,
        componentPartNumber: row.componentPartNumber,
        bomSequence: row.bomSequence,
        quantityPer: String(row.quantityPer),
        isZeroQty: row.quantityPer === 0,
        uom: row.uom,
        latestBatchId: batchId,
        firstSeenBatchId: batchId,
        lastSeenBatchId: batchId,
      })
      .onConflictDoUpdate({
        target: [bomLinesCurrent.parentPartNumber, bomLinesCurrent.bomSequence],
        set: {
          componentPartNumber: row.componentPartNumber,
          quantityPer: String(row.quantityPer),
          isZeroQty: row.quantityPer === 0,
          uom: row.uom,
          latestBatchId: batchId,
          lastSeenBatchId: batchId,
          updatedAt: new Date(),
        },
      });
  }
}

function toIsoDate(mmddyyyy: string | undefined): string {
  if (!mmddyyyy) return new Date().toISOString().slice(0, 10);
  const [mm, dd, yyyy] = mmddyyyy.split('/');
  return `${yyyy}-${mm}-${dd}`;
}

export { refreshCurrentState };
