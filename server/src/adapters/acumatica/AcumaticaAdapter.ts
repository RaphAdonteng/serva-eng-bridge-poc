// Adapter interface for Acumatica (prompt-new.md §2/§3/§5.3). Three modes are meaningful per the
// Jul 14 meeting: direct-API (target state, no credentials exist yet — stub only), manual-file
// (Excel/CSV upload trigging a pre-agreed import scenario, Bridge's own DB is then the source of
// truth for "what's in Acumatica"), and mock (this build's actual working implementation, seeded
// with the same hand-verified six-status demo scenarios the original POC used).
export interface AcumaticaItemRecord {
  itemNumber: string;
  description: string | null;
  revision: string | null;
  itemClass: string | null;
  postingClass: string | null;
  uom: string | null;
  stockFlag: boolean | null;
  branch: string | null;
  activeStatus: string | null;
  holdStatus: boolean | null;
}

export interface AcumaticaMbomRecord {
  parentItemNumber: string;
  mbomId: string;
  branch: string;
  mbomRevision: string | null;
  componentItemNumber: string;
  quantityPer: number | null;
  uom: string | null;
  lineRef: string | null;
}

export interface AcumaticaItemPayload {
  itemNumber: string;
  description: string;
  itemType: string;
  revision: string | null;
  uom: string;
  itemClass: string;
  postingClass: string;
  stockNonStock: string;
  activeStatus: string;
}

export interface AcumaticaMbomPayload {
  parentItemNumber: string;
  branch: string;
  mbomId: string;
  mbomRevision: string | null;
  componentItemNumber: string;
  quantityPer: number;
  uom: string;
}

export interface AcumaticaImportResult {
  entityKey: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  rawResponse: unknown;
}

export type AcumaticaMode = 'MOCK' | 'API' | 'MANUAL_FILE';

export interface AcumaticaAdapter {
  getMode(): AcumaticaMode;
  fetchCurrentItems(itemNumbers?: string[]): Promise<AcumaticaItemRecord[]>;
  fetchCurrentMboms(parentItemNumbers?: string[]): Promise<AcumaticaMbomRecord[]>;
  importItems(payloads: AcumaticaItemPayload[]): Promise<AcumaticaImportResult[]>;
  importMboms(payloads: AcumaticaMbomPayload[]): Promise<AcumaticaImportResult[]>;
}
