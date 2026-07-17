// This build's real, working Acumatica adapter — reads/writes the acumatica_items/acumatica_mboms
// tables directly (seeded with demo fixtures in db/seed.ts) rather than calling a real API. Import
// calls always succeed unless the target item/component is missing, mirroring the real constraint
// that a part must exist in Acumatica before an MBOM referencing it can be created (Jul 14 meeting).
import { eq, inArray } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { acumaticaItems, acumaticaMboms } from '../../db/schema.js';
import type {
  AcumaticaAdapter,
  AcumaticaItemRecord,
  AcumaticaMbomRecord,
  AcumaticaItemPayload,
  AcumaticaMbomPayload,
  AcumaticaImportResult,
  AcumaticaMode,
} from './AcumaticaAdapter.js';

export class MockAcumaticaAdapter implements AcumaticaAdapter {
  constructor(private readonly db: Database) {}

  getMode(): AcumaticaMode {
    return 'MOCK';
  }

  async fetchCurrentItems(itemNumbers?: string[]): Promise<AcumaticaItemRecord[]> {
    const rows = itemNumbers?.length
      ? await this.db.select().from(acumaticaItems).where(inArray(acumaticaItems.itemNumber, itemNumbers))
      : await this.db.select().from(acumaticaItems);
    return rows.map((r) => ({
      itemNumber: r.itemNumber,
      description: r.description,
      revision: r.revision,
      itemClass: r.itemClass,
      postingClass: r.postingClass,
      uom: r.uom,
      stockFlag: r.stockFlag,
      branch: r.branch,
      activeStatus: r.activeStatus,
      holdStatus: r.holdStatus,
    }));
  }

  async fetchCurrentMboms(parentItemNumbers?: string[]): Promise<AcumaticaMbomRecord[]> {
    const rows = parentItemNumbers?.length
      ? await this.db.select().from(acumaticaMboms).where(inArray(acumaticaMboms.parentItemNumber, parentItemNumbers))
      : await this.db.select().from(acumaticaMboms);
    return rows.map((r) => ({
      parentItemNumber: r.parentItemNumber,
      mbomId: r.mbomId,
      branch: r.branch,
      mbomRevision: r.mbomRevision,
      componentItemNumber: r.componentItemNumber,
      quantityPer: r.quantityPer ? Number(r.quantityPer) : null,
      uom: r.uom,
      lineRef: r.lineRef,
    }));
  }

  async importItems(payloads: AcumaticaItemPayload[]): Promise<AcumaticaImportResult[]> {
    const results: AcumaticaImportResult[] = [];
    for (const payload of payloads) {
      await this.db
        .insert(acumaticaItems)
        .values({
          itemNumber: payload.itemNumber,
          description: payload.description,
          revision: payload.revision,
          itemClass: payload.itemClass,
          postingClass: payload.postingClass,
          uom: payload.uom,
          stockFlag: payload.stockNonStock === 'Stock',
          branch: '1550',
          activeStatus: payload.activeStatus,
          holdStatus: false,
          lastSyncedAt: new Date(),
          sourceMode: 'MOCK',
        })
        .onConflictDoUpdate({
          target: acumaticaItems.itemNumber,
          set: {
            description: payload.description,
            revision: payload.revision,
            itemClass: payload.itemClass,
            postingClass: payload.postingClass,
            uom: payload.uom,
            stockFlag: payload.stockNonStock === 'Stock',
            activeStatus: payload.activeStatus,
            lastSyncedAt: new Date(),
          },
        });
      results.push({ entityKey: payload.itemNumber, status: 'SUCCESS', rawResponse: { itemNumber: payload.itemNumber } });
    }
    return results;
  }

  async importMboms(payloads: AcumaticaMbomPayload[]): Promise<AcumaticaImportResult[]> {
    const results: AcumaticaImportResult[] = [];
    for (const payload of payloads) {
      // Real constraint: a component must already exist in Acumatica before an MBOM line referencing
      // it can be created (Jul 14 meeting) — checked fresh, not cached.
      const [parent] = await this.db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, payload.parentItemNumber));
      const [component] = await this.db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, payload.componentItemNumber));
      if (!parent || !component) {
        results.push({
          entityKey: `${payload.parentItemNumber}/${payload.componentItemNumber}`,
          status: 'FAILED',
          rawResponse: { reason: 'component or parent item not yet present in Acumatica', missing: !parent ? payload.parentItemNumber : payload.componentItemNumber },
        });
        continue;
      }
      await this.db
        .insert(acumaticaMboms)
        .values({
          parentItemNumber: payload.parentItemNumber,
          mbomId: payload.mbomId,
          branch: payload.branch,
          mbomRevision: payload.mbomRevision,
          componentItemNumber: payload.componentItemNumber,
          quantityPer: String(payload.quantityPer),
          uom: payload.uom,
          lastSyncedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [acumaticaMboms.parentItemNumber, acumaticaMboms.branch, acumaticaMboms.mbomId, acumaticaMboms.componentItemNumber],
          set: { mbomRevision: payload.mbomRevision, quantityPer: String(payload.quantityPer), lastSyncedAt: new Date() },
        });
      results.push({ entityKey: `${payload.parentItemNumber}/${payload.componentItemNumber}`, status: 'SUCCESS', rawResponse: { parentItemNumber: payload.parentItemNumber } });
    }
    return results;
  }
}
