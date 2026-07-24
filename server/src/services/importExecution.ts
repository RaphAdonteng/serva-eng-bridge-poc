// Import execution (prompt-new.md §5.3/§6.3): a distinct, explicitly-triggered action — never
// automatic on Approve — restricted to the ERP/import-execution permission. Imports Approved +
// validated Track A items first, then sequences Track B MBOM imports (components/sub-assemblies
// before parents) via services/importSequencing.ts, quarantining any cycle-affected roots into
// bom_cycle_detections rather than either looping forever or silently dropping them.
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { reviewQueue, itemsCurrent, importRecords, bomCycleDetections } from '../db/schema.js';
import { validateRecord, buildItemCandidate } from './validationEngine.js';
import * as trackB from './trackB.js';
import { computeImportOrder, type BomEdge } from './importSequencing.js';
import type { AcumaticaAdapter, AcumaticaItemPayload, AcumaticaMbomPayload, AcumaticaImportResult } from '../adapters/acumatica/AcumaticaAdapter.js';

export interface ImportExecutionResult {
  importBatchRef: string;
  itemResults: AcumaticaImportResult[];
  mbomResults: AcumaticaImportResult[];
  cyclesDetected: number;
}

export async function executeImport(db: Database, acumatica: AcumaticaAdapter, submittedBy: string): Promise<ImportExecutionResult> {
  const importBatchRef = `IMPORT-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;

  // --- Items: Approved + validated Track A records only ---
  const approvedRows = await db.select().from(reviewQueue).where(eq(reviewQueue.status, 'approved'));
  const itemPayloads: AcumaticaItemPayload[] = [];
  for (const approved of approvedRows) {
    const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.itemId, approved.itemId));
    if (!item) continue;
    const candidate = await buildItemCandidate(db, item.partNumber);
    if (!candidate) continue;
    const outcome = await validateRecord(db, 'ITEM', candidate);
    if (!outcome.canApprove) continue;

    itemPayloads.push({
      itemNumber: item.partNumber,
      description: String(outcome.row.description ?? ''),
      itemType: String(outcome.row.item_class ?? 'PURCHASED'),
      revision: item.itemField12Unknown,
      uom: String(outcome.row.uom ?? item.uom ?? 'EA'),
      itemClass: String(outcome.row.item_class ?? 'PURCHASED'),
      postingClass: String(outcome.row.posting_class ?? 'RAW MATERIALS'),
      stockNonStock: String(outcome.row.stock_non_stock ?? 'Stock'),
      activeStatus: String(outcome.row.active_status ?? 'Active'),
    });
  }

  const itemResults = itemPayloads.length ? await acumatica.importItems(itemPayloads) : [];
  for (const result of itemResults) {
    await db.insert(importRecords).values({
      importBatchRef,
      entityType: 'ITEM',
      entityKey: result.entityKey,
      payload: itemPayloads.find((p) => p.itemNumber === result.entityKey) ?? {},
      status: result.status,
      rawResponse: result.rawResponse,
      submittedBy,
    });
  }

  // --- MBOMs: Track B parents flagged MBOM Missing / EBOM Revision Ahead, sequenced components-first ---
  const parents = await trackB.listEbomParents(db);
  const classifications = (await Promise.all(parents.map((p) => trackB.classifyParent(db, p)))).filter(
    (c): c is trackB.TrackBClassification => Boolean(c),
  );
  // Hard gate: only parents a Manufacturer has explicitly marked "Ready for Export" are included,
  // never just anything eligible-by-status — matches the MVP doc's "reviewer-controlled, never
  // automatic" principle (docs).
  const eligible = classifications.filter((c) => c.status === 'MBOM Missing' || c.status === 'EBOM Revision Ahead');
  const readiness = await Promise.all(eligible.map((c) => trackB.getExportReadiness(db, c.parentPartNumber, c.branch)));
  const importable = eligible.filter((_, i) => readiness[i] === 'ready');

  const edges: BomEdge[] = importable.flatMap((c) => c.ebomLines.map((l) => ({ parent: c.parentPartNumber, component: l.componentPartNumber })));
  const { order, cycles, quarantined } = computeImportOrder(edges);

  for (const cycle of cycles) {
    await db.insert(bomCycleDetections).values({
      batchId: importable[0]?.ebomLines[0]?.latestBatchId ?? 'UNKNOWN',
      rootPartNumber: cycle.root,
      cyclePath: cycle.path,
      resolved: false,
    });
  }

  const importableByParent = new Map(importable.map((c) => [c.parentPartNumber, c]));
  const mbomResults: AcumaticaImportResult[] = [];

  for (const node of order) {
    const classification = importableByParent.get(node);
    if (!classification || quarantined.has(node)) continue;

    const draft = trackB.buildDraftMbom(classification);
    const payloads: AcumaticaMbomPayload[] = draft.lines.map((l) => ({
      parentItemNumber: draft.parentPartNumber,
      branch: draft.branch,
      mbomId: `MBOM-${draft.parentPartNumber}`,
      mbomRevision: draft.ebomRevision,
      componentItemNumber: l.componentPartNumber,
      quantityPer: l.qtyPer,
      uom: l.uom ?? 'EA',
    }));
    const results = await acumatica.importMboms(payloads);
    mbomResults.push(...results);
    for (const result of results) {
      await db.insert(importRecords).values({
        importBatchRef,
        entityType: 'MBOM',
        entityKey: result.entityKey,
        payload: payloads.find((p) => `${p.parentItemNumber}/${p.componentItemNumber}` === result.entityKey) ?? {},
        status: result.status,
        rawResponse: result.rawResponse,
        submittedBy,
      });
    }
  }

  return { importBatchRef, itemResults, mbomResults, cyclesDetected: cycles.length };
}
