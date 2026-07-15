const { openDb, initSchema, getMeta, setMeta } = require('./db');
const { runIngestion } = require('./ingest');
const { buildMockAcumatica } = require('./mockAcumatica');

// Idempotent: safe to call on every server start. Ingestion only runs once (staging tables are
// treated as a one-time snapshot load, matching the POC's single-batch-extract scope); the mock
// Acumatica dataset is rebuilt every start so it always reflects the current source in mockAcumatica.js.
function bootstrap() {
  const db = openDb();
  initSchema(db);

  let ingestionReport = null;
  if (getMeta(db, 'ingested_at') === null) {
    ingestionReport = runIngestion(db);
    setMeta(db, 'ingested_at', new Date().toISOString());
    if (ingestionReport.warnings.length > 0) {
      for (const w of ingestionReport.warnings) {
        console.warn(`[ingest] WARNING: ${w}`);
      }
    }
    console.log(`[ingest] Loaded ${ingestionReport.itemCount} items, ${ingestionReport.bomCount} BOM lines.`);
  }

  buildMockAcumatica(db);
  console.log('[mock-acumatica] Mock Acumatica dataset built (data/mock_acumatica/items.csv, mboms.csv).');

  return db;
}

module.exports = { bootstrap };
