import { DurableObject } from 'cloudflare:workers';
import {
  type BotStyle,
  CLAIM_AFTER_MS,
  cryptoRng,
  type GameCtx,
  gameOfTable,
  type Result,
  restartState,
  seededRng,
  splitRules,
  type TableMessage,
  type TableRules,
  TableRulesSchema,
  tableMessageSchema,
} from '@tangwong/games';
import {
  MAX_TABLE_WATCHERS,
  parseMessage,
  parseValue,
  RESET_TTL_MS,
  type ResetEnd,
  type ResetRequest,
  type RoundRecord,
  type TableChat,
  type TableReport,
  type TableServerMsg,
} from '@tangwong/protocol';
import * as v from 'valibot';
import { UID_RE } from './auth';
import { rustGame, type ServerGame } from './games-rust';
import { wipeStorage } from './wipe';
import { decodeTable } from './wire';

interface Conn {
  pid: string;
  name: string;
  win: number;
  count: number;
  /** When my last table-chat lines were sent (for the chat rate limit). */
  chat?: number[];
}

export const BOT_NAMES: Record<BotStyle, string> = { easy: 'ไอ้ด่าง', bold: 'พี่หมู', hard: 'ป้าแจ่ม' };
/** More names per style, so two bots of the same kind at one table are told apart. */
const BOT_NAME_POOL: Record<BotStyle, string[]> = {
  easy: ['ไอ้ด่าง', 'น้องเหมียว', 'ตาแก้ว', 'ไอ้จุก'],
  bold: ['พี่หมู', 'เฮียตี๋', 'น้าแดง', 'พี่โต'],
  hard: ['ป้าแจ่ม', 'ลุงเชิด', 'เจ๊ไหม', 'อาจารย์ปุ้ม'],
};
export const BOT_DELAY_MS = 800;
const MAX_CONNECTIONS = 24;
const MAX_MSGS_PER_SEC = 20;
const KEEP_ROUNDS = 200;
/** The table chat keeps this many lines for people who join late. */
const KEEP_CHAT = 100;
/** At most CHAT_BURST lines per CHAT_WINDOW_MS from one connection. */
const CHAT_BURST = 5;
const CHAT_WINDOW_MS = 8000;
/** The house hears about a changed board position at most this often (a bot game moves every BOT_DELAY_MS). */
export const BOARD_REPORT_MS = 600;

const SCHEMA = `CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rounds(round INTEGER PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL);`;

/** Game state is opaque to the host: only the module reads it. */
type State = unknown;
type Fail = { ok: false; code: string };

/**
 * The table host: one Durable Object per table, for every game. The game itself is a pure module from the
 * registry (packages/game-*), chosen by the table id's prefix (pok-1 → pokdeng). The host owns everything
 * with side effects: WebSockets and identity, message validation and rate limits, per-viewer views, alarms for
 * turn timers and bots, the chip escrow in the house bank (chips games), round history for replays, the house
 * league, reports to the house, and rule changes from the owner. See docs/games/README.md.
 *
 * No setInterval or tick loop: the object hibernates between messages and alarms.
 */
export class TableDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private game: ServerGame | null = null;
  private schema: v.GenericSchema<unknown, TableMessage> | null = null;
  private s: State = null;
  private space = 'default';
  private table = '';
  private lastSummary = '';
  private lastBoard = '';
  private lastSentAt = 0;
  private boardTimer = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    const meta = this.kv('meta');
    if (meta) {
      const m = JSON.parse(meta) as { space: string; table: string };
      this.space = m.space;
      this.table = m.table;
      this.bind(m.table);
    }
  }

  private kv(k: string): string | null {
    return this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  /** Load the game this table id belongs to, and its saved state (or a fresh table). */
  private bind(table: string): boolean {
    const g = gameOfTable(table);
    if (!g) return false;
    if (this.game?.id !== g.id) {
      this.game = rustGame(g);
      this.schema = tableMessageSchema(g.messages);
      const saved = this.kv('state');
      this.s = saved ? g.restore(JSON.parse(saved)) : g.setup(g.rules.defaults);
    }
    return true;
  }

  private setMeta(space: string, table: string) {
    if (space === this.space && table === this.table && this.game) return;
    this.space = space;
    this.table = table;
    this.bind(table);
    this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'meta', JSON.stringify({ space, table }));
  }

  private get bank() {
    return this.env.BANK.get(this.env.BANK.idFromName(this.space));
  }

  private get house() {
    return this.env.SPACE.get(this.env.SPACE.idFromName(this.space));
  }

  private get chips(): boolean {
    return this.game?.economy === 'chips';
  }

  private seats() {
    return this.game ? this.game.seats(this.s) : [];
  }

  private seatOf(id: string): number {
    return this.seats().findIndex((x) => x?.id === id);
  }

  private status() {
    return this.game!.status(this.s);
  }

  /** The host's own rules for this table (bots allowed …), kept beside the game's state; defaults when never set. */
  private tableRules(): TableRules {
    const saved = this.kv('table-rules');
    return v.parse(TableRulesSchema, saved ? JSON.parse(saved) : {});
  }

  // ---------- RPC from the house ----------

  /** A person erased their data in this house (leave and erase, or the operator's erasure): their table chat goes. */
  async forget(uid: string): Promise<void> {
    this.sql.exec('DELETE FROM chat WHERE uid = ?', uid);
  }

  /** The house was deleted: end the game and forget the table. Chips go with the house bank. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => {
      this.sql.exec(SCHEMA);
      this.s = this.game ? this.game.setup(this.game.rules.defaults) : null;
      this.space = 'default';
      this.lastSummary = '';
      this.lastBoard = '';
    });
  }

  /**
   * The house (owner or moderator) set this table's rules. `patch` is laid over the rules that will apply next,
   * so a partial change keeps the rest, then checked against the game's schema and limits. Between rounds the
   * game applies them at once; during a round it keeps them until the round ends. The host's own rules in the patch
   * (`bots`, see TableRulesSchema) never reach the game and apply at once. `fresh` starts a new table: anyone left
   * from an earlier table with this id is paid out first.
   */
  async configure(
    space: string,
    table: string,
    patch: Record<string, unknown>,
    fresh = false,
  ): Promise<{ ok: true; pending: boolean; report: TableReport } | Fail> {
    if (fresh) await this.reset();
    this.setMeta(space, table);
    const g = this.game;
    if (!g) return { ok: false, code: 'no_table' };
    const st = this.status();
    const split = splitRules(patch);
    const host = v.safeParse(TableRulesSchema, { ...this.tableRules(), ...split.table });
    if (!host.success) return { ok: false, code: 'bad_rules' };
    const parsed = v.safeParse(g.rules.schema, { ...(st.next ?? st.rules), ...split.game });
    if (!parsed.success) return { ok: false, code: 'bad_rules' };
    const problem = g.rules.check?.(parsed.output);
    if (problem) return { ok: false, code: problem.code };
    // mid-round, rules equal to the ones in force leave nothing waiting (every game checks), so a patch that only
    // changes the host's rules never shows "new rules next round"
    const r = g.apply(this.s, { t: 'rules', rules: parsed.output }, this.gameCtx());
    if (!r.ok) return { ok: false, code: r.code };
    this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'table-rules', JSON.stringify(host.output));
    this.commit(r.state);
    return { ok: true, pending: this.status().next !== null, report: this.summary() };
  }

  /** The house removed this table. Only between rounds; everyone seated gets their chips back. */
  async close(): Promise<{ ok: true } | Fail> {
    if (this.game && this.status().live) return { ok: false, code: 'in_round' };
    this.broadcast({ v: 1, t: 'closed' });
    await this.reset();
    return { ok: true };
  }

  /** Pay every seat its chips back (chips only move when a round settles, so this is the whole stack), then forget all. */
  private async reset() {
    if (this.chips) for (const seat of this.seats()) if (seat) await this.refund(seat.id, seat.chips);
    await this.wipe();
  }

  /** Recent finished rounds for replays (games that keep history). */
  async rounds(limit = 20): Promise<RoundRecord[]> {
    return this.sql
      .exec<{ round: number; at: number; data: string }>(
        'SELECT round, at, data FROM rounds ORDER BY round DESC LIMIT ?',
        Math.min(100, limit),
      )
      .toArray()
      .map((r) => ({ round: r.round, at: r.at, ...(JSON.parse(r.data) as Omit<RoundRecord, 'round' | 'at'>) }));
  }

  /** Test and admin helper: the full state never leaves the object except through this RPC. */
  async debugState(): Promise<unknown> {
    return this.s;
  }

  /** Test helper: replace the state (e.g. a crafted hand). */
  async debugSet(s: unknown): Promise<void> {
    this.commit(s);
  }

  // ---------- players ----------

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const space = req.headers.get('x-tw-space');
    const table = req.headers.get('x-tw-table');
    if (space && table) this.setMeta(space, table);
    if (!this.game) return new Response('no such table', { status: 404 });
    if (this.ctx.getWebSockets().length >= MAX_CONNECTIONS) return new Response('table is full', { status: 503 });
    // Identity is set by the Worker after it verified the session cookie and house membership.
    const pid = req.headers.get('x-tw-uid') ?? '';
    if (!UID_RE.test(pid)) return new Response('unauthenticated', { status: 401 });
    let name = 'เพื่อนในก๊วน';
    try {
      name = decodeURIComponent(req.headers.get('x-tw-name') ?? '').slice(0, 24) || name;
    } catch {
      // keep the default
    }
    // bots left sitting on their own (from before this rule, or after a timeout) are cleared before anyone looks
    await this.botsLeaveIfAlone();
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ pid, name, win: Date.now(), count: 0 } satisfies Conn);
    // bytes only for a client that asked (`?bin=1`): an older client never sends them, and would not read them
    const bin = req.headers.get('x-tw-bin') === '1';
    this.send(pair[1], { v: 1, t: 'welcome', you: pid, ...(bin ? { bin: true as const } : {}) });
    this.send(pair[1], { v: 1, t: 'state', view: this.game.view(this.s, pid) });
    this.send(pair[1], { v: 1, t: 'chats', msgs: this.chatHistory() });
    const open = this.resetReq();
    if (open) this.send(pair[1], { v: 1, t: 'resetreq', req: open });
    this.report();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const conn = ws.deserializeAttachment() as Conn;
    const now = Date.now();
    if (now - conn.win > 1000) Object.assign(conn, { win: now, count: 0 });
    conn.count += 1;
    ws.serializeAttachment(conn);
    if (conn.count > MAX_MSGS_PER_SEC) return this.fail(ws, 'rate_limited', 'ส่งข้อความเร็วเกินไป');
    if (!this.game || !this.schema) return this.fail(ws, 'no_table', 'ไม่พบวงนี้');
    // a table frame (opcode OP_TABLE) is the same message as compact bytes: validated by the same schema and size limit
    // (the one bucket above counts every frame, so the opcode picks nothing different here)
    let parsed: ReturnType<typeof parseMessage<NonNullable<typeof this.schema>>>;
    if (typeof message === 'string') parsed = parseMessage(this.schema, message);
    else {
      const body = decodeTable(message);
      if (!body) return this.fail(ws, 'bad_frame', 'รูปแบบข้อความไม่ถูกต้อง ใช้ JSON หรือเฟรมของโต๊ะ');
      parsed = parseValue(this.schema, { ...body, v: 1 });
    }
    if (!parsed.ok) return this.fail(ws, 'bad_message', parsed.error);
    const { v: _envelope, ...m } = parsed.msg;
    const seats = this.seats();
    const me = this.seatOf(conn.pid);
    const seat = typeof m.seat === 'number' ? m.seat : -1;
    switch (m.t) {
      case 'say':
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่วงก่อน');
        return this.broadcast({ v: 1, t: 'say', seat: me, text: String(m.text) });
      case 'chat':
        return this.chat(ws, conn, String(m.text));
      case 'throw':
        if (me < 0 || !seats[seat]) return this.fail(ws, 'bad_target', 'ไม่มีคนนั่งที่นั่งนี้');
        return this.broadcast({ v: 1, t: 'throw', from: me, seat, item: m.item as never });
      case 'sit': {
        if (me >= 0) return this.fail(ws, 'already_seated', 'คุณนั่งอยู่ที่วงแล้ว');
        const at = this.seatFor(seats, seat);
        if (at === null) return this.fail(ws, 'seat_taken', 'มีคนนั่งที่นี่แล้ว');
        return this.seat(ws, at, conn.pid, conn.name, null);
      }
      case 'leave': {
        const chips = me >= 0 ? seats[me]!.chips : 0;
        if (this.act({ t: 'leave', id: conn.pid }, ws)) await this.refund(conn.pid, chips);
        await this.botsLeaveIfAlone();
        return;
      }
      case 'claimWin': {
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่วงก่อน');
        const st = this.status();
        if (!st.live || st.deadline !== null)
          return this.fail(ws, 'cannot_claim', 'ขอชนะได้ระหว่างเล่นในวงที่ไม่จำกัดเวลาเท่านั้น');
        const away = this.syncAway();
        const now = Date.now();
        const gone = seats.find(
          (x, i) => x && i !== me && !x.bot && away[x.id] !== undefined && now - away[x.id]! >= CLAIM_AFTER_MS,
        );
        if (!gone) return this.fail(ws, 'not_away', 'อีกฝั่งยังไม่หายไปเกิน 5 นาที');
        this.act({ t: 'resign', id: gone.id }, ws);
        return;
      }
      case 'reset': {
        // spectators have no say: only people seated here ask or answer
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่วงก่อน');
        return this.resetVote(conn, (m.op as 'ask' | 'yes' | 'no' | 'end' | undefined) ?? 'ask');
      }
      case 'addBot': {
        if (!this.tableRules().bots) return this.fail(ws, 'bots_off', 'วงนี้เล่นกับคนเท่านั้น เพิ่มบอทไม่ได้');
        if (me < 0) return this.fail(ws, 'not_seated', 'นั่งที่วงก่อนเพิ่มบอท');
        const at = this.seatFor(seats, seat);
        if (at === null) return this.fail(ws, 'seat_taken', 'มีคนนั่งที่นี่แล้ว');
        const style = m.style as BotStyle;
        const taken = new Set(seats.map((x) => x?.name));
        const name = BOT_NAME_POOL[style].find((x) => !taken.has(x)) ?? `${BOT_NAMES[style]} ${at + 1}`;
        return this.seat(ws, at, `bot:${style}-${at}`, name, style);
      }
      case 'kickBot': {
        const bot = seats[seat];
        if (me < 0 || !bot?.bot) return this.fail(ws, 'not_a_bot', 'ที่นั่งนี้ไม่ใช่บอท');
        if (this.act({ t: 'leave', id: bot.id }, ws)) await this.refund(bot.id, bot.chips);
        return;
      }
      case 'start': {
        await this.dropAbsent();
        const ctx = this.gameCtx();
        // bots get ready first (Pok Deng: they bet); nothing is kept unless the round really starts
        let next = this.s;
        for (const a of this.game.bot?.beforeStart?.(next, ctx) ?? []) {
          const r = this.game.apply(next, a, ctx);
          if (r.ok) next = r.state;
        }
        const r = this.game.apply(next, { t: 'start', id: conn.pid }, ctx);
        if (!r.ok) return this.fail(ws, r.code, r.message);
        this.commit(r.state);
        return;
      }
      default:
        // the game's own messages: the player is always the connection's identity
        this.act({ ...m, id: conn.pid }, ws);
    }
  }

  /**
   * "เริ่มใหม่": a fresh game under the rules that apply next, with everybody back in the seat they had (bots too).
   * Chips games keep each seat's escrow as it is: chips only move when a round settles, so the stakes of the round
   * that was cut short stay with their owners. Nothing is recorded as a finished round.
   */
  private restart(by: string) {
    const offset = Number(this.kv('round-offset') ?? 0) + this.status().round;
    this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'round-offset', String(offset));
    const next = restartState(this.game!, this.s, this.gameCtx()) as State;
    if (this.resetReq()) this.setResetReq(null);
    // the fresh state is also "before" for `finished`, so cutting a round short never settles or records anything
    this.s = next;
    this.commit(next);
    this.broadcast({ v: 1, t: 'restarted', name: by });
  }

  /** The open "start over" request (kept in `kv`, so it survives the object sleeping between messages). */
  private resetReq(): ResetRequest | null {
    const raw = this.kv('reset-req');
    return raw ? (JSON.parse(raw) as ResetRequest) : null;
  }

  private setResetReq(req: ResetRequest | null, ended?: { reason: ResetEnd; name: string }) {
    if (req) this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'reset-req', JSON.stringify(req));
    else this.sql.exec('DELETE FROM kv WHERE k = ?', 'reset-req');
    this.broadcast({ v: 1, t: 'resetreq', req, ...(ended ? { ended } : {}) });
    this.schedule();
  }

  /** The people (not bots) seated now: bots agree on their own. */
  private seatedHumans() {
    return this.seats()
      .filter((x) => x && !x.bot)
      .map((x) => ({ uid: x!.id, name: x!.name }));
  }

  /**
   * "เริ่มใหม่" needs every seated person to agree (bots agree by themselves). One request is open per table: asking
   * again while it is open counts as a yes. Any no, the asker withdrawing, the time running out or a change of who is
   * seated drops it (see `checkReset`).
   */
  private resetVote(conn: Conn, op: 'ask' | 'yes' | 'no' | 'end') {
    const open = this.resetReq();
    if (op === 'end') {
      if (open && open.by === conn.pid) this.setResetReq(null, { reason: 'cancel', name: conn.name });
      return;
    }
    if (op === 'no') {
      if (open?.voters.some((x) => x.uid === conn.pid)) this.setResetReq(null, { reason: 'no', name: conn.name });
      return;
    }
    if (!open) {
      const voters = this.seatedHumans().map((x) => ({ ...x, yes: x.uid === conn.pid }));
      if (voters.every((x) => x.yes)) return this.restart(conn.name);
      return this.setResetReq({ by: conn.pid, voters, until: Date.now() + RESET_TTL_MS });
    }
    // 'yes' (or a second 'ask'): the vote of a person who is on the list
    const mine = open.voters.find((x) => x.uid === conn.pid);
    if (!mine) return;
    mine.yes = true;
    if (open.voters.every((x) => x.yes))
      return this.restart(open.voters.find((x) => x.uid === open.by)?.name ?? conn.name);
    this.setResetReq(open);
  }

  /** Drops the open request when the seated people are no longer the ones asked, or when its time is up. */
  private checkReset() {
    const open = this.resetReq();
    if (!open) return;
    const asker = open.voters.find((x) => x.uid === open.by)?.name ?? '';
    const now = new Set(this.seatedHumans().map((x) => x.uid));
    const same = now.size === open.voters.length && open.voters.every((x) => now.has(x.uid));
    if (!same) return this.setResetReq(null, { reason: 'left', name: asker });
    if (Date.now() >= open.until) this.setResetReq(null, { reason: 'timeout', name: asker });
  }

  /** The last lines of the table chat, oldest first. */
  private chatHistory(): TableChat[] {
    return this.sql
      .exec<TableChat & Record<string, SqlStorageValue>>(
        'SELECT id, at, uid, name, text FROM chat ORDER BY id DESC LIMIT ?',
        KEEP_CHAT,
      )
      .toArray()
      .reverse();
  }

  /** A line of table chat: only the sockets connected to this table get it (seated or watching). */
  private chat(ws: WebSocket, conn: Conn, text: string) {
    const now = Date.now();
    const recent = (conn.chat ?? []).filter((t) => now - t < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_BURST) return this.fail(ws, 'rate_limited', 'พิมพ์เร็วไปหน่อย รอสักครู่');
    conn.chat = [...recent, now];
    ws.serializeAttachment(conn);
    const id = this.sql
      .exec<{ id: number }>(
        'INSERT INTO chat(at, uid, name, text) VALUES (?, ?, ?, ?) RETURNING id',
        now,
        conn.pid,
        conn.name,
        text,
      )
      .one().id;
    this.sql.exec('DELETE FROM chat WHERE id <= ?', id - KEEP_CHAT);
    this.broadcast({ v: 1, t: 'chat', msg: { id, at: now, uid: conn.pid, name: conn.name, text } });
  }

  /**
   * The seat to give for a request of `seat`: that one when free (the game still checks it is a real seat); null when
   * taken, unless the game's seats are only an order, where the next free one will do (null when the table is full).
   */
  private seatFor(seats: readonly unknown[], seat: number): number | null {
    if (!seats[seat]) return seat;
    if (!this.game?.anySeat) return null;
    const free = seats.findIndex((x) => !x);
    return free < 0 ? null : free;
  }

  /** Seat a person or a bot, taking the buy-in into escrow first in chips games (and returning it if refused). */
  private async seat(ws: WebSocket, seat: number, id: string, name: string, bot: BotStyle | null) {
    let chips = 0;
    if (this.chips) {
      const buy = await this.bank.buyIn({
        table: this.table,
        account: id,
        amount: this.game!.buyIn!(this.status().rules),
        key: `buyin:${crypto.randomUUID()}`,
      });
      if (!buy.ok) return this.fail(ws, buy.code ?? 'no_chips', 'ชิปไม่พอ ลองรับเงินเดือนรายวันก่อน');
      chips = buy.chips;
    }
    if (!this.act({ t: 'sit', seat, id, name, chips, bot }, ws)) await this.refund(id, chips);
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    // the house hears at once that this person is no longer looking at the table (their seat stays mid-round)
    this.closing.add(ws);
    try {
      this.report();
    } finally {
      this.closing.delete(ws);
    }
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // already closed
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011);
  }

  /** The people seated here with no socket to the table, and since when (ms): `{ uid: since }`. Kept in `kv`. */
  private syncAway(): Record<string, number> {
    const online = this.online();
    const saved = this.kv('away');
    const before: Record<string, number> = saved ? JSON.parse(saved) : {};
    const now = Date.now();
    const next: Record<string, number> = {};
    for (const x of this.seats()) if (x && !x.bot && !online.has(x.id)) next[x.id] = before[x.id] ?? now;
    if (JSON.stringify(next) !== JSON.stringify(before))
      this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'away', JSON.stringify(next));
    return next;
  }

  /** Sockets that are being closed: they no longer count as someone being at the table. */
  private readonly closing = new WeakSet<WebSocket>();

  /** The people who have the table open right now. */
  private online(): Set<string> {
    return new Set(
      this.ctx
        .getWebSockets()
        .filter((ws) => !this.closing.has(ws))
        .map((ws) => (ws.deserializeAttachment() as Conn).pid),
    );
  }

  /** The people with the table open and no seat, once each (a second tab does not count twice), the first MAX_TABLE_WATCHERS. */
  private watchers(seats: ReturnType<TableDO['seats']>): { uid: string; name: string }[] {
    const seated = new Set(seats.flatMap((x) => (x && !x.bot ? [x.id] : [])));
    const seen = new Map<string, string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (this.closing.has(ws)) continue;
      const c = ws.deserializeAttachment() as Conn;
      if (!seated.has(c.pid) && !seen.has(c.pid)) seen.set(c.pid, c.name);
    }
    return [...seen].slice(0, MAX_TABLE_WATCHERS).map(([uid, name]) => ({ uid, name }));
  }

  /** Before a new round, people who closed the table (and are not connected) give their seat back. */
  private async dropAbsent() {
    if (!this.game || this.status().live) return;
    const online = this.online();
    for (const seat of this.seats()) {
      if (!seat || seat.bot || online.has(seat.id)) continue;
      if (this.act({ t: 'leave', id: seat.id }, null)) await this.refund(seat.id, seat.chips);
    }
    await this.botsLeaveIfAlone();
  }

  /**
   * Bots only play with people: once the last person has left the seats (between rounds), the bots get up
   * too and their chips go back, so the next person finds a fresh, empty table.
   */
  private async botsLeaveIfAlone() {
    if (!this.game || this.status().live) return;
    const seats = this.seats();
    if (seats.some((x) => x && !x.bot)) return;
    for (const bot of seats) {
      if (!bot?.bot) continue;
      if (this.act({ t: 'leave', id: bot.id }, null)) await this.refund(bot.id, bot.chips);
    }
  }

  /** Bots act and turn timers expire here. */
  override async alarm(): Promise<void> {
    if (!this.game) return;
    this.checkReset();
    const ctx = this.gameCtx();
    const bot = this.game.bot?.step(this.s, ctx);
    if (bot && this.act(bot, null)) return;
    const deadline = this.status().deadline;
    if (deadline !== null && ctx.now >= deadline) {
      // A rejected timeout cannot be retried at the same expired deadline.
      if (!this.act({ t: 'timeout' }, null)) await this.ctx.storage.deleteAlarm();
      return;
    }
    // A restored board can have a bot to move but no legal action. Once step
    // returns null, only the deadline can advance this unchanged state.
    // A rejected action has already scheduled its retry in act().
    if (!bot && deadline !== null) await this.ctx.storage.setAlarm(deadline);
  }

  private gameCtx(): GameCtx {
    return { rng: cryptoRng(), now: Date.now() };
  }

  private act(action: unknown, ws: WebSocket | null): boolean {
    const r: Result<State> = this.game!.apply(this.s, action as never, this.gameCtx());
    if (!r.ok) {
      if (ws) this.fail(ws, r.code, r.message);
      else {
        console.error(JSON.stringify({ msg: 'table action rejected', table: this.table, code: r.code }));
        this.schedule();
      }
      return false;
    }
    this.commit(r.state);
    return true;
  }

  private commit(next: State) {
    const g = this.game!;
    const prev = this.s;
    this.s = next;
    this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'state', JSON.stringify(next));
    const done = g.finished?.(prev, next, this.table) ?? null;
    if (done) {
      // a restart starts the game's own count again; the stored number goes on, so no earlier replay is overwritten
      const n = done.round + Number(this.kv('round-offset') ?? 0);
      this.sql.exec(
        'INSERT OR REPLACE INTO rounds(round, at, data) VALUES (?, ?, ?)',
        n,
        Date.now(),
        JSON.stringify(done.record),
      );
      this.sql.exec('DELETE FROM rounds WHERE round <= ?', n - KEEP_ROUNDS);
      if (this.chips && done.results.length && this.space !== 'default')
        this.ctx.waitUntil(
          this.bank
            .recordRound({ key: done.key, results: done.results })
            .catch((e: unknown) => console.error(JSON.stringify({ msg: 'recordRound failed', error: String(e) }))),
        );
    }
    this.report(prev);
    const sockets = this.ctx.getWebSockets();
    const project = sockets.length > 1 ? g.prepareViews?.(next) : undefined;
    for (const ws of sockets) {
      const conn = ws.deserializeAttachment() as Conn;
      this.send(ws, { v: 1, t: 'state', view: project ? project(conn.pid) : g.view(next, conn.pid) });
    }
    this.checkReset();
    this.schedule();
  }

  private summary(): TableReport {
    const g = this.game!;
    const st = this.status();
    const seats = this.seats();
    // the host's rules ride along with the game's (they never wait for a round, so `next` has the same ones)
    const host = this.tableRules();
    const away = this.syncAway();
    const watchers = this.watchers(seats);
    return {
      table: this.table,
      game: g.id,
      phase: st.phase,
      live: st.live,
      round: st.round,
      // a person's uid rides along so every screen can tag who plays what above their head (bots have none)
      players: seats
        .filter((x) => x !== null)
        .map((x) => ({
          name: x.name,
          bot: !!x.bot,
          ...(x.bot ? {} : { uid: x.id }),
          ...(!x.bot && away[x.id] !== undefined ? { away: true as const, awayAt: away[x.id] } : {}),
        })),
      seats: seats.length,
      ...(watchers.length ? { watchers } : {}),
      rules: { ...st.rules, ...host },
      next: st.next && { ...st.next, ...host },
      ...(g.position ? { board: g.position(this.s) } : {}),
    };
  }

  /**
   * Tell the house who sits here and the rules, only when it changed. A change of the board position alone is
   * throttled (at most one report per BOARD_REPORT_MS, the latest position wins); anything else goes at once, with
   * the position as it is then, so the end of a game is never late.
   */
  private report(previous?: State) {
    if (this.space === 'default' || !this.game) return;
    const summary = this.summary();
    const { board, ...rest } = summary;
    const key = JSON.stringify(rest);
    if (key === this.lastSummary && (board ?? '') === this.lastBoard) return;
    const now = Date.now();
    if (key === this.lastSummary && now - this.lastSentAt < BOARD_REPORT_MS) {
      if (!this.boardTimer) {
        this.boardTimer = true;
        const wait = BOARD_REPORT_MS - (now - this.lastSentAt);
        this.ctx.waitUntil(
          new Promise<void>((done) =>
            setTimeout(() => {
              this.boardTimer = false;
              this.report();
              done();
            }, wait),
          ),
        );
      }
      return;
    }
    this.lastSummary = key;
    this.lastBoard = board ?? '';
    this.lastSentAt = now;
    this.ctx.waitUntil(
      this.house
        .tableUpdate(
          summary,
          summary.live && previous !== undefined && !this.game.status(previous).live ? now : undefined,
        )
        .catch((e: unknown) => console.error(JSON.stringify({ msg: 'tableUpdate failed', error: String(e) }))),
    );
  }

  private schedule() {
    if (!this.game) return;
    const now = Date.now();
    // A search bot only needs to solve its position when the alarm actually fires.
    const bot = this.game.bot;
    const due = bot?.due ? bot.due(this.s) : bot?.step(this.s, { rng: seededRng(0), now });
    let at: number | null = due ? now + BOT_DELAY_MS : null;
    const deadline = this.status().deadline;
    if (deadline !== null) at = at === null ? deadline : Math.min(at, deadline);
    const ask = this.resetReq()?.until;
    if (ask !== undefined) at = at === null ? ask : Math.min(at, ask);
    if (at === null) void this.ctx.storage.deleteAlarm();
    else void this.ctx.storage.setAlarm(at);
  }

  private async refund(account: string, chips: number) {
    if (this.chips && chips > 0)
      await this.bank.cashOut({ table: this.table, account, amount: chips, key: `cashout:${crypto.randomUUID()}` });
  }

  private send(ws: WebSocket, msg: TableServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket closing; the client resyncs on reconnect
    }
  }

  private broadcast(msg: TableServerMsg) {
    const text = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
      } catch {
        // ignore closed sockets
      }
    }
  }

  private fail(ws: WebSocket, code: string, message: string) {
    this.send(ws, { v: 1, t: 'error', code, message });
  }
}
