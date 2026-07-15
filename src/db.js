const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'bridge.db');

function openDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS staging_item (
  item_number TEXT PRIMARY KEY,
  description TEXT,
  status_code TEXT,
  uom TEXT,
  revision TEXT,
  source_system TEXT,
  batch_id TEXT,
  line_seq INTEGER,
  export_date TEXT,
  raw_line TEXT
);

CREATE TABLE IF NOT EXISTS staging_bom_line (
  parent_item TEXT NOT NULL,
  child_item TEXT NOT NULL,
  bom_line_no TEXT NOT NULL,
  qty_per REAL,
  uom TEXT,
  line_ref TEXT,
  source_system TEXT,
  batch_id TEXT,
  line_seq INTEGER,
  export_date TEXT,
  suspicious_qty INTEGER DEFAULT 0,
  raw_line TEXT,
  PRIMARY KEY (parent_item, bom_line_no)
);

CREATE TABLE IF NOT EXISTS acumatica_item (
  item_number TEXT PRIMARY KEY,
  description TEXT,
  revision TEXT,
  item_class TEXT,
  posting_class TEXT,
  uom TEXT,
  stock_type TEXT,
  active_status TEXT,
  branch TEXT
);

CREATE TABLE IF NOT EXISTS acumatica_mbom (
  parent_item TEXT NOT NULL,
  branch TEXT NOT NULL,
  mbom_id TEXT NOT NULL,
  mbom_revision TEXT,
  component_item TEXT NOT NULL,
  qty_per REAL,
  uom TEXT,
  line_ref TEXT,
  PRIMARY KEY (parent_item, branch, mbom_id, component_item)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  track TEXT NOT NULL,
  entity_key TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT,
  follow_up_date TEXT,
  owner_or_question TEXT,
  reviewer TEXT NOT NULL,
  decided_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
`;

function initSchema(db) {
  db.exec(SCHEMA);
}

function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setMeta(db, key, value) {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

module.exports = { openDb, initSchema, getMeta, setMeta, DB_PATH, DATA_DIR };
