import { DurableObject } from 'cloudflare:workers';

/**
 * The YouTube Data API key's daily quota (Google's default is 10,000 units, reset at midnight Pacific time) is
 * shared by the whole site. One search costs 101 units (search.list 100 + videos.list 1 for the lengths); a pasted
 * link goes through oEmbed and costs none. The cap keeps room under the quota and is counted per UTC day.
 */
export const MUSIC_UNITS_PER_DAY = 9_000;
export const MUSIC_SEARCH_UNITS = 101;
/** Searches a day for one person and for one IP address, so that nobody (or one script) uses up the day's share. */
export const MUSIC_SEARCHES_PER_UID = 20;
export const MUSIC_SEARCHES_PER_IP = 40;

export interface DirectoryEntry {
  id: string;
  name: string;
  created: number;
  active: number;
}

/**
 * Global list of houses (one instance, `idFromName('directory')`), so the operator can see every house and
 * idle ones can be found. Each house reports itself when it is created and at most every few hours after
 * that; nothing else about the house is kept here. Being the one site-wide object, it also counts the day's
 * YouTube searches (`musicSearch`).
 */
export class DirectoryDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS houses(id TEXT PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL, active INTEGER NOT NULL)',
    );
    // today's YouTube use: k is 'units', 'uid:<uid>' or 'ip:<keyed hash of the address>' (rows of earlier days are
    // dropped on write)
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS music_quota(day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, k))',
    );
  }

  /**
   * Count one YouTube search for this person and address, or say no (false) when the site, the person or the address
   * used up today's share. A search that is refused is not counted.
   */
  async musicSearch(uid: string, ip: string, now = Date.now()): Promise<boolean> {
    const day = new Date(now).toISOString().slice(0, 10);
    const used = (k: string) =>
      this.sql.exec<{ n: number }>('SELECT n FROM music_quota WHERE day = ? AND k = ?', day, k).toArray()[0]?.n ?? 0;
    if (used('units') + MUSIC_SEARCH_UNITS > MUSIC_UNITS_PER_DAY) return false;
    if (used(`uid:${uid}`) >= MUSIC_SEARCHES_PER_UID) return false;
    if (ip && used(`ip:${ip}`) >= MUSIC_SEARCHES_PER_IP) return false;
    this.sql.exec('DELETE FROM music_quota WHERE day <> ?', day);
    const add = (k: string, n: number) =>
      this.sql.exec(
        'INSERT INTO music_quota(day, k, n) VALUES (?, ?, ?) ON CONFLICT(day, k) DO UPDATE SET n = n + excluded.n',
        day,
        k,
        n,
      );
    add('units', MUSIC_SEARCH_UNITS);
    add(`uid:${uid}`, 1);
    if (ip) add(`ip:${ip}`, 1);
    return true;
  }

  async touch(h: DirectoryEntry): Promise<void> {
    this.sql.exec(
      `INSERT INTO houses(id, name, created, active) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, active = MAX(active, excluded.active)`,
      h.id,
      h.name,
      h.created,
      h.active,
    );
  }

  async remove(id: string): Promise<void> {
    this.sql.exec('DELETE FROM houses WHERE id = ?', id);
  }

  /** Least recently active first. */
  async list(limit = 200): Promise<DirectoryEntry[]> {
    return this.sql
      .exec<{ id: string; name: string; created: number; active: number }>(
        'SELECT id, name, created, active FROM houses ORDER BY active LIMIT ?',
        Math.max(1, Math.min(1000, limit)),
      )
      .toArray()
      .map((r) => ({ ...r }));
  }
}
