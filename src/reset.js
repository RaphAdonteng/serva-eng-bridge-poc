// Deletes the local SQLite database so the next `npm start` re-ingests from a clean slate.
// Useful for re-running the demo walkthrough from scratch.
const fs = require('node:fs');
const { DB_PATH } = require('./db');

if (fs.existsSync(DB_PATH)) {
  fs.rmSync(DB_PATH);
  console.log(`Removed ${DB_PATH}. Run "npm start" to re-ingest and start fresh.`);
} else {
  console.log('No existing database found — nothing to reset.');
}
