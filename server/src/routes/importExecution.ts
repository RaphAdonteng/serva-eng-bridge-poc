import { Router } from 'express';
import type { Database } from '../db/client.js';
import type { AcumaticaAdapter } from '../adapters/acumatica/AcumaticaAdapter.js';
import { executeImport } from '../services/importExecution.js';
import { importRecords } from '../db/schema.js';
import { requirePermission } from '../middleware/auth.js';

export function buildImportExecutionRouter(db: Database, acumatica: AcumaticaAdapter): Router {
  const router = Router();

  // Import execution is a distinct, explicitly-triggered action gated by a PERMISSION, not a role
  // (prompt-new.md §5.3/§8 — ERP/import-execution "may or may not be the same people as Engineering
  // reviewers; treat it as a permission, not something implied by group membership").
  router.post('/execute', requirePermission('erp_import_execute'), async (req, res) => {
    const result = await executeImport(db, acumatica, req.user!.displayName);
    res.json(result);
  });

  router.get('/history', requirePermission('erp_import_execute'), async (_req, res) => {
    res.json(await db.select().from(importRecords));
  });

  return router;
}
