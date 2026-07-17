import { Router } from 'express';
import { eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { fieldMappingConfig } from '../db/schema.js';
import { requireRole } from '../middleware/auth.js';
import { OPEN_QUESTIONS } from '../data/openQuestions.js';

export function buildAdminRouter(db: Database): Router {
  const router = Router();
  router.use(requireRole('admin'));

  router.get('/field-mapping', async (_req, res) => {
    res.json(await db.select().from(fieldMappingConfig));
  });

  router.put('/field-mapping/:id', async (req, res) => {
    const id = Number(req.params.id);
    const { defaultValue, requirementLevel, active } = req.body as { defaultValue?: string; requirementLevel?: string; active?: boolean };
    await db
      .update(fieldMappingConfig)
      .set({ defaultValue, requirementLevel, active, updatedBy: req.user!.displayName, updatedAt: new Date(), version: sql`${fieldMappingConfig.version} + 1` })
      .where(eq(fieldMappingConfig.id, id));
    res.json({ ok: true });
  });

  router.get('/open-questions', (_req, res) => {
    res.json(OPEN_QUESTIONS);
  });

  return router;
}
