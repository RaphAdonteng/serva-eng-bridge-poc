// Audit log (prompt-new.md §4: append-only, "decisions and imports are compliance-relevant"). Every
// state change in review_queue and bom_alignment_queue writes here via trackA.ts/trackB.ts — this
// module only reads it back. History is never mutated in place.
import { sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { auditLog } from '../db/schema.js';

export async function getAuditLog(db: Database) {
  return db.select().from(auditLog).orderBy(sql`${auditLog.id} DESC`);
}

function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function buildAuditLogCsv(db: Database): Promise<string> {
  const header = ['id', 'track', 'entity_type', 'entity_key', 'action', 'actor', 'reason', 'follow_up_date', 'owner_or_question', 'created_at'];
  const rows = [header.join(',')];
  const entries = await getAuditLog(db);
  for (const entry of entries) {
    rows.push(
      [entry.id, entry.track, entry.entityType, entry.entityKey, entry.action, entry.actor, entry.reason, entry.followUpDate, entry.ownerOrQuestion, entry.createdAt?.toISOString()]
        .map(csvEscape)
        .join(','),
    );
  }
  return rows.join('\n') + '\n';
}
