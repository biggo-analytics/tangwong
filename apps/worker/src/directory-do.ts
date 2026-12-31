import { DurableObject } from 'cloudflare:workers';
import { type MonitorChange, SITE_FILE_STOP, SITE_FILE_WARN } from '@tangwong/protocol';
import { INTRO_HOUSES } from '@tangwong/protocol/plans';
import {
  fileRecountAt,
  fileRecountCursor,
  fileSpace,
  prepareFileLedger,
  reserveFile,
  setFileRecount,
  setFileUsage,
} from './file-ledger';
import {
  addCounters,
  analytics,
  type Counters,
  HISTORY_DAYS,
  prepareMetrics,
  RETAIN,
  readCounters,
  thaiDay,
  WINDOW,
} from './metrics';
import { applyChange, history, operations, prepareActions } from './monitor-operations';
import { prepareShares, pruneShares, type Share, type Sharer, takeShare } from './shares';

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
/** Reading a playlist: up to 2 pages of songs and 2 of lengths for the 100 the queue takes, a few units, counted so a script cannot use the day up on them. */
export const MUSIC_PLAYLIST_UNITS = 5;
export const MUSIC_PLAYLISTS_PER_UID = 60;
/**
 * What the houses' own searches ("add similar songs") and playlists may take of the site's day, so that a script with many
 * accounts and houses always leaves something for a person who searches.
 */
export const MUSIC_AUTO_UNITS_PER_DAY = 6_000;
export const MUSIC_PLAYLIST_UNITS_PER_DAY = 2_000;

export const FEATURES = ['newHouses', 'musicSearch', 'reports'] as const;
export type Feature = (typeof FEATURES)[number];
const DAY = 86_400_000;
const RETENTION = 30 * DAY;
/** Most pictures on one report, the largest one (bytes, after the browser shrank it), and all of them together. */
export const REPORT_IMAGES = 3;
export const REPORT_IMAGE_BYTES = 600_000;
/** Most pictures an operator may attach to the reply of one closed report. */
export const REPLY_IMAGES = 2;
const REPORT_IMAGES_TOTAL = 200_000_000;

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
    prepareMetrics(this.sql);
    prepareActions(this.sql);
    prepareFileLedger(this.sql);
    prepareShares(this.sql);
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS houses(id TEXT PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL, active INTEGER NOT NULL)',
    );
    // today's YouTube use: k is 'units', a part of them ('auto', 'playlists'), or the share of a person, a house or a
    // keyed hash of the address ('uid:', 'pl:', 'house:', 'ip:'); rows of earlier days are dropped on write
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS music_quota(day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day, k))',
    );
    this.sql.exec('CREATE TABLE IF NOT EXISTS disabled(name TEXT PRIMARY KEY)');
    // Which houses a GitHub App webhook belongs to (ADR 0037). Only an index: each house checks its own rows.
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS team_github(installation TEXT NOT NULL, repo TEXT NOT NULL, house TEXT NOT NULL, PRIMARY KEY(installation,repo,house)) WITHOUT ROWID',
    );
    this.sql.exec('CREATE INDEX IF NOT EXISTS team_github_house ON team_github(house)');
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, sender TEXT NOT NULL, category TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL)',
    );
    // up to REPORT_IMAGES small JPEGs per report, kept and erased with it (see addReportImage)
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS report_images(report_id TEXT NOT NULL, n INTEGER NOT NULL, bytes BLOB NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(report_id, n))',
    );
    this.sql.exec('CREATE INDEX IF NOT EXISTS report_images_age ON report_images(created)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS reports_sender ON reports(sender, created)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS reports_age ON reports(created)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS report_erasure(sender TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS erasure_age ON report_erasure(expires)');
    // what stays of a closed report: no message and no pictures, only the result the reporter can read. It keeps the
    // report's own time, so it leaves with the same 30 days (see alarm) and with the reporter's erasure.
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS report_outcomes(id TEXT PRIMARY KEY, sender TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL, reply TEXT NOT NULL, created INTEGER NOT NULL, closed INTEGER NOT NULL)',
    );
    this.sql.exec('CREATE INDEX IF NOT EXISTS outcomes_sender ON report_outcomes(sender, created)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS outcomes_age ON report_outcomes(created)');
    // up to REPLY_IMAGES JPEGs the operator attached when closing a report: they belong to its outcome, keep the
    // report's own time and leave with it (see alarm, clearReports)
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS report_reply_images(report_id TEXT NOT NULL, n INTEGER NOT NULL, bytes BLOB NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(report_id, n))',
    );
    this.sql.exec('CREATE INDEX IF NOT EXISTS reply_images_age ON report_reply_images(created)');
  }

  /** Count `n` in today's shares of a person and of their network, or say no (false) when it does not fit. */
  async takeShare(share: Share, who: Sharer, n = 1, now = Date.now()): Promise<boolean> {
    await this.scheduleCleanup(now + DAY);
    return takeShare(this.sql, share, who, n, now);
  }

  /** Only new, enrolled houses participate. Retain a bounded count, never a customer list. */
  async takeIntroSlot(): Promise<boolean> {
    this.sql.exec('CREATE TABLE IF NOT EXISTS plan_intro (id INTEGER PRIMARY KEY, n INTEGER NOT NULL)');
    return (
      this.sql
        .exec(
          'INSERT INTO plan_intro(id,n) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET n=n+1 WHERE n<? RETURNING n',
          INTRO_HOUSES,
        )
        .toArray().length === 1
    );
  }

  /** Replace a house's GitHub bindings with what it holds now. */
  async teamBindings(house: string, rows: { installation: string; repo: string }[]) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM team_github WHERE house=?', house);
      for (const r of rows)
        this.sql.exec(
          'INSERT OR IGNORE INTO team_github(installation,repo,house) VALUES (?,?,?)',
          r.installation,
          r.repo.toLowerCase(),
          house,
        );
    });
  }

  async teamBoundHouses(installation: string, repo: string): Promise<string[]> {
    return this.sql
      .exec<{ house: string }>(
        'SELECT house FROM team_github WHERE installation=? AND repo=? LIMIT 32',
        installation,
        repo.toLowerCase(),
      )
      .toArray()
      .map((r) => r.house);
  }

  async enabled(feature: Feature): Promise<boolean> {
    return !this.sql.exec('SELECT 1 FROM disabled WHERE name = ?', feature).toArray().length;
  }

  async setEnabled(feature: Feature, enabled: boolean) {
    this.sql.exec(
      enabled ? 'DELETE FROM disabled WHERE name = ?' : 'INSERT OR IGNORE INTO disabled VALUES (?)',
      feature,
    );
  }

  // ---------- stored files of the whole site (ADR 0041) ----------
  /**
   * Hold room for an upload, or say no: every house's files and the uploads on their way stay within the stop. A house
   * that copies its own files (`copy`) sends nothing, so no share of the day holds it back: it stops earlier instead,
   * at the first warning, and leaves the rest of the room to people.
   */
  async reserveFileSpace(hold: string, house: string, size: number, copy = false): Promise<boolean> {
    const now = Date.now();
    // the first upload ever starts the count of what houses already hold
    if (fileRecountAt(this.sql) === null) {
      setFileRecount(this.sql, '', now);
      await this.scheduleCleanup(now);
    }
    return reserveFile(this.sql, hold, house, size, now, copy ? SITE_FILE_WARN[0] : SITE_FILE_STOP);
  }

  async setFileUsage(house: string, bytes: number, hold?: string): Promise<void> {
    setFileUsage(this.sql, house, bytes, hold);
  }

  async fileSpace() {
    return fileSpace(this.sql, Date.now());
  }

  /** Walk every house a few at a time and take its real total, then again tomorrow. */
  private async recountFiles(now: number) {
    const at = fileRecountAt(this.sql);
    if (at === null || at > now) return;
    const ids = this.sql
      .exec<{ id: string }>('SELECT id FROM houses WHERE id > ? ORDER BY id LIMIT 20', fileRecountCursor(this.sql))
      .toArray()
      .map((r) => r.id);
    for (const id of ids) {
      try {
        setFileUsage(this.sql, id, await this.env.FILES.get(this.env.FILES.idFromName(id)).totalBytes());
      } catch {
        console.error('file recount');
      }
    }
    if (ids.length === 20) setFileRecount(this.sql, ids.at(-1)!, now);
    else setFileRecount(this.sql, '', now + DAY);
  }

  private async scheduleCleanup(at: number) {
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > at) await this.ctx.storage.setAlarm(at);
  }

  async report(id: string, sender: string, category: string, message: string, receivedAt: number) {
    const now = Date.now();
    // Keep concurrent submissions within both bounds. Alarm scheduling precedes the synchronous checks.
    await this.scheduleCleanup(now + RETENTION);
    // An authenticated request may have paused while reading its body during erasure.
    // Never accept a request older than the lifetime of the erasure marker.
    if (
      !(receivedAt > Date.now() - DAY) ||
      this.sql.exec('SELECT 1 FROM report_erasure WHERE sender = ?', sender).toArray().length
    )
      return 'erased';
    if (this.sql.exec('SELECT 1 FROM disabled WHERE name = ?', 'reports').toArray().length) return 'paused';
    if (
      this.sql
        .exec('SELECT 1 FROM reports WHERE sender = ? AND created > ? LIMIT 1 OFFSET 4', sender, now - DAY)
        .toArray().length ||
      this.sql.exec('SELECT 1 FROM reports LIMIT 1 OFFSET 4999').toArray().length
    )
      return 'full';
    this.sql.exec('INSERT INTO reports VALUES (?, ?, ?, ?, ?)', id, sender, category, message, now);
    return 'created';
  }

  /** How much room every kept picture takes: those of the reports and those of the replies share one limit. */
  private pictureBytes() {
    return this.sql
      .exec<{ n: number }>(
        'SELECT COALESCE((SELECT SUM(length(bytes)) FROM report_images), 0) + COALESCE((SELECT SUM(length(bytes)) FROM report_reply_images), 0) n',
      )
      .one().n;
  }

  /**
   * Attach one picture (a JPEG the browser shrank) to a report of the same sender. Refused when the report is gone or is
   * somebody else's, already has its pictures, or the site's picture space is used up. Pictures leave with the report.
   */
  async addReportImage(id: string, sender: string, bytes: ArrayBuffer, receivedAt: number) {
    const now = Date.now();
    await this.scheduleCleanup(now + RETENTION);
    if (!(receivedAt > Date.now() - DAY)) return 'erased';
    if (this.sql.exec('SELECT 1 FROM disabled WHERE name = ?', 'reports').toArray().length) return 'paused';
    const own = this.sql
      .exec<{ n: number }>('SELECT COUNT(*) n FROM reports WHERE id = ? AND sender = ?', id, sender)
      .one();
    if (!own.n) return 'no_report';
    const kept = this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM report_images WHERE report_id = ?', id).one().n;
    if (kept >= REPORT_IMAGES || this.pictureBytes() + bytes.byteLength > REPORT_IMAGES_TOTAL) return 'full';
    this.sql.exec('INSERT INTO report_images VALUES (?, ?, ?, ?)', id, kept, bytes, now);
    return 'created';
  }

  async reportImage(id: string, n: number) {
    const row = this.sql
      .exec<{ bytes: ArrayBuffer }>('SELECT bytes FROM report_images WHERE report_id = ? AND n = ?', id, n)
      .toArray()[0];
    return row?.bytes ?? null;
  }

  override async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM report_images WHERE created <= ?', now - RETENTION);
    this.sql.exec('DELETE FROM monitor_actions WHERE at <= ?', now - RETAIN);
    this.sql.exec('DELETE FROM monitor_versions WHERE at <= ?', now - RETAIN);
    this.sql.exec('DELETE FROM monitor_bins WHERE at <= ?', now - RETAIN);
    this.sql.exec('DELETE FROM reports WHERE created <= ?', now - RETENTION);
    // a picture is newer than its report: none may outlive it
    this.sql.exec('DELETE FROM report_images WHERE report_id NOT IN (SELECT id FROM reports)');
    this.sql.exec('DELETE FROM report_outcomes WHERE created <= ?', now - RETENTION);
    this.sql.exec('DELETE FROM report_reply_images WHERE created <= ?', now - RETENTION);
    this.sql.exec('DELETE FROM report_erasure WHERE expires <= ?', now);
    await this.recountFiles(now);
    const shares = pruneShares(this.sql, now) ? now + DAY : Number.POSITIVE_INFINITY;
    // (a picture is never older than its report, so the report's time covers it too: SQLite takes five terms here)
    const next = this.sql
      .exec<{ at: number | null }>(
        'SELECT MIN(at) at FROM (SELECT MIN(created) + ? at FROM reports UNION ALL SELECT MIN(created) + ? at FROM report_outcomes UNION ALL SELECT MIN(expires) at FROM report_erasure UNION ALL SELECT MIN(at)+? at FROM monitor_bins UNION ALL SELECT MIN(at)+? at FROM monitor_actions)',
        RETENTION,
        RETENTION,
        RETAIN,
        RETAIN,
      )
      .one().at;
    const recount = fileRecountAt(this.sql);
    const at = Math.min(next ?? Number.POSITIVE_INFINITY, recount ?? Number.POSITIVE_INFINITY, shares);
    if (Number.isFinite(at)) await this.ctx.storage.setAlarm(at);
  }

  async monitorChange(change: MonitorChange) {
    const now = Date.now();
    const updated = this.ctx.storage.transactionSync(() => applyChange(this.sql, change, now));
    if (updated) await this.scheduleCleanup(now + RETAIN);
    return updated;
  }

  async analytics(hours: number) {
    return analytics(this.sql, hours, Date.now());
  }

  /** Seven days of incidents and actions, houses by the day they were created and waiting reports by day. */
  async history() {
    const now = Date.now();
    const houses = this.sql
      .exec<{ day: number; count: number }>(
        `SELECT ${thaiDay('created')} day,COUNT(*) count FROM houses GROUP BY 1 ORDER BY 1 DESC LIMIT ?`,
        HISTORY_DAYS,
      )
      .toArray();
    const reports = this.sql
      .exec<{ day: number; category: string; count: number }>(
        `SELECT ${thaiDay('created')} day,category,COUNT(*) count FROM reports WHERE created>? GROUP BY 1,category ORDER BY 1 DESC`,
        now - RETENTION,
      )
      .toArray();
    return { ...history(this.sql, now), houses, reports };
  }

  async count(values: Counters, version?: string) {
    const now = Date.now();
    addCounters(this.sql, values, now, version);
    await this.scheduleCleanup(Math.floor(now / WINDOW) * WINDOW + RETAIN);
  }

  /** Only house IDs, never user IDs. Ignore out-of-order, retried and deleted-house updates. */
  async occupancy(house: string, version: number, occupied: boolean) {
    this.sql.exec(
      'INSERT INTO monitor_presence SELECT id, ?, ? FROM houses WHERE id=? ON CONFLICT(house) DO UPDATE SET version=excluded.version,occupied=excluded.occupied WHERE excluded.version>version',
      version,
      occupied ? 1 : 0,
      house,
    );
  }

  async live() {
    const now = Date.now(),
      until = Math.floor(now / WINDOW) * WINDOW;
    const houses = this.sql
      .exec<{ house: string }>('SELECT house FROM monitor_presence WHERE occupied=1 ORDER BY house LIMIT 40')
      .toArray()
      .map((r) => r.house);
    const known = this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM monitor_presence WHERE occupied=1').one().n;
    return { houses, known, until, counts: readCounters(this.sql, until - WINDOW, until) };
  }

  /** Houses used since a time, most recent first, for the people view: id and name only. */
  async usedSince(since: number, limit: number) {
    const houses = this.sql
      .exec<{ id: string; name: string }>(
        'SELECT id, name FROM houses WHERE active>=? ORDER BY active DESC LIMIT ?',
        since,
        limit,
      )
      .toArray();
    const used = this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM houses WHERE active>=?', since).one().n;
    return { houses, used };
  }

  async clearReports(sender: string) {
    const expires = Date.now() + DAY;
    await this.scheduleCleanup(expires);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT OR REPLACE INTO report_erasure VALUES (?,?)', sender, expires);
      this.sql.exec('DELETE FROM report_images WHERE report_id IN (SELECT id FROM reports WHERE sender = ?)', sender);
      this.sql.exec('DELETE FROM reports WHERE sender = ?', sender);
      this.sql.exec(
        'DELETE FROM report_reply_images WHERE report_id IN (SELECT id FROM report_outcomes WHERE sender = ?)',
        sender,
      );
      this.sql.exec('DELETE FROM report_outcomes WHERE sender = ?', sender);
    });
  }

  /**
   * Close a report: its message and pictures go now, and only the result (status and the operator's short reply) stays
   * for the reporter, until the report is 30 days old, with up to REPLY_IMAGES pictures of the operator's (kept and
   * erased with the result). False when there is no such report, 'full' when the site's picture space is used up;
   * nothing is closed then.
   */
  async closeReport(id: string, status: 'fixed' | 'wontfix' = 'fixed', reply = '', images: ArrayBuffer[] = []) {
    const now = Date.now();
    const row = this.sql
      .exec<{ sender: string; category: string; created: number }>(
        'SELECT sender, category, created FROM reports WHERE id = ?',
        id,
      )
      .toArray()[0];
    if (!row) return false;
    const added = images.reduce((sum, bytes) => sum + bytes.byteLength, 0);
    if (added && (images.length > REPLY_IMAGES || this.pictureBytes() + added > REPORT_IMAGES_TOTAL)) return 'full';
    await this.scheduleCleanup(row.created + RETENTION);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        'INSERT OR REPLACE INTO report_outcomes VALUES (?, ?, ?, ?, ?, ?, ?)',
        id,
        row.sender,
        row.category,
        status,
        reply,
        row.created,
        now,
      );
      this.sql.exec('DELETE FROM report_images WHERE report_id = ?', id);
      this.sql.exec('DELETE FROM report_reply_images WHERE report_id = ?', id);
      for (const [n, bytes] of images.entries())
        this.sql.exec('INSERT INTO report_reply_images VALUES (?, ?, ?, ?)', id, n, bytes, row.created);
      this.sql.exec('DELETE FROM reports WHERE id = ?', id);
    });
    return true;
  }

  /** The keyed code of whoever sent a waiting report, so that its answer can be mailed (see mail-office.ts). */
  async reportSender(id: string): Promise<string | null> {
    return (
      this.sql.exec<{ sender: string }>('SELECT sender FROM reports WHERE id = ?', id).toArray()[0]?.sender ?? null
    );
  }

  /** One picture of the operator's reply, only for the reporter who made the report. */
  async replyImage(id: string, sender: string, n: number) {
    const row = this.sql
      .exec<{ bytes: ArrayBuffer }>(
        'SELECT i.bytes FROM report_reply_images i JOIN report_outcomes o ON o.id = i.report_id WHERE i.report_id = ? AND o.sender = ? AND i.n = ? AND o.created > ?',
        id,
        sender,
        n,
        Date.now() - RETENTION,
      )
      .toArray()[0];
    return row?.bytes ?? null;
  }

  /** The reports of one reporter, newest first: waiting ones (no text) and closed ones with their result. */
  async myReports(sender: string, max = 20) {
    const since = Date.now() - RETENTION;
    return this.sql
      .exec<{
        id: string;
        category: string;
        status: string;
        reply: string;
        created: number;
        closed: number | null;
        replyImages: number;
      }>(
        "SELECT id, category, 'open' AS status, '' AS reply, created, NULL AS closed, 0 AS replyImages FROM reports WHERE sender = ? AND created > ? UNION ALL SELECT id, category, status, reply, created, closed, (SELECT COUNT(*) FROM report_reply_images WHERE report_id = report_outcomes.id) AS replyImages FROM report_outcomes WHERE sender = ? AND created > ? ORDER BY created DESC, id LIMIT ?",
        sender,
        since,
        sender,
        since,
        max,
      )
      .toArray();
  }

  /** A page of waiting reports for the operator, oldest first. The cursor is `<created>.<id>` of the last one seen. */
  async reportPage(after: string) {
    const since = Date.now() - RETENTION;
    const [at, last] = after ? [Number(after.split('.')[0]), after.split('.')[1] ?? ''] : [0, ''];
    const rows = this.sql
      .exec<{ id: string; category: string; message: string; created: number; images: number }>(
        'SELECT id, category, message, created, (SELECT COUNT(*) FROM report_images WHERE report_id = reports.id) AS images FROM reports WHERE created > ? AND (created > ? OR (created = ? AND id > ?)) ORDER BY created, id LIMIT 26',
        since,
        at,
        at,
        last,
      )
      .toArray();
    const reports = rows.slice(0, 25);
    const tail = reports[reports.length - 1];
    return {
      reports,
      next: rows.length > 25 && tail ? `${tail.created}.${tail.id}` : null,
      pending: this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM reports WHERE created > ?', since).one().n,
    };
  }

  /** Legacy local storage is untrusted. Never wake or create arbitrary SpaceDOs from imported IDs. */
  async registeredHouses(ids: string[]) {
    return ids.filter((id) => this.sql.exec('SELECT 1 FROM houses WHERE id = ?', id).toArray().length > 0);
  }

  /** Keyset pagination stays stable across changes to activity. Exact lookup only visits registered houses. */
  private summary(after: string, id: string, now: number) {
    const ids = id
      ? this.sql
          .exec<{ id: string }>('SELECT id FROM houses WHERE id = ?', id)
          .toArray()
          .map((row) => row.id)
      : this.sql
          .exec<{ id: string }>('SELECT id FROM houses WHERE id > ? ORDER BY id LIMIT 21', after)
          .toArray()
          .map((row) => row.id);
    const disabled = new Set(
      this.sql
        .exec<{ name: string }>('SELECT name FROM disabled')
        .toArray()
        .map((r) => r.name),
    );
    return {
      ids: ids.slice(0, 20),
      next: ids.length > 20 ? ids[19]! : null,
      total: this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM houses').one().n,
      directoryBytes: this.sql.databaseSize,
      musicUnits:
        this.sql
          .exec<{ n: number }>(
            "SELECT n FROM music_quota WHERE day = ? AND k = 'units'",
            new Date(now).toISOString().slice(0, 10),
          )
          .toArray()[0]?.n ?? 0,
      flags: Object.fromEntries(FEATURES.map((k) => [k, !disabled.has(k)])) as Record<Feature, boolean>,
    };
  }

  /** Count the entire open queue. The browser viewer never reads a report body. */
  async monitor(after: string, id: string) {
    const now = Date.now();
    const queue = this.sql
      .exec<{ category: string; count: number; oldest: number }>(
        'SELECT category, COUNT(*) AS count, MIN(created) AS oldest FROM reports WHERE created > ? GROUP BY category ORDER BY oldest',
        now - RETENTION,
      )
      .toArray();
    return { ...this.summary(after, id, now), queue, operations: operations(this.sql, now) };
  }

  async overview(after: string) {
    const now = Date.now();
    const reports = this.sql
      .exec<{ id: string; category: string; message: string; created: number; images: number }>(
        'SELECT id, category, message, created, (SELECT COUNT(*) FROM report_images WHERE report_id = reports.id) AS images FROM reports WHERE created > ? ORDER BY created, id LIMIT 25',
        now - RETENTION,
      )
      .toArray();
    return {
      ...this.summary(after, '', now),
      pending: this.sql.exec<{ n: number }>('SELECT COUNT(*) n FROM reports WHERE created > ?', now - RETENTION).one()
        .n,
      reports,
    };
  }

  /** Count `units` of the site's day and these shares (what is counted, how much, the most a day), all of them or none. */
  private takeMusic(now: number, units: number, shares: [k: string, n: number, max: number][]): boolean {
    const day = new Date(now).toISOString().slice(0, 10);
    const all: typeof shares = [['units', units, MUSIC_UNITS_PER_DAY], ...shares];
    const used = (k: string) =>
      this.sql.exec<{ n: number }>('SELECT n FROM music_quota WHERE day = ? AND k = ?', day, k).toArray()[0]?.n ?? 0;
    if (all.some(([k, n, max]) => used(k) + n > max)) return false;
    this.sql.exec('DELETE FROM music_quota WHERE day <> ?', day);
    for (const [k, n] of all)
      this.sql.exec(
        'INSERT INTO music_quota(day, k, n) VALUES (?, ?, ?) ON CONFLICT(day, k) DO UPDATE SET n = n + excluded.n',
        day,
        k,
        n,
      );
    return true;
  }

  /**
   * Count one YouTube search for this person and address, or say no (false) when the site, the person or the address
   * used up today's share. A search that is refused is not counted.
   */
  async musicSearch(uid: string, ip: string, now = Date.now()): Promise<boolean> {
    return this.takeMusic(now, MUSIC_SEARCH_UNITS, [
      [`uid:${uid}`, 1, MUSIC_SEARCHES_PER_UID],
      ...(ip ? [[`ip:${ip}`, 1, MUSIC_SEARCHES_PER_IP] satisfies [string, number, number]] : []),
    ]);
  }

  /**
   * Count one search the house makes by itself (queue ran out with "add similar songs" on): it needs room in the site's
   * day and in the part of it for such searches, in the house's share and in the share of the person whose action ran the
   * queue out, and counts in all of them (the units once). False when any is used up; a refusal is not counted.
   */
  async musicAutoSearch(house: string, uid: string, now = Date.now()): Promise<boolean> {
    return this.takeMusic(now, MUSIC_SEARCH_UNITS, [
      ['auto', MUSIC_SEARCH_UNITS, MUSIC_AUTO_UNITS_PER_DAY],
      [`house:${house}`, 1, MUSIC_SEARCHES_PER_UID],
      [`uid:${uid}`, 1, MUSIC_SEARCHES_PER_UID],
    ]);
  }

  /**
   * Count the reading of one playlist for this person (their `pl:` share, apart from searches), the part of the site's day
   * for playlists and the site's units, or say no (false) when any is used up. A refusal is not counted.
   */
  async musicPlaylist(uid: string, now = Date.now()): Promise<boolean> {
    return this.takeMusic(now, MUSIC_PLAYLIST_UNITS, [
      ['playlists', MUSIC_PLAYLIST_UNITS, MUSIC_PLAYLIST_UNITS_PER_DAY],
      [`pl:${uid}`, 1, MUSIC_PLAYLISTS_PER_UID],
    ]);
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
    this.sql.exec('DELETE FROM monitor_presence WHERE house=?', id);
    this.sql.exec('DELETE FROM houses WHERE id = ?', id);
  }

  /** Operator migration only. Keyset pagination stays stable as active timestamps change. */
  async nextHouse(after: string): Promise<string | null> {
    return (
      this.sql.exec<{ id: string }>('SELECT id FROM houses WHERE id > ? ORDER BY id LIMIT 1', after).toArray()[0]?.id ??
      null
    );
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
