import { DurableObject } from 'cloudflare:workers';
import {
  applyDummy,
  createDummy,
  cryptoRng,
  type DummyAction,
  type DummyState,
  dummyBotStep,
  dummySeat,
  parseDummyRules,
  restoreDummy,
  safeDummyRules,
  seededRng,
  viewDummy,
} from '@tangwong/games';
import { DummyClientSchema, type DummyServerMsg, parseMessage, type TableReport } from '@tangwong/protocol';
import { UID_RE } from './auth';
import { BOT_DELAY_MS, BOT_NAMES } from './table-do';
import { wipeStorage } from './wipe';

interface Conn {
  pid: string;
  name: string;
  win: number;
  count: number;
}

const MAX_CONNECTIONS = 24;
const MAX_MSGS_PER_SEC = 20;

const SCHEMA = 'CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL)';

/**
 * One Dummy (ดัมมี่) table: authoritative state, per-player views, bots and turn timers on alarms.
 * Dummy is played for match points only, so this object never touches the chip bank.
 */
export class DummyDO extends DurableObject<Env> {
  private sql: SqlStorage;
  private s: DummyState;
  private space = 'default';
  private table = 'dum-1';
  private lastSummary = '';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    const state = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'state'").toArray()[0];
    this.s = state ? restoreDummy(JSON.parse(state.v) as DummyState) : createDummy(parseDummyRules({}));
    const meta = this.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'meta'").toArray()[0];
    if (meta) ({ space: this.space, table: this.table } = JSON.parse(meta.v) as { space: string; table: string });
  }

  /** The house was deleted: end the match and forget the table. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => {
      this.sql.exec(SCHEMA);
      this.s = createDummy(parseDummyRules({}));
      this.space = 'default';
      this.lastSummary = '';
    });
  }

  private get house() {
    return this.env.SPACE.get(this.env.SPACE.idFromName(this.space));
  }

  private setMeta(space: string, table: string) {
    if (space === this.space && table === this.table) return;
    this.space = space;
    this.table = table;
    this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('meta', ?)", JSON.stringify({ space, table }));
  }

  /** The house set this table's rules: at once between hands, otherwise when the hand ends. See TableDO.configure. */
  async configure(
    space: string,
    table: string,
    patch: Record<string, unknown>,
    fresh = false,
  ): Promise<{ ok: true; pending: boolean; report: TableReport } | { ok: false; code: string }> {
    if (fresh) await this.wipe();
    this.setMeta(space, table);
    const rules = safeDummyRules({ ...(this.s.next ?? this.s.rules), ...patch });
    if (!rules) return { ok: false, code: 'bad_rules' };
    const r = applyDummy(this.s, { t: 'rules', rules }, { rng: cryptoRng(), now: Date.now() });
    if (!r.ok) return { ok: false, code: r.code };
    this.commit(r.state);
    return { ok: true, pending: r.state.next !== null, report: this.summary(r.state) };
  }

  /** The house removed this table: only while no hand is being played. Match points are not chips, so nothing to pay. */
  async close(): Promise<{ ok: true } | { ok: false; code: string }> {
    if (this.s.phase === 'play') return { ok: false, code: 'in_round' };
    this.broadcast({ v: 1, t: 'closed' });
    await this.wipe();
    return { ok: true };
  }

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const space = req.headers.get('x-tw-space');
    const table = req.headers.get('x-tw-table');
    if (space && table) this.setMeta(space, table);
    if (this.ctx.getWebSockets().length >= MAX_CONNECTIONS) return new Response('table is full', { status: 503 });
    const pid = req.headers.get('x-tw-uid') ?? '';
    if (!UID_RE.test(pid)) return new Response('unauthenticated', { status: 401 });
    let name = 'เพื่อนในก๊วน';
    try {
      name = decodeURIComponent(req.headers.get('x-tw-name') ?? '').slice(0, 24) || name;
    } catch {
      // keep the default
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ pid, name, win: Date.now(), count: 0 } satisfies Conn);
    this.send(pair[1], { v: 1, t: 'welcome', you: pid });
    this.send(pair[1], { v: 1, t: 'state', view: viewDummy(this.s, pid) });
    this.report(this.s);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const conn = ws.deserializeAttachment() as Conn;
    const now = Date.now();
    if (now - conn.win > 1000) Object.assign(conn, { win: now, count: 0 });
    conn.count += 1;
    ws.serializeAttachment(conn);
    if (conn.count > MAX_MSGS_PER_SEC) return this.fail(ws, 'rate_limited', 'ส่งข้อความเร็วเกินไป');
    if (typeof message !== 'string') return this.fail(ws, 'bad_frame', 'ต้องส่งเป็นข้อความ JSON');
    const parsed = parseMessage(DummyClientSchema, message);
    if (!parsed.ok) return this.fail(ws, 'bad_message', parsed.error);
    const m = parsed.msg;
    const id = conn.pid;
    const me = dummySeat(this.s, id);
    switch (m.t) {
      case 'say':
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่วงก่อน');
        return this.broadcast({ v: 1, t: 'say', seat: me, text: m.text });
      case 'sit':
        return void this.act({ t: 'sit', seat: m.seat, id, name: conn.name }, ws);
      case 'leave':
        return void this.act({ t: 'leave', id }, ws);
      case 'addBot':
        if (me < 0) return this.fail(ws, 'not_seated', 'ต้องนั่งที่วงก่อนถึงจะเติมบอทได้');
        return void this.act(
          { t: 'sit', seat: m.seat, id: `bot:${m.style}-${m.seat}`, name: BOT_NAMES[m.style], bot: m.style },
          ws,
        );
      case 'kickBot': {
        const seat = this.s.seats[m.seat];
        if (me < 0 || !seat?.bot) return this.fail(ws, 'not_a_bot', 'ที่นั่งนี้ไม่ใช่บอท');
        return void this.act({ t: 'leave', id: seat.id }, ws);
      }
      case 'start':
        this.dropAbsent();
        return void this.act({ t: 'start', id }, ws);
      case 'knock':
        return void this.act({ t: 'knock', id, pick: m.pick, melds: m.melds, layoffs: m.layoffs, last: m.last }, ws);
      case 'pick':
        return void this.act({ t: 'pick', id, at: m.at, with: m.with }, ws);
      case 'meld':
        return void this.act({ t: 'meld', id, cards: m.cards }, ws);
      case 'layoff':
        return void this.act({ t: 'layoff', id, meld: m.meld, cards: m.cards }, ws);
      case 'discard':
        return void this.act({ t: 'discard', id, card: m.card }, ws);
      case 'draw':
      case 'end':
        return void this.act({ t: m.t, id }, ws);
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

  /** Between hands, people who closed the table give their seat back. */
  private dropAbsent() {
    if (this.s.phase === 'play') return;
    const online = new Set(this.ctx.getWebSockets().map((ws) => (ws.deserializeAttachment() as Conn).pid));
    for (const seat of this.s.seats)
      if (seat && !seat.bot && !online.has(seat.id)) this.act({ t: 'leave', id: seat.id }, null);
  }

  override async alarm(): Promise<void> {
    const ctx = { rng: cryptoRng(), now: Date.now() };
    const bot = dummyBotStep(this.s, ctx);
    if (bot) {
      if (!this.act(bot, null)) this.act({ t: 'timeout' }, null);
      return;
    }
    if (this.s.deadline !== null && ctx.now >= this.s.deadline) {
      this.act({ t: 'timeout' }, null);
      return;
    }
    this.schedule();
  }

  /** Test helper: the full state never leaves the object except through this RPC. */
  async debugState(): Promise<DummyState> {
    return this.s;
  }

  async debugSet(s: DummyState): Promise<void> {
    this.commit(s);
  }

  private act(action: DummyAction, ws: WebSocket | null): boolean {
    const r = applyDummy(this.s, action, { rng: cryptoRng(), now: Date.now() });
    if (!r.ok) {
      if (ws) this.fail(ws, r.code, r.message);
      else {
        console.error(JSON.stringify({ msg: 'dummy action rejected', action: action.t, code: r.code }));
        this.schedule();
      }
      return false;
    }
    this.commit(r.state);
    return true;
  }

  private commit(next: DummyState) {
    this.s = next;
    this.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('state', ?)", JSON.stringify(next));
    this.report(next);
    for (const ws of this.ctx.getWebSockets()) {
      const conn = ws.deserializeAttachment() as Conn;
      this.send(ws, { v: 1, t: 'state', view: viewDummy(next, conn.pid) });
    }
    this.schedule();
  }

  private summary(s: DummyState): TableReport {
    return {
      table: this.table,
      game: 'dummy',
      phase: s.phase,
      round: s.hand,
      players: s.seats.filter((x) => x !== null).map((x) => ({ name: x.name, bot: !!x.bot })),
      seats: s.seats.length,
      rules: s.rules,
      next: s.next,
    };
  }

  private report(s: DummyState) {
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
    let at: number | null = dummyBotStep(this.s, { rng: seededRng(0), now }) ? now + BOT_DELAY_MS : null;
    if (this.s.deadline !== null) at = at === null ? this.s.deadline : Math.min(at, this.s.deadline);
    if (at === null) void this.ctx.storage.deleteAlarm();
    else void this.ctx.storage.setAlarm(at);
  }

  private send(ws: WebSocket, msg: DummyServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // closing; the client resyncs on reconnect
    }
  }

  private broadcast(msg: DummyServerMsg) {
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
