import { DurableObject } from 'cloudflare:workers';
import { HOUSE_FILE_QUOTA, INLINE_IMAGE_TYPES, MAX_FILE_BYTES, type SharedFile } from '@tangwong/protocol';
import { randomId } from './auth';
import { bytes, wasm } from './wasm';
import { wipeStorage } from './wipe';

/** SQLite values in Durable Objects are limited to 2 MB, so files are stored in 1 MB chunks. */
export const CHUNK = 1_000_000;
const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const SIGNED_KINDS = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'application/pdf'];

/** Whether a file begins the way its type does. Only the bounded signature prefix is passed on, never the rest. */
export function beginsLike(type: string, data: ArrayBuffer): boolean {
  const head = new Uint8Array(data, 0, Math.min(64, data.byteLength));
  const buf = bytes();
  buf.set(head);
  const valid = wasm.image_matches(SIGNED_KINDS.indexOf(type), head.length);
  buf.fill(0, 0, head.length);
  return !!valid;
}
export const checkedType = (type: string, data: ArrayBuffer): string =>
  INLINE_IMAGE_TYPES.includes(type) && !beginsLike(type, data) ? 'application/octet-stream' : type;

type Plain<T> = { [K in keyof T]: T[K] };
export type RemoveResult = { ok: true } | { ok: false; code: 'no_file' | 'not_allowed' };

const SCHEMA = `CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, uid TEXT NOT NULL, by TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS chunks(id TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id, n));`;

// Backfill once for existing houses. Tracking immutable file rows in SQLite also keeps the total correct
// on rollback to a Worker that still inserts and deletes files without knowing about the counter.
const INDEXES_AND_USAGE = `CREATE INDEX IF NOT EXISTS files_recent ON files(at DESC, id);
      CREATE INDEX IF NOT EXISTS files_channel_recent ON files(ch, at DESC, id);
      CREATE INDEX IF NOT EXISTS files_uploader ON files(uid);
      CREATE INDEX IF NOT EXISTS files_dm ON files(da, db);
      CREATE TABLE IF NOT EXISTS file_usage(singleton INTEGER PRIMARY KEY CHECK(singleton = 1), used INTEGER NOT NULL CHECK(used >= 0));
      INSERT INTO file_usage(singleton, used)
        SELECT 1, (SELECT COALESCE(SUM(size), 0) FROM files) WHERE NOT EXISTS (SELECT 1 FROM file_usage);
      CREATE TRIGGER IF NOT EXISTS file_added AFTER INSERT ON files BEGIN
        UPDATE file_usage SET used = used + NEW.size;
      END;
      CREATE TRIGGER IF NOT EXISTS file_removed AFTER DELETE ON files BEGIN
        UPDATE file_usage SET used = used - OLD.size;
      END;`;

/**
 * Task board attachments (ADR 0041) keep their own tables: they are not in the file library, have their own house
 * quota, and SpaceDO decides who may see them.
 */
const TASK_TABLES = `CREATE TABLE IF NOT EXISTS task_files(id TEXT PRIMARY KEY, size INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS task_chunks(id TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id, n));`;

/** The two people of a private chat (sorted uids): a file kept for them is invisible to everyone else, staff included. */
export type DmPair = readonly [string, string];

/** The rooms a person sees, or null for house staff, who see every room (and files of rooms that are gone). */
export type SeenRooms = readonly number[] | null;
const sees = (rooms: SeenRooms, ch: number) => ch === 0 || rooms === null || rooms.includes(ch);

/**
 * Files shared in one house (แชร์ไฟล์), kept in this object's SQLite storage so the app needs no R2 bucket.
 * Membership is checked by the Worker before any call; this object only enforces size, quota and retention.
 * `ch` is the chat room a file was posted in (0: the whole house). Only the people who may see that room may list or
 * download it: the Worker asks the house which rooms a person sees (`access`) and passes them in.
 */
export class FileDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.migrate();
  }

  private migrate() {
    this.sql.exec(SCHEMA);
    // Files from before rooms had chat belong to the whole house (ch 0).
    const cols = this.sql.exec<{ name: string }>('PRAGMA table_info(files)').toArray();
    if (!cols.some((c) => c.name === 'ch')) this.sql.exec('ALTER TABLE files ADD COLUMN ch INTEGER NOT NULL DEFAULT 0');
    // A file of a private chat names its two people (da < db); NULL for house and room files.
    if (!cols.some((c) => c.name === 'da')) this.sql.exec('ALTER TABLE files ADD COLUMN da TEXT');
    if (!cols.some((c) => c.name === 'db')) this.sql.exec('ALTER TABLE files ADD COLUMN db TEXT');
    this.sql.exec(INDEXES_AND_USAGE);
    this.sql.exec(TASK_TABLES);
  }

  async monitorUsage() {
    return {
      used: this.used(),
      fileCount: this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM files').one().n,
      storageBytes: this.sql.databaseSize,
      quota: HOUSE_FILE_QUOTA,
    };
  }

  private used() {
    return this.sql.exec<{ used: number }>('SELECT used FROM file_usage').one().used;
  }

  /** Everything stored here, chat files and task attachments: what the site-wide limit counts. */
  async totalBytes(): Promise<number> {
    const task = this.sql.exec<{ n: number }>('SELECT COALESCE(SUM(size), 0) AS n FROM task_files').one().n;
    return this.used() + task;
  }

  /** Store an attachment in 1 MB rows. Its size, type and quota were checked before this call. */
  async taskPut(id: string, data: ArrayBuffer): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO task_files(id, size) VALUES (?, ?)', id, data.byteLength);
      for (let n = 0, off = 0; off < data.byteLength; n++, off += CHUNK)
        this.sql.exec('INSERT INTO task_chunks(id, n, data) VALUES (?, ?, ?)', id, n, data.slice(off, off + CHUNK));
    });
  }

  /** One 1 MB piece, so a download or a video seek never holds the whole file. */
  async taskChunk(id: string, n: number): Promise<ArrayBuffer | null> {
    const row = this.sql
      .exec<{ data: ArrayBuffer }>('SELECT data FROM task_chunks WHERE id = ? AND n = ?', id, n)
      .toArray()[0];
    return row?.data ?? null;
  }

  /** Copy one attachment's bytes under a new id (inside this object, so nothing travels). False when the source is gone. */
  async taskCopy(src: string, dst: string): Promise<boolean> {
    return this.ctx.storage.transactionSync(() => {
      const row = this.sql.exec<{ size: number }>('SELECT size FROM task_files WHERE id = ?', src).toArray()[0];
      if (!row) return false;
      this.sql.exec('INSERT OR REPLACE INTO task_files(id, size) VALUES (?, ?)', dst, row.size);
      this.sql.exec(
        'INSERT OR REPLACE INTO task_chunks(id, n, data) SELECT ?, n, data FROM task_chunks WHERE id = ?',
        dst,
        src,
      );
      return true;
    });
  }

  async taskRemove(ids: string[]): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      for (const id of ids) {
        this.sql.exec('DELETE FROM task_chunks WHERE id = ?', id);
        this.sql.exec('DELETE FROM task_files WHERE id = ?', id);
      }
    });
  }

  /** The house was deleted: remove every file. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => this.migrate());
  }

  /**
   * Store a file. Nothing is ever deleted to make room: when the house quota would be exceeded the upload is refused
   * with `quota_full` (members delete files themselves). Files are cut into 1 MB rows, well under the 2 MB row limit
   * of Durable Object SQLite.
   */
  async put(
    p: { uid: string; by: string; name: string; type: string; data: ArrayBuffer; ch?: number; dm?: DmPair },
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
      type: checkedType(p.type, p.data),
      size,
      at: now,
    };
    const stored = this.ctx.storage.transactionSync(() => {
      if (this.used() + size > quota) return false;
      this.sql.exec(
        'INSERT INTO files(id, uid, by, name, type, size, at, ch, da, db) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        file.id,
        file.uid,
        file.by,
        file.name,
        file.type,
        file.size,
        file.at,
        p.dm ? 0 : (p.ch ?? 0),
        p.dm?.[0] ?? null,
        p.dm?.[1] ?? null,
      );
      for (let n = 0, off = 0; off < size; n++, off += CHUNK) {
        const data = size <= CHUNK ? p.data : p.data.slice(off, off + CHUNK);
        this.sql.exec('INSERT INTO chunks(id, n, data) VALUES (?, ?, ?)', file.id, n, data);
      }
      return true;
    });
    return stored ? { file } : { error: 'quota_full' };
  }

  private meta(id: string): (SharedFile & { ch: number; da: string | null; db: string | null }) | undefined {
    return this.sql
      .exec<Plain<SharedFile & { ch: number; da: string | null; db: string | null }>>(
        'SELECT id, uid, by, name, type, size, at, ch, da, db FROM files WHERE id = ?',
        id,
      )
      .toArray()[0];
  }

  /** Whether `uid` may see a file: a private-chat file only for its two people, any other by room. */
  private visible(row: { ch: number; da: string | null; db: string | null }, rooms: SeenRooms, uid?: string) {
    if (row.da !== null || row.db !== null) return uid !== undefined && (uid === row.da || uid === row.db);
    return sees(rooms, row.ch);
  }

  /** HEAD and cache revalidation need the same room check as a download, without assembling the file. */
  async get(
    id: string,
    rooms: SeenRooms = [],
    metadataOnly = false,
    uid?: string,
  ): Promise<{ file: SharedFile; data: ArrayBuffer | null } | null> {
    const row = this.meta(id);
    if (!row || !this.visible(row, rooms, uid)) return null;
    const { ch: _ch, da: _da, db: _db, ...file } = row;
    if (metadataOnly) {
      // Files uploaded before signature checks may still have an untrusted image type.
      if (INLINE_IMAGE_TYPES.includes(file.type)) {
        const { header } = this.sql
          .exec<{ header: ArrayBuffer }>('SELECT substr(data, 1, 64) AS header FROM chunks WHERE id = ? AND n = 0', id)
          .one();
        file.type = checkedType(file.type, header);
      }
      return { file, data: null };
    }
    const chunks = this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM chunks WHERE id = ? ORDER BY n', id);
    if (file.size <= CHUNK) {
      const { data } = chunks.one();
      if (data.byteLength !== file.size) throw new Error('Incomplete file');
      file.type = checkedType(file.type, data);
      return { file, data };
    }
    const out = new Uint8Array(file.size);
    let off = 0;
    for (const { data } of chunks) {
      out.set(new Uint8Array(data), off);
      off += data.byteLength;
    }
    if (off !== file.size) throw new Error('Incomplete file');
    file.type = checkedType(file.type, out.buffer);
    return { file, data: out.buffer };
  }

  /** The newest files of the rooms `rooms` sees, and how much of the house quota is used. */
  async list(limit = 100, rooms: SeenRooms = []): Promise<{ files: SharedFile[]; used: number }> {
    // Only staff can omit the filter. An ordinary member with no rooms still sees channel zero.
    const channels = rooms === null ? [] : [JSON.stringify([0, ...rooms])];
    // Files of private chats never appear in the library, whoever asks.
    const where = rooms === null ? 'WHERE da IS NULL' : 'WHERE da IS NULL AND ch IN (SELECT value FROM json_each(?))';
    const files = this.sql
      .exec<Plain<SharedFile>>(
        `SELECT id, uid, by, name, type, size, at FROM files ${where} ORDER BY at DESC, id LIMIT ?`,
        ...channels,
        Math.max(0, limit),
      )
      .toArray();
    return { files, used: this.used() };
  }

  /**
   * A member erased their data: delete every file they uploaded, and every file of a private chat they were part of
   * (the other person's half only makes sense beside theirs, as with the messages). Returns the removed ids.
   */
  async removeBy(uid: string): Promise<{ ids: string[]; private: string[] }> {
    const mine = 'uid = ?1 OR da = ?1 OR db = ?1';
    return this.ctx.storage.transactionSync(() => {
      this.sql.exec(`DELETE FROM chunks WHERE id IN (SELECT id FROM files WHERE ${mine})`, uid);
      const rows = this.sql
        .exec<{ id: string; da: string | null }>(`DELETE FROM files WHERE ${mine} RETURNING id, da`, uid)
        .toArray();
      return { ids: rows.map((r) => r.id), private: rows.filter((r) => r.da !== null).map((r) => r.id) };
    });
  }

  /** Messages of a private chat were deleted: drop the files they held (only files of private chats). */
  async purgeDm(ids: string[]): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      for (const id of ids) {
        this.sql.exec('DELETE FROM chunks WHERE id IN (SELECT id FROM files WHERE id = ? AND da IS NOT NULL)', id);
        this.sql.exec('DELETE FROM files WHERE id = ? AND da IS NOT NULL', id);
      }
    });
  }

  /** Delete every file posted in these rooms (the group chats that were deleted), with its bytes. */
  async purgeRooms(rooms: number[]): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      for (const ch of rooms) {
        this.sql.exec(
          'DELETE FROM chunks WHERE id IN (SELECT id FROM files WHERE ch = ? AND ch > 0 AND da IS NULL)',
          ch,
        );
        this.sql.exec('DELETE FROM files WHERE ch = ? AND ch > 0 AND da IS NULL', ch);
      }
    });
  }

  /** Notes and votes are visible house-wide. Never attach a private or room-scoped picture. */
  async allPicturesOf(ids: string[], uid: string): Promise<boolean> {
    return ids.every((id) => {
      const f = this.meta(id);
      return !!f && f.uid === uid && this.visible(f, []) && INLINE_IMAGE_TYPES.includes(f.type);
    });
  }

  /** Delete house-wide uploads once their notes or votes are gone. Returns the ids really removed. */
  async removeOwned(items: { id: string; uid: string }[]): Promise<string[]> {
    return this.ctx.storage.transactionSync(() => {
      const gone: string[] = [];
      for (const { id, uid } of items) {
        const file = this.meta(id);
        if (!file || file.uid !== uid || !this.visible(file, [])) continue;
        this.sql.exec('DELETE FROM chunks WHERE id = ?', id);
        this.sql.exec('DELETE FROM files WHERE id = ?', id);
        gone.push(id);
      }
      return gone;
    });
  }

  /** The uploader or house staff may delete a file (one in a room they cannot see does not exist for them). */
  async remove(id: string, uid: string, staff: boolean, rooms: SeenRooms = []): Promise<RemoveResult> {
    const file = this.meta(id);
    if (!file || !this.visible(file, rooms, uid)) return { ok: false, code: 'no_file' };
    // staff have no say over a private chat: only the sender deletes its file
    if (file.uid !== uid && (!staff || file.da !== null)) return { ok: false, code: 'not_allowed' };
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM chunks WHERE id = ?', id);
      this.sql.exec('DELETE FROM files WHERE id = ?', id);
    });
    return { ok: true };
  }
}
