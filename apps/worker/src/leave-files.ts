import { LV_FILES_MAX, LV_FILES_QUOTA, type LvFile } from '@tangwong/protocol';

/*
 * Documents of leave requests, such as a medical certificate (ADR 0056). Only their names and sizes are here. The bytes
 * lie in FileDO beside the attachments of the task boards, and leave it through the same list (`tk_filegone`).
 */

/** An upload that no request uses goes after a day. */
const PENDING_MS = 86_400_000;
const PENDING_MAX = 10;

export type NewLeaveFile = Omit<LvFile, 'at'>;
type Row<T> = T & Record<string, SqlStorageValue>;
/** `req` is null while no request uses it. */
type Kept = Row<LvFile & { req: number | null; uid: string }>;

export class LeaveFiles {
  /** `gone` is told that bytes have to leave FileDO. */
  constructor(
    private readonly sql: SqlStorage,
    private readonly now: () => number,
    private readonly gone: () => void,
  ) {}

  /** Room for an upload, before its bytes are stored. Answers what stands in the way, or null. */
  reserve(uid: string, f: NewLeaveFile): 'lv_full' | 'lv_files' | null {
    const { used, mine } = this.sql
      .exec<{ used: number; mine: number }>(
        'SELECT COALESCE(SUM(size), 0) AS used, COUNT(CASE WHEN uid = ? AND req IS NULL THEN 1 END) AS mine FROM lv_files',
        uid,
      )
      .one();
    if (used + f.size > LV_FILES_QUOTA) return 'lv_full';
    if (mine >= PENDING_MAX) return 'lv_files';
    this.sql.exec(
      'INSERT INTO lv_files(id, uid, name, type, size, at) VALUES (?, ?, ?, ?, ?, ?)',
      f.id,
      uid,
      f.name,
      f.type,
      f.size,
      this.now(),
    );
    return null;
  }

  row(id: string): Kept | undefined {
    return this.sql.exec<Kept>('SELECT id, req, uid, name, type, size, at FROM lv_files WHERE id = ?', id).toArray()[0];
  }

  of(req: number): LvFile[] {
    return this.sql
      .exec<Row<LvFile>>('SELECT id, name, type, size, at FROM lv_files WHERE req = ? ORDER BY at, id', req)
      .toArray();
  }

  count(req: number): number {
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM lv_files WHERE req = ?', req).one().n;
  }

  /** Whether these are uploads of this person that no request uses yet, and still fit beside what `req` has. */
  mayUse(uid: string, ids: readonly string[], req?: number): boolean {
    const have = req === undefined ? 0 : this.count(req);
    return (
      new Set(ids).size === ids.length &&
      have + ids.length <= LV_FILES_MAX &&
      ids.every((id) => {
        const f = this.row(id);
        return f?.uid === uid && f.req === null;
      })
    );
  }

  use(ids: readonly string[], req: number) {
    for (const id of ids) this.sql.exec('UPDATE lv_files SET req = ? WHERE id = ?', req, id);
  }

  /** Let go of documents: their rows now, their bytes as soon as FileDO has heard. */
  drop(ids: readonly string[]) {
    let any = false;
    for (const id of ids) {
      if (!this.sql.exec('DELETE FROM lv_files WHERE id = ? RETURNING id', id).toArray().length) continue;
      this.sql.exec('INSERT OR IGNORE INTO tk_filegone(id) VALUES (?)', id);
      any = true;
    }
    if (any) this.gone();
  }

  dropOf(req: number) {
    this.drop(this.of(req).map((f) => f.id));
  }

  /** Somebody is erased: uploads that nothing uses go, and what they filed for another keeps no trace of them. */
  forget(uid: string) {
    this.drop(
      this.sql
        .exec<{ id: string }>('SELECT id FROM lv_files WHERE uid = ? AND req IS NULL', uid)
        .toArray()
        .map((r) => r.id),
    );
    this.sql.exec("UPDATE lv_files SET uid = '' WHERE uid = ?", uid);
  }

  sweep() {
    this.drop(
      this.sql
        .exec<{ id: string }>('SELECT id FROM lv_files WHERE req IS NULL AND at <= ?', this.now() - PENDING_MS)
        .toArray()
        .map((r) => r.id),
    );
  }

  deadline(): number | null {
    const { at } = this.sql.exec<{ at: number | null }>('SELECT MIN(at) AS at FROM lv_files WHERE req IS NULL').one();
    return at === null ? null : at + PENDING_MS;
  }
}
