import { Router } from 'express';
import type { Database } from '../db/client.js';
import * as ebomBuilder from '../services/ebomBuilder.js';
import { requireRole } from '../middleware/auth.js';

function sendError(res: import('express').Response, status: number, err: unknown) {
  res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
}

export function buildEbomBuilderRouter(db: Database): Router {
  const router = Router();
  const readRoles = requireRole('engineer', 'manufacturer', 'admin');
  // Manufacturer's own domain — matches the existing Track B write split (engineer stays read-only).
  const writeRoles = requireRole('manufacturer', 'admin');

  router.get('/branches', readRoles, (_req, res) => res.json(ebomBuilder.BRANCHES));

  router.get('/roots', readRoles, async (_req, res) => {
    res.json(await ebomBuilder.listEbomRoots(db));
  });

  router.get('/tree/:rootPartNumber', readRoles, async (req, res) => {
    const branch = (req.query.branch as string) || ebomBuilder.DEFAULT_BRANCH;
    const tree = await ebomBuilder.getEbomTree(db, req.params.rootPartNumber, branch);
    if (!tree) return sendError(res, 404, `"${req.params.rootPartNumber}" was not found.`);
    res.json(tree);
  });

  router.get('/unassigned/:parentPartNumber', readRoles, async (req, res) => {
    const branch = (req.query.branch as string) || ebomBuilder.DEFAULT_BRANCH;
    res.json(await ebomBuilder.listUnassignedComponents(db, req.params.parentPartNumber, branch));
  });

  router.get('/mbom-view/:parentPartNumber', readRoles, async (req, res) => {
    const branch = (req.query.branch as string) || ebomBuilder.DEFAULT_BRANCH;
    res.json(await ebomBuilder.getMbomView(db, req.params.parentPartNumber, branch));
  });

  router.get('/work-centers', readRoles, async (req, res) => {
    const branch = (req.query.branch as string) || ebomBuilder.DEFAULT_BRANCH;
    res.json(await ebomBuilder.listWorkCenters(db, branch));
  });

  router.get('/work-centers/candidates', readRoles, async (req, res) => {
    const branch = (req.query.branch as string) || ebomBuilder.DEFAULT_BRANCH;
    res.json(await ebomBuilder.listWorkCenterCandidates(db, branch));
  });

  router.post('/work-centers', writeRoles, async (req, res) => {
    try {
      const { branch, name, code } = req.body as { branch?: string; name: string; code?: string };
      res.json(await ebomBuilder.createWorkCenter(db, branch ?? ebomBuilder.DEFAULT_BRANCH, name, req.user!.displayName, code));
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.delete('/work-centers/:id', writeRoles, async (req, res) => {
    await ebomBuilder.deleteWorkCenter(db, Number(req.params.id));
    res.json({ ok: true });
  });

  router.post('/work-centers/reorder', writeRoles, async (req, res) => {
    const { orderedIds } = req.body as { orderedIds: number[] };
    await ebomBuilder.reorderWorkCenters(db, orderedIds);
    res.json({ ok: true });
  });

  router.post('/work-centers/:id/sub-sequences', writeRoles, async (req, res) => {
    try {
      const { description } = req.body as { description?: string };
      res.json(await ebomBuilder.addSubSequence(db, Number(req.params.id), description));
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.delete('/sub-sequences/:id', writeRoles, async (req, res) => {
    await ebomBuilder.removeSubSequence(db, Number(req.params.id));
    res.json({ ok: true });
  });

  router.post('/assignments', writeRoles, async (req, res) => {
    try {
      await ebomBuilder.assignComponent(db, req.body, req.user!.displayName);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.post('/assignments/bulk', writeRoles, async (req, res) => {
    try {
      res.json(await ebomBuilder.assignComponentsToWorkCenter(db, req.body, req.user!.displayName));
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  return router;
}
