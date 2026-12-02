import { DurableObject } from 'cloudflare:workers';
import { HOUSE_FILE_QUOTA, MAX_FILE_BYTES, type SharedFile } from '@tangwong/protocol';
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
 * `ch` is the chat room a file was posted in (0: the whole house). Only the people who may see that room may list or
 * download it: the Worker asks the house which rooms a person sees (`roomsOf`) and passes them in.
 */
/** The rooms a person sees, or null for house staff, who see every room (and files of rooms that are gone). */
export type SeenRooms = readonly number[] | null;
const sees = (rooms: SeenRooms, ch: number) => ch === 0 || rooms === null || rooms.includes(ch);

export class FileDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    this.addRoomColumn();
  }

  /** Files from before rooms had chat carry no room: they belong to the whole house (ch 0). */
  private addRoomColumn() {
    const cols = this.sql.exec<{ name: string }>('PRAGMA table_info(files)').toArray();
    if (!cols.some((c) => c.name === 'ch')) this.sql.exec('ALTER TABLE files ADD COLUMN ch INTEGER NOT NULL DEFAULT 0');
  }

  /** The house was deleted: remove every file. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => {
      this.sql.exec(SCHEMA);
      this.addRoomColumn();
    });
  }

  /**
   * Store a file. Nothing is ever deleted to make room: when the house quota would be exceeded the upload is refused
   * with `quota_full` (members delete files themselves). Files are cut into 1 MB rows, well under the 2 MB row limit
   * of Durable Object SQLite.
   */
  async put(
    p: { uid: string; by: string; name: string; type: string; data: ArrayBuffer; ch?: number },
    opts: { quota?: number; now?: number } = {},
  ): Promise<{ file: SharedFile } | { error: 'empty' | 'too_large' | 'quota_full' }> {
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
    let full = false;
    this.ctx.storage.transactionSync(() => {
      const used = this.sql.exec<{ n: number }>('SELECT COALESCE(SUM(size), 0) AS n FROM files').one().n;
      if (used + size > quota) {
        full = true;
        return;
      }
      this.sql.exec(
        'INSERT INTO files(id, uid, by, name, type, size, at, ch) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        file.id,
        file.uid,
        file.by,
        file.name,
        file.type,
        file.size,
        file.at,
        p.ch ?? 0,
      );
      for (let n = 0, off = 0; off < size; n++, off += CHUNK)
        this.sql.exec('INSERT INTO chunks(id, n, data) VALUES (?, ?, ?)', file.id, n, p.data.slice(off, off + CHUNK));
    });
    return full ? { error: 'quota_full' } : { file };
  }

  private drop(id: string): string {
    this.sql.exec('DELETE FROM chunks WHERE id = ?', id);
    this.sql.exec('DELETE FROM files WHERE id = ?', id);
    return id;
  }

  private meta(id: string): (SharedFile & { ch: number }) | undefined {
    return this.sql
      .exec<Plain<SharedFile & { ch: number }>>(
        'SELECT id, uid, by, name, type, size, at, ch FROM files WHERE id = ?',
        id,
      )
      .toArray()[0];
  }

  /** A file and its bytes, when it is in a room `rooms` sees (null: no such file, or not for this person). */
  async get(id: string, rooms: SeenRooms = []): Promise<{ file: SharedFile; data: ArrayBuffer } | null> {
    const row = this.meta(id);
    if (!row || !sees(rooms, row.ch)) return null;
    const { ch: _ch, ...file } = row;
    const out = new Uint8Array(file.size);
    let off = 0;
    for (const r of this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM chunks WHERE id = ? ORDER BY n', id)) {
      out.set(new Uint8Array(r.data), off);
      off += r.data.byteLength;
    }
    return { file, data: out.buffer };
  }

  /** The newest files of the rooms `rooms` sees, and how much of the house quota is used. */
  async list(limit = 100, rooms: SeenRooms = []): Promise<{ files: SharedFile[]; used: number }> {
    const files: SharedFile[] = [];
    for (const r of this.sql.exec<Plain<SharedFile & { ch: number }>>(
      'SELECT id, uid, by, name, type, size, at, ch FROM files ORDER BY at DESC, id',
    )) {
      if (!sees(rooms, r.ch)) continue;
      const { ch: _ch, ...file } = r;
      files.push(file);
      if (files.length >= limit) break;
    }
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

  /** The uploader or house staff may delete a file (one in a room they cannot see does not exist for them). */
  async remove(id: string, uid: string, staff: boolean, rooms: SeenRooms = []): Promise<RemoveResult> {
    const file = this.meta(id);
    if (!file || !sees(rooms, file.ch)) return { ok: false, code: 'no_file' };
    if (file.uid !== uid && !staff) return { ok: false, code: 'not_allowed' };
    this.ctx.storage.transactionSync(() => this.drop(id));
    return { ok: true };
  }
}
