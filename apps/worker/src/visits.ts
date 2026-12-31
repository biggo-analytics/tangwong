import {
  MAX_SPACE_MESSAGE_BYTES,
  parseMessage,
  RtcSignalSchema,
  type TableConf,
  tableAdmits,
  type VisitMessage,
  type VisitTarget,
} from '@tangwong/protocol';
import * as v from 'valibot';
import { endsLogin, type Grant } from './auth';
import { grantRevoked } from './http';
import { wasm } from './wasm';

const sid = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(65535));
const V = v.literal(1);
const command = v.variant('t', [
  v.object({ v: V, t: v.literal('admit'), to: sid }),
  v.object({ v: V, t: v.literal('remove'), to: sid }),
  v.object({ v: V, t: v.literal('rtc'), to: sid, data: RtcSignalSchema }),
  v.object({ v: V, t: v.literal('media'), cam: v.boolean(), share: v.boolean() }),
  v.object({ v: V, t: v.literal('text'), text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(500)) }),
]);
interface Pass {
  uid: string;
  login?: string;
  grant: Grant;
  checked: number;
  sid: number;
  name: string;
  code: string;
  until: number;
  host: boolean;
  waiting: boolean;
  cam: boolean;
  share: boolean;
  target: VisitTarget;
  win: number;
  frames: number;
  texts: number;
}
// Visitors are not in the membership index that receives sign-out notifications.
const CHECK_MS = 60_000,
  STALE_MS = 120_000;
const TAG = 'visitor';
const read = (ws: WebSocket) => ws.deserializeAttachment() as Pass;
function audience(party: { p: Pass }[]) {
  let waiting = 0,
    hosts = 0;
  party.forEach(({ p }, i) => {
    if (p.host) hosts |= 1 << i;
    if (p.waiting) waiting |= 1 << i;
  });
  return wasm.visit_audience(party.length, waiting, hosts);
}
function tell(ws: WebSocket, msg: VisitMessage) {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    /* already disconnected */
  }
}

export function visitTableAllowed(tables: readonly TableConf[], table: string, uid: string) {
  return tables.some((c) => c.table === table && !c.access?.private && tableAdmits(c.access, uid));
}

/** Hibernatable, isolated visitor sessions. A link exists only as long as its host socket.
 * No guest becomes a member. Only this relay, never the house dispatcher, handles visitor frames.
 */
export class Visits {
  private readonly closed = new WeakSet<WebSocket>();
  readonly sockets = new WeakSet<WebSocket>();
  constructor(
    private ctx: DurableObjectState,
    private disconnect: (table: string, uid: string, code: string) => void,
  ) {
    for (const ws of ctx.getWebSockets(TAG)) this.sockets.add(ws);
  }
  private open() {
    return this.ctx.getWebSockets(TAG).filter((ws) => !this.closed.has(ws) && ws.readyState === WebSocket.OPEN);
  }
  private party(code: string) {
    return this.open()
      .map((ws) => ({ ws, p: read(ws) }))
      .filter((s) => s.p.code === code);
  }
  deadline() {
    const times = this.open().map((ws) => {
      const p = read(ws);
      return wasm.visit_deadline(
        p.until,
        p.grant.expires,
        p.checked,
        p.win,
        this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0,
      );
    });
    return times.length ? Math.min(...times) : null;
  }
  expire(now: number) {
    for (const ws of this.open()) {
      const p = read(ws);
      const ping = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (Math.min(p.until, p.grant.expires) <= now || now - Math.max(ping, p.win) >= STALE_MS) this.leave(ws);
    }
  }
  async checkLogins(now: number, env: Env) {
    this.expire(now);
    await Promise.all(
      this.open().map(async (ws) => {
        const p = read(ws);
        if (p.checked + CHECK_MS > now) return;
        if (await grantRevoked(env, p.uid, p.grant).catch(() => true)) {
          this.leave(ws);
          return;
        }
        // An approval or a media change may have arrived during the RPC.
        if (!this.closed.has(ws) && ws.readyState === WebSocket.OPEN)
          ws.serializeAttachment({ ...read(ws), checked: now });
      }),
    );
  }
  forget(uid: string, out?: string | number) {
    for (const ws of this.open()) {
      const p = read(ws);
      if (p.uid === uid && (out === undefined || endsLogin(out, p.login))) this.leave(ws);
    }
  }
  /** A table ID can be recycled. End its lobby on removal or loss of host access.
   * A guest losing access leaves individually and needs a new approval if unblocked. */
  recheckTables(tables: readonly TableConf[]) {
    for (const ws of this.open()) {
      const { target, uid } = read(ws);
      if ('table' in target && !visitTableAllowed(tables, target.table, uid)) this.leave(ws);
    }
  }
  private announce(code: string) {
    const party = this.party(code);
    const mask = audience(party);
    if (mask < 0) return;
    const everyone = party.map(({ p: { sid, name, host, waiting, cam, share } }) => ({
      sid,
      name,
      host,
      waiting,
      cam,
      share,
    }));
    const admitted = everyone.filter((_, i) => mask & (1 << i));
    for (const { ws, p } of party) {
      const people = p.host ? everyone : p.waiting ? [] : admitted;
      tell(ws, {
        t: 'visit',
        sid: p.sid,
        code,
        now: Date.now(),
        until: p.until,
        target: p.target,
        host: p.host,
        waiting: p.waiting,
        people,
      });
    }
  }
  openSocket(uid: string, req: Request, code: string, tables: readonly TableConf[], target?: VisitTarget) {
    const now = Date.now();
    this.expire(now);
    const all = this.open();
    if (all.length >= 40) return new Response('busy', { status: 429 });
    const host = !!target;
    if (host) {
      if (all.some((ws) => read(ws).host && read(ws).uid === uid))
        return new Response('already hosting', { status: 409 });
      code = crypto.randomUUID();
    }
    const party = this.party(code);
    const owner = party.find((s) => s.p.host)?.p;
    if (!host && !owner) return new Response('expired', { status: 403 });
    const destination = target ?? owner!.target;
    if ('table' in destination && !visitTableAllowed(tables, destination.table, uid))
      return new Response('destination unavailable', { status: 403 });
    if (party.length >= 16 || party.some((s) => s.p.uid === uid)) return new Response('busy', { status: 409 });
    const grant = JSON.parse(req.headers.get('x-tw-session') ?? 'null') as Grant | null;
    if (!grant || grant.expires <= now) return new Response('not signed in', { status: 403 });
    const pair = new WebSocketPair();
    const ws = pair[1];
    const name = decodeURIComponent(req.headers.get('x-tw-name') ?? '').slice(0, 24);
    const used = new Set(party.map((s) => s.p.sid));
    let id: number;
    do id = 1 + Math.floor(Math.random() * 65535);
    while (used.has(id));
    this.ctx.acceptWebSocket(ws, [TAG]);
    this.sockets.add(ws);
    ws.serializeAttachment({
      uid,
      name,
      grant,
      checked: now,
      login: req.headers.get('x-tw-login') ?? undefined,
      sid: id,
      host,
      waiting: !host,
      code,
      cam: false,
      share: false,
      target: destination,
      until: owner?.until ?? now + 3600000,
      win: now,
      frames: 0,
      texts: 0,
    } satisfies Pass);
    this.announce(code);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  /** Per-request authorization. A copied URL alone grants no table or TURN access. */
  grant(uid: string, code: string, table?: string): number {
    const party = this.party(code);
    if (!party.some((s) => s.p.host)) return 0;
    const p = party.find((s) => s.p.uid === uid)?.p;
    if (!p || p.waiting || p.until <= Date.now()) return 0;
    if (table !== undefined && (p.host || !('table' in p.target) || p.target.table !== table)) return 0;
    return p.until;
  }
  leave(ws: WebSocket) {
    if (this.closed.has(ws)) return;
    this.closed.add(ws);
    const p = read(ws);
    try {
      ws.close(4003, 'visit ended');
    } catch {
      /* closed */
    }
    if (p.host) {
      for (const s of this.party(p.code)) this.leave(s.ws);
    } else {
      if (!p.waiting && 'table' in p.target) this.disconnect(p.target.table, p.uid, p.code);
      if (this.party(p.code).some((s) => s.p.host)) this.announce(p.code);
    }
  }
  message(ws: WebSocket, message: string | ArrayBuffer) {
    if (this.closed.has(ws)) return;
    const p = read(ws),
      now = Date.now();
    if (Math.min(p.until, p.grant.expires) <= now) return this.leave(ws);
    if (now - p.win >= 1000) {
      p.win = now;
      p.frames = 0;
      p.texts = 0;
    }
    if (++p.frames > 90 || typeof message !== 'string') return this.leave(ws);
    ws.serializeAttachment(p);
    // An SDP offer with audio, camera and screen transceivers is larger than a table frame.
    const parsed = parseMessage(command, message, MAX_SPACE_MESSAGE_BYTES);
    if (!parsed.ok) return;
    if (p.waiting) return tell(ws, { t: 'error', text: 'รอเจ้าภาพอนุมัติก่อน' });
    const m = parsed.msg;
    const party = this.party(p.code);
    if (!party.some((s) => s.p.host)) return this.leave(ws);
    if (m.t === 'media') {
      if (p.cam === m.cam && p.share === m.share) return;
      if (++p.texts > 6) return;
      ws.serializeAttachment({ ...p, cam: m.cam, share: m.share });
      this.announce(p.code);
      return;
    }
    if (m.t === 'text') {
      if (++p.texts > 4) return;
      ws.serializeAttachment(p);
      for (const s of party) if (!s.p.waiting) tell(s.ws, { t: 'text', from: p.sid, name: p.name, text: m.text });
      return;
    }
    const other = party.find((s) => s.p.sid === m.to);
    if (!other || other.ws === ws) return;
    if (m.t === 'rtc') {
      if (!other.p.waiting) tell(other.ws, { t: 'rtc', from: p.sid, data: m.data });
    } else if (p.host) {
      if (m.t === 'remove') return this.leave(other.ws);
      if (!other.p.waiting) return;
      if (audience(party) < 65536) return tell(ws, { t: 'error', text: 'รับได้สูงสุด 8 คนรวมเจ้าภาพ' });
      other.ws.serializeAttachment({ ...other.p, waiting: false });
      this.announce(p.code);
    }
  }
}
