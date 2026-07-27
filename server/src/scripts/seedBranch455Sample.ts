// One-off runner for the branch-455 / item 7000048831 EBOM Builder sample — lets it be seeded onto
// an already-running dev DB without re-running the full daily-batch ingestion in seed.ts's main().
import { pool } from '../db/client.js';
import { seedBranch455Sample } from '../db/seedBranch455Sample.js';

seedBranch455Sample()
  .then(async () => {
    console.log('[seedBranch455Sample] Done.');
    await pool.end();
  })
  .catch((err) => {
    console.error('[seedBranch455Sample] Failed:', err);
    process.exit(1);
  });
