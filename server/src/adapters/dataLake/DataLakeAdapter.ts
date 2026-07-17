// Adapter interface for the 2BB daily extract feed (docs/mvp_source.md, prompt-new.md §3).
//
// Confirmed (Jul 14/16 meetings): the current daily 2BB extract is a *filtered* export missing key
// traceability columns; the team's target state is a direct 2BB-to-Bridge flow preserving all source
// columns. Track A/B services depend ONLY on this interface, never on a concrete implementation, so
// swapping the flat-file feed for an Athena/Glue-backed or API-backed feed later touches nothing but
// the adapter registered in bootstrap.

export interface RawItemRow {
  sourceExtractId: string;
  batchId: string;
  sourceRowNumber: number;
  sourceDate: string; // MM/DD/YYYY as supplied by the feed
  declaredItemCount: number;
  itemField6Unknown: string; // observed values: A, C — business meaning NOT confirmed
  partNumber: string;
  description1: string;
  description2: string;
  description3: string;
  uom: string;
  itemField12Unknown: string; // revision-shaped but ALSO NOT business-confirmed
  rawLine: string;
}

export interface RawBomRow {
  sourceExtractId: string;
  batchId: string;
  sourceRowNumber: number;
  sourceDate: string;
  declaredBomCount: number;
  parentPartNumber: string;
  componentPartNumber: string;
  bomSequence: string; // zero-padded string — treat as text, not numeric
  quantityPer: number;
  uom: string;
  bomReferenceUnknown: string;
  rawLine: string;
}

export interface BatchDescriptor {
  batchId: string;
  sourceDate: string; // ISO YYYY-MM-DD
}

export interface ControlCounts {
  itemCount: number | null;
  bomCount: number | null;
}

export interface DataLakeAdapter {
  listAvailableBatches(): Promise<BatchDescriptor[]>;
  fetchItemBatch(batchId: string): Promise<RawItemRow[]>;
  fetchBomBatch(batchId: string): Promise<RawBomRow[]>;
  fetchControlCounts(batchId: string): Promise<ControlCounts>;
}
