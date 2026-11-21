import { DurableObject } from 'cloudflare:workers';

export interface DirectoryEntry {
  id: string;
  name: string;
  created: number;
  active: number;
}

/**
 * Global list of houses (one instance, `idFromName('directory')`), so the operator can see every house and
 * idle ones can be found. Each house reports itself when it is created and at most every few hours after
 * that; nothing else about the house is kept here.
 */
export class DirectoryDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS houses(id TEXT PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL, active INTEGER NOT NULL)',
    );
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
