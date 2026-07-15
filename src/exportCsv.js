// Track A output (prompt.md Section 5.4): generate the mock Acumatica item import CSV from
// Approved + validated records only. Records missing a required field are excluded and reported
// back, rather than silently defaulted.
const { deriveOutputRow } = require('./trackA');

const CSV_HEADER = ['item_number', 'description', 'item_type', 'revision', 'uom', 'item_class', 'posting_class', 'stock_non_stock', 'active_status'];

function csvEscape(value) {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Returns { csv, includedCount, skipped: [{ itemNumber, missingFields }] }
function buildApprovedImportCsv(db) {
  const approvedItemNumbers = db.prepare(`
    SELECT DISTINCT entity_key FROM audit_log a
    WHERE track = 'A' AND action = 'Approve'
      AND id = (SELECT MAX(id) FROM audit_log b WHERE b.track = 'A' AND b.entity_key = a.entity_key)
  `).all().map((r) => r.entity_key);

  const rows = [CSV_HEADER.join(',')];
  const skipped = [];
  let includedCount = 0;

  for (const itemNumber of approvedItemNumbers) {
    const derived = deriveOutputRow(db, itemNumber);
    if (!derived) continue;
    if (derived.missingFields.length > 0) {
      skipped.push({ itemNumber, missingFields: derived.missingFields });
      continue;
    }
    rows.push(CSV_HEADER.map((h) => csvEscape(derived.row[h])).join(','));
    includedCount += 1;
  }

  return { csv: rows.join('\n') + '\n', includedCount, skipped };
}

module.exports = { buildApprovedImportCsv };
