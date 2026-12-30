import { SITE_FILE_STOP, SITE_FILE_WARN } from '@tangwong/protocol';

/*
 * The site-wide count of stored file bytes (ADR 0041), in DirectoryDO. Each house reports its own total; uploads on
 * their way hold room so two cannot take the last of it. 4 GB keeps the account inside the 5 GB of Durable Object
 * storage that costs nothing.
 */

/** A hold whose upload never reported back is forgotten after this. */
const HOLD_MS = 3_600_000;

export function prepareFileLedger(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS file_bytes(house TEXT PRIMARY KEY, bytes INTEGER NOT NULL)');
  sql.exec(
    'CREATE TABLE IF NOT EXISTS file_holds(id TEXT PRIMARY KEY, house TEXT NOT NULL, bytes INTEGER NOT NULL, at INTEGER NOT NULL)',
  );
  sql.exec(
    'CREATE TABLE IF NOT EXISTS file_recount(one INTEGER PRIMARY KEY, cursor TEXT NOT NULL, at INTEGER NOT NULL)',
  );
}

/** 0 below the first warning, 1 and 2 past them. */
const levelOf = (bytes: number) => SITE_FILE_WARN.filter((w) => bytes >= w).length;

export function fileSpace(sql: SqlStorage, now: number) {
  sql.exec('DELETE FROM file_holds WHERE at <= ?', now - HOLD_MS);
  const used = sql.exec<{ n: number }>('SELECT COALESCE(SUM(bytes), 0) AS n FROM file_bytes').one().n;
  const held = sql.exec<{ n: number }>('SELECT COALESCE(SUM(bytes), 0) AS n FROM file_holds').one().n;
  return { used, held, stop: SITE_FILE_STOP, level: levelOf(used) };
}

export function reserveFile(
  sql: SqlStorage,
  hold: string,
  house: string,
  size: number,
  now: number,
  stop: number = SITE_FILE_STOP,
): boolean {
  const { used, held } = fileSpace(sql, now);
  if (used + held + size > stop) return false;
  sql.exec('INSERT INTO file_holds(id, house, bytes, at) VALUES (?, ?, ?, ?)', hold, house, size, now);
  return true;
}

export function setFileUsage(sql: SqlStorage, house: string, bytes: number, hold?: string) {
  const before = sql.exec<{ n: number }>('SELECT COALESCE(SUM(bytes), 0) AS n FROM file_bytes').one().n;
  if (hold) sql.exec('DELETE FROM file_holds WHERE id = ?', hold);
  if (bytes > 0)
    sql.exec(
      'INSERT INTO file_bytes(house, bytes) VALUES (?, ?) ON CONFLICT(house) DO UPDATE SET bytes = excluded.bytes',
      house,
      bytes,
    );
  else sql.exec('DELETE FROM file_bytes WHERE house = ?', house);
  const after = sql.exec<{ n: number }>('SELECT COALESCE(SUM(bytes), 0) AS n FROM file_bytes').one().n;
  if (levelOf(after) > levelOf(before))
    console.warn(JSON.stringify({ msg: 'site file space warning', level: levelOf(after), bytes: after }));
}

export const fileRecountAt = (sql: SqlStorage): number | null =>
  sql.exec<{ at: number }>('SELECT at FROM file_recount').toArray()[0]?.at ?? null;

export const fileRecountCursor = (sql: SqlStorage): string =>
  sql.exec<{ cursor: string }>('SELECT cursor FROM file_recount').toArray()[0]?.cursor ?? '';

export function setFileRecount(sql: SqlStorage, cursor: string, at: number) {
  sql.exec(
    'INSERT INTO file_recount(one, cursor, at) VALUES (1, ?, ?) ON CONFLICT(one) DO UPDATE SET cursor = excluded.cursor, at = excluded.at',
    cursor,
    at,
  );
}
