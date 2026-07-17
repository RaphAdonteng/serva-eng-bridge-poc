// Replays all 8 real daily batches (2026-07-05 through 2026-07-12) in date order through the
// ingestion + delta-detection pipeline, printing a per-day summary. This is the concrete proof that
// multi-day delta detection works against real data — see docs/replay_week_output.md for one
// captured run's output.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, pool } from '../db/client.js';
import { FlatFileAdapter } from '../adapters/dataLake/FlatFileAdapter.js';
import { MockBronzeAdapter } from '../adapters/bronze/MockBronzeAdapter.js';
import { runIngestion } from '../services/ingestion.js';
import { computeItemDelta, computeBomDelta } from '../services/deltaDetection.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', '..', '..', 'data', 'raw', 'week');

async function main() {
  const adapter = new FlatFileAdapter(DATA_DIR);
  const batches = await adapter.listAvailableBatches();
  console.log(`Found ${batches.length} batches:`, batches.map((b) => b.batchId).join(', '));

  console.log('\nBuilding mock Bronze baseline from the full week (deterministic per part number)...');
  const bronze = await MockBronzeAdapter.buildFromDataLake(adapter);

  for (const { batchId } of batches) {
    console.log(`\n=== Batch ${batchId} ===`);
    const report = await runIngestion(db, adapter, batchId);
    console.log(
      `  Ingested: ${report.itemCount} items (declared ${report.declaredItemCount}${report.itemControlMismatch ? ' MISMATCH' : ''}), ` +
        `${report.bomCount} BOM lines (declared ${report.declaredBomCount}${report.bomControlMismatch ? ' MISMATCH' : ''})`,
    );

    const itemDelta = await computeItemDelta(db, batchId, bronze);
    console.log('  Item delta:', itemDelta.map((s) => `${s.status}=${s.count}`).join(', '));

    const bomDelta = await computeBomDelta(db, batchId);
    console.log('  BOM delta: ', bomDelta.map((s) => `${s.status}=${s.count}`).join(', '));
  }

  console.log('\nDone.');
  await pool.end();
}

main().catch((err) => {
  console.error('[replay:week] Failed:', err);
  process.exit(1);
});
