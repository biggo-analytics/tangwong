import type { AuditEntry, HouseChange } from '@tangwong/protocol';

const DAY_MS = 86_400_000;
export const AUDIT_RETENTION_MS = 30 * DAY_MS;
export const AUDIT_LIMIT = 100;

export function expireAudit(sql: SqlStorage, now: number) {
  sql.exec('DELETE FROM house_audit WHERE at <= ?', now - AUDIT_RETENTION_MS);
}

export function auditDeadline(sql: SqlStorage): number | null {
  const oldest = sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM house_audit').one().at;
  return oldest === null ? null : oldest + AUDIT_RETENTION_MS;
}

/** Called inside the same storage transaction as the authorized change. */
export function recordChange(sql: SqlStorage, change: HouseChange, now: number) {
  expireAudit(sql, now);
  sql.exec(
    'INSERT INTO house_audit(at, action, actor, target, role) VALUES (?, ?, ?, ?, ?)',
    now,
    change.action,
    change.actor,
    'target' in change ? change.target : null,
    'role' in change ? change.role : null,
  );
  sql.exec(
    'DELETE FROM house_audit WHERE id <= (SELECT id FROM house_audit ORDER BY id DESC LIMIT 1 OFFSET ?)',
    AUDIT_LIMIT,
  );
}

export function recentChanges(sql: SqlStorage, now: number): AuditEntry[] {
  return sql
    .exec<AuditEntry>(
      'SELECT id, at, action, actor, target, role FROM house_audit WHERE at > ? ORDER BY id DESC LIMIT ?',
      now - AUDIT_RETENTION_MS,
      AUDIT_LIMIT,
    )
    .toArray();
}

/** Count successful entries once a day, regardless of retries and tabs. Drop the old set on the first entry each UTC day. */
export function recordVisit(sql: SqlStorage, uid: string, now: number) {
  const day = Math.floor(now / DAY_MS);
  sql.exec('DELETE FROM house_visit WHERE day < ?', day);
  sql.exec('INSERT OR IGNORE INTO house_visit(uid, day) VALUES (?, ?)', uid, day);
}

export function dailyVisitors(sql: SqlStorage, now: number): number {
  return sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM house_visit WHERE day = ?', Math.floor(now / DAY_MS)).one()
    .n;
}

export function eraseHouseHistory(sql: SqlStorage, uid: string) {
  sql.exec('DELETE FROM house_audit WHERE actor = ? OR target = ?', uid, uid);
  sql.exec('DELETE FROM house_visit WHERE uid = ?', uid);
}
