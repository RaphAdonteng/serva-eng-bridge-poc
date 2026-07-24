import { Router } from 'express';
import type { Database } from '../db/client.js';
import { getNotifications, markRead, markAllRead } from '../services/notifications.js';
import { requireRole } from '../middleware/auth.js';

export function buildNotificationsRouter(db: Database): Router {
  const router = Router();
  router.use(requireRole('engineer', 'manufacturer', 'admin'));

  router.get('/', async (req, res) => {
    res.json(await getNotifications(db, req.user!.id));
  });

  router.post('/:id/read', async (req, res) => {
    await markRead(db, Number(req.params.id), req.user!.id);
    res.json({ ok: true });
  });

  router.post('/read-all', async (req, res) => {
    await markAllRead(db, req.user!.id);
    res.json({ ok: true });
  });

  return router;
}
