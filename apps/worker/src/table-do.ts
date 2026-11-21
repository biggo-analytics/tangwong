import { DurableObject } from 'cloudflare:workers';
import {
  applyPok,
  type BotStyle,
  botBets,
  botStep,
  createTable,
  cryptoRng,
  type PokAction,
  type PokState,
  parseRules,
  restoreTable,
  safeRules,
  seatIndex,
  seededRng,
  viewPok,
} from '@tangwong/games';
import {
  parseMessage,
  type RoundRecord,
  TableClientSchema,
  type TableReport,
  type TableServerMsg,
} from '@tangwong/protocol';
import { wipeStorage } from './wipe';

interface Conn {
  pid: string;
  name: string;
  win: number;
  count: number;
}

export const BOT_NAMES: Record<BotStyle, string> = { easy: 'ไอ้ด่าง', bold: 'พี่หมู', hard: 'ป้าแจ่ม' };
export const BOT_DELAY_MS = 800;
const MAX_CONNECTIONS = 24;
const MAX_MSGS_PER_SEC = 20;
const KEEP_ROUNDS = 200;
const UID_RE = /^u[A-Za-z0-9]{20}$/;

const SCHEMA = `CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rounds(round INTEGER PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL);`;

/**
 * One table. Authoritative game state, per-connection player views, alarm-driven turn timers and bots,
 * a round log in SQLite for replays, and chip escrow through the house BankDO.
 * No setInterval or tick loop: the object hibernates between messages and alarms.
 */
export class TableDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private s: PokState;
  private space = 'default';
  private table = 'main';
  private lastSummary = '';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    const state = this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', 'state').toArray()[0];
    this.s = state ? restoreTable(JSON.parse(state.v) as PokState) : createTable(parseRules({}));
    const meta = this.sql.exec<{ v: string }>('SELECT v FROM kv WHERE k = ?', 'meta').toArray()[0];
    if (meta) ({ space: this.space, table: this.table } = JSON.parse(meta.v) as { space: string; table: string });
  }

  /** The house was deleted: end the game and forget the table. Chips go with the house bank. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => {
      this.sql.exec(SCHEMA);
      this.s = createTable(parseRules({}));
      this.space = 'default';
      this.lastSummary = '';
    });
  }

  private setMeta(space: string, table: string) {
    if (space === this.space && table === this.table) return;
    this.space = space;
    this.table = table;
    this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'meta', JSON.stringify({ space, table }));
  }

  /**
   * The house (owner or moderator) set this table's rules. `patch` is laid over the rules that will apply next,
   * so a partial change keeps the rest. Between rounds it applies at once; during a round it waits for the
   * round to settle. `fresh` starts a new table: anyone left from an earlier table with this id is paid out first.
   */
  async configure(
    space: string,
    table: string,
    patch: Record<string, unknown>,
    fresh = false,
  ): Promise<{ ok: true; pending: boolean; report: TableReport } | { ok: false; code: string }> {
    if (fresh) await this.reset();
    this.setMeta(space, table);
    const rules = safeRules({ ...(this.s.next ?? this.s.rules), ...patch });
    if (!rules) return { ok: false, code: 'bad_rules' };
    const r = applyPok(this.s, { t: 'rules', rules }, this.gameCtx());
    if (!r.ok) return { ok: false, code: r.code };
    this.commit(r.state);
    return { ok: true, pending: r.state.next !== null, report: this.summary(r.state) };
  }

  /** The house removed this table. Only between rounds; everyone seated gets their chips back. */
  async close(): Promise<{ ok: true } | { ok: false; code: string }> {
    if (this.s.phase !== 'waiting' && this.s.phase !== 'settled') return { ok: false, code: 'in_round' };
    this.broadcast({ v: 1, t: 'closed' });
    await this.reset();
    return { ok: true };
  }

  /** Pay every seat its chips back (they only move at settle, so this is always the full stack), then forget all. */
  private async reset() {
    for (const seat of this.s.seats) if (seat) await this.refund(seat.id, seat.chips);
    await this.wipe();
  }

  private get bank() {
    return this.env.BANK.get(this.env.BANK.idFromName(this.space));
  }

  private get house() {
    return this.env.SPACE.get(this.env.SPACE.idFromName(this.space));
  }

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const space = req.headers.get('x-tw-space');
    const table = req.headers.get('x-tw-table');
    if (space && table) this.setMeta(space, table);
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
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid, name, win: Date.now(), count: 0 } satisfies Conn);
    this.send(server, { v: 1, t: 'welcome', you: pid });
    this.send(server, { v: 1, t: 'state', view: viewPok(this.s, pid) });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const conn = ws.deserializeAttachment() as Conn;
    const now = Date.now();
    if (now - conn.win > 1000) {
      conn.win = now;
      conn.count = 0;
    }
    conn.count += 1;
    ws.serializeAttachment(conn);
    if (conn.count > MAX_MSGS_PER_SEC) return this.fail(ws, 'rate_limited', 'ส่งข้อความเร็วเกินไป');
    if (typeof message !== 'string') return this.fail(ws, 'bad_frame', 'ต้องส่งเป็นข้อความ JSON');
    const parsed = parseMessage(TableClientSchema, message);
    if (!parsed.ok) return this.fail(ws, 'bad_message', parsed.error);
    const m = parsed.msg;
    const me = seatIndex(this.s, conn.pid);
    switch (m.t) {
      case 'say':
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่โต๊ะก่อน');
        return this.broadcast({ v: 1, t: 'say', seat: me, text: m.text });
      case 'throw':
        if (me < 0 || !this.s.seats[m.seat]) return this.fail(ws, 'bad_target', 'ไม่มีคนนั่งที่นั่งนี้');
        return this.broadcast({ v: 1, t: 'throw', from: me, seat: m.seat, item: m.item });
      case 'sit': {
        if (me >= 0) return this.fail(ws, 'already_seated', 'คุณนั่งอยู่ที่โต๊ะแล้ว');
        if (this.s.seats[m.seat] !== null && this.s.seats[m.seat] !== undefined)
          return this.fail(ws, 'seat_taken', 'มีคนนั่งที่นี่แล้ว');
        const buy = await this.bank.buyIn({
          table: this.table,
          account: conn.pid,
          amount: this.s.rules.buyIn,
          key: `buyin:${crypto.randomUUID()}`,
        });
        if (!buy.ok) return this.fail(ws, buy.code ?? 'no_chips', 'ชิปไม่พอ ลองรับเงินเดือนรายวันก่อน');
        if (!this.act({ t: 'sit', seat: m.seat, id: conn.pid, name: conn.name, chips: buy.chips }, ws))
          await this.refund(conn.pid, buy.chips);
        return;
      }
      case 'leave': {
        const chips = me >= 0 ? this.s.seats[me]!.chips : 0;
        if (this.act({ t: 'leave', id: conn.pid }, ws)) await this.refund(conn.pid, chips);
        return;
      }
      case 'addBot': {
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่โต๊ะก่อนถึงจะเติมบอทได้');
        if (this.s.seats[m.seat]) return this.fail(ws, 'seat_taken', 'มีคนนั่งที่นี่แล้ว');
        const account = `bot:${m.style}-${m.seat}`;
        const buy = await this.bank.buyIn({
          table: this.table,
          account,
          amount: this.s.rules.buyIn,
          key: `buyin:${crypto.randomUUID()}`,
        });
        if (
          !this.act(
            { t: 'sit', seat: m.seat, id: account, name: BOT_NAMES[m.style], chips: buy.chips, bot: m.style },
            ws,
          )
        )
          await this.refund(account, buy.chips);
        return;
      }
      case 'kickBot': {
        const seat = this.s.seats[m.seat];
        if (me < 0 || !seat?.bot) return this.fail(ws, 'not_a_bot', 'ที่นั่งนี้ไม่ใช่บอท');
        const chips = seat.chips;
        if (this.act({ t: 'leave', id: seat.id }, ws)) await this.refund(seat.id, chips);
        return;
      }
      case 'bet':
        this.act({ t: 'bet', id: conn.pid, amount: m.amount }, ws);
        return;
      case 'peek':
        this.act({ t: 'peek', id: conn.pid, on: m.on }, ws);
        return;
      case 'start': {
        await this.dropAbsent();
        const ctx = this.gameCtx();
        let next = this.s;
        for (const a of botBets(next, ctx)) {
          const r = applyPok(next, a, ctx);
          if (r.ok) next = r.state;
        }
        const r = applyPok(next, { t: 'start', id: conn.pid }, ctx);
        if (!r.ok) return this.fail(ws, r.code, r.message);
        this.commit(r.state);
        return;
      }
      case 'cut':
        this.act({ t: 'cut', id: conn.pid, at: m.at }, ws);
        return;
      case 'catch':
        this.act({ t: 'catch', id: conn.pid, group: m.group }, ws);
        return;
      case 'reshuffle':
      case 'draw':
      case 'stand':
        this.act({ t: m.t, id: conn.pid }, ws);
        return;
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      // already closed
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011);
  }

  /** Before a new round, people who closed the table (and are not connected) give their seat back. */
  private async dropAbsent() {
    if (this.s.phase !== 'waiting' && this.s.phase !== 'settled') return;
    const online = new Set(this.ctx.getWebSockets().map((ws) => (ws.deserializeAttachment() as Conn).pid));
    for (const seat of this.s.seats) {
      if (!seat || seat.bot || online.has(seat.id)) continue;
      const chips = seat.chips;
      if (this.act({ t: 'leave', id: seat.id }, null)) await this.refund(seat.id, chips);
    }
  }

  /** Bots act and turn timers expire here. */
  override async alarm(): Promise<void> {
    const ctx = this.gameCtx();
    const bot = botStep(this.s, ctx);
    if (bot) {
      this.act(bot, null);
      return;
    }
    if (this.s.deadline !== null && ctx.now >= this.s.deadline) {
      this.act({ t: 'timeout' }, null);
      return;
    }
    this.schedule();
  }

  /** Test and admin helper: the full state never leaves the object except through this RPC. */
  async debugState(): Promise<PokState> {
    return this.s;
  }

  /** Recent finished rounds for replays: the round's log, results and deck proof. */
  async rounds(limit = 20): Promise<RoundRecord[]> {
    return this.sql
      .exec<{ round: number; at: number; data: string }>(
        'SELECT round, at, data FROM rounds ORDER BY round DESC LIMIT ?',
        Math.min(100, limit),
      )
      .toArray()
      .map((r) => ({ round: r.round, at: r.at, ...(JSON.parse(r.data) as Omit<RoundRecord, 'round' | 'at'>) }));
  }

  private gameCtx() {
    return { rng: cryptoRng(), now: Date.now() };
  }

  private act(action: PokAction, ws: WebSocket | null): boolean {
    const r = applyPok(this.s, action, this.gameCtx());
    if (!r.ok) {
      if (ws) this.fail(ws, r.code, r.message);
      else this.schedule();
      return false;
    }
    this.commit(r.state);
    return true;
  }

  private commit(next: PokState) {
    const settledNow = next.phase === 'settled' && (this.s.phase !== 'settled' || this.s.round !== next.round);
    this.s = next;
    this.sql.exec('INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)', 'state', JSON.stringify(next));
    if (settledNow) {
      const data = { log: next.log.filter((e) => e.round === next.round), results: next.results, reveal: next.reveal };
      this.sql.exec(
        'INSERT OR REPLACE INTO rounds(round, at, data) VALUES (?, ?, ?)',
        next.round,
        Date.now(),
        JSON.stringify(data),
      );
      this.sql.exec('DELETE FROM rounds WHERE round <= ?', next.round - KEEP_ROUNDS);
      const players = next.results
        .filter((r) => !next.seats[r.seat]?.bot)
        .map((r) => ({ id: r.id, name: next.seats[r.seat]?.name ?? '', delta: r.delta, label: r.label }));
      if (players.length)
        this.ctx.waitUntil(
          this.bank
            .recordRound({ key: `${this.table}:${next.round}:${next.commit.slice(0, 16)}`, results: players })
            .catch((e: unknown) => console.error(JSON.stringify({ msg: 'recordRound failed', error: String(e) }))),
        );
    }
    this.report(next);
    for (const ws of this.ctx.getWebSockets()) {
      const conn = ws.deserializeAttachment() as Conn;
      this.send(ws, { v: 1, t: 'state', view: viewPok(next, conn.pid) });
    }
    this.schedule();
  }

  private summary(s: PokState): TableReport {
    return {
      table: this.table,
      game: 'pokdeng',
      phase: s.phase,
      round: s.round,
      players: s.seats.filter((x) => x !== null).map((x) => ({ name: x.name, bot: !!x.bot })),
      seats: s.seats.length,
      rules: s.rules,
      next: s.next,
    };
  }

  /** Tell the house who sits here and the rules, only when it changed. */
  private report(s: PokState) {
    if (this.space === 'default') return;
    const summary = this.summary(s);
    const key = JSON.stringify(summary);
    if (key === this.lastSummary) return;
    this.lastSummary = key;
    this.ctx.waitUntil(
      this.house
        .tableUpdate(summary)
        .catch((e: unknown) => console.error(JSON.stringify({ msg: 'tableUpdate failed', error: String(e) }))),
    );
  }

  private schedule() {
    const now = Date.now();
    let at: number | null = botStep(this.s, { rng: seededRng(0), now }) ? now + BOT_DELAY_MS : null;
    if (this.s.deadline !== null) at = at === null ? this.s.deadline : Math.min(at, this.s.deadline);
    if (at === null) void this.ctx.storage.deleteAlarm();
    else void this.ctx.storage.setAlarm(at);
  }

  private async refund(account: string, chips: number) {
    if (chips > 0)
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
