// Audit log (prompt.md Section 2.6 / 11): every review decision, who/when/what/why, visible and
// exportable. audit_log is the single append-only table both Track A and Track B write to.
function getAuditLog(db) {
  return db.prepare('SELECT * FROM audit_log ORDER BY id DESC').all();
}

function csvEscape(value) {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildAuditLogCsv(db) {
  const header = ['id', 'track', 'entity_key', 'action', 'reason', 'follow_up_date', 'owner_or_question', 'reviewer', 'decided_at'];
  const rows = [header.join(',')];
  for (const row of getAuditLog(db)) {
    rows.push(header.map((h) => csvEscape(row[h])).join(','));
  }
  return rows.join('\n') + '\n';
}

module.exports = { getAuditLog, buildAuditLogCsv };
