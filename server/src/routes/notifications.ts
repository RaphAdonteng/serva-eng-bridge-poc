import { Router } from 'express';
import type { Database } from '../db/client.js';
import { getNotifications, markRead, markAllRead } from '../services/notifications.js';
import { requireRole } from '../middleware/auth.js';

export function buildNotificationsRouter(db: Database): Router {
  const router = Router();
  // 'sales' is a notification-target-only stub role (Jul 27 call: revision dispositions can notify
  // manufacturing and/or sales) — it has no other pages/permissions, but still needs to read its own
  // notifications, so it's included here even though it's absent from every other role-gated route.
  router.use(requireRole('engineer', 'manufacturer', 'admin', 'sales'));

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
