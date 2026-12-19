import { dayKey } from '@tangwong/meeting';
import type { ExecutiveRow, TeamOverview } from '@tangwong/protocol/team';
import { projectAllowance } from './team-entitlements';

function visibleZones(sql: SqlStorage, now: number, feature: 'dashboard' | 'executive') {
  const allowance = projectAllowance(sql, now);
  if (!allowance) return null;
  if (!allowance.zones.length || !allowance.features.includes('work') || !allowance.features.includes(feature))
    return false;
  return JSON.stringify(allowance.zones);
}

/** Read only active rooms with both work and dashboard enabled. Project bodies never leave SQLite. */
export function projectOverview(
  sql: SqlStorage,
  uid: string,
  owner: string,
  builtIn: boolean,
  now: number,
): TeamOverview[] {
  const zones = visibleZones(sql, now, 'dashboard');
  if (zones === false) return [];
  const today = dayKey(now);
  const from = Date.parse(`${dayKey(now - 6 * 86400000)}T00:00:00+07:00`);
  return sql
    .exec<TeamOverview>(
      `
    SELECT p.zone,json_extract(p.body,'$.name') AS name,
    COUNT(t.key) FILTER (WHERE t.value->>'$.status'!='done') AS open,
    COUNT(t.key) FILTER (WHERE t.value->>'$.status'='blocked') AS blocked,
    COUNT(t.key) FILTER (WHERE t.value->>'$.status'!='done' AND t.value->>'$.owner'=?) AS mine,
    COUNT(t.key) FILTER (WHERE t.value->>'$.status'!='done' AND t.value->>'$.due'!='' AND t.value->>'$.due'<?) AS late,
    COUNT(t.key) FILTER (WHERE t.value->>'$.status'='done'
      AND COALESCE(t.value->>'$.completedAt',t.value->>'$.reportedAt') BETWEEN ? AND ?) AS completed
    FROM team_projects p LEFT JOIN rooms r ON r.id=p.room
    LEFT JOIN json_each(p.body,'$.tasks') t
    WHERE ((p.zone='meet' AND ?=1) OR (r.meet=1 AND r.deleted_at IS NULL))
      AND (? IS NULL OR p.zone IN (SELECT value FROM json_each(?)))
      AND EXISTS(SELECT 1 FROM members WHERE uid=? AND banned=0)
      AND (?=1 OR EXISTS(SELECT 1 FROM json_each(p.body,'$.access') a WHERE a.value->>'$.uid'=?))
      AND 'work' IN (SELECT value FROM json_each(p.body,'$.enabled'))
      AND 'dashboard' IN (SELECT value FROM json_each(p.body,'$.enabled'))
    GROUP BY p.zone ORDER BY late DESC,blocked DESC,mine DESC,name`,
      uid,
      today,
      from,
      now,
      Number(builtIn),
      zones,
      zones,
      uid,
      Number(uid === owner),
      uid,
    )
    .toArray();
}

type ExecutiveTotals = Omit<ExecutiveRow, 'delivered' | 'today'> & {
  first: number;
  second: number;
  third: number;
  fourth: number;
};

/** Scope each room independently. A project admin in one room can be a regular member in another. */
export function executiveOverview(
  sql: SqlStorage,
  uid: string,
  owner: string,
  builtIn: boolean,
  now: number,
): ExecutiveRow[] {
  const zones = visibleZones(sql, now, 'executive');
  if (zones === false) return [];
  const today = dayKey(now);
  const midnight = Date.parse(`${today}T00:00:00+07:00`);
  const start = (daysAgo: number) => midnight - daysAgo * 86_400_000;
  // A completed task counts once at its latest completion. Legacy reports without a tracked
  // start contribute to delivery counts, never an invented zero-duration cycle.
  return sql
    .exec<ExecutiveTotals>(
      `
      WITH visible AS (
        SELECT p.zone,p.body FROM team_projects p LEFT JOIN rooms r ON r.id=p.room
        WHERE ((p.zone='meet' AND ?=1) OR (r.meet=1 AND r.deleted_at IS NULL))
          AND (? IS NULL OR p.zone IN (SELECT value FROM json_each(?)))
          AND EXISTS(SELECT 1 FROM members WHERE uid=? AND banned=0)
          AND (?=1 OR EXISTS(SELECT 1 FROM json_each(p.body,'$.access') a
            WHERE a.value->>'$.uid'=? AND a.value->>'$.admin'=1))
          AND 'work' IN (SELECT value FROM json_each(p.body,'$.enabled'))
          AND 'executive' IN (SELECT value FROM json_each(p.body,'$.enabled'))
      ), tasks AS (
        SELECT p.zone,p.body->>'$.name' AS name,t.value->>'$.status' AS status,
          NULLIF(t.value->>'$.due','') AS dueDate,
          t.value->>'$.startedAt' AS started,
          CASE WHEN t.value->>'$.status'='done'
            THEN COALESCE(t.value->>'$.completedAt',t.value->>'$.reportedAt') END AS finished,
          CASE WHEN t.value->>'$.status'='blocked' AND t.value->>'$.blockedSince' BETWEEN 1 AND ?
            THEN ? - (t.value->>'$.blockedSince') END AS activeMs,
          COALESCE(t.value->>'$.blockedMs',0) AS pastMs
        FROM visible p LEFT JOIN json_each(p.body,'$.tasks') t
      ), periods AS (
        SELECT *, CASE WHEN finished BETWEEN ? AND ? THEN finished END AS delivery FROM tasks
      )
      SELECT zone,name,
        COUNT(*) FILTER (WHERE status!='done') AS open,
        COUNT(*) FILTER (WHERE status!='done' AND dueDate<?) AS late,
        COUNT(*) FILTER (WHERE status='review') AS review,
        COUNT(*) FILTER (WHERE status='blocked') AS blocked,
        COUNT(activeMs) AS timedBlocked,
        COALESCE(MAX(activeMs),0) AS longestMs,
        SUM(pastMs+COALESCE(activeMs,0)) AS blockedMs,
        COUNT(*) FILTER (WHERE delivery<?) AS first,
        COUNT(*) FILTER (WHERE delivery>=? AND delivery<?) AS second,
        COUNT(*) FILTER (WHERE delivery>=? AND delivery<?) AS third,
        COUNT(*) FILTER (WHERE delivery>=?) AS fourth,
        COUNT(dueDate) FILTER (WHERE delivery IS NOT NULL) AS due,
        COUNT(*) FILTER (WHERE date(delivery/1000,'unixepoch','+7 hours')<=dueDate) AS onTime,
        SUM(CASE WHEN started BETWEEN 1 AND delivery THEN delivery-started ELSE 0 END) AS cycleMs,
        COUNT(*) FILTER (WHERE started BETWEEN 1 AND delivery) AS timedDeliveries
      FROM periods GROUP BY zone
      ORDER BY late DESC,blocked DESC,longestMs DESC,name,zone`,
      Number(builtIn),
      zones,
      zones,
      uid,
      Number(uid === owner),
      uid,
      now,
      now,
      start(27),
      now,
      today,
      start(20),
      start(20),
      start(13),
      start(13),
      start(6),
      start(6),
    )
    .toArray()
    .map(({ first, second, third, fourth, ...row }) => ({
      ...row,
      today,
      delivered: [first, second, third, fourth],
    }));
}
