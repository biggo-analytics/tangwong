import { DurableObject } from 'cloudflare:workers';
import { FILE_KEEP_DAYS, HOUSE_FILE_QUOTA, MAX_FILE_BYTES, type SharedFile } from '@tangwong/protocol';
import { randomId } from './auth';
import { wipeStorage } from './wipe';

/** SQLite values in Durable Objects are limited to 2 MB, so files are stored in 1 MB chunks. */
const CHUNK = 1_000_000;
const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

type Plain<T> = { [K in keyof T]: T[K] };
export type RemoveResult = { ok: true } | { ok: false; code: 'no_file' | 'not_allowed' };

const SCHEMA = `CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, uid TEXT NOT NULL, by TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS chunks(id TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id, n));`;

/**
 * Files shared in one house (แชร์ไฟล์), kept in this object's SQLite storage so the app needs no R2 bucket.
 * Membership is checked by the Worker before any call; this object only enforces size, quota and retention.
 */
export class FileDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
  }

  /** The house was deleted: remove every file. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => this.sql.exec(SCHEMA));
  }

  /**
   * Store a file. Expired files, then the oldest ones, are removed to stay under the house quota.
   * Returns the ids that were removed so the house can update its chat.
   */
  async put(
    p: { uid: string; by: string; name: string; type: string; data: ArrayBuffer },
    opts: { quota?: number; now?: number } = {},
  ): Promise<{ file: SharedFile; removed: string[] } | { error: 'empty' | 'too_large' }> {
    const size = p.data.byteLength;
    if (size === 0) return { error: 'empty' };
    if (size > MAX_FILE_BYTES) return { error: 'too_large' };
    const quota = opts.quota ?? HOUSE_FILE_QUOTA;
    const now = opts.now ?? Date.now();
    const file: SharedFile = {
      id: `f${randomId(15, BASE62)}`,
      uid: p.uid,
      by: p.by,
      name: p.name,
      type: p.type,
      size,
      at: now,
    };
    const removed: string[] = [];
    this.ctx.storage.transactionSync(() => {
      const expired = this.sql
        .exec<{ id: string }>('SELECT id FROM files WHERE at < ?', now - FILE_KEEP_DAYS * 86_400_000)
        .toArray();
      for (const r of expired) removed.push(this.drop(r.id));
      let used = this.sql.exec<{ n: number }>('SELECT COALESCE(SUM(size), 0) AS n FROM files').one().n;
      if (used + size > quota) {
        for (const r of this.sql
          .exec<{ id: string; size: number }>('SELECT id, size FROM files ORDER BY at, id')
          .toArray()) {
          if (used + size <= quota) break;
          removed.push(this.drop(r.id));
          used -= r.size;
        }
      }
      this.sql.exec(
        'INSERT INTO files(id, uid, by, name, type, size, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        file.id,
        file.uid,
        file.by,
        file.name,
        file.type,
        file.size,
        file.at,
      );
      for (let n = 0, off = 0; off < size; n++, off += CHUNK)
        this.sql.exec('INSERT INTO chunks(id, n, data) VALUES (?, ?, ?)', file.id, n, p.data.slice(off, off + CHUNK));
    });
    return { file, removed };
  }

  private drop(id: string): string {
    this.sql.exec('DELETE FROM chunks WHERE id = ?', id);
    this.sql.exec('DELETE FROM files WHERE id = ?', id);
    return id;
  }

  private meta(id: string): SharedFile | undefined {
    return this.sql
      .exec<Plain<SharedFile>>('SELECT id, uid, by, name, type, size, at FROM files WHERE id = ?', id)
      .toArray()[0];
  }

  async get(id: string): Promise<{ file: SharedFile; data: ArrayBuffer } | null> {
    const file = this.meta(id);
    if (!file) return null;
    const out = new Uint8Array(file.size);
    let off = 0;
    for (const r of this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM chunks WHERE id = ? ORDER BY n', id)) {
      out.set(new Uint8Array(r.data), off);
      off += r.data.byteLength;
    }
    return { file, data: out.buffer };
  }

  async list(limit = 100): Promise<{ files: SharedFile[]; used: number }> {
    const files = this.sql
      .exec<Plain<SharedFile>>(
        'SELECT id, uid, by, name, type, size, at FROM files ORDER BY at DESC, id LIMIT ?',
        limit,
      )
      .toArray();
    const used = this.sql.exec<{ n: number }>('SELECT COALESCE(SUM(size), 0) AS n FROM files').one().n;
    return { files, used };
  }

  /** A member erased their data: delete every file they uploaded. Returns the removed ids. */
  async removeBy(uid: string): Promise<string[]> {
    const ids = this.sql
      .exec<{ id: string }>('SELECT id FROM files WHERE uid = ?', uid)
      .toArray()
      .map((r) => r.id);
    this.ctx.storage.transactionSync(() => {
      for (const id of ids) {
        this.sql.exec('DELETE FROM chunks WHERE id = ?', id);
        this.sql.exec('DELETE FROM files WHERE id = ?', id);
      }
    });
    return ids;
  }

  /** The uploader or house staff may delete a file. */
  async remove(id: string, uid: string, staff: boolean): Promise<RemoveResult> {
    const file = this.meta(id);
    if (!file) return { ok: false, code: 'no_file' };
    if (file.uid !== uid && !staff) return { ok: false, code: 'not_allowed' };
    this.ctx.storage.transactionSync(() => this.drop(id));
    return { ok: true };
  }
}
