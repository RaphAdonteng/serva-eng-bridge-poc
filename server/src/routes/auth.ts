import { Router } from 'express';
import type { AuthProvider } from '../auth/AuthProvider.js';

export function buildAuthRouter(authProvider: AuthProvider): Router {
  const router = Router();

  // Dev-mode only: sets the session identity by email, no password (docs/open_questions.md).
  router.post('/dev-login', (req, res) => {
    const { email } = req.body as { email?: string };
    if (!email) return res.status(400).json({ error: 'email is required' });
    if (req.session) req.session.devUser = email;
    res.json({ ok: true });
  });

  router.post('/logout', (req, res) => {
    req.session = null;
    res.json({ ok: true });
  });

  router.get('/me', async (req, res) => {
    const user = await authProvider.authenticate(req);
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    res.json(user);
  });

  return router;
}
