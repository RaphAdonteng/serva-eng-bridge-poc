import { Router } from 'express';
import type { Database } from '../db/client.js';
import * as trackB from '../services/trackB.js';
import { requireRole } from '../middleware/auth.js';

function sendError(res: import('express').Response, status: number, err: unknown) {
  res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
}

export function buildTrackBRouter(db: Database): Router {
  const router = Router();

  // Read access: Manufacturer (own queue), Engineer (read-only, per prompt-new.md §8), Admin.
  router.get('/queue', requireRole('manufacturer', 'engineer', 'admin'), async (req, res) => {
    const branch = (req.query.branch as string) || trackB.DEFAULT_BRANCH;
    const viewerRole = req.user!.roles.includes('manufacturer') && !req.user!.roles.includes('admin') ? 'manufacturer' : req.user!.roles[0];
    res.json(await trackB.getComparisonQueue(db, { branch, viewerRole }));
  });

  router.get('/parent/:parentPartNumber', requireRole('manufacturer', 'engineer', 'admin'), async (req, res) => {
    const branch = (req.query.branch as string) || trackB.DEFAULT_BRANCH;
    const classification = await trackB.classifyParent(db, req.params.parentPartNumber, branch);
    if (!classification) return sendError(res, 404, `"${req.params.parentPartNumber}" has no 2BB EBOM lines.`);
    const lineDiff = trackB.buildLineDiff(classification);
    const draftMbom = ['MBOM Missing', 'EBOM Revision Ahead'].includes(classification.status) ? trackB.buildDraftMbom(classification) : null;
    const exportReadiness = await trackB.getExportReadiness(db, req.params.parentPartNumber, branch);
    res.json({ ...classification, lineDiff, draftMbom, exportReadiness });
  });

  router.get('/revisions/:parentPartNumber', requireRole('manufacturer', 'engineer', 'admin'), async (req, res) => {
    res.json(await trackB.getBomRevisionHistory(db, req.params.parentPartNumber));
  });

  router.get('/manufacturing-steps/:parentPartNumber', requireRole('manufacturer', 'engineer', 'admin'), async (req, res) => {
    const branch = (req.query.branch as string) || trackB.DEFAULT_BRANCH;
    res.json(await trackB.listManufacturingSteps(db, req.params.parentPartNumber, branch));
  });

  // Manufacturing-process authoring is Manufacturer's own domain — Engineer is explicitly blocked
  // (should not be able to edit an MBOM), even though Engineer can read Track B and its steps.
  router.post('/manufacturing-steps/:parentPartNumber', requireRole('manufacturer', 'admin'), async (req, res) => {
    try {
      const { branch, operationSequence, workCenter, description, setupRunMinutes } = req.body as {
        branch?: string;
        operationSequence: string;
        workCenter: string;
        description?: string;
        setupRunMinutes?: number;
      };
      const row = await trackB.addManufacturingStep(db, req.params.parentPartNumber, branch, { operationSequence, workCenter, description, setupRunMinutes }, req.user!.displayName);
      res.json(row);
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.delete('/manufacturing-steps/:id', requireRole('manufacturer', 'admin'), async (req, res) => {
    try {
      await trackB.removeManufacturingStep(db, Number(req.params.id), req.user!.displayName);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  // MBOM/work-order write actions (Manually Deferred, Resume Review) — Manufacturer's own domain;
  // Engineer is explicitly blocked here even though Engineer can read Track B (prompt-new.md §8).
  router.post('/decisions', requireRole('manufacturer', 'admin'), async (req, res) => {
    try {
      await trackB.recordTrackBDecision(db, { ...req.body, reviewer: req.user!.displayName });
      const classification = await trackB.classifyParent(db, req.body.parentPartNumber, req.body.branch || trackB.DEFAULT_BRANCH);
      res.json({ ok: true, status: classification?.status });
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  return router;
}
