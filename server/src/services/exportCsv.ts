// Track A output (prompt-new.md §5.3): the "approved item import batch" the reviewer can view and
// download before it's sent — the API call and the file artifact represent the same batch, so what
// gets submitted is never a mystery. Only Approved + validated records are included; anything missing
// a hard-required field is reported as skipped rather than silently included with a bad default.
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { reviewQueue, itemsCurrent } from '../db/schema.js';
import { validateRecord, buildItemCandidate } from './validationEngine.js';

function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_HEADER = ['item_number', 'description', 'uom', 'item_class', 'posting_class', 'stock_non_stock', 'active_status'];

export interface ExportResult {
  csv: string;
  includedCount: number;
  skipped: { partNumber: string; missingFields: string[] }[];
}

export async function buildApprovedImportCsv(db: Database): Promise<ExportResult> {
  const approvedRows = await db.select().from(reviewQueue).where(eq(reviewQueue.status, 'approved'));
  const rows = [CSV_HEADER.join(',')];
  const skipped: ExportResult['skipped'] = [];
  let includedCount = 0;

  for (const approved of approvedRows) {
    const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.itemId, approved.itemId));
    if (!item) continue;

    const candidate = await buildItemCandidate(db, item.partNumber);
    if (!candidate) continue;

    const outcome = await validateRecord(db, 'ITEM', candidate);
    if (!outcome.canApprove) {
      const missingFields = outcome.results.filter((r) => r.requirementLevel === 'hard_required' && r.status !== 'pass').map((r) => r.targetField);
      skipped.push({ partNumber: item.partNumber, missingFields });
      continue;
    }

    rows.push(CSV_HEADER.map((h) => csvEscape(outcome.row[h])).join(','));
    includedCount += 1;
  }

  return { csv: rows.join('\n') + '\n', includedCount, skipped };
}
