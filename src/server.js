const path = require('node:path');
const express = require('express');
const { bootstrap } = require('./bootstrap');
const trackA = require('./trackA');
const trackB = require('./trackB');
const audit = require('./audit');
const { buildApprovedImportCsv } = require('./exportCsv');
const { DEFAULT_BRANCH } = require('./mockAcumatica');

const PORT = process.env.PORT || 3000;
const db = bootstrap();

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

function sendError(res, status, err) {
  res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
}

// --- Track A ---

app.get('/api/track-a/candidates', (req, res) => {
  res.json(trackA.getCandidateQueue(db));
});

app.get('/api/track-a/excluded', (req, res) => {
  res.json(trackA.getExcludedQueue(db));
});

app.get('/api/track-a/lookup/:itemNumber', (req, res) => {
  const result = trackA.lookupItem(db, req.params.itemNumber);
  if (!result) return sendError(res, 404, `Item "${req.params.itemNumber}" was not found in the 2BB extract.`);
  res.json(result);
});

app.post('/api/track-a/decisions', (req, res) => {
  try {
    trackA.recordDecision(db, req.body);
    res.json({ ok: true, latestDecision: trackA.getLatestDecision(db, 'A', req.body.itemNumber) });
  } catch (err) {
    sendError(res, 400, err);
  }
});

app.get('/api/track-a/export', (req, res) => {
  const { csv, includedCount, skipped } = buildApprovedImportCsv(db);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('X-Included-Count', String(includedCount));
  res.setHeader('X-Skipped-Count', String(skipped.length));
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', 'attachment; filename="acumatica_item_import.csv"');
    return res.send(csv);
  }
  res.json({ csv, includedCount, skipped });
});

// --- Track B ---

app.get('/api/track-b/queue', (req, res) => {
  res.json(trackB.getComparisonQueue(db, req.query.branch || DEFAULT_BRANCH));
});

app.get('/api/track-b/parent/:parentItem', (req, res) => {
  const branch = req.query.branch || DEFAULT_BRANCH;
  const classification = trackB.classifyParent(db, req.params.parentItem, branch);
  if (!classification) return sendError(res, 404, `"${req.params.parentItem}" has no 2BB EBOM lines.`);
  const lineDiff = trackB.buildLineDiff(classification);
  const draftMbom = ['MBOM Missing', 'EBOM Revision Ahead'].includes(classification.status)
    ? trackB.buildDraftMbom(db, req.params.parentItem, branch)
    : null;
  res.json({ ...classification, lineDiff, draftMbom });
});

app.post('/api/track-b/decisions', (req, res) => {
  try {
    trackB.recordTrackBDecision(db, req.body);
    const classification = trackB.classifyParent(db, req.body.parentItem, req.body.branch || DEFAULT_BRANCH);
    res.json({ ok: true, status: classification?.status });
  } catch (err) {
    sendError(res, 400, err);
  }
});

// --- Audit log ---

app.get('/api/audit', (req, res) => {
  res.json(audit.getAuditLog(db));
});

app.get('/api/audit/export', (req, res) => {
  const csv = audit.buildAuditLogCsv(db);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="audit_log.csv"');
  res.send(csv);
});

app.listen(PORT, () => {
  console.log(`\nServa Engineering Bridge POC running at http://localhost:${PORT}\n`);
});
