// Dashboard aggregation queries (prompt-new.md §10). Real charts need real numbers — every function
// here returns data shaped for a specific Recharts chart type (trend line / bar / donut) rather than
// a generic blob, so the frontend doesn't need to reshape anything.
import { sql, eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { reviewQueue, importRecords, auditLog, importBatches, acumaticaMboms } from '../db/schema.js';
import { getComparisonQueue } from './trackB.js';

function ageBucket(createdAt: Date): '0-2d' | '3-5d' | '>5d' {
  const days = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24);
  if (days <= 2) return '0-2d';
  if (days <= 5) return '3-5d';
  return '>5d';
}

export async function getEngineeringDashboard(db: Database) {
  const rows = await db.select().from(reviewQueue);

  const byStatus: Record<string, number> = {};
  const byAge: Record<string, number> = { '0-2d': 0, '3-5d': 0, '>5d': 0 };
  const reasonCounts: Record<string, number> = {};

  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    if (row.status === 'pending') byAge[ageBucket(row.createdAt)] += 1;
    if ((row.status === 'rejected' || row.status === 'needs_clarification') && row.decisionReason) {
      const key = row.decisionReason.slice(0, 60);
      reasonCounts[key] = (reasonCounts[key] ?? 0) + 1;
    }
  }

  const importRows = await db.select().from(importRecords).where(eq(importRecords.entityType, 'ITEM'));
  const importSuccess = importRows.filter((r) => r.status === 'SUCCESS').length;
  const importFailed = importRows.filter((r) => r.status === 'FAILED').length;

  const activity = await db
    .select()
    .from(auditLog)
    .where(eq(auditLog.track, 'A'))
    .orderBy(sql`${auditLog.id} DESC`)
    .limit(15);

  return {
    statusBreakdown: Object.entries(byStatus).map(([status, count]) => ({ status, count })),
    agingBreakdown: Object.entries(byAge).map(([bucket, count]) => ({ bucket, count })),
    importOutcome: [
      { outcome: 'Success', count: importSuccess },
      { outcome: 'Failed', count: importFailed },
    ],
    topReasons: Object.entries(reasonCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([reason, count]) => ({ reason, count })),
    activity,
  };
}

export async function getManufacturingDashboard(db: Database) {
  const queue = await getComparisonQueue(db);

  const byStatus: Record<string, number> = {};
  const agingMissing: Record<string, number> = { '0-2d': 0, '3-5d': 0, '>5d': 0 };
  let itemBlockerCount = 0;

  for (const c of queue) {
    byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
    if (c.status === 'Item Blocker') itemBlockerCount += 1;
    if (c.status === 'MBOM Missing' || c.status === 'EBOM Revision Ahead') {
      const latestSeen = c.ebomLines.reduce<Date | null>((max, l) => {
        const d = l.updatedAt;
        return !max || d > max ? d : max;
      }, null);
      if (latestSeen) agingMissing[ageBucket(latestSeen)] += 1;
    }
  }

  const activity = await db
    .select()
    .from(auditLog)
    .where(eq(auditLog.track, 'B'))
    .orderBy(sql`${auditLog.id} DESC`)
    .limit(15);

  return {
    syncStatusBreakdown: Object.entries(byStatus).map(([status, count]) => ({ status, count })),
    agingBreakdown: Object.entries(agingMissing).map(([bucket, count]) => ({ bucket, count })),
    itemBlockerCount,
    activity,
  };
}

export async function getAdminDashboard(db: Database) {
  const engineering = await getEngineeringDashboard(db);
  const manufacturing = await getManufacturingDashboard(db);

  const [lastBatch] = await db.select().from(importBatches).orderBy(sql`${importBatches.ingestedAt} DESC`).limit(1);
  const [lastImport] = await db.select().from(importRecords).orderBy(sql`${importRecords.submittedAt} DESC`).limit(1);
  const failedImports = await db.select().from(importRecords).where(eq(importRecords.status, 'FAILED'));

  return {
    engineering: { statusBreakdown: engineering.statusBreakdown, importOutcome: engineering.importOutcome },
    manufacturing: { syncStatusBreakdown: manufacturing.syncStatusBreakdown, itemBlockerCount: manufacturing.itemBlockerCount },
    systemHealth: {
      lastIngestionAt: lastBatch?.ingestedAt ?? null,
      lastIngestionBatchId: lastBatch?.batchId ?? null,
      lastImportAt: lastImport?.submittedAt ?? null,
      failedImportCount: failedImports.length,
    },
  };
}
