import { DurableObject } from 'cloudflare:workers';
import {
  type BotStyle,
  CLAIM_AFTER_MS,
  cryptoRng,
  type GameCtx,
  gameOfTable,
  type Result,
  restartState,
  type SeatSummary,
  seededRng,
  splitRules,
  type TableMessage,
  type TableRules,
  TableRulesSchema,
  tableMessageSchema,
} from '@tangwong/games';
import {
  CLOSE_DISPLACED,
  CLOSE_SIGNED_OUT,
  MAX_TABLE_WATCHERS,
  parseMessage,
  parseValue,
  RESET_TTL_MS,
  type ResetEnd,
  type ResetRequest,
  type RoundRecord,
  type TableAccess,
  type TableChat,
  type TableReport,
  type TableServerMsg,
  tableAdmits,
} from '@tangwong/protocol';
import * as v from 'valibot';
import { endsLogin, UID_RE } from './auth';
import { rustGame, type ServerGame } from './games-rust';
import { setKv } from './kv';
import { givesWay } from './space-rate';
import { wipeStorage } from './wipe';
import { decodeTable } from './wire';

interface Conn {
  visit?: { code: string; until: number };
  pid: string;
  name: string;
  win: number;
  count: number;
  /** When my last table-chat lines were sent (for the chat rate limit). */
  chat?: number[];
  /** The login this socket was opened with (see signOut); a socket from before it was kept has none. */
  login?: string;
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
/** Chips that are off the table and not yet confirmed by the bank of `house`. */
type Owed = { key: string; house: string; table: string; account: string; amount: number };
const OWED_RETRY_MS = 10_000;
/** Buy-ins one person may ask for in a minute, bots included: the bank keeps every one of them for good. */
const BUY_INS_PER_MIN = 40;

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
  /** When the bots are to move, while one has a move to make (memory only: after hibernation a new delay starts). */
  private botAt: number | null = null;
  private boardTimer = false;
  /** Goes up whenever the table is emptied: a buy-in the bank answers after that goes back to its owner. */
  private emptied = 0;
  /** What the bank still has to pay (`owed` in kv). It is stored in the same step that takes the seat away. */
  private owed: Owed[] = [];
  /** When each person's last buy-ins were (in memory: only a table that is never quiet for long has to count). */
  private readonly buyIns = new Map<string, number[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    // A socket the table has closed stays listed, and may go on sending, until the other end answers the close: one that
    // never does must not count as somebody at the table once this object has slept.
    for (const ws of ctx.getWebSockets()) if (ws.readyState !== WebSocket.OPEN) this.closing.add(ws);
    const owed = this.kv('owed');
    if (owed) this.owed = JSON.parse(owed);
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
    setKv(this.sql, 'meta', JSON.stringify({ space, table }));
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

  private access(): TableAccess | undefined {
    const saved = this.kv('access');
    return saved ? (JSON.parse(saved) as TableAccess) : undefined;
  }

  /** Keep newly admitted members from reading the previous group's chat and replays. */
  private setAccess(next: TableAccess) {
    const before = this.access();
    if (JSON.stringify(before) === JSON.stringify(next)) return false;
    const expanded = !!before?.private && (!next.private || next.allow.some((uid) => !tableAdmits(before, uid)));
    if (expanded) {
      // ID boundaries also cover messages and replays written in the same millisecond as an edit.
      const last = this.sql
        .exec<{ chat: number; replay: number }>(
          'SELECT COALESCE((SELECT MAX(id) FROM chat), 0) AS chat, COALESCE((SELECT MAX(round) FROM rounds), 0) AS replay',
        )
        .one();
      setKv(this.sql, 'access-chat', String(last.chat));
      setKv(this.sql, 'access-round', String(last.replay));
    }
    setKv(this.sql, 'access', next.private || next.deny.length ? JSON.stringify(next) : null);
    return expanded;
  }

  // ---------- RPC from the house ----------

  /** A person erased their data in this house (leave and erase, or the operator's erasure): their table chat goes. */
  async forget(uid: string): Promise<void> {
    this.sql.exec('DELETE FROM chat WHERE uid = ?', uid);
    this.removeAccess(uid, true);
  }

  private removeAccess(uid: string, erase = false) {
    const access = this.access();
    if (access)
      this.setAccess({
        ...access,
        allow: access.allow.filter((x) => x !== uid),
        deny: erase ? access.deny.filter((x) => x !== uid) : access.deny,
      });
  }

  /**
   * The house let this person go (kicked, or they left): their sockets close now. Between rounds their seat goes too and
   * its chips return to the bank. In a round the seat plays on as someone away, and is given back before the next one.
   */
  async letGo(uid: string): Promise<void> {
    this.removeAccess(uid);
    this.hangUp(4003, 'left', (c) => c.pid === uid);
    if (this.game && !this.status().live) {
      const chips = this.seats().find((x) => x?.id === uid)?.chips;
      if (chips !== undefined && this.act({ t: 'leave', id: uid }, null)) await this.refund(uid, chips);
      await this.botsLeaveIfAlone();
    }
    this.report();
  }

  /** This account signed out (see endsLogin): the screens it has open here close now. Its seat stays. */
  async signOut(uid: string, out: string | number): Promise<void> {
    if (this.hangUp(CLOSE_SIGNED_OUT, 'signed out', (c) => c.pid === uid && endsLogin(out, c.login))) this.report();
  }

  /** Close the sockets `which` picks; true when there was one. */
  private hangUp(code: number, reason: string, which: (c: Conn, ws: WebSocket) => boolean): boolean {
    const going = this.people().filter(({ ws, c }) => which(c, ws));
    for (const { ws } of going) {
      this.closing.add(ws);
      try {
        ws.close(code, reason);
      } catch {
        // already closed
      }
    }
    return going.length > 0;
  }

  async endVisit(uid: string, code: string) {
    if (this.hangUp(4003, 'visit ended', (c) => c.pid === uid && c.visit?.code === code)) {
      if (!this.chips && this.game && !this.status().live && !this.online().has(uid))
        await this.getUp((x) => x.id === uid);
      this.report();
    }
  }

  /** Everyone who has the table open, once per socket. */
  private people(): { ws: WebSocket; c: Conn }[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => !this.closing.has(ws))
      .map((ws) => ({ ws, c: ws.deserializeAttachment() as Conn }));
  }

  /** The house was deleted: end the game and forget the table. Chips go with the house bank. */
  async wipe(): Promise<void> {
    await this.empty([]);
  }

  /** Forget everything but `owed`. */
  private async empty(owed: Owed[]) {
    // a client that never answers the close must not be somebody at the next table with this id
    for (const ws of this.ctx.getWebSockets()) this.closing.add(ws);
    this.emptied += 1;
    await wipeStorage(this.ctx, () => {
      this.sql.exec(SCHEMA);
      this.owe(owed);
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
    access?: TableAccess,
  ): Promise<{ ok: true; pending: boolean; report: TableReport } | Fail> {
    if (fresh) await this.reset();
    this.setMeta(space, table);
    const g = this.game;
    if (!g) return { ok: false, code: 'no_table' };
    const st = this.status();
    if (access && st.live) return { ok: false, code: 'in_round' };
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
    const expanded = access && this.setAccess(access);
    if (access) {
      this.hangUp(4003, 'private', (c, ws) => {
        if (tableAdmits(access, c.pid) && !(access.private && c.visit)) return false;
        this.send(ws, { v: 1, t: 'closed' });
        return true;
      });
    }
    setKv(this.sql, 'table-rules', JSON.stringify(host.output));
    // A settled board may still contain the previous group's hand or moves in the live snapshot.
    // Keep the seats and stacks, but start fresh before the expanded audience can join.
    if (expanded && st.round > 0) {
      this.s = r.state;
      this.restart(null);
    } else this.commit(r.state);
    if (access) {
      await this.getUp((x) => !x.bot && !tableAdmits(access, x.id));
      await this.botsLeaveIfAlone();
    }
    return { ok: true, pending: this.status().next !== null, report: this.summary() };
  }

  /** The house removed this table. Only between rounds; everyone seated gets their chips back. */
  async close(): Promise<{ ok: true } | Fail> {
    if (this.game && this.status().live && !this.abandoned()) return { ok: false, code: 'in_round' };
    this.broadcast({ v: 1, t: 'closed' });
    await this.reset();
    return { ok: true };
  }

  /**
   * Forget all, then pay every seat the chips it had. In this order: whatever arrives while the bank is asked must not
   * find a seat that is being paid (its "leave" would pay it a second time, out of somebody else's stack).
   */
  private async reset() {
    const due = this.chips ? this.seats().filter((x) => x !== null) : [];
    await this.empty([...this.owed, ...due.map((x) => this.payOut(x.id, x.chips))]);
    await this.settleUp();
  }

  /** A round without a time limit that nobody is left to play: everyone seated has been away for CLAIM_AFTER_MS. */
  private abandoned(): boolean {
    if (this.chips || this.status().deadline !== null) return false;
    const away = this.syncAway();
    const long = Date.now() - CLAIM_AFTER_MS;
    return this.seats().every((x) => !x || x.bot || (away[x.id] ?? Number.POSITIVE_INFINITY) <= long);
  }

  async authorizedRounds(uid: string, limit: number) {
    return tableAdmits(this.access(), uid) ? this.rounds(limit) : null;
  }

  /** Recent finished rounds for replays (games that keep history). */
  async rounds(limit = 20): Promise<RoundRecord[]> {
    return this.sql
      .exec<{ round: number; at: number; data: string }>(
        'SELECT round, at, data FROM rounds WHERE round > ? ORDER BY round DESC LIMIT ?',
        Number(this.kv('access-round') ?? 0),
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
    // Identity is set by the Worker after it verified the session cookie and house membership.
    const pid = req.headers.get('x-tw-uid') ?? '';
    if (!UID_RE.test(pid)) return new Response('unauthenticated', { status: 401 });
    if (!tableAdmits(this.access(), pid)) return new Response('private table', { status: 403 });
    const people = this.people();
    if (people.length >= MAX_CONNECTIONS) {
      const extra = givesWay(
        people.map(({ ws, c }) => ({ ws, uid: c.pid, seen: c.win })),
        pid,
      );
      if (!extra) return new Response('table is full', { status: 503 });
      this.hangUp(CLOSE_DISPLACED, 'displaced', (_c, ws) => ws === extra.ws);
    }
    let name = 'เพื่อนในก๊วน';
    try {
      name = decodeURIComponent(req.headers.get('x-tw-name') ?? '').slice(0, 24) || name;
    } catch {
      // keep the default
    }
    // bots left sitting on their own (from before this rule, or after a timeout) are cleared before anyone looks
    await this.botsLeaveIfAlone();
    // and pay-outs a restart cut short
    await this.settleUp();
    if (!tableAdmits(this.access(), pid)) return new Response('private table', { status: 403 });
    const code = req.headers.get('x-tw-visit');
    const visit = code ? { code, until: await this.house.visitGrant(pid, code, this.table) } : undefined;
    if (visit && (visit.until <= Date.now() || this.access()?.private || !tableAdmits(this.access(), pid)))
      return new Response('no pass', { status: 403 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], visit ? ['visitor'] : []);
    const login = req.headers.get('x-tw-login');
    pair[1].serializeAttachment({
      pid,
      name,
      win: Date.now(),
      count: 0,
      ...(login ? { login } : {}),
      ...(visit ? { visit } : {}),
    } satisfies Conn);
    if (visit) this.schedule();
    // bytes only for a client that asked (`?bin=1`): an older client never sends them, and would not read them
    const bin = req.headers.get('x-tw-bin') === '1';
    this.send(pair[1], { v: 1, t: 'welcome', you: pid, ...(bin ? { bin: true as const } : {}) });
    this.send(pair[1], { v: 1, t: 'state', view: this.game.view(this.s, pid) });
    this.send(pair[1], { v: 1, t: 'chats', msgs: visit ? [] : this.chatHistory() });
    const open = this.resetReq();
    if (open) this.send(pair[1], { v: 1, t: 'resetreq', req: open });
    this.report();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (this.closing.has(ws)) return;
    const conn = ws.deserializeAttachment() as Conn;
    const now = Date.now();
    if (conn.visit && now >= conn.visit.until) return this.endVisit(conn.pid, conn.visit.code);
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
    if (conn.visit && (this.chips || m.t === 'chat' || m.t === 'say'))
      return this.fail(ws, 'not_allowed', this.chips ? 'แขกรับชมโต๊ะชิปได้เท่านั้น' : 'ใช้แชทเฉพาะวงแขก');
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
        return this.resetVote(ws, conn, (m.op as 'ask' | 'yes' | 'no' | 'end' | undefined) ?? 'ask');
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
        // before anybody loses their seat for being away
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่วงก่อน');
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
   * Chips games keep each seat's escrow as it is, so the stakes of a round that was cut short before the deal stay with
   * their owners (after the deal it has to be played out, see `mustFinish`). Nothing is recorded as a finished round.
   */
  private restart(by: string | null) {
    const offset = Number(this.kv('round-offset') ?? 0) + this.status().round;
    setKv(this.sql, 'round-offset', String(offset));
    const next = restartState(this.game!, this.s, this.gameCtx()) as State;
    if (this.resetReq()) this.setResetReq(null);
    // the fresh state is also "before" for `finished`, so cutting a round short never settles or records anything
    this.s = next;
    this.commit(next);
    if (by !== null) this.broadcast({ v: 1, t: 'restarted', name: by });
  }

  /** The open "start over" request (kept in `kv`, so it survives the object sleeping between messages). */
  private resetReq(): ResetRequest | null {
    const raw = this.kv('reset-req');
    return raw ? (JSON.parse(raw) as ResetRequest) : null;
  }

  private setResetReq(req: ResetRequest | null, ended?: { reason: ResetEnd; name: string }) {
    setKv(this.sql, 'reset-req', req && JSON.stringify(req));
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
  private resetVote(ws: WebSocket, conn: Conn, op: 'ask' | 'yes' | 'no' | 'end') {
    const open = this.resetReq();
    // whoever has seen a bad hand would only have to start over to get the stake back
    if ((op === 'ask' || op === 'yes') && this.game?.mustFinish?.(this.s))
      return this.fail(ws, 'in_round', 'แจกไพ่แล้ว รอจบตานี้ก่อนค่อยเริ่มใหม่');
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
        'SELECT id, at, uid, name, text FROM chat WHERE id > ? ORDER BY id DESC LIMIT ?',
        Number(this.kv('access-chat') ?? 0),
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
    const { bank, space, table, emptied } = this;
    let chips = 0;
    if (this.chips) {
      const amount = this.game!.buyIn!(this.status().rules);
      // a seat the game would refuse never reaches the ledger
      const may = this.game!.apply(this.s, { t: 'sit', seat, id, name, chips: amount, bot }, this.gameCtx());
      if (!may.ok) return this.fail(ws, may.code, may.message);
      if (!this.mayBuyIn((ws.deserializeAttachment() as Conn).pid))
        return this.fail(ws, 'rate_limited', 'เปลี่ยนที่นั่งบ่อยเกินไป รอสักครู่');
      const buy = await bank.buyIn({ table, account: id, amount, key: `buyin:${crypto.randomUUID()}` });
      if (!buy.ok) return this.fail(ws, buy.code ?? 'no_chips', 'ชิปไม่พอ ลองรับเงินเดือนรายวันก่อน');
      chips = buy.chips;
    }
    // the table may have closed, or this person gone, while the bank was asked
    if (emptied !== this.emptied || this.closing.has(ws) || !this.act({ t: 'sit', seat, id, name, chips, bot }, ws))
      await this.refund(id, chips, space, table);
  }

  private mayBuyIn(pid: string): boolean {
    const now = Date.now();
    const recent = (this.buyIns.get(pid) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= BUY_INS_PER_MIN) return false;
    if (this.buyIns.size > 200) this.buyIns.clear();
    this.buyIns.set(pid, [...recent, now]);
    return true;
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    // the house hears at once that this person is no longer looking at the table (their seat stays mid-round)
    this.closing.add(ws);
    this.report();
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
    if (JSON.stringify(next) !== JSON.stringify(before)) setKv(this.sql, 'away', JSON.stringify(next));
    return next;
  }

  /** Sockets that are being closed, by either end: they no longer count as someone being at the table. */
  private readonly closing = new WeakSet<WebSocket>();

  /** The people who have the table open right now. */
  private online(): Set<string> {
    return new Set(this.people().map(({ c }) => c.pid));
  }

  /** The people with the table open and no seat, once each (a second tab does not count twice), the first MAX_TABLE_WATCHERS. */
  private watchers(seats: ReturnType<TableDO['seats']>): { uid: string; name: string }[] {
    const seated = new Set(seats.flatMap((x) => (x && !x.bot ? [x.id] : [])));
    const seen = new Map<string, string>();
    for (const { c } of this.people()) if (!seated.has(c.pid) && !seen.has(c.pid)) seen.set(c.pid, c.name);
    return [...seen].slice(0, MAX_TABLE_WATCHERS).map(([uid, name]) => ({ uid, name }));
  }

  /** Before a new round, people who closed the table (and are not connected) give their seat back. */
  private async dropAbsent() {
    if (!this.game || this.status().live) return;
    const online = this.online();
    await this.getUp((x) => !x.bot && !online.has(x.id));
    await this.botsLeaveIfAlone();
  }

  /**
   * Bots only play with people: once the last person has left the seats (between rounds), the bots get up
   * too and their chips go back, so the next person finds a fresh, empty table.
   */
  private async botsLeaveIfAlone() {
    if (!this.game || this.status().live) return;
    if (this.seats().some((x) => x && !x.bot)) return;
    await this.getUp((x) => !!x.bot);
  }

  /** Everyone `who` picks leaves their seat in one step and is paid after it: a stack can change while the bank is asked. */
  private async getUp(who: (seat: SeatSummary) => boolean) {
    const due = this.seats().filter((x) => x !== null && who(x) && this.act({ t: 'leave', id: x.id }, null));
    if (this.chips) this.owe([...this.owed, ...due.map((x) => this.payOut(x!.id, x!.chips))]);
    await this.settleUp();
  }

  /** Bots act and turn timers expire here. */
  private guestDeadline(): number | null {
    let next: number | null = null;
    for (const ws of this.ctx.getWebSockets('visitor')) {
      if (this.closing.has(ws)) continue;
      const until = (ws.deserializeAttachment() as Conn).visit?.until;
      if (until !== undefined) next = next === null ? until : Math.min(next, until);
    }
    return next;
  }

  override async alarm(): Promise<void> {
    // The normal teardown is a push from SpaceDO. Keep the hard expiry here even if that RPC is lost.
    for (const ws of this.ctx.getWebSockets('visitor')) {
      if (this.closing.has(ws)) continue;
      const { pid, visit } = ws.deserializeAttachment() as Conn;
      if (visit && visit.until <= Date.now()) await this.endVisit(pid, visit.code);
    }
    if (this.owed.length) {
      await this.settleUp();
      this.schedule();
    }
    if (!this.game) return;
    this.checkReset();
    const ctx = this.gameCtx();
    const bot = this.game.bot?.step(this.s, ctx);
    if (bot) {
      this.botAt = null;
      if (this.botTurn(bot, ctx)) return;
    }
    const deadline = this.status().deadline;
    if (deadline !== null && ctx.now >= deadline) {
      // A rejected timeout cannot be retried at the same expired deadline.
      if (!this.act({ t: 'timeout' }, null)) await this.ctx.storage.deleteAlarm();
      return;
    }
    // A restored board can have a bot to move but no legal action. Once step
    // returns null, only the deadline can advance this unchanged state.
    // A rejected action has already scheduled its retry in act().
    if (!bot) {
      const expiry = this.guestDeadline();
      if (deadline !== null || expiry !== null)
        await this.ctx.storage.setAlarm(Math.min(deadline ?? Infinity, expiry ?? Infinity));
    }
  }

  private gameCtx(): GameCtx {
    return { rng: cryptoRng(), now: Date.now() };
  }

  /** One bot's move, or, where everyone chooses at once, the moves of every bot still to choose in this round. */
  private botTurn(first: unknown, ctx: GameCtx): boolean {
    const g = this.game!;
    if (!g.together) return this.act(first, null);
    const r: Result<State> = g.apply(this.s, first as never, ctx);
    if (!r.ok) return this.act(first, null);
    const round = g.together(this.s);
    let next = r.state;
    while (g.together(next) === round) {
      const action = g.bot?.step(next, ctx);
      if (!action) break;
      const more: Result<State> = g.apply(next, action as never, ctx);
      if (!more.ok) break;
      next = more.state;
    }
    this.commit(next);
    return true;
  }

  private act(action: unknown, ws: WebSocket | null): boolean {
    const r: Result<State> = this.game!.apply(this.s, action as never, this.gameCtx());
    if (!r.ok) {
      if (ws) this.fail(ws, r.code, r.message);
      else {
        console.error(JSON.stringify({ msg: 'table action rejected', code: r.code }));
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
    setKv(this.sql, 'state', JSON.stringify(next));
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
            .catch(() => console.error(JSON.stringify({ msg: 'recordRound failed' }))),
        );
    }
    this.report(prev);
    const people = this.people();
    const project = people.length > 1 ? g.prepareViews?.(next) : undefined;
    for (const { ws, c } of people)
      this.send(ws, { v: 1, t: 'state', view: project ? project(c.pid) : g.view(next, c.pid) });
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
        .catch(() => console.error(JSON.stringify({ msg: 'tableUpdate failed' }))),
    );
  }

  private schedule() {
    const now = Date.now();
    const retry = this.owed.length ? now + OWED_RETRY_MS : null;
    if (!this.game) {
      if (retry !== null) void this.ctx.storage.setAlarm(retry);
      return;
    }
    // A search bot only needs to solve its position when the alarm actually fires.
    const bot = this.game.bot;
    const due = bot?.due ? bot.due(this.s) : bot?.step(this.s, { rng: seededRng(0), now });
    // where everyone chooses at once, the bots' alarm already set stands: a person's pick must not push it back
    this.botAt = due ? ((this.game.together ? this.botAt : null) ?? now + BOT_DELAY_MS) : null;
    let at: number | null = this.botAt;
    const deadline = this.status().deadline;
    if (deadline !== null) at = at === null ? deadline : Math.min(at, deadline);
    const ask = this.resetReq()?.until;
    if (ask !== undefined) at = at === null ? ask : Math.min(at, ask);
    if (retry !== null) at = at === null ? retry : Math.min(at, retry);
    const expiry = this.guestDeadline();
    if (expiry !== null) at = at === null ? expiry : Math.min(at, expiry);
    if (at === null) void this.ctx.storage.deleteAlarm();
    else void this.ctx.storage.setAlarm(at);
  }

  /** Give chips that just came off the table back to their owner. Call it in the same step that took the seat away. */
  private async refund(account: string, chips: number, house = this.space, table = this.table) {
    if (this.chips) this.owe([...this.owed, this.payOut(account, chips, house, table)]);
    await this.settleUp();
  }

  private payOut(account: string, amount: number, house = this.space, table = this.table): Owed {
    return { key: `cashout:${crypto.randomUUID()}`, house, table, account, amount };
  }

  private owe(list: Owed[]) {
    const next = list.filter((x) => x.amount > 0);
    if (!next.length && !this.owed.length) return;
    this.owed = next;
    setKv(this.sql, 'owed', next.length ? JSON.stringify(next) : null);
  }

  /** Every pay-out keeps its key, so one that is asked for again (no answer, a restart in between) pays once. */
  private async settleUp() {
    for (const { house, ...p } of this.owed) {
      const paid = await this.env.BANK.get(this.env.BANK.idFromName(house))
        .cashOut(p)
        .catch(() => null);
      // no answer: the alarm asks again
      if (!paid) return this.schedule();
      if (!paid.ok) console.error(JSON.stringify({ msg: 'cash-out refused', code: paid.code }));
      this.owe(this.owed.filter((x) => x.key !== p.key));
    }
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
      if (this.closing.has(ws)) continue;
      if ((msg.t === 'chat' || msg.t === 'chats' || msg.t === 'say') && (ws.deserializeAttachment() as Conn).visit)
        continue;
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
