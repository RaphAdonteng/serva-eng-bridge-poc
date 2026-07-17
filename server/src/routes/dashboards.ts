import { Router } from 'express';
import type { Database } from '../db/client.js';
import { getEngineeringDashboard, getManufacturingDashboard, getAdminDashboard } from '../services/dashboards.js';
import { requireRole } from '../middleware/auth.js';

export function buildDashboardsRouter(db: Database): Router {
  const router = Router();

  router.get('/engineering', requireRole('engineer', 'admin'), async (_req, res) => {
    res.json(await getEngineeringDashboard(db));
  });

  router.get('/manufacturing', requireRole('manufacturer', 'admin'), async (_req, res) => {
    res.json(await getManufacturingDashboard(db));
  });

  router.get('/admin', requireRole('admin'), async (_req, res) => {
    res.json(await getAdminDashboard(db));
  });

  return router;
}
