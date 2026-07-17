// Reads the daily 2BB pipe-delimited extract files from disk (data/raw/week/), matching the real
// package layout documented in docs/2bizbox_daily_import_sample_files_readme.md: one
// Item_YYYYMMDD-N.txt / BOM_YYYYMMDD-N.txt / IControl_YYYYMMDD-N.txt / BControl_YYYYMMDD-N.txt
// quartet per batch. Batches are discovered by globbing the directory, not hardcoded filenames —
// this is what lets npm run replay:week process the full 8-day sample.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DataLakeAdapter, RawItemRow, RawBomRow, BatchDescriptor, ControlCounts } from './DataLakeAdapter.js';

export class FlatFileAdapter implements DataLakeAdapter {
  constructor(private readonly dir: string) {}

  async listAvailableBatches(): Promise<BatchDescriptor[]> {
    const files = await readdir(this.dir);
    const batchIds = new Set<string>();
    for (const file of files) {
      const match = file.match(/^Item_(\d{8}-\d+)\.txt$/);
      if (match) batchIds.add(match[1]);
    }
    return [...batchIds].sort().map((batchId) => ({
      batchId,
      sourceDate: batchIdToIsoDate(batchId),
    }));
  }

  async fetchItemBatch(batchId: string): Promise<RawItemRow[]> {
    const lines = await this.readLines(`Item_${batchId}.txt`);
    return lines.map((line) => parseItemLine(line));
  }

  async fetchBomBatch(batchId: string): Promise<RawBomRow[]> {
    const lines = await this.readLines(`BOM_${batchId}.txt`);
    return lines.map((line) => parseBomLine(line));
  }

  async fetchControlCounts(batchId: string): Promise<ControlCounts> {
    const itemCount = await this.readControlCount(`IControl_${batchId}.txt`);
    const bomCount = await this.readControlCount(`BControl_${batchId}.txt`);
    return { itemCount, bomCount };
  }

  private async readLines(fileName: string): Promise<string[]> {
    const content = await readFile(path.join(this.dir, fileName), 'utf8');
    return content.split(/\r?\n/).filter((line) => line.length > 0);
  }

  private async readControlCount(fileName: string): Promise<number | null> {
    try {
      const content = (await readFile(path.join(this.dir, fileName), 'utf8')).trim();
      const n = Number(content);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  }
}

function batchIdToIsoDate(batchId: string): string {
  const datePart = batchId.split('-')[0]; // YYYYMMDD
  return `${datePart.slice(0, 4)}-${datePart.slice(4, 6)}-${datePart.slice(6, 8)}`;
}

// Item file: 12 pipe-delimited fields, no header (docs/2bizbox_daily_import_sample_files_readme.md).
function parseItemLine(line: string): RawItemRow {
  const f = line.split('|');
  return {
    sourceExtractId: f[0],
    batchId: f[1],
    sourceRowNumber: Number(f[2]),
    sourceDate: f[3],
    declaredItemCount: Number(f[4]),
    itemField6Unknown: f[5],
    partNumber: f[6],
    description1: f[7] ?? '',
    description2: f[8] ?? '',
    description3: f[9] ?? '',
    uom: f[10] ?? '',
    itemField12Unknown: f[11] ?? '',
    rawLine: line,
  };
}

// BOM file: 11 pipe-delimited fields, no header.
function parseBomLine(line: string): RawBomRow {
  const f = line.split('|');
  return {
    sourceExtractId: f[0],
    batchId: f[1],
    sourceRowNumber: Number(f[2]),
    sourceDate: f[3],
    declaredBomCount: Number(f[4]),
    parentPartNumber: f[5],
    componentPartNumber: f[6],
    bomSequence: f[7],
    quantityPer: Number(f[8]),
    uom: f[9] ?? '',
    bomReferenceUnknown: f[10] ?? '',
    rawLine: line,
  };
}
