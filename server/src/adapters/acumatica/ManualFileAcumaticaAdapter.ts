// Fallback mode from the Jul 14 meeting: if no direct Acumatica API is available, MBOM/item export is
// a manual Excel/CSV upload triggering a pre-agreed Acumatica import scenario, and — critically — the
// Bridge's own database becomes the source of truth for "what's in Acumatica" (no live sync needed in
// this mode). Reads delegate to the same tables MockAcumaticaAdapter uses; imports write a timestamped
// file artifact and return PENDING (a human reconciles the result out-of-band).
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MockAcumaticaAdapter } from './MockAcumaticaAdapter.js';
import type { Database } from '../../db/client.js';
import type {
  AcumaticaAdapter,
  AcumaticaItemRecord,
  AcumaticaMbomRecord,
  AcumaticaItemPayload,
  AcumaticaMbomPayload,
  AcumaticaImportResult,
  AcumaticaMode,
} from './AcumaticaAdapter.js';

function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export class ManualFileAcumaticaAdapter implements AcumaticaAdapter {
  private readonly reader: MockAcumaticaAdapter;

  constructor(
    private readonly db: Database,
    private readonly outputDir: string,
  ) {
    this.reader = new MockAcumaticaAdapter(db);
  }

  getMode(): AcumaticaMode {
    return 'MANUAL_FILE';
  }

  fetchCurrentItems(itemNumbers?: string[]): Promise<AcumaticaItemRecord[]> {
    return this.reader.fetchCurrentItems(itemNumbers);
  }

  fetchCurrentMboms(parentItemNumbers?: string[]): Promise<AcumaticaMbomRecord[]> {
    return this.reader.fetchCurrentMboms(parentItemNumbers);
  }

  async importItems(payloads: AcumaticaItemPayload[]): Promise<AcumaticaImportResult[]> {
    await mkdir(this.outputDir, { recursive: true });
    const header = ['item_number', 'description', 'item_type', 'revision', 'uom', 'item_class', 'posting_class', 'stock_non_stock', 'active_status'];
    const rows = [header.join(',')];
    for (const p of payloads) {
      rows.push(
        [p.itemNumber, p.description, p.itemType, p.revision, p.uom, p.itemClass, p.postingClass, p.stockNonStock, p.activeStatus]
          .map(csvEscape)
          .join(','),
      );
    }
    const fileName = `acumatica_item_import_${Date.now()}.csv`;
    await writeFile(path.join(this.outputDir, fileName), rows.join('\n') + '\n');
    return payloads.map((p) => ({ entityKey: p.itemNumber, status: 'PENDING', rawResponse: { file: fileName } }));
  }

  async importMboms(payloads: AcumaticaMbomPayload[]): Promise<AcumaticaImportResult[]> {
    await mkdir(this.outputDir, { recursive: true });
    const header = ['parent_item_number', 'branch', 'mbom_id', 'mbom_revision', 'component_item_number', 'quantity_per', 'uom'];
    const rows = [header.join(',')];
    for (const p of payloads) {
      rows.push(
        [p.parentItemNumber, p.branch, p.mbomId, p.mbomRevision, p.componentItemNumber, p.quantityPer, p.uom]
          .map(csvEscape)
          .join(','),
      );
    }
    const fileName = `acumatica_mbom_import_${Date.now()}.csv`;
    await writeFile(path.join(this.outputDir, fileName), rows.join('\n') + '\n');
    return payloads.map((p) => ({
      entityKey: `${p.parentItemNumber}/${p.componentItemNumber}`,
      status: 'PENDING',
      rawResponse: { file: fileName },
    }));
  }
}
