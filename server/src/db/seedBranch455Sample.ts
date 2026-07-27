// Real root 7000048831 (branch 455 / Tulsa) — EBOM Builder sample #2, transcribed from
// 455_70000488331.csv (the original multi-level EBOM export) and Branch455_MBOM_7000048831.xlsx
// (the corresponding Acumatica branch-455 M-BOM export, including real work-center + operation-
// number routing). 19 of this item's 29 sub-assembly parents are also used by the WO75742 multi-
// level demo (7000046734, branch 1550) — real Serva sub-assemblies get reused across products. Where
// the two source files disagree on that shared sub-assembly's own children (different EBOM
// snapshots), this keeps whichever breakdown was seeded first (WO75742's) rather than introducing a
// second, conflicting version of the same parent's children; the M-BOM/routing rows below are
// restricted to the (parent, component) pairs that are actually reachable in that merged tree, so
// nothing here references a component that isn't really one of that parent's children.
//
// Kept in its own module (rather than inline in seed.ts) so it can also be run standalone against an
// already-running dev DB, without importing seed.ts's top-level `main().catch(...)` side effect.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { eq, and } from 'drizzle-orm';
import { db } from './client.js';
import { acumaticaItems, acumaticaMboms, itemsCurrent, bomLinesCurrent, importBatches, workCenters, mbomSubSequences, mbomComponentAssignments } from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const BRANCH_455_SAMPLE_ROOT = '7000048831';
const BRANCH_455_SAMPLE_NEW_PARENTS = [
  '7000048831',
  '7000048836',
  '7000048837',
  '7000048840',
  '7000048844',
  '7000048857',
  '7000048858',
  '7000048860',
  '7000048935',
  '7000049959',
];

export async function seedBranch455Sample() {
  console.log('[seed] Real 7000048831 branch-455 EBOM + work-center-organized M-BOM (Tulsa sample)...');
  const branch = '455';
  const batchId = 'SAMPLE-7000048831-BR455';
  await db
    .insert(importBatches)
    .values({ batchId, sourceExtractId: 'SAMPLE_7000048831_BR455', sourceDate: '2026-07-27', status: 'COMPLETE' })
    .onConflictDoNothing();

  const ebomPath = path.join(__dirname, 'data', 'branch455-7000048831-ebom.json');
  const { lines: ebomLines } = JSON.parse(readFileSync(ebomPath, 'utf8')) as {
    lines: { parentPartNumber: string; componentPartNumber: string; quantityPer: number; uom: string | null }[];
  };

  const newComponents = [...new Set(ebomLines.map((l) => l.componentPartNumber))];
  for (const partNumber of newComponents) {
    await db
      .insert(itemsCurrent)
      .values({ partNumber, latestBatchId: batchId, uom: 'EA', normalizedKeyHash: `br455-${partNumber}`, firstSeenBatchId: batchId, lastSeenBatchId: batchId })
      .onConflictDoNothing();

    await db
      .insert(acumaticaItems)
      .values({
        itemNumber: partNumber,
        revision: 'A',
        itemClass: 'PURCHASED',
        postingClass: 'RAW MATERIALS',
        uom: 'EA',
        stockFlag: true,
        branch,
        activeStatus: 'Active',
        holdStatus: false,
        sourceMode: 'MOCK',
      })
      .onConflictDoNothing();
  }

  // The root is a genuinely new parent (not a reused sub-assembly), so it doesn't get an
  // items_current/acumatica_items row from the component loop above the way its children do.
  await db
    .insert(itemsCurrent)
    .values({ partNumber: BRANCH_455_SAMPLE_ROOT, latestBatchId: batchId, uom: 'EA', normalizedKeyHash: 'br455-root', firstSeenBatchId: batchId, lastSeenBatchId: batchId })
    .onConflictDoNothing();
  await db
    .insert(acumaticaItems)
    .values({
      itemNumber: BRANCH_455_SAMPLE_ROOT,
      revision: 'A',
      itemClass: 'ASSEMBLY',
      postingClass: 'WIP',
      uom: 'EA',
      stockFlag: true,
      branch,
      activeStatus: 'Active',
      holdStatus: false,
      sourceMode: 'MOCK',
    })
    .onConflictDoNothing();

  for (const line of ebomLines) {
    await db
      .insert(bomLinesCurrent)
      .values({
        parentPartNumber: line.parentPartNumber,
        componentPartNumber: line.componentPartNumber,
        bomSequence: `BR455-${line.parentPartNumber}-${line.componentPartNumber}`,
        quantityPer: String(line.quantityPer),
        uom: line.uom,
        latestBatchId: batchId,
        firstSeenBatchId: batchId,
        lastSeenBatchId: batchId,
      })
      .onConflictDoNothing();
  }

  // Every parent this M-BOM covers needs EBOM revision 'A' to match the M-BOM revision below —
  // same reasoning as the WO75742 multi-level seed's equivalent step. The 19 shared parents already
  // got this from that seed; only the 10 genuinely-new ones (including the root) need it here.
  for (const parentPartNumber of BRANCH_455_SAMPLE_NEW_PARENTS) {
    await db.update(itemsCurrent).set({ itemField12Unknown: 'A' }).where(eq(itemsCurrent.partNumber, parentPartNumber));
  }

  // Branch-455 M-BOM lines + real routing (work center + operation number) from the Acumatica export.
  const mbomPath = path.join(__dirname, 'data', 'branch455-7000048831-mbom.json');
  const { lines: mbomLines } = JSON.parse(readFileSync(mbomPath, 'utf8')) as {
    lines: { parentPartNumber: string; componentPartNumber: string; quantityPer: number; uom: string | null; workCenterCode: string; sequenceNumber: number }[];
  };

  const workCenterRows = await db.select().from(workCenters).where(eq(workCenters.branch, branch));
  const workCenterIdByCode = new Map(workCenterRows.map((wc) => [wc.code, wc.id]));
  const subSequenceIdByKey = new Map<string, number>();

  for (const line of mbomLines) {
    await db
      .insert(acumaticaMboms)
      .values({
        parentItemNumber: line.parentPartNumber,
        mbomId: `M455-${line.parentPartNumber}`,
        branch,
        mbomRevision: 'A',
        componentItemNumber: line.componentPartNumber,
        quantityPer: String(line.quantityPer),
        uom: line.uom,
      })
      .onConflictDoNothing();

    const workCenterId = workCenterIdByCode.get(line.workCenterCode);
    if (!workCenterId) continue;

    const subSeqKey = `${workCenterId}:${line.sequenceNumber}`;
    let subSequenceId = subSequenceIdByKey.get(subSeqKey);
    if (!subSequenceId) {
      const [existingSubSeq] = await db
        .select()
        .from(mbomSubSequences)
        .where(and(eq(mbomSubSequences.workCenterId, workCenterId), eq(mbomSubSequences.sequenceNumber, line.sequenceNumber)));
      if (existingSubSeq) {
        subSequenceId = existingSubSeq.id;
      } else {
        const [inserted] = await db.insert(mbomSubSequences).values({ workCenterId, sequenceNumber: line.sequenceNumber }).returning();
        subSequenceId = inserted.id;
      }
      subSequenceIdByKey.set(subSeqKey, subSequenceId);
    }

    await db
      .insert(mbomComponentAssignments)
      .values({ parentPartNumber: line.parentPartNumber, branch, componentPartNumber: line.componentPartNumber, workCenterId, subSequenceId, updatedBy: 'seed-script' })
      .onConflictDoNothing();
  }
}
