import { Router } from 'express';
import type { Database } from '../db/client.js';
import { getAuditLog, buildAuditLogCsv } from '../services/auditLog.js';
import { requireRole } from '../middleware/auth.js';

export function buildAuditRouter(db: Database): Router {
  const router = Router();

  router.get('/', requireRole('engineer', 'manufacturer', 'admin'), async (_req, res) => {
    res.json(await getAuditLog(db));
  });

  router.get('/export', requireRole('engineer', 'manufacturer', 'admin'), async (_req, res) => {
    const csv = await buildAuditLogCsv(db);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="audit_log.csv"');
    res.send(csv);
  });

  return router;
}
