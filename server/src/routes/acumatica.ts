import { Router } from 'express';
import type { Database } from '../db/client.js';
import * as acumatica from '../services/acumatica.js';
import { requireRole } from '../middleware/auth.js';

function sendError(res: import('express').Response, status: number, err: unknown) {
  res.status(status).json({ error: err instanceof Error ? err.message : String(err) });
}

export function buildAcumaticaRouter(db: Database): Router {
  const router = Router();
  const readRoles = requireRole('engineer', 'manufacturer', 'admin');
  const writeRoles = requireRole('manufacturer', 'admin');

  router.get('/items', readRoles, async (req, res) => {
    res.json(await acumatica.listAcumaticaItems(db, req.query.search as string | undefined));
  });

  router.get('/items/:itemNumber', readRoles, async (req, res) => {
    const detail = await acumatica.getAcumaticaItemDetail(db, req.params.itemNumber);
    if (!detail) return sendError(res, 404, `"${req.params.itemNumber}" was not found in Acumatica.`);
    res.json(detail);
  });

  router.post('/items/:itemNumber/create', writeRoles, async (req, res) => {
    try {
      const { branch } = req.body as { branch: string };
      res.json(await acumatica.createAcumaticaItem(db, req.params.itemNumber, branch, req.user!.displayName));
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.get('/mboms', readRoles, async (req, res) => {
    res.json(await acumatica.listAcumaticaMboms(db, req.query.search as string | undefined));
  });

  router.post('/items/:itemNumber/create-mbom', writeRoles, async (req, res) => {
    try {
      const { branch } = req.body as { branch: string };
      res.json(await acumatica.createAcumaticaMbom(db, req.params.itemNumber, branch, req.user!.displayName));
    } catch (err) {
      sendError(res, 400, err);
    }
  });

  router.get('/items/:itemNumber/push-status', readRoles, async (req, res) => {
    const branch = req.query.branch as string;
    res.json(await acumatica.getMbomPushStatus(db, req.params.itemNumber, branch));
  });

  return router;
}
