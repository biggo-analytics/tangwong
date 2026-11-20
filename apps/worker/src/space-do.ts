import { DurableObject } from 'cloudflare:workers';
import {
  type ChatMsg,
  decodeMove,
  encodeRelay,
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
  SpaceClientSchema,
  type SpaceServerMsg,
  type Stroke,
  type TableSummary,
} from '@tangwong/protocol';
import * as v from 'valibot';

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
export const PRIVATE_ZONES = new Set(['whisper']);
const SPAWN = { x: 344, y: 404 };
const MOVE_MIN_GAP_MS = 100; // 10 Hz ceiling; clients send ≤ 8 Hz
const MAX_MSGS_PER_SEC = 20;
const MAX_RTC_PER_SEC = 80; // ICE candidates arrive in bursts
const KEEP_CHAT = 300;
const KEEP_NOTES = 60;
const KEEP_STROKES = 800;
const MAX_EVENTS = 30;
const EVENT_HORIZON_MS = 60 * 86_400_000;

const dist = (a: PeerInfo, b: PeerInfo) => Math.hypot(a.x - b.x, a.y - b.y);
/** Same rule as voice: private zones only hear themselves; elsewhere it is distance. */
export function canHear(a: PeerInfo, b: PeerInfo): boolean {
  if (PRIVATE_ZONES.has(a.zone) || PRIVATE_ZONES.has(b.zone)) return a.zone === b.zone;
  return dist(a, b) <= NEAR_RADIUS;
}

/** Interfaces have no index signature; SqlStorage rows need one. */
type Plain<T> = { [K in keyof T]: T[K] };
type MemberRow = { uid: string; name: string; look: string; role: Role; joined: number; banned: number };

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
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS members(uid TEXT PRIMARY KEY, name TEXT NOT NULL, look TEXT NOT NULL, role TEXT NOT NULL, joined INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, scope TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, color INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, name TEXT NOT NULL, game TEXT NOT NULL, at INTEGER NOT NULL, note TEXT NOT NULL, rsvp TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS strokes(id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tables(tbl TEXT PRIMARY KEY, data TEXT NOT NULL);`);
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
    return this.view(p.owner.uid);
  }

  async member(uid: string): Promise<{ exists: boolean; banned: boolean; member: Member | null }> {
    const exists = this.house() !== null;
    const r = exists ? this.memberRow(uid) : undefined;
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

  /** Table DOs report who is seated so the house can show open tables. */
  async tableUpdate(summary: TableSummary): Promise<void> {
    this.sql.exec('INSERT OR REPLACE INTO tables(tbl, data) VALUES (?, ?)', summary.table, JSON.stringify(summary));
    this.broadcast({ v: 1, t: 'tables', tables: this.tableList() });
  }

  private tableList(): TableSummary[] {
    return this.sql
      .exec<{ data: string }>('SELECT data FROM tables ORDER BY tbl')
      .toArray()
      .map((r) => JSON.parse(r.data) as TableSummary);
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
    });
    this.broadcast({ v: 1, t: 'join', peer: info(peer) }, sid);
    return new Response(null, { status: 101, webSocket: client });
  }

  private recentChat(): ChatMsg[] {
    return this.sql
      .exec<Plain<ChatMsg>>(
        "SELECT id, uid, name, text, scope, at FROM chat WHERE scope = 'all' ORDER BY id DESC LIMIT 60",
      )
      .toArray()
      .reverse();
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
        // Only someone inside a private zone can lock it.
        Object.assign(me, st, { lock: st.lock && PRIVATE_ZONES.has(st.zone) });
        ws.serializeAttachment(me);
        const { zone, status, mic, cam, share, sit, lock, call } = me;
        return this.broadcast({ v: 1, t: 'state', sid: me.sid, zone, status, mic, cam, share, sit, lock, call });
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
        const event = this.event(row.id);
        if (event) this.broadcast({ v: 1, t: 'event', event });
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
    if (me) this.broadcast({ v: 1, t: 'leave', sid: me.sid }, me.sid);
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
