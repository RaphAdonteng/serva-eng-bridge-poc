// Parses the 2BB flat-file extracts into SQLite staging tables.
// Column layouts are documented in docs/data_dictionary.md — inspect that file before changing
// the field indices below, since the BOM and Item extracts do NOT share the same layout.
const fs = require('node:fs');
const path = require('node:path');

const RAW_DIR = path.join(__dirname, '..', 'data', 'raw');

function readLines(fileName) {
  const filePath = path.join(RAW_DIR, fileName);
  const content = fs.readFileSync(filePath, 'utf8');
  return content.split(/\r?\n/).filter((line) => line.length > 0);
}

function ingestItems(db) {
  const lines = readLines('Item_20260706-1.txt');
  const insert = db.prepare(`
    INSERT INTO staging_item
      (item_number, description, status_code, uom, revision, source_system, batch_id, line_seq, export_date, raw_line)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(item_number) DO UPDATE SET
      description = excluded.description,
      status_code = excluded.status_code,
      uom = excluded.uom,
      revision = excluded.revision,
      source_system = excluded.source_system,
      batch_id = excluded.batch_id,
      line_seq = excluded.line_seq,
      export_date = excluded.export_date,
      raw_line = excluded.raw_line
  `);

  db.exec('BEGIN');
  try {
    for (const line of lines) {
      const f = line.split('|');
      const [sourceSystem, batchId, lineSeq, exportDate, , statusCode, itemNumber, desc1, desc2, desc3, uom, revision] = f;
      const description = [desc1, desc2, desc3].filter((s) => s && s.length > 0).join(' ');
      insert.run(itemNumber, description, statusCode, uom, revision, sourceSystem, batchId, Number(lineSeq), exportDate, line);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return lines.length;
}

function ingestBomLines(db) {
  const lines = readLines('BOM_20260706-1.txt');
  const insert = db.prepare(`
    INSERT INTO staging_bom_line
      (parent_item, child_item, bom_line_no, qty_per, uom, line_ref, source_system, batch_id, line_seq, export_date, suspicious_qty, raw_line)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(parent_item, bom_line_no) DO UPDATE SET
      child_item = excluded.child_item,
      qty_per = excluded.qty_per,
      uom = excluded.uom,
      line_ref = excluded.line_ref,
      source_system = excluded.source_system,
      batch_id = excluded.batch_id,
      line_seq = excluded.line_seq,
      export_date = excluded.export_date,
      suspicious_qty = excluded.suspicious_qty,
      raw_line = excluded.raw_line
  `);

  db.exec('BEGIN');
  try {
    for (const line of lines) {
      const f = line.split('|');
      const [sourceSystem, batchId, lineSeq, exportDate, , parentItem, childItem, bomLineNo, qtyPerRaw, uom, lineRef] = f;
      const qtyPer = Number(qtyPerRaw);
      const suspicious = qtyPer === 0 ? 1 : 0;
      insert.run(parentItem, childItem, bomLineNo, qtyPer, uom, lineRef, sourceSystem, batchId, Number(lineSeq), exportDate, suspicious, line);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return lines.length;
}

function readControlCount(fileName) {
  const filePath = path.join(RAW_DIR, fileName);
  const content = fs.readFileSync(filePath, 'utf8').trim();
  const n = Number(content);
  return Number.isFinite(n) ? n : null;
}

// Runs ingestion and returns a report of what happened, including any control-count mismatches.
// Mismatches are warnings, not hard failures — the brief only asks us to log a clear assumption.
function runIngestion(db) {
  const itemCount = ingestItems(db);
  const bomCount = ingestBomLines(db);

  const expectedItemCount = readControlCount('Control_20260706-1_Item.txt');
  const expectedBomCount = readControlCount('Control_20260706-1_BOM.txt');

  const warnings = [];
  if (expectedItemCount !== null && expectedItemCount !== itemCount) {
    warnings.push(`Item control count (${expectedItemCount}) does not match parsed row count (${itemCount})`);
  }
  if (expectedBomCount !== null && expectedBomCount !== bomCount) {
    warnings.push(`BOM control count (${expectedBomCount}) does not match parsed row count (${bomCount})`);
  }

  return { itemCount, bomCount, expectedItemCount, expectedBomCount, warnings };
}

module.exports = { runIngestion };
