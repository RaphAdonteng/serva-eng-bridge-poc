import { Router } from 'express';
import type { Database } from '../db/client.js';
import * as trackA from '../services/trackA.js';
import { buildApprovedImportCsv } from '../services/exportCsv.js';
import { upsertItemAttributes, deriveDefaults, VALUATION_METHODS } from '../services/itemAttributes.js';
import { recordRevisionDisposition, getRevisionDispositionHistory } from '../services/revisionDisposition.js';
import { requireRole } from '../middleware/auth.js';

function sendError(res: import('express').Response, status: number, err: unknown) {
  res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
}

export function buildTrackARouter(db: Database): Router {
  const router = Router();

  router.get('/candidates', requireRole('engineer', 'admin'), async (_req, res) => {
    res.json(await trackA.getCandidateQueue(db));
  });

  router.get('/excluded', requireRole('engineer', 'admin'), async (_req, res) => {
    res.json(await trackA.getExcludedQueue(db));
  });

  router.get('/lookup/:partNumber', requireRole('engineer', 'admin'), async (req, res) => {
    const result = await trackA.lookupItem(db, req.params.partNumber);
    if (!result) return sendError(res, 404, `Item "${req.params.partNumber}" was not found.`);
    res.json(result);
  });

  router.post('/decisions', requireRole('engineer', 'admin'), async (req, res) => {
    try {
      await trackA.recordDecision(db, { ...req.body, reviewer: req.user!.displayName });
      res.json({ ok: true, latestDecision: await trackA.getLatestReviewRow(db, req.body.partNumber) });
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.put('/items/:partNumber', requireRole('engineer', 'admin'), async (req, res) => {
    try {
      const { description, uom } = req.body as { description?: string; uom?: string };
      res.json(await trackA.updateItemOverride(db, req.params.partNumber, { description, uom }, req.user!.displayName));
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.post('/ready-for-manufacturing', requireRole('engineer', 'admin'), async (req, res) => {
    try {
      res.json(await trackA.markReadyForManufacturing(db, req.body.partNumber, req.user!.displayName));
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.get('/revisions/:partNumber', requireRole('engineer', 'admin'), async (req, res) => {
    res.json(await trackA.getItemRevisionHistory(db, req.params.partNumber));
  });

  router.post('/items/:partNumber/revision-disposition', requireRole('engineer', 'admin'), async (req, res) => {
    try {
      const row = await recordRevisionDisposition(db, { ...req.body, partNumber: req.params.partNumber, decidedBy: req.user!.displayName });
      res.json(row);
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.get('/items/:partNumber/revision-disposition', requireRole('engineer', 'admin'), async (req, res) => {
    res.json(await getRevisionDispositionHistory(db, req.params.partNumber));
  });

  router.put('/attributes/:partNumber', requireRole('engineer', 'admin'), async (req, res) => {
    try {
      const row = await upsertItemAttributes(db, req.params.partNumber, req.body, req.user!.displayName);
      res.json(row);
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.get('/attributes/derive-defaults', requireRole('engineer', 'admin'), (req, res) => {
    res.json(deriveDefaults(req.query.valuationMethod as string | undefined));
  });

  router.get('/attributes/valuation-methods', requireRole('engineer', 'admin'), (_req, res) => {
    res.json(VALUATION_METHODS);
  });

  router.get('/export', requireRole('engineer', 'admin'), async (req, res) => {
    const { csv, includedCount, skipped } = await buildApprovedImportCsv(db);
    res.setHeader('X-Included-Count', String(includedCount));
    res.setHeader('X-Skipped-Count', String(skipped.length));
    if (req.query.download === '1') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="acumatica_item_import.csv"');
      return res.send(csv);
    }
    res.json({ csv, includedCount, skipped });
  });

  return router;
}
