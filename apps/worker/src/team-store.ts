import { mapOf } from '@tangwong/protocol';
import type { ProviderData, TeamProvider } from '@tangwong/protocol/team';
import { initialProject, type Project, removeProjectMember } from './team-project';

export const TEAM_SCHEMA = `
  CREATE TABLE IF NOT EXISTS team_projects(
    zone TEXT PRIMARY KEY, room INTEGER REFERENCES rooms(id) ON DELETE CASCADE, body TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS team_slots(
    zone TEXT NOT NULL REFERENCES team_projects(zone) ON DELETE CASCADE,uid TEXT NOT NULL,
    slots TEXT NOT NULL,expiry INTEGER NOT NULL,PRIMARY KEY(zone,uid)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS team_slot_expiry ON team_slots(expiry);
  CREATE TABLE IF NOT EXISTS team_inbox(
    id TEXT PRIMARY KEY,zone TEXT NOT NULL REFERENCES team_projects(zone) ON DELETE CASCADE,
    route TEXT NOT NULL, url TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(zone,url)
  );
  CREATE INDEX IF NOT EXISTS team_inbox_at ON team_inbox(at);
  CREATE TABLE IF NOT EXISTS team_sources(
    zone TEXT NOT NULL REFERENCES team_projects(zone) ON DELETE CASCADE, provider TEXT NOT NULL,
    token TEXT NOT NULL, route TEXT NOT NULL, body TEXT, expiry INTEGER, next INTEGER, stale INTEGER DEFAULT 1,
    PRIMARY KEY(zone,provider)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS team_due ON team_sources(next);
  CREATE INDEX IF NOT EXISTS team_expiry ON team_sources(expiry);
  CREATE TABLE IF NOT EXISTS team_receipts(
    zone TEXT NOT NULL REFERENCES team_projects(zone) ON DELETE CASCADE, provider TEXT NOT NULL,
    event TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(zone,provider,event)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS team_receipt_at ON team_receipts(at);
  CREATE TABLE IF NOT EXISTS team_connections(
    zone TEXT NOT NULL REFERENCES team_projects(zone) ON DELETE CASCADE, provider TEXT NOT NULL, uid TEXT NOT NULL,
    target TEXT NOT NULL, label TEXT NOT NULL, installation TEXT, token TEXT, at INTEGER NOT NULL,
    lost INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(zone,provider)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS team_pending(
    zone TEXT NOT NULL REFERENCES team_projects(zone) ON DELETE CASCADE, provider TEXT NOT NULL, uid TEXT NOT NULL,
    body TEXT NOT NULL, expiry INTEGER NOT NULL, PRIMARY KEY(zone,provider,uid)
  ) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS team_pending_expiry ON team_pending(expiry);`;

/** Count only live meeting rooms with tools switched on. Keep a stable order across expiry and renewal. */
export function activeProjectZones(sql: SqlStorage): string[] {
  const builtIn = mapOf(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='map'").toArray()[0]?.v) === 'v1';
  return sql
    .exec<{ zone: string }>(
      `SELECT p.zone FROM team_projects p LEFT JOIN rooms r ON p.room=r.id
       WHERE ((p.zone='meet' AND ?=1) OR (r.meet=1 AND r.deleted_at IS NULL))
         AND json_array_length(p.body,'$.enabled')>0 ORDER BY p.room,p.zone`,
      Number(builtIn),
    )
    .toArray()
    .map((p) => p.zone);
}

export function readProject(sql: SqlStorage, zone: string): Project {
  const row = sql.exec<{ body: string }>('SELECT body FROM team_projects WHERE zone=?', zone).toArray()[0];
  return row ? (JSON.parse(row.body) as Project) : initialProject();
}

export function saveProject(sql: SqlStorage, zone: string, project: Project): boolean {
  const body = JSON.stringify(project);
  if (new TextEncoder().encode(body).byteLength > 1500 * 1024) return false;
  sql.exec(
    'INSERT INTO team_projects(zone,room,body) VALUES (?,?,?) ON CONFLICT(zone) DO UPDATE SET body=excluded.body',
    zone,
    zone === 'meet' ? null : Number(zone.slice(2)),
    body,
  );
  return true;
}

/** Why a connection ended without anyone pressing disconnect. */
export type DropReason = 'left' | 'role';
/** `lost` in team_connections: 1 the provider withdrew access, 2 dropped with the person who made it. */
export const DROPPED = 2;

/**
 * A connection is the person's own credential or was verified through them, so it goes when they do. What stays is an
 * empty row that only drives the notice: no person, repository or token. Returns the audit kinds to record.
 */
export function dropConnections(sql: SqlStorage, zone: string, uid: string, reason: DropReason): Reader[] {
  const providers = connectionsBy(sql, zone, uid);
  for (const provider of providers) {
    sql.exec(
      "UPDATE team_connections SET uid='',target='',label=?,installation=NULL,token=NULL,at=?,lost=? WHERE zone=? AND provider=?",
      reason,
      Date.now(),
      DROPPED,
      zone,
      provider,
    );
    sql.exec('DELETE FROM team_sources WHERE zone=? AND provider=?', zone, provider);
  }
  sql.exec('DELETE FROM team_pending WHERE zone=? AND uid=?', zone, uid);
  return providers;
}
export const connectionsBy = (sql: SqlStorage, zone: string, uid: string): Reader[] =>
  sql
    .exec<{ provider: Reader }>('SELECT provider FROM team_connections WHERE zone=? AND uid=?', zone, uid)
    .toArray()
    .map((r) => r.provider);
export const dropKind = (provider: Reader) => (provider === 'github' ? 'dropGithub' : 'dropTrello');

export function forgetProjects(sql: SqlStorage, uid: string, erase: boolean, reason: DropReason = 'left'): string[] {
  sql.exec('DELETE FROM team_slots WHERE uid=?', uid);
  const affected: string[] = [];
  for (const { zone } of sql.exec<{ zone: string }>('SELECT zone FROM team_projects').toArray()) {
    const project = readProject(sql, zone);
    const next = removeProjectMember(project, uid, erase);
    const dropped = dropConnections(sql, zone, uid, reason);
    // An erased person is not named in the history either.
    const entries = dropped.map((p) => ({ at: Date.now(), uid: erase ? '' : uid, kind: dropKind(p) }));
    if (entries.length) next.audit = [...entries, ...next.audit].slice(0, 100);
    if (JSON.stringify(next) !== JSON.stringify(project)) {
      next.revision++;
      if (!saveProject(sql, zone, next)) throw new Error('project erasure could not be saved');
      affected.push(zone);
    }
  }
  sql.exec('DELETE FROM team_pending WHERE uid=?', uid);
  // An external username can also be in another member's card. Drop cached projections on erasure.
  if (erase) {
    for (const { zone } of sql.exec<{ zone: string }>('SELECT DISTINCT zone FROM team_sources'))
      if (!affected.includes(zone)) affected.push(zone);
    sql.exec('DELETE FROM team_sources');
  }
  return affected;
}

type Reader = 'trello' | 'github';
type CacheRow = { provider: Reader; body: string | null; expiry: number | null; stale: number };
export function sources(sql: SqlStorage, zone: string, route: string, now: number) {
  const data: ProviderData = {};
  const stale: TeamProvider[] = [];
  for (const row of sql.exec<CacheRow>(
    'SELECT provider,body,expiry,stale FROM team_sources WHERE zone=? AND route=?',
    zone,
    route,
  )) {
    if (row.body && row.expiry && row.expiry > now) Object.assign(data, JSON.parse(row.body));
    if (row.stale || !row.expiry || row.expiry <= now) stale.push(row.provider);
  }
  return { data, stale };
}

/** Bounded, exact replay suppression across hibernation. No raw payloads or credentials. */
export function remember(sql: SqlStorage, zone: string, provider: TeamProvider, event: string, now: number): boolean {
  if (
    !sql.exec(
      'INSERT OR IGNORE INTO team_receipts(zone,provider,event,at) VALUES (?,?,?,?)',
      zone,
      provider,
      event,
      now,
    ).rowsWritten
  )
    return false;
  sql.exec(
    `DELETE FROM team_receipts WHERE zone=? AND provider=? AND event IN (
    SELECT event FROM team_receipts WHERE zone=? AND provider=? ORDER BY at DESC,event LIMIT -1 OFFSET 128)`,
    zone,
    provider,
    zone,
    provider,
  );
  return true;
}

/** Last scheduled read wins. A disabled route, erasure, or a newer event invalidates in-flight responses. */
export function reserveSource(sql: SqlStorage, zone: string, provider: Reader, route: string, next: number | null) {
  const token = crypto.randomUUID();
  sql.exec(
    `INSERT INTO team_sources(zone,provider,token,route,next) VALUES (?,?,?,?,?)
    ON CONFLICT(zone,provider) DO UPDATE SET token=excluded.token,
    body=CASE WHEN route=excluded.route THEN body ELSE NULL END, route=excluded.route,
    stale=1,next=CASE WHEN excluded.next IS NULL THEN NULL ELSE COALESCE(next,excluded.next) END`,
    zone,
    provider,
    token,
    route,
    next,
  );
  return token;
}
/** What was read from a provider is shown for a day, unless it is read again. */
export const SOURCE_MS = 86_400_000;
export function resolveSource(
  sql: SqlStorage,
  zone: string,
  provider: Reader,
  token: string,
  data: ProviderData,
  now: number,
) {
  const body = JSON.stringify({ [provider]: data[provider] });
  if (!data[provider] || new TextEncoder().encode(body).byteLength > 100 * 1024) return false;
  return !!sql.exec(
    `UPDATE team_sources SET stale=0,body=?,expiry=?,next=NULL WHERE zone=? AND provider=? AND token=?`,
    body,
    now + SOURCE_MS,
    zone,
    provider,
    token,
  ).rowsWritten;
}

export function teamWake(sql: SqlStorage) {
  return sql
    .exec<{ at: number | null }>(`SELECT MIN(at) AS at FROM (
    SELECT MIN(next) AS at FROM team_sources UNION ALL SELECT MIN(expiry) FROM team_sources
    UNION ALL SELECT MIN(expiry) FROM (SELECT MIN(expiry) AS expiry FROM team_slots UNION ALL SELECT MIN(expiry) FROM team_pending) UNION ALL SELECT MIN(at)+86400000 FROM team_inbox UNION ALL SELECT MIN(at)+86400000 FROM team_receipts)`)
    .one().at;
}

export function pendingSources(sql: SqlStorage, now: number, expired?: (zone: string) => void) {
  const changed = expired
    ? sql
        .exec<{ zone: string }>(
          `SELECT zone FROM team_slots WHERE expiry<=?
    UNION SELECT zone FROM team_inbox WHERE at<=?
    UNION SELECT zone FROM team_sources WHERE expiry<=?`,
          now,
          now - 86400000,
          now,
        )
        .toArray()
    : [];
  sql.exec('DELETE FROM team_slots WHERE expiry<=?', now);
  sql.exec('DELETE FROM team_pending WHERE expiry<=?', now);
  sql.exec('DELETE FROM team_inbox WHERE at<=?', now - 86_400_000);
  sql.exec('DELETE FROM team_receipts WHERE at<=?', now - 86_400_000);
  sql.exec('UPDATE team_sources SET body=NULL,expiry=NULL,stale=1 WHERE expiry<=?', now);
  const due = sql
    .exec<{ zone: string; provider: Reader; token: string; route: string }>(
      'SELECT zone,provider,token,route FROM team_sources WHERE next<=? ORDER BY next LIMIT 3',
      now,
    )
    .toArray();
  for (const row of due)
    sql.exec('UPDATE team_sources SET next=NULL WHERE zone=? AND provider=?', row.zone, row.provider);
  for (const row of changed) expired?.(row.zone);
  return due;
}
