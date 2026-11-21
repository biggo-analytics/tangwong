import { DurableObject } from 'cloudflare:workers';
import {
  cryptoRng,
  DG_MAX_STROKES,
  type DrawGuessState,
  defaultTableName,
  dgDeadline,
  dgGuess,
  dgInitial,
  dgJoin,
  dgLeave,
  dgSkip,
  dgStart,
  dgStop,
  dgTick,
  dgView,
  GAMES,
  gameById,
  gameOfTable,
  STARTER_TABLES,
  tableIdsOf,
} from '@tangwong/games';
import {
  KEEP_MEET_CHAT,
  MAX_WB_STROKES,
  MEET_ZONE,
  type MeetAction,
  type MeetChat,
  type MeetPerson,
  type MeetState,
  meetApply,
  meetRestore,
  meetView,
} from '@tangwong/meeting';
import {
  type ChatMsg,
  DEFAULT_LOOK,
  decodeMove,
  encodeRelay,
  GAME_LABELS,
  type HouseEvent,
  type HouseInfo,
  type HouseView,
  type Look,
  LookSchema,
  MAX_SPACE_MESSAGE_BYTES,
  type Member,
  type Note,
  type PeerInfo,
  parseMessage,
  type Role,
  type Rsvp,
  type SharedFile,
  type SpaceClientMsg,
  SpaceClientSchema,
  type SpaceServerMsg,
  type Stroke,
  type TableConf,
  type TableReport,
  type TableSummary,
} from '@tangwong/protocol';
import * as v from 'valibot';
import { directory, tableStub, wipeHouseParts } from './house-wipe';
import { lineBotEnabled, linePush, whenText } from './line';
import { wipeStorage } from './wipe';

interface Peer extends PeerInfo {
  win: number;
  count: number;
  rwin: number;
  rcount: number;
  lastMove: number;
}

export const MAX_PEERS = 50;
/** Interest radius for movement relay (world px). */
export const INTEREST_RADIUS = 640;
/** Near-chat radius (world px); voice uses the same radius on the client. */
export const NEAR_RADIUS = 160;
/** People inside a private zone hear (and near-chat with) only each other: the whisper room and the meeting room. */
export const PRIVATE_ZONES = new Set(['whisper', MEET_ZONE]);
const SPAWN = { x: 344, y: 404 };
const MOVE_MIN_GAP_MS = 100; // 10 Hz ceiling; clients send ≤ 8 Hz
const MAX_MSGS_PER_SEC = 20;
const MAX_RTC_PER_SEC = 80; // ICE candidates arrive in bursts
const KEEP_CHAT = 300;
const KEEP_NOTES = 60;
const KEEP_STROKES = 800;
const MAX_EVENTS = 30;
const EVENT_HORIZON_MS = 60 * 86_400_000;

/** Houses from before table settings (and new houses) run the first table of every starter game. */
const DEFAULT_TABLES: TableConf[] = STARTER_TABLES.map((table) => ({
  table,
  game: gameOfTable(table)!.id,
  name: defaultTableName(table),
}));
/** What the house shows for a table nobody has opened yet: the game's own empty table. */
function emptyReport(c: TableConf): TableReport | null {
  const g = gameById(c.game);
  if (!g) return null;
  const s = g.setup(g.rules.defaults);
  const st = g.status(s);
  return {
    table: c.table,
    game: g.id,
    phase: st.phase,
    live: false,
    round: 0,
    players: [],
    seats: g.seats(s).length,
    rules: st.rules,
    next: null,
  };
}
/** Phases in which tables reported before `live` existed were between rounds. */
const OLD_IDLE_PHASES = ['waiting', 'settled', 'handover', 'matchover'];

const dist = (a: PeerInfo, b: PeerInfo) => Math.hypot(a.x - b.x, a.y - b.y);
/** Same rule as voice: private zones only hear themselves; elsewhere it is distance. */
export function canHear(a: PeerInfo, b: PeerInfo): boolean {
  if (PRIVATE_ZONES.has(a.zone) || PRIVATE_ZONES.has(b.zone)) return a.zone === b.zone;
  return dist(a, b) <= NEAR_RADIUS;
}

/** Interfaces have no index signature; SqlStorage rows need one. */
type Plain<T> = { [K in keyof T]: T[K] };
type MemberRow = { uid: string; name: string; look: string; role: Role; joined: number; banned: number };
type ChatRow = Omit<ChatMsg, 'file'> & { file: string | null };
type MeetMsg = Extract<SpaceClientMsg, { t: `mt.${string}` }>;
const isMeetMsg = (m: SpaceClientMsg): m is MeetMsg => m.t.startsWith('mt.');

/** Schema changes after v0, applied in order and recorded in kv('schema'). Never edit a shipped entry. */
const MIGRATIONS = [
  `ALTER TABLE chat ADD COLUMN file TEXT;
   ALTER TABLE chat ADD COLUMN fid TEXT;
   CREATE INDEX IF NOT EXISTS chat_fid ON chat(fid);
   CREATE TABLE IF NOT EXISTS dg_strokes(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);`,
  'ALTER TABLE events ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;',
  'CREATE TABLE IF NOT EXISTS meet_strokes(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);',
  'CREATE TABLE IF NOT EXISTS meet_chat(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);',
];
/** LINE group reminder before a scheduled game. */
export /** Record activity at most this often (each record also tells the house directory). */
const ACTIVE_STEP_MS = 6 * 3_600_000;
const REMIND_BEFORE_MS = 30 * 60_000;

const SCHEMA = `CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS members(uid TEXT PRIMARY KEY, name TEXT NOT NULL, look TEXT NOT NULL, role TEXT NOT NULL, joined INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, scope TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, color INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, game TEXT NOT NULL, at INTEGER NOT NULL, note TEXT NOT NULL, rsvp TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS strokes(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tables(tbl TEXT PRIMARY KEY, data TEXT NOT NULL);`;

/**
 * One house (บ้านของก๊วน): membership and roles, presence, movement relay within an interest area,
 * chat with history, WebRTC signalling, bulletin board, schedule with RSVPs, whiteboard and table summaries.
 * Event-driven only, so it hibernates when idle.
 */
export class SpaceDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    this.migrate();
  }

  private migrate() {
    const row = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'schema'").toArray()[0];
    const from = row ? Number(row.v) : 0;
    if (from >= MIGRATIONS.length) return;
    this.ctx.storage.transactionSync(() => {
      for (const step of MIGRATIONS.slice(from)) this.sql.exec(step);
      this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('schema', ?)", String(MIGRATIONS.length));
    });
  }

  // ---------- membership (RPC from the Worker) ----------
  private house(): HouseInfo | null {
    const row = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'house'").toArray()[0];
    return row ? (JSON.parse(row.v) as HouseInfo) : null;
  }

  private memberRow(uid: string): MemberRow | undefined {
    return this.sql.exec<MemberRow>('SELECT * FROM members WHERE uid = ?', uid).toArray()[0];
  }

  private toMember(r: MemberRow): Member {
    return { uid: r.uid, name: r.name, look: parseLook(r.look), role: r.role, joined: r.joined };
  }

  async create(p: {
    id: string;
    name: string;
    owner: { uid: string; name: string; look: Look };
  }): Promise<HouseView | null> {
    if (this.house()) return null;
    const house: HouseInfo = { id: p.id, name: p.name, owner: p.owner.uid, created: Date.now() };
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("INSERT INTO kv(k, v) VALUES ('house', ?)", JSON.stringify(house));
      this.sql.exec(
        "INSERT INTO members(uid, name, look, role, joined) VALUES (?, ?, ?, 'owner', ?)",
        p.owner.uid,
        p.owner.name,
        JSON.stringify(p.owner.look),
        house.created,
      );
    });
    await this.touch(house.created);
    return this.view(p.owner.uid);
  }

  async member(uid: string): Promise<{ exists: boolean; banned: boolean; member: Member | null }> {
    const exists = this.house() !== null;
    const r = exists ? this.memberRow(uid) : undefined;
    if (r && !r.banned) await this.touch();
    return { exists, banned: !!r?.banned, member: r && !r.banned ? this.toMember(r) : null };
  }

  async members(): Promise<Member[]> {
    return this.sql
      .exec<MemberRow>('SELECT * FROM members WHERE banned = 0 ORDER BY joined')
      .toArray()
      .map((r) => this.toMember(r));
  }

  /** House details for a member. Refreshes the member's display name and look from their session. */
  async view(uid: string, profile?: { name: string; look: Look }): Promise<HouseView | null> {
    const house = this.house();
    const row = this.memberRow(uid);
    if (!house || !row || row.banned) return null;
    if (profile && (profile.name !== row.name || JSON.stringify(profile.look) !== row.look))
      this.sql.exec(
        'UPDATE members SET name = ?, look = ? WHERE uid = ?',
        profile.name,
        JSON.stringify(profile.look),
        uid,
      );
    return { ...house, role: row.role, members: await this.members() };
  }

  async join(p: { uid: string; name: string; look: Look }): Promise<HouseView | null> {
    if (!this.house()) return null;
    const row = this.memberRow(p.uid);
    if (row?.banned) return null;
    if (!row)
      this.sql.exec(
        "INSERT INTO members(uid, name, look, role, joined) VALUES (?, ?, ?, 'member', ?)",
        p.uid,
        p.name,
        JSON.stringify(p.look),
        Date.now(),
      );
    return this.view(p.uid, p);
  }

  /** Leave (by === target) or kick (owner/mod). Kicks ban the member and close their connections. */
  async remove(by: string, target: string, ban: boolean): Promise<{ ok: true } | { ok: false; code: string }> {
    const actor = this.memberRow(by);
    const victim = this.memberRow(target);
    if (!actor || actor.banned || !victim || victim.banned) return { ok: false, code: 'no_member' };
    if (victim.role === 'owner') return { ok: false, code: 'cannot_remove_owner' };
    if (by !== target) {
      if (actor.role === 'member' || (actor.role === 'mod' && victim.role !== 'member'))
        return { ok: false, code: 'not_allowed' };
    }
    if (ban) this.sql.exec("UPDATE members SET banned = 1, role = 'member' WHERE uid = ?", target);
    else this.sql.exec('DELETE FROM members WHERE uid = ?', target);
    for (const { ws, p } of this.peers()) {
      if (p.uid !== target) continue;
      this.send(ws, { v: 1, t: 'kicked' });
      try {
        ws.close(4003, ban ? 'kicked' : 'left');
      } catch {
        // already closing
      }
      this.broadcast({ v: 1, t: 'leave', sid: p.sid }, p.sid);
    }
    return { ok: true };
  }

  /**
   * A member leaves and erases what they wrote here: chat, notes, events they created and their replies
   * to other events. Whiteboard strokes carry no author and stay. Files are removed by the caller.
   */
  async forget(uid: string): Promise<{ ok: true } | { ok: false; code: string }> {
    const row = this.memberRow(uid);
    if (!row || row.banned) return { ok: false, code: 'no_member' };
    if (row.role === 'owner') return { ok: false, code: 'owner_cannot_leave' };
    this.eraseContent(uid);
    const left = await this.remove(uid, uid, false);
    if (left.ok) this.broadcast({ v: 1, t: 'purge', uid });
    return left;
  }

  /** Chat, notes, events and replies to other events written by `uid`. */
  private eraseContent(uid: string) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM chat WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM meet_chat WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM notes WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM events WHERE uid = ?', uid);
      const replied = this.sql
        .exec<{ id: number; rsvp: string }>('SELECT id, rsvp FROM events WHERE rsvp LIKE ?', `%"${uid}"%`)
        .toArray();
      for (const e of replied) {
        const rsvp = JSON.parse(e.rsvp) as Record<string, string>;
        delete rsvp[uid];
        this.sql.exec('UPDATE events SET rsvp = ? WHERE id = ?', JSON.stringify(rsvp), e.id);
      }
    });
    this.meetAct({ t: 'forget', uid }, { inRoom: false, staff: true });
    this.scheduleAlarm();
  }

  /** The owner hands the house to another member and stays on as a moderator. */
  async transfer(by: string, target: string): Promise<{ ok: true } | { ok: false; code: string }> {
    const house = this.house();
    const actor = this.memberRow(by);
    const next = this.memberRow(target);
    if (!house || actor?.role !== 'owner') return { ok: false, code: 'owner_only' };
    if (!next || next.banned || next.uid === by) return { ok: false, code: 'no_member' };
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE members SET role = 'mod' WHERE uid = ?", by);
      this.sql.exec("UPDATE members SET role = 'owner' WHERE uid = ?", target);
      this.sql.exec("UPDATE kv SET v = ? WHERE k = 'house'", JSON.stringify({ ...house, owner: target }));
    });
    for (const [uid, role] of [
      [by, 'mod'],
      [target, 'owner'],
    ] as const) {
      for (const { ws, p } of this.peers())
        if (p.uid === uid) {
          p.role = role;
          ws.serializeAttachment(p);
        }
      this.broadcast({ v: 1, t: 'role', uid, role });
    }
    return { ok: true };
  }

  /** Owner only: disconnect everyone and erase the house. The Worker then wipes its tables, bank and files. */
  async destroy(by: string, name: string): Promise<{ ok: true } | { ok: false; code: string }> {
    const house = this.house();
    if (!house) return { ok: false, code: 'no_house' };
    if (this.memberRow(by)?.role !== 'owner') return { ok: false, code: 'owner_only' };
    if (name.trim() !== house.name) return { ok: false, code: 'name_mismatch' };
    await this.eraseHouse('owner');
    return { ok: true };
  }

  // ---------- activity, idle expiry and operator tools ----------
  private idleMs(): number {
    const days = Number(this.env.HOUSE_IDLE_DAYS);
    return (Number.isFinite(days) && days >= 1 ? days : 90) * 86_400_000;
  }

  /** When a member last used the house (the creation time for houses from before this was recorded). */
  private lastActive(): number {
    return Number(this.kv('active') ?? this.house()?.created ?? 0);
  }

  /** A member used the house: push the idle deadline back and tell the directory, at most every few hours. */
  private async touch(now = Date.now()) {
    const house = this.house();
    if (!house || now - Number(this.kv('active') ?? 0) < ACTIVE_STEP_MS) return;
    this.setKv('active', String(now));
    this.scheduleAlarm();
    try {
      await directory(this.env).touch({ id: house.id, name: house.name, created: house.created, active: now });
    } catch (e) {
      console.error(JSON.stringify({ msg: 'directory touch failed', house: house.id, error: String(e) }));
    }
  }

  /** Erase the house when nobody has come in for HOUSE_IDLE_DAYS and nobody is inside right now. */
  async expireIfIdle(now = Date.now()): Promise<boolean> {
    if (!this.house() || this.ctx.getWebSockets().length > 0 || now < this.lastActive() + this.idleMs()) return false;
    await this.eraseHouse('idle');
    return true;
  }

  /** Disconnect everyone and erase the house with its tables, chips and files, then drop it from the directory. */
  private async eraseHouse(reason: 'owner' | 'idle' | 'admin') {
    const house = this.house();
    if (!house) return;
    await wipeHouseParts(this.env, house.id);
    await wipeStorage(this.ctx, () => {
      this.sql.exec(SCHEMA);
      this.migrate();
    });
    await directory(this.env).remove(house.id);
    console.log(JSON.stringify({ msg: 'house erased', house: house.id, reason }));
  }

  /** Operator: a summary without any chat or member details. */
  async adminInfo(): Promise<(HouseInfo & { active: number; members: number; banned: number; online: number }) | null> {
    const house = this.house();
    if (!house) return null;
    const count = (banned: 0 | 1) =>
      this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM members WHERE banned = ?', banned).one().n;
    return {
      ...house,
      active: this.lastActive(),
      members: count(0),
      banned: count(1),
      online: this.ctx.getWebSockets().length,
    };
  }

  /** Operator: erase the whole house. */
  async adminErase(): Promise<boolean> {
    if (!this.house()) return false;
    await this.eraseHouse('admin');
    return true;
  }

  /**
   * Operator: carry out an erasure request (PDPA section 33), including for people who were removed and can no
   * longer reach the house. A ban stays in force, but under a neutral name.
   */
  async adminForget(uid: string): Promise<{ ok: true } | { ok: false; code: string }> {
    if (!this.house()) return { ok: false, code: 'no_house' };
    const row = this.memberRow(uid);
    if (row?.role === 'owner') return { ok: false, code: 'owner_cannot_leave' };
    if (row && !row.banned) return this.forget(uid);
    this.eraseContent(uid);
    if (row)
      this.sql.exec(
        'UPDATE members SET name = ?, look = ? WHERE uid = ?',
        'ลบข้อมูลแล้ว',
        JSON.stringify(DEFAULT_LOOK),
        uid,
      );
    this.broadcast({ v: 1, t: 'purge', uid });
    return { ok: true };
  }

  async setRole(by: string, target: string, role: Exclude<Role, 'owner'>) {
    const actor = this.memberRow(by);
    const victim = this.memberRow(target);
    if (actor?.role !== 'owner') return { ok: false as const, code: 'owner_only' };
    if (!victim || victim.banned || victim.role === 'owner') return { ok: false as const, code: 'no_member' };
    this.sql.exec('UPDATE members SET role = ? WHERE uid = ?', role, target);
    for (const { ws, p } of this.peers())
      if (p.uid === target) {
        p.role = role;
        ws.serializeAttachment(p);
      }
    return { ok: true as const };
  }

  // ---------- card tables ----------
  /** The tables this house runs. Houses from before table settings run one Pok Deng and one Dummy table. */
  private tableConfs(): TableConf[] {
    const raw = this.kv('tables');
    // a game this build no longer installs keeps its tables stored but out of the list
    return (raw ? (JSON.parse(raw) as TableConf[]) : DEFAULT_TABLES).filter((c) => gameById(c.game));
  }

  private saveTableConfs(list: TableConf[]) {
    const key = (c: TableConf) => `${GAMES.findIndex((g) => g.id === c.game)}:${c.table}`;
    this.setKv('tables', JSON.stringify([...list].sort((a, b) => (key(a) < key(b) ? -1 : 1))));
  }

  /** Whether the house runs this table (the Worker checks before connecting anyone to it). */
  async hasTable(table: string): Promise<boolean> {
    return this.tableConfs().some((c) => c.table === table);
  }

  /** Table DOs report who is seated and their rules so the house can list its tables. */
  async tableUpdate(report: TableReport): Promise<void> {
    this.sql.exec('INSERT OR REPLACE INTO tables(tbl, data) VALUES (?, ?)', report.table, JSON.stringify(report));
    if (this.tableConfs().some((c) => c.table === report.table)) this.broadcastTables();
  }

  private broadcastTables() {
    this.broadcast({ v: 1, t: 'tables', tables: this.tableList() });
  }

  private tableList(): TableSummary[] {
    const reports = new Map(
      this.sql
        .exec<{ tbl: string; data: string }>('SELECT tbl, data FROM tables')
        .toArray()
        .map((r) => [r.tbl, JSON.parse(r.data) as Partial<TableReport>]),
    );
    // reports saved before table settings carry no rules (nor `live`): the table still runs the defaults then
    return this.tableConfs().map((c) => {
      const r = {
        ...emptyReport(c),
        ...reports.get(c.table),
        table: c.table,
        game: c.game,
        name: c.name,
      } as TableSummary;
      return typeof r.live === 'boolean' ? r : { ...r, live: !OLD_IDLE_PHASES.includes(r.phase) };
    });
  }

  private isStaff(uid: string): boolean {
    const row = this.memberRow(uid);
    return !!row && !row.banned && row.role !== 'member';
  }

  /** Hand rules to a table object, and keep its report so the list is right before the table reports itself. */
  private async configureTable(
    house: string,
    c: TableConf,
    rules: Record<string, unknown>,
    fresh: boolean,
  ): Promise<{ ok: true; pending: boolean } | { ok: false; code: string }> {
    const r = await tableStub(this.env, house, c.table).configure(house, c.table, rules, fresh);
    if (!r.ok) return r;
    this.sql.exec('INSERT OR REPLACE INTO tables(tbl, data) VALUES (?, ?)', c.table, JSON.stringify(r.report));
    return { ok: true, pending: r.pending };
  }

  /**
   * Owner or moderator: open another table. It takes the first free id for its game and starts clean.
   * Table changes run one at a time, so two people adding at once never get the same table.
   */
  addTable(
    by: string,
    game: string,
    name: string | undefined,
    rules: Record<string, unknown> | undefined,
  ): Promise<{ ok: true; table: TableSummary } | { ok: false; code: string }> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const house = this.house();
      if (!house) return { ok: false, code: 'no_house' };
      if (!this.isStaff(by)) return { ok: false, code: 'not_allowed' };
      const g = gameById(game);
      if (!g) return { ok: false, code: 'no_game' };
      const list = this.tableConfs();
      const id = tableIdsOf(g).find((t) => !list.some((c) => c.table === t));
      if (!id) return { ok: false, code: 'too_many_tables' };
      const conf: TableConf = { table: id, game, name: name ?? defaultTableName(id) };
      const r = await this.configureTable(house.id, conf, rules ?? {}, true);
      if (!r.ok) return r;
      this.saveTableConfs([...list, conf]);
      this.broadcastTables();
      return { ok: true, table: this.tableList().find((t) => t.table === id)! };
    });
  }

  /** Owner or moderator: rename a table or change its rules. Rules changed mid-round wait for the round to end. */
  editTable(
    by: string,
    table: string,
    patch: { name?: string | undefined; rules?: Record<string, unknown> | undefined },
  ): Promise<{ ok: true; table: TableSummary; pending: boolean } | { ok: false; code: string }> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const house = this.house();
      if (!house) return { ok: false, code: 'no_house' };
      if (!this.isStaff(by)) return { ok: false, code: 'not_allowed' };
      const list = this.tableConfs();
      const conf = list.find((c) => c.table === table);
      if (!conf) return { ok: false, code: 'no_table' };
      let pending = false;
      if (patch.rules) {
        const r = await this.configureTable(house.id, conf, patch.rules, false);
        if (!r.ok) return r;
        pending = r.pending;
      }
      if (patch.name !== undefined && patch.name !== conf.name)
        this.saveTableConfs(list.map((c) => (c.table === table ? { ...c, name: patch.name! } : c)));
      this.broadcastTables();
      return { ok: true, table: this.tableList().find((t) => t.table === table)!, pending };
    });
  }

  /** Owner or moderator: close a table between rounds. Everyone seated gets their chips back. */
  removeTable(by: string, table: string): Promise<{ ok: true } | { ok: false; code: string }> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const house = this.house();
      if (!house) return { ok: false, code: 'no_house' };
      if (!this.isStaff(by)) return { ok: false, code: 'not_allowed' };
      const list = this.tableConfs();
      const conf = list.find((c) => c.table === table);
      if (!conf) return { ok: false, code: 'no_table' };
      if (list.length === 1) return { ok: false, code: 'last_table' };
      const r = await tableStub(this.env, house.id, table).close();
      if (!r.ok) return r;
      this.saveTableConfs(list.filter((c) => c.table !== table));
      this.sql.exec('DELETE FROM tables WHERE tbl = ?', table);
      this.broadcastTables();
      return { ok: true };
    });
  }

  /** FileDO stored a new upload: announce it in the house chat. */
  async shareFile(file: SharedFile): Promise<void> {
    const at = Date.now();
    const row = this.sql
      .exec<{ id: number }>(
        "INSERT INTO chat(uid, name, text, scope, at, file, fid) VALUES (?, ?, ?, 'all', ?, ?, ?) RETURNING id",
        file.uid,
        file.by,
        file.name,
        at,
        JSON.stringify(file),
        file.id,
      )
      .one();
    const msg: ChatMsg = { id: row.id, uid: file.uid, name: file.by, text: file.name, scope: 'all', at, file };
    this.broadcast({ v: 1, t: 'chat', msg });
  }

  /** Files were deleted or expired: drop their chat announcements everywhere. */
  async filesRemoved(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    for (const id of ids) this.sql.exec('DELETE FROM chat WHERE fid = ?', id);
    this.broadcast({ v: 1, t: 'file.del', ids });
  }

  // ---------- LINE group ----------
  private kv(k: string): string | null {
    return this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  private setKv(k: string, value: string | null) {
    if (value === null) this.sql.exec('DELETE FROM kv WHERE k = ?', k);
    else this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', k, value);
  }

  async lineInfo(): Promise<{ linked: boolean; name: string }> {
    return { linked: this.kv('line') !== null, name: this.house()?.name ?? '' };
  }

  /** Link (group id) or unlink (null) the house's LINE group. */
  async setLineGroup(group: string | null): Promise<string> {
    this.setKv('line', group);
    this.scheduleAlarm();
    return this.house()?.name ?? '';
  }

  private houseUrl(): string {
    const origin = this.kv('origin');
    const house = this.house();
    return origin && house ? `${origin}/h/${house.id}` : '';
  }

  private notifyLine(text: string) {
    const group = this.kv('line');
    if (!group || !lineBotEnabled(this.env)) return;
    this.ctx.waitUntil(linePush(this.env, group, text));
  }

  private sendReminders(now: number) {
    if (!this.kv('line') || !lineBotEnabled(this.env)) return;
    const due = this.sql
      .exec<{ id: number }>(
        'SELECT id FROM events WHERE reminded = 0 AND at <= ? AND at > ? ORDER BY at',
        now + REMIND_BEFORE_MS,
        now - 5 * 60_000,
      )
      .toArray();
    for (const { id } of due) {
      this.sql.exec('UPDATE events SET reminded = 1 WHERE id = ?', id);
      const ev = this.event(id);
      if (!ev) continue;
      const names = new Map(
        this.sql
          .exec<{ uid: string; name: string }>('SELECT uid, name FROM members')
          .toArray()
          .map((m) => [m.uid, m.name]),
      );
      const coming = Object.entries(ev.rsvp)
        .filter(([, r]) => r === 'yes')
        .map(([uid]) => names.get(uid))
        .filter(Boolean);
      const mins = Math.max(1, Math.round((ev.at - now) / 60_000));
      this.notifyLine(
        `⏰ อีก ${mins} นาที วง${GAME_LABELS[ev.game]} ${whenText(ev.at)}${ev.note ? `\n${ev.note}` : ''}\nมาแน่: ${coming.join(', ') || '-'}\n${this.houseUrl()}`,
      );
    }
  }

  /** One alarm serves draw & guess timers and LINE reminders: wake at whichever comes first. */
  private scheduleAlarm() {
    const times: number[] = [];
    const dg = dgDeadline(this.dg());
    if (dg !== null) times.push(dg);
    if (this.kv('line') && lineBotEnabled(this.env)) {
      const next = this.sql
        .exec<{ at: number | null }>('SELECT MIN(at) AS at FROM events WHERE reminded = 0 AND at > ?', Date.now())
        .one().at;
      if (next !== null) times.push(Math.max(Date.now() + 1000, next - REMIND_BEFORE_MS));
    }
    if (this.house()) times.push(this.lastActive() + this.idleMs());
    if (times.length) void this.ctx.storage.setAlarm(Math.min(...times));
    else void this.ctx.storage.deleteAlarm();
  }

  // ---------- draw & guess ----------
  private dg(): DrawGuessState {
    const row = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'dg'").toArray()[0];
    return row ? (JSON.parse(row.v) as DrawGuessState) : dgInitial();
  }

  private dgStrokes(): Stroke[] {
    return this.sql
      .exec<{ data: string }>('SELECT data FROM dg_strokes ORDER BY id')
      .toArray()
      .map((r) => JSON.parse(r.data) as Stroke);
  }

  /** Save, wake up at the next deadline, and send every peer their own view (only some may see the word). */
  private dgCommit(prev: DrawGuessState, next: DrawGuessState) {
    if (next === prev) return;
    this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('dg', ?)", JSON.stringify(next));
    const newTurn =
      next.phase === 'draw' && (prev.phase !== 'draw' || prev.turn !== next.turn || prev.word !== next.word);
    if (newTurn) {
      this.sql.exec('DELETE FROM dg_strokes');
      this.broadcast({ v: 1, t: 'dg.clear' });
    }
    this.scheduleAlarm();
    for (const { ws, p } of this.peers()) this.send(ws, { v: 1, t: 'dg', game: dgView(next, p.uid) });
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    if (await this.expireIfIdle(now)) return;
    const prev = this.dg();
    this.dgCommit(prev, dgTick(prev, now, cryptoRng()));
    this.sendReminders(now);
    this.scheduleAlarm();
  }

  private dgMessage(
    ws: WebSocket,
    me: Peer,
    m: Extract<v.InferOutput<typeof SpaceClientSchema>, { t: `dg.${string}` }>,
  ) {
    const s = this.dg();
    const now = Date.now();
    const staff = me.role === 'owner' || me.role === 'mod';
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code: `dg_${code}` });
    switch (m.t) {
      case 'dg.join': {
        const r = dgJoin(s, me.uid, me.name);
        if (!r.ok) return fail(r.code);
        this.dgCommit(s, r.state);
        return this.send(ws, { v: 1, t: 'dg', game: dgView(r.state, me.uid) });
      }
      case 'dg.leave':
        return this.dgCommit(s, dgLeave(s, me.uid, now));
      case 'dg.start': {
        const r = dgStart(s, me.uid, m.laps, now, cryptoRng());
        return r.ok ? this.dgCommit(s, r.state) : fail(r.code);
      }
      case 'dg.skip': {
        const r = dgSkip(s, me.uid, now, cryptoRng());
        return r.ok ? this.dgCommit(s, r.state) : fail(r.code);
      }
      case 'dg.stop': {
        const r = dgStop(s, me.uid, staff);
        return r.ok ? this.dgCommit(s, r.state) : fail(r.code);
      }
      case 'dg.stroke':
      case 'dg.clear': {
        if (s.phase !== 'draw' || s.drawer !== me.uid) return fail('not_drawer');
        if (m.t === 'dg.clear') {
          this.sql.exec('DELETE FROM dg_strokes');
          return this.broadcast({ v: 1, t: 'dg.clear' });
        }
        const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM dg_strokes').one().n;
        if (n >= DG_MAX_STROKES) return fail('too_many_strokes');
        this.sql.exec('INSERT INTO dg_strokes(data) VALUES (?)', JSON.stringify(m.stroke));
        return this.broadcast({ v: 1, t: 'dg.stroke', stroke: m.stroke }, me.sid);
      }
      case 'dg.guess': {
        const r = dgGuess(s, me.uid, m.text, now);
        if (!r.ok) return fail(r.code);
        // A correct guess is announced without the word.
        this.broadcast({
          v: 1,
          t: 'dg.guess',
          uid: me.uid,
          name: me.name,
          text: r.correct ? '' : m.text,
          ok: r.correct,
        });
        return this.dgCommit(s, r.state);
      }
    }
  }

  // ---------- meeting room ----------
  private meet(): MeetState {
    const raw = this.kv('meet');
    return meetRestore(raw ? (JSON.parse(raw) as Partial<MeetState>) : null);
  }

  private meetStrokes(): Stroke[] {
    return this.sql
      .exec<{ data: string }>('SELECT data FROM meet_strokes ORDER BY id')
      .toArray()
      .map((r) => JSON.parse(r.data) as Stroke);
  }

  private meetChat(): MeetChat[] {
    return this.sql
      .exec<Plain<MeetChat>>('SELECT id, uid, name, text, at FROM meet_chat ORDER BY id DESC LIMIT ?', KEEP_MEET_CHAT)
      .toArray()
      .reverse();
  }

  /** Run one meeting action; when the state changes, save it and show it to the whole house. */
  private meetAct(action: MeetAction, who: { inRoom: boolean; staff: boolean }): string | null {
    const s = this.meet();
    const r = meetApply(s, action, { now: Date.now(), rng: cryptoRng(), ...who });
    if (!r.ok) return r.code;
    if (r.state !== s) {
      this.setKv('meet', JSON.stringify(r.state));
      this.broadcast({ v: 1, t: 'mt', meet: meetView(r.state, Date.now()) });
    }
    return null;
  }

  /** People standing in the meeting room in the order they came in, once each (one may have two tabs open). */
  private inMeeting(): MeetPerson[] {
    const seen = new Set<string>();
    return this.peers()
      .map(({ p }) => p)
      .sort((x, y) => x.sid - y.sid)
      .filter((p) => p.zone === MEET_ZONE && !seen.has(p.uid) && seen.add(p.uid))
      .map((p) => ({ uid: p.uid, name: p.name }));
  }

  /** `uid` is no longer in the meeting room on any connection: lower their hand. */
  private leftMeeting(uid: string, except: WebSocket | null) {
    if (this.peers().some(({ ws, p }) => ws !== except && p.uid === uid && p.zone === MEET_ZONE)) return;
    this.meetAct({ t: 'away', uid }, { inRoom: false, staff: false });
  }

  /** Only the people in the room draw on (and hear about) the meeting whiteboard. */
  private toRoom(msg: SpaceServerMsg, exceptSid?: number) {
    const text = JSON.stringify(msg);
    for (const { ws, p } of this.peers()) if (p.zone === MEET_ZONE && p.sid !== exceptSid) this.sendRaw(ws, text);
  }

  private meetMessage(ws: WebSocket, me: Peer, m: MeetMsg) {
    const fail = (code: string) => this.send(ws, { v: 1, t: 'error', code: `mt_${code}` });
    const inRoom = me.zone === MEET_ZONE;
    const by: MeetPerson = { uid: me.uid, name: me.name };
    let action: MeetAction;
    switch (m.t) {
      case 'mt.wb.sync':
        return this.send(ws, { v: 1, t: 'mt.strokes', strokes: this.meetStrokes() });
      case 'mt.chat.sync':
        if (!inRoom) return fail('not_in_room');
        return this.send(ws, { v: 1, t: 'mt.chats', msgs: this.meetChat() });
      case 'mt.chat': {
        if (!inRoom) return fail('not_in_room');
        const msg = this.sql
          .exec<Plain<MeetChat>>(
            'INSERT INTO meet_chat(uid, name, text, at) VALUES (?, ?, ?, ?) RETURNING id, uid, name, text, at',
            me.uid,
            me.name,
            m.text,
            Date.now(),
          )
          .one();
        if (msg.id % 50 === 0) this.sql.exec('DELETE FROM meet_chat WHERE id <= ?', msg.id - KEEP_MEET_CHAT);
        return this.toRoom({ v: 1, t: 'mt.chat', msg });
      }
      case 'mt.stroke': {
        if (!inRoom) return fail('not_in_room');
        const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM meet_strokes').one().n;
        if (n >= MAX_WB_STROKES) return fail('board_full');
        this.sql.exec('INSERT INTO meet_strokes(data) VALUES (?)', JSON.stringify(m.stroke));
        return this.toRoom({ v: 1, t: 'mt.stroke', stroke: m.stroke }, me.sid);
      }
      case 'mt.wb.clear':
        if (!inRoom) return fail('not_in_room');
        this.sql.exec('DELETE FROM meet_strokes');
        return this.toRoom({ v: 1, t: 'mt.wb.clear' });
      case 'mt.start':
        action = { t: 'start', by, present: this.inMeeting(), shuffle: m.shuffle, secs: m.secs };
        break;
      case 'mt.next':
        action = { t: 'next', by };
        break;
      case 'mt.skip':
        action = { t: 'skip', by };
        break;
      case 'mt.join':
        action = { t: 'join', by };
        break;
      case 'mt.end':
        action = { t: 'end', by };
        break;
      case 'mt.update':
        action = { t: 'update', by, yesterday: m.yesterday, today: m.today, blockers: m.blockers };
        break;
      case 'mt.add':
        action = { t: 'add', by, list: m.list, text: m.text, who: m.who };
        break;
      case 'mt.done':
        action = { t: 'done', by, id: m.id, done: m.done };
        break;
      case 'mt.del':
        action = { t: 'del', by, id: m.id };
        break;
      case 'mt.hand':
        action = { t: 'hand', by, up: m.up };
        break;
      case 'mt.hands.clear':
        action = { t: 'hands.clear', by };
        break;
      case 'mt.config':
        action = { t: 'config', daily: m.daily, days: m.days, turnSecs: m.turnSecs };
        break;
    }
    const code = this.meetAct(action, { inRoom, staff: me.role !== 'member' });
    if (code) fail(code);
  }

  // ---------- realtime ----------
  private peers(): { ws: WebSocket; p: Peer }[] {
    return this.ctx.getWebSockets().map((ws) => ({ ws, p: ws.deserializeAttachment() as Peer }));
  }

  private nextSid(): number {
    const used = new Set(this.peers().map(({ p }) => p.sid));
    const row = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'sid'").toArray()[0];
    let sid = row ? Number(row.v) : 0;
    do sid = (sid % 65_535) + 1;
    while (used.has(sid));
    this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('sid', ?)", String(sid));
    return sid;
  }

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const house = this.house();
    const uid = req.headers.get('x-tw-uid') ?? '';
    const row = this.memberRow(uid);
    if (!house || !row || row.banned) return new Response('not a member', { status: 403 });
    if (this.ctx.getWebSockets().length >= MAX_PEERS) return new Response('house is full', { status: 503 });
    const origin = req.headers.get('x-tw-origin');
    if (origin && /^https?:\/\/[^/]+$/.test(origin) && origin !== this.kv('origin')) this.setKv('origin', origin);
    await this.touch();
    const name = safeDecode(req.headers.get('x-tw-name')) || row.name;
    const look = parseLook(req.headers.get('x-tw-look') ?? row.look);
    const sid = this.nextSid();
    const peer: Peer = {
      sid,
      uid,
      name,
      look,
      role: row.role,
      ...SPAWN,
      dir: 'down',
      zone: 'yard',
      status: 'free',
      mic: false,
      cam: false,
      share: false,
      sit: false,
      lock: false,
      call: false,
      win: Date.now(),
      count: 0,
      rwin: Date.now(),
      rcount: 0,
      lastMove: 0,
    };
    const others = this.peers().map(({ p }) => info(p));
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(peer);
    this.send(server, {
      v: 1,
      t: 'welcome',
      sid,
      house,
      role: row.role,
      peers: others,
      chat: this.recentChat(),
      notes: this.notes(),
      events: this.events(),
      strokes: this.strokes(),
      tables: this.tableList(),
      dg: dgView(this.dg(), uid),
      dgStrokes: this.dgStrokes(),
      meet: meetView(this.meet(), Date.now()),
    });
    this.broadcast({ v: 1, t: 'join', peer: info(peer) }, sid);
    return new Response(null, { status: 101, webSocket: client });
  }

  private recentChat(): ChatMsg[] {
    return this.sql
      .exec<ChatRow>(
        "SELECT id, uid, name, text, scope, at, file FROM chat WHERE scope = 'all' ORDER BY id DESC LIMIT 60",
      )
      .toArray()
      .reverse()
      .map(({ file, ...m }) => (file ? { ...m, file: JSON.parse(file) as SharedFile } : m));
  }

  private notes(): Note[] {
    return this.sql
      .exec<Plain<Note>>('SELECT id, uid, name, text, color, at FROM notes ORDER BY id DESC LIMIT ?', KEEP_NOTES)
      .toArray();
  }

  private events(): HouseEvent[] {
    return this.sql
      .exec<Omit<HouseEvent, 'rsvp'> & { rsvp: string }>(
        'SELECT id, uid, name, game, at, note, rsvp FROM events WHERE at >= ? ORDER BY at LIMIT ?',
        Date.now() - 6 * 3_600_000,
        MAX_EVENTS,
      )
      .toArray()
      .map((r) => ({ ...r, rsvp: JSON.parse(r.rsvp) as Record<string, Rsvp> }));
  }

  private event(id: number): HouseEvent | null {
    const r = this.sql
      .exec<Omit<HouseEvent, 'rsvp'> & { rsvp: string }>(
        'SELECT id, uid, name, game, at, note, rsvp FROM events WHERE id = ?',
        id,
      )
      .toArray()[0];
    return r ? { ...r, rsvp: JSON.parse(r.rsvp) as Record<string, Rsvp> } : null;
  }

  private strokes(): Stroke[] {
    return this.sql
      .exec<{ data: string }>('SELECT data FROM strokes ORDER BY id')
      .toArray()
      .map((r) => JSON.parse(r.data) as Stroke);
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const me = ws.deserializeAttachment() as Peer;
    const now = Date.now();
    if (typeof message !== 'string') {
      const move = decodeMove(message);
      if (!move || now - me.lastMove < MOVE_MIN_GAP_MS) return;
      Object.assign(me, move, { lastMove: now });
      ws.serializeAttachment(me);
      const frame = encodeRelay(me.sid, move);
      for (const { ws: other, p } of this.peers())
        if (p.sid !== me.sid && dist(p, me) <= INTEREST_RADIUS) this.sendRaw(other, frame);
      return;
    }
    const isRtc = message.startsWith('{"v":1,"t":"rtc"');
    if (isRtc) {
      if (now - me.rwin > 1000) Object.assign(me, { rwin: now, rcount: 0 });
      me.rcount += 1;
    } else {
      if (now - me.win > 1000) Object.assign(me, { win: now, count: 0 });
      me.count += 1;
    }
    ws.serializeAttachment(me);
    if (me.count > MAX_MSGS_PER_SEC || me.rcount > MAX_RTC_PER_SEC)
      return this.send(ws, { v: 1, t: 'error', code: 'rate_limited' });
    const parsed = parseMessage(SpaceClientSchema, message, MAX_SPACE_MESSAGE_BYTES);
    if (!parsed.ok) return this.send(ws, { v: 1, t: 'error', code: 'bad_message' });
    const m = parsed.msg;
    const staff = me.role === 'owner' || me.role === 'mod';
    if (isMeetMsg(m)) return this.meetMessage(ws, me, m);
    switch (m.t) {
      case 'chat': {
        const row = this.sql
          .exec<{ id: number }>(
            'INSERT INTO chat(uid, name, text, scope, at) VALUES (?, ?, ?, ?, ?) RETURNING id',
            me.uid,
            me.name,
            m.text,
            m.scope,
            now,
          )
          .one();
        if (row.id % 50 === 0) this.sql.exec('DELETE FROM chat WHERE id <= ?', row.id - KEEP_CHAT);
        const msg: ChatMsg = { id: row.id, uid: me.uid, name: me.name, text: m.text, scope: m.scope, at: now };
        for (const { ws: other, p } of this.peers())
          if (m.scope === 'all' || p.sid === me.sid || canHear(p, me)) this.send(other, { v: 1, t: 'chat', msg });
        return;
      }
      case 'say':
        return this.broadcast({ v: 1, t: 'say', sid: me.sid, text: m.text });
      case 'state': {
        const { v: _v, t: _t, ...st } = m;
        const wasInMeeting = me.zone === MEET_ZONE;
        // Only someone inside a private zone can lock it.
        Object.assign(me, st, { lock: st.lock && PRIVATE_ZONES.has(st.zone) });
        ws.serializeAttachment(me);
        const { zone, status, mic, cam, share, sit, lock, call } = me;
        this.broadcast({ v: 1, t: 'state', sid: me.sid, zone, status, mic, cam, share, sit, lock, call });
        if (wasInMeeting && zone !== MEET_ZONE) this.leftMeeting(me.uid, null);
        return;
      }
      case 'throw':
        if (!this.peers().some(({ p }) => p.sid === m.to))
          return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
        return this.broadcast({ v: 1, t: 'throw', from: me.sid, to: m.to, item: m.item });
      case 'emote':
        return this.broadcast({ v: 1, t: 'emote', sid: me.sid, e: m.e });
      case 'knock': {
        const target = this.peers().find(({ p }) => p.sid === m.to);
        if (target) this.send(target.ws, { v: 1, t: 'knock', from: me.sid });
        return;
      }
      case 'rtc': {
        const target = this.peers().find(({ p }) => p.sid === m.to);
        if (!target) return this.send(ws, { v: 1, t: 'error', code: 'no_target' });
        return this.send(target.ws, { v: 1, t: 'rtc', from: me.sid, data: m.data });
      }
      case 'note.add': {
        const note = this.sql
          .exec<Plain<Note>>(
            'INSERT INTO notes(uid, name, text, color, at) VALUES (?, ?, ?, ?, ?) RETURNING id, uid, name, text, color, at',
            me.uid,
            me.name,
            m.text,
            m.color,
            now,
          )
          .one();
        this.sql.exec('DELETE FROM notes WHERE id <= ?', note.id - KEEP_NOTES);
        return this.broadcast({ v: 1, t: 'note', note });
      }
      case 'note.del': {
        const r = this.sql.exec<{ uid: string }>('SELECT uid FROM notes WHERE id = ?', m.id).toArray()[0];
        if (!r || (r.uid !== me.uid && !staff)) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        this.sql.exec('DELETE FROM notes WHERE id = ?', m.id);
        return this.broadcast({ v: 1, t: 'note.del', id: m.id });
      }
      case 'event.add': {
        if (m.at < now - 3_600_000 || m.at > now + EVENT_HORIZON_MS)
          return this.send(ws, { v: 1, t: 'error', code: 'bad_time' });
        const upcoming = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM events WHERE at >= ?', now).one().n;
        if (upcoming >= MAX_EVENTS) return this.send(ws, { v: 1, t: 'error', code: 'too_many_events' });
        const row = this.sql
          .exec<{ id: number }>(
            'INSERT INTO events(uid, name, game, at, note, rsvp) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
            me.uid,
            me.name,
            m.game,
            m.at,
            m.note,
            JSON.stringify({ [me.uid]: 'yes' }),
          )
          .one();
        this.sql.exec('DELETE FROM events WHERE at < ?', now - 7 * 86_400_000);
        // Starting within the reminder window: the announcement below is the reminder.
        if (m.at - now <= REMIND_BEFORE_MS) this.sql.exec('UPDATE events SET reminded = 1 WHERE id = ?', row.id);
        const event = this.event(row.id);
        if (event) this.broadcast({ v: 1, t: 'event', event });
        this.notifyLine(
          `📅 ${me.name} นัดวง${GAME_LABELS[m.game]} ${whenText(m.at)}${m.note ? `\n${m.note}` : ''}\nตอบว่ามาไม่มาในบ้าน: ${this.houseUrl()}`,
        );
        this.scheduleAlarm();
        return;
      }
      case 'event.rsvp': {
        const event = this.event(m.id);
        if (!event) return this.send(ws, { v: 1, t: 'error', code: 'no_event' });
        event.rsvp[me.uid] = m.rsvp;
        this.sql.exec('UPDATE events SET rsvp = ? WHERE id = ?', JSON.stringify(event.rsvp), m.id);
        return this.broadcast({ v: 1, t: 'event', event });
      }
      case 'event.del': {
        const event = this.event(m.id);
        if (!event || (event.uid !== me.uid && !staff)) return this.send(ws, { v: 1, t: 'error', code: 'not_allowed' });
        this.sql.exec('DELETE FROM events WHERE id = ?', m.id);
        this.scheduleAlarm();
        return this.broadcast({ v: 1, t: 'event.del', id: m.id });
      }
      case 'wb.stroke': {
        const row = this.sql
          .exec<{ id: number }>('INSERT INTO strokes(data) VALUES (?) RETURNING id', JSON.stringify(m.stroke))
          .one();
        if (row.id % 100 === 0) this.sql.exec('DELETE FROM strokes WHERE id <= ?', row.id - KEEP_STROKES);
        return this.broadcast({ v: 1, t: 'wb.stroke', stroke: m.stroke, sid: me.sid }, me.sid);
      }
      case 'wb.clear':
        this.sql.exec('DELETE FROM strokes');
        return this.broadcast({ v: 1, t: 'wb.clear' });
      default:
        return this.dgMessage(ws, me, m);
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    this.drop(ws, code);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.drop(ws, 1011);
  }

  private drop(ws: WebSocket, code: number) {
    const me = ws.deserializeAttachment() as Peer | null;
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // already closed
    }
    if (!me) return;
    this.broadcast({ v: 1, t: 'leave', sid: me.sid }, me.sid);
    if (me.zone === MEET_ZONE) this.leftMeeting(me.uid, ws);
    // Leave draw & guess once the member has no other open connection.
    const still = this.peers().some(({ ws: other, p }) => other !== ws && p.uid === me.uid);
    if (!still) {
      const s = this.dg();
      this.dgCommit(s, dgLeave(s, me.uid, Date.now()));
    }
  }

  private send(ws: WebSocket, msg: SpaceServerMsg) {
    this.sendRaw(ws, JSON.stringify(msg));
  }

  private sendRaw(ws: WebSocket, data: string | Uint8Array) {
    try {
      ws.send(data);
    } catch {
      // closing socket
    }
  }

  private broadcast(msg: SpaceServerMsg, exceptSid?: number) {
    const text = JSON.stringify(msg);
    for (const { ws, p } of this.peers()) if (p.sid !== exceptSid) this.sendRaw(ws, text);
  }
}

function info(p: Peer): PeerInfo {
  const { win: _w, count: _c, rwin: _rw, rcount: _rc, lastMove: _l, ...rest } = p;
  return rest;
}

function parseLook(raw: string): Look {
  try {
    const r = v.safeParse(LookSchema, JSON.parse(raw));
    if (r.success) return r.output;
  } catch {
    // fall through
  }
  return { skin: 2, hair: 1, style: 'short', shirt: 0, pattern: 'none' };
}

function safeDecode(s: string | null): string {
  if (!s) return '';
  try {
    return decodeURIComponent(s).slice(0, 24);
  } catch {
    return '';
  }
}
