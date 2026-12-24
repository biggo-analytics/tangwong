import {
  SFU_BATCH,
  SFU_MIN,
  type SfuKind,
  type SfuMember,
  type SfuMessage,
  type SfuReply,
  type SfuRequest,
  type SfuSource,
} from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

type Session = { id: string; mids: string[] };
/** Private to a single authenticated house socket. Stored with that socket across DO hibernation. */
export interface SfuState {
  scope: string;
  epoch: number;
  rev: number;
  ready?: boolean;
  /** Kept in the same order as tx.mids. Legacy attachments have no per-track revisions. */
  kinds?: SfuKind[];
  trackRevs?: SfuMember['trackRevs'];
  tx?: Session;
  rx?: Session;
  answering?: boolean;
  lastPublish?: number;
}
interface Peer {
  sid: number;
  zone: string;
  pair: number;
  grp?: number;
  call: boolean;
  sfu?: SfuState;
}
type Socket = { ws: WebSocket; p: Peer };
type Result = {
  sessionId?: string;
  errorCode?: string;
  sessionDescription?: { type: string; sdp: string };
  tracks?: { mid?: string; errorCode?: string; sessionId?: string; trackName?: string }[];
};
/** Draw 31 uniform bits and reject zero, which the protocol reserves. */
function nonce() {
  const word = new Uint32Array(1);
  let key: number;
  do {
    key = crypto.getRandomValues(word)[0]! >>> 1;
  } while (key === 0);
  return key;
}
const unique = (a: unknown[]) => new Set(a).size === a.length;
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('SFU negotiation failed');
}
function description(r: Result, type: string) {
  check(r.sessionDescription?.type === type && r.sessionDescription.sdp);
  return r.sessionDescription.sdp;
}
// An already absent track is a successful close, never a successful publication or subscription.
const closed = (t: { errorCode?: string }) => !t.errorCode || t.errorCode === 'close_track_error';
function midsOf(r: Result, count: number, closing = false) {
  check(r.tracks?.length === count);
  const mids = r.tracks.map((t) => {
    check((closing ? closed(t) : !t.errorCode) && t.mid && /^[a-zA-Z0-9_-]{1,8}$/.test(t.mid));
    return t.mid;
  });
  check(unique(mids));
  return mids;
}

const kindCode = (kind: SfuKind) => (kind === 'mic' ? 0 : kind === 'cam' ? 1 : 2);

/** The protocol validated the sid and kind. One requested track is unique by construction. */
export function distinctSources(wanted: readonly SfuSource[]) {
  if (wanted.length === 1) return true;
  if (wanted.length > SFU_BATCH) return false;
  const view = scratchView();
  for (let i = 0; i < wanted.length; i++) {
    const source = wanted[i]!;
    view.setUint32(4 * i, source.sid * 4 + kindCode(source.kind), true);
  }
  return !!wasm.sfu_distinct(wanted.length);
}

type RequestedTrack = { sessionId: string; trackName: SfuKind };
type ReturnedTrack = { sessionId?: string; trackName?: string };

/** Match already validated mids to the exact source. A single-track answer may omit its source. */
export function subscriptionOrder(wanted: readonly RequestedTrack[], actual: readonly ReturnedTrack[], mids: string[]) {
  const n = wanted.length;
  check(n && n <= SFU_BATCH && actual.length === n && mids.length === n);
  if (n === 1) {
    const t = actual[0]!;
    check(!t.sessionId || t.sessionId === wanted[0]!.sessionId);
    check(!t.trackName || t.trackName === wanted[0]!.trackName);
    return mids;
  }
  const slots = new Map<string, number>();
  const data = bytes();
  for (let i = 0; i < n; i++) {
    const { sessionId, trackName } = wanted[i]!;
    let slot = slots.get(sessionId);
    if (slot === undefined) {
      slot = slots.size;
      slots.set(sessionId, slot);
    }
    data[i] = 3 * slot + kindCode(trackName);
  }
  for (let i = 0; i < n; i++) {
    const { sessionId, trackName } = actual[i]!;
    const slot = sessionId && slots.get(sessionId);
    check(typeof slot === 'number' && (trackName === 'mic' || trackName === 'cam' || trackName === 'screen'));
    data[n + i] = 3 * slot + kindCode(trackName);
  }
  check(wasm.sfu_order(n) === n);
  const order = bytes();
  const result = new Array<string>(n);
  for (let i = 0; i < n; i++) result[i] = mids[order[i]!]!;
  return result;
}

/** Return owned values before awaiting the provider. Apply them only after a confirmed close. */
export function remainingMids(open: readonly string[], remove: readonly string[]) {
  check(open.length <= SFU_BATCH && remove.length <= open.length);
  if (remove.length === 1) {
    const mid = remove[0]!;
    check(open.includes(mid));
    return open.filter((value) => value !== mid);
  }
  const slots = new Map<string, number>();
  for (let i = 0; i < open.length; i++) slots.set(open[i]!, i);
  const data = bytes();
  for (let i = 0; i < remove.length; i++) data[i] = slots.get(remove[i]!) ?? 255;
  const n = wasm.sfu_trim(open.length, remove.length);
  check(n >= 0);
  const indices = bytes();
  const result = new Array<string>(n);
  for (let i = 0; i < n; i++) result[i] = open[indices[i]!]!;
  return result;
}

/**
 * Only the current roster participates. Assign compact keys by exact room
 * name for this invocation, reserving 0 for no scope and 1 for the house call.
 * Return owned strings before any attachment changes or sends.
 */
export function planSfuScopes(
  all: readonly { p: Pick<Peer, 'zone' | 'pair' | 'grp' | 'call'> }[],
  meetings: ReadonlySet<string>,
) {
  if (all.length > 254) throw new RangeError('Too many SFU participants');
  const buf = bytes();
  const rooms = new Map<string, number>();
  rooms.set('call', 1);
  for (let i = 0; i < all.length; i++) {
    const p = all[i]!.p;
    let room = 0;
    if (meetings.has(p.zone)) {
      room = rooms.get(p.zone) ?? 0;
      if (!room) {
        room = rooms.size + 1;
        rooms.set(p.zone, room);
      }
    }
    buf[2 * i] = room;
    buf[2 * i + 1] = (p.call ? 1 : 0) | (p.grp || p.pair ? 2 : 0);
  }
  if (wasm.audience_sfu(all.length, SFU_MIN) !== all.length) throw new RangeError('Invalid SFU plan');
  const scopes = new Array<string>(all.length);
  for (let i = 0; i < all.length; i++) scopes[i] = buf[i] === 1 ? 'call' : buf[i] ? all[i]!.p.zone : '';
  return scopes;
}

type Participant = { p: Pick<Peer, 'sid' | 'sfu'> };

// The scope has already been decided in Rust. For small changes, build
// the outgoing messages directly from the same socket snapshot.
function projectScope<T extends Participant>(all: readonly T[], scope: string) {
  const members: SfuMember[] = [];
  const joining: number[] = [];
  const recipients: T[] = [];
  for (const socket of all) {
    const s = socket.p.sfu;
    if (s?.scope !== scope) continue;
    recipients.push(socket);
    if (s.ready) members.push(member(socket));
    else joining.push(socket.p.sid);
  }
  return { scope, members, joining, recipients };
}

// Each socket has at most one previous and one new scope. A changed scope
// may be empty. Partition on local indices, never on provider credentials.
export function sfuAnnouncements<T extends Participant>(all: readonly T[], changed: ReadonlySet<string>) {
  if (all.length > 254 || changed.size > 2 * all.length) throw new RangeError('Invalid SFU changes');
  const groups: ReturnType<typeof projectScope<T>>[] = [];
  if (changed.size <= 5 || all.length < 2 * SFU_MIN) {
    for (const scope of changed) {
      const group = projectScope(all, scope);
      if (group.recipients.length) groups.push(group);
    }
    return groups;
  }
  const slots = new Map<string, number>();
  for (const scope of changed) slots.set(scope, slots.size + 1);
  const view = scratchView();
  for (let i = 0; i < all.length; i++) {
    const s = all[i]!.p.sfu;
    const slot = s && slots.get(s.scope);
    view.setUint16(2 * i, slot ? 2 * slot + Number(!!s.ready) : 0, true);
  }
  if (wasm.sfu_announcements(all.length, changed.size) < 0) throw new RangeError('Invalid SFU groups');
  const data = bytes();
  const base = all.length * 2;
  let pos = base + 2 * slots.size;
  let header = base;
  for (const scope of changed) {
    const pending = data[header++]!,
      ready = data[header++]!;
    if (!ready && !pending) continue;
    const members = new Array<SfuMember>(ready);
    const joining = new Array<number>(pending);
    const recipients = new Array<T>(ready + pending);
    for (let i = 0; i < ready; i++) members[i] = member(all[data[pos++]!]!);
    for (let i = 0; i < pending; i++) joining[i] = all[data[pos++]!]!.p.sid;
    for (let i = 0; i < recipients.length; i++) recipients[i] = all[data[pos++]!]!;
    groups.push({ scope, members, joining, recipients });
  }
  return groups;
}

function member({ p }: { p: Pick<Peer, 'sid' | 'sfu'> }): SfuMember {
  const s = p.sfu!;
  return { sid: p.sid, rev: s.rev, kinds: s.kinds ?? [], trackRevs: s.trackRevs };
}

/** Cloudflare IDs and credentials stay here. There is no general purpose proxy or client supplied session ID. */
export class SfuRooms {
  private pending = new Set<WebSocket>();
  constructor(
    private env: Env,
    private sockets: () => Socket[],
    private send: (ws: WebSocket, m: SfuMessage) => void,
    private background: (p: Promise<void>) => void,
  ) {}

  get enabled() {
    return !!(this.env.SFU_APP_ID && this.env.SFU_APP_SECRET);
  }

  private async api(path: string, body?: object): Promise<Result> {
    const url = `https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(this.env.SFU_APP_ID!)}/sessions/${path}`;
    const res = await fetch(url, {
      method: path.endsWith('new') ? 'POST' : 'PUT',
      headers: { Authorization: `Bearer ${this.env.SFU_APP_SECRET}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: 'manual', // workerd supports manual or follow. Reject non-2xx below without following redirects.
      signal: AbortSignal.timeout(8000),
    });
    check(res.ok);
    const data = (await res.json()) as Result;
    check(!data.errorCode);
    return data;
  }

  private async create(): Promise<Session> {
    const { sessionId } = await this.api('new');
    check(sessionId && /^[\w-]{1,64}$/.test(sessionId));
    return { id: sessionId, mids: [] };
  }

  /** Withdraw even when a browser disappeared without sending a final offer. Never log SDP, tracks or credentials. */
  private retire(session?: Session) {
    if (!session?.mids.length) return;
    const close = async () => {
      let tracks = session.mids.map((mid) => ({ mid }));
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const r = await this.api(`${session.id}/tracks/close`, { force: true, tracks });
          const done = new Set(r.tracks?.filter(closed).map((t) => t.mid));
          tracks = tracks.filter((t) => !done.has(t.mid));
          if (!tracks.length) return;
        } catch {
          /* retry a failed revocation once */
        }
      }
      console.warn('SFU track cleanup incomplete');
    };
    this.background(close());
  }

  drop(s?: SfuState) {
    this.retire(s?.tx);
    this.retire(s?.rx);
  }

  /** Only room-wide meetings and explicit house calls. Never bridge two rooms, private talks or proximity circles. */
  reconcile(meetings: ReadonlySet<string>) {
    if (!this.enabled) return;
    const all = this.sockets();
    const scopes = planSfuScopes(all, meetings);
    const changed = new Set<string>();
    for (const [i, { p, ws }] of all.entries()) {
      const next = scopes[i]!;
      if ((p.sfu?.scope ?? '') === next) continue;
      if (p.sfu) {
        changed.add(p.sfu.scope);
        this.drop(p.sfu);
        delete p.sfu;
      }
      if (next) {
        p.sfu = { scope: next, epoch: nonce(), rev: nonce() };
        changed.add(next);
      } else this.send(ws, { v: 1, t: 'sfu.room', room: null });
      ws.serializeAttachment(p);
    }
    // No await has intervened. The current snapshot includes all changes
    // above. Never reuse it across a provider request or hibernation.
    if (!changed.size) return;
    for (const group of sfuAnnouncements(all, changed)) {
      this.broadcast(group.scope, group.recipients, group.members, group.joining);
    }
  }

  announce(scope: string) {
    const { recipients, members, joining } = projectScope(this.sockets(), scope);
    this.broadcast(scope, recipients, members, joining);
  }

  private broadcast(scope: string, all: Socket[], members: SfuMember[], joining: number[]) {
    for (const { ws, p } of all)
      this.send(ws, { v: 1, t: 'sfu.room', room: { scope, epoch: p.sfu!.epoch, members, joining, incremental: true } });
  }

  async handle(ws: WebSocket, msg: SfuRequest) {
    const reply: SfuReply = { v: 1, t: 'sfu.result', req: msg.req, ok: false };
    const peer = ws.deserializeAttachment() as Peer;
    const s = peer.sfu;
    if (!this.enabled || !s || s.epoch !== msg.epoch || this.pending.has(ws)) return this.send(ws, reply);
    this.pending.add(ws);
    const current = () => this.sockets().find((x) => x.ws === ws)?.p;
    try {
      if (msg.action.op === 'publish' && s.ready) {
        // Stop advertising old publications before any fetch yields to a new subscriber.
        s.ready = false;
        ws.serializeAttachment(peer);
        this.announce(s.scope);
      }
      const changed = await this.perform(s, peer.sid, msg.action, reply, () => {
        // Stop new pulls before closing a track. Keep all mids available to cleanup until the provider replies.
        ws.serializeAttachment(peer);
        this.announce(s.scope);
      });
      // A change of room, kick or reconnect can interleave with fetch. Never resurrect a stale attachment.
      const latest = current();
      check(latest && latest.sfu?.epoch === s.epoch);
      latest.sfu = s;
      ws.serializeAttachment(latest);
      if (changed) this.announce(s.scope);
      reply.ok = !reply.stale;
    } catch {
      const latest = current();
      if (s.ready && latest?.sfu?.epoch === s.epoch && ['pull', 'trim', 'answer'].includes(msg.action.op)) {
        // One failed subscription must not tear down this person's mic for the entire group.
        this.retire(s.rx);
        s.rx = undefined;
        s.answering = false;
        latest.sfu = s;
        ws.serializeAttachment(latest);
        reply.retryReceiver = true;
      } else {
        this.drop(s);
        if (latest?.sfu?.epoch === s.epoch) {
          latest.sfu = { scope: s.scope, epoch: s.epoch, rev: nonce(), lastPublish: s.lastPublish };
          ws.serializeAttachment(latest);
          this.announce(s.scope);
        }
      }
    } finally {
      this.pending.delete(ws);
    }
    this.send(
      ws,
      reply.ok
        ? reply
        : { v: 1, t: 'sfu.result', req: msg.req, ok: false, stale: reply.stale, retryReceiver: reply.retryReceiver },
    );
  }

  /** A publisher can leave while the provider is allocating a session or preparing an offer. */
  private sources(s: SfuState, sid: number, wanted: SfuSource[]) {
    const peers = new Map(this.sockets().map(({ p }) => [p.sid, p.sfu]));
    if (peers.get(sid)?.epoch !== s.epoch) return null;
    const tracks = [];
    for (const t of wanted) {
      const pub = peers.get(t.sid);
      if (
        t.sid === sid ||
        !pub?.ready ||
        pub.scope !== s.scope ||
        (pub.rev !== t.rev && pub.trackRevs?.[t.kind] !== t.rev) ||
        !pub.tx ||
        !pub.kinds?.includes(t.kind)
      )
        return null;
      tracks.push({ location: 'remote', sessionId: pub.tx.id, trackName: t.kind });
    }
    return tracks;
  }

  private async perform(
    s: SfuState,
    sid: number,
    a: SfuRequest['action'],
    reply: SfuReply,
    withdrawing: () => void,
  ): Promise<boolean> {
    if (a.op === 'reset') {
      this.drop(s);
      const changed = !!s.ready;
      s.tx = s.rx = undefined;
      s.kinds = undefined;
      s.trackRevs = undefined;
      s.ready = s.answering = false;
      s.rev = nonce();
      return changed;
    }
    check(!!s.answering === (a.op === 'answer'));
    if (a.op === 'publish' || a.op === 'extend' || a.op === 'withdraw') {
      check(!s.lastPublish || Date.now() - s.lastPublish >= 500);
      s.lastPublish = Date.now();
    }
    switch (a.op) {
      case 'withdraw': {
        check(s.ready && s.tx && s.kinds && s.kinds.length === s.tx.mids.length);
        const kinds = s.kinds;
        check(unique(a.kinds) && a.kinds.length < kinds.length && a.kinds.every((k) => kinds.includes(k)));
        const mids = s.tx.mids.filter((_, i) => a.kinds.includes(kinds[i]!));
        s.kinds = kinds.filter((k) => !a.kinds.includes(k));
        s.trackRevs = Object.fromEntries(s.kinds.map((k) => [k, s.trackRevs?.[k] ?? s.rev]));
        s.rev = nonce();
        withdrawing();
        const r = await this.api(`${s.tx.id}/tracks/close`, {
          force: false,
          tracks: mids.map((mid) => ({ mid })),
          sessionDescription: { type: 'offer', sdp: a.sdp },
        });
        check(midsOf(r, mids.length, true).every((mid) => mids.includes(mid)));
        s.tx.mids = s.tx.mids.filter((mid) => !mids.includes(mid));
        reply.sdp = description(r, 'answer');
        return false;
      }
      case 'extend':
      case 'publish': {
        const mids = a.tracks.map((t) => t.mid);
        const kinds = a.tracks.map((t) => t.kind);
        check(unique(kinds) && unique(mids));
        if (a.op === 'extend') {
          check(s.ready && s.tx && s.kinds && s.kinds.length === s.tx.mids.length);
          check(unique([...s.kinds, ...kinds]) && unique([...s.tx.mids, ...mids]));
          // Preserve existing subscriptions. A track removed and later republished gets a fresh identity.
          s.trackRevs = Object.fromEntries(s.kinds.map((k) => [k, s.trackRevs?.[k] ?? s.rev]));
          s.kinds = [...s.kinds, ...kinds];
        } else {
          this.retire(s.tx);
          s.tx = undefined;
          s.trackRevs = undefined;
          s.kinds = kinds;
        }
        s.rev = nonce();
        if (!a.tracks.length) return false;
        if (!s.tx) {
          s.tx = await this.create();
          check(this.sockets().some(({ p }) => p.sid === sid && p.sfu?.epoch === s.epoch));
        }
        s.tx.mids.push(...mids);
        const r = await this.api(`${s.tx.id}/tracks/new`, {
          sessionDescription: { type: 'offer', sdp: a.sdp },
          tracks: a.tracks.map(({ mid, kind }) => ({ location: 'local', mid, trackName: kind })),
        });
        check(midsOf(r, mids.length).every((mid) => mids.includes(mid)));
        reply.sdp = description(r, 'answer');
        return a.op === 'extend';
      }
      case 'ready': {
        if (s.ready) return false;
        s.ready = true;
        return true;
      }
      case 'pull': {
        check(wasm.sfu_capacity(Number(!!s.ready), s.rx?.mids.length ?? 0, a.tracks.length, SFU_BATCH));
        check(distinctSources(a.tracks));
        const tracks = this.sources(s, sid, a.tracks);
        if (!tracks) {
          reply.stale = true;
          return false;
        }
        if (!s.rx) {
          s.rx = await this.create();
          if (!this.sources(s, sid, a.tracks)) {
            reply.stale = true;
            return false;
          }
        }
        const r = await this.api(`${s.rx.id}/tracks/new`, { tracks });
        // Even a partial allocation must be included in cleanup if negotiation fails.
        for (const t of r.tracks ?? []) if (t.mid && !t.errorCode) s.rx.mids.push(t.mid);
        check(unique(s.rx.mids) && this.sources(s, sid, a.tracks));
        const mids = midsOf(r, tracks.length);
        // A multi-track result can arrive in a different order. Never attach another person's audio to a tile.
        reply.mids = subscriptionOrder(tracks, r.tracks!, mids);
        reply.sdp = description(r, 'offer');
        s.answering = true;
        return false;
      }
      case 'answer':
        check(s.rx);
        await this.api(`${s.rx.id}/renegotiate`, { sessionDescription: { type: 'answer', sdp: a.sdp } });
        s.answering = false;
        return false;
      case 'trim': {
        check(s.rx);
        const retained = remainingMids(s.rx.mids, a.mids);
        const r = await this.api(`${s.rx.id}/tracks/close`, {
          force: false,
          tracks: a.mids.map((mid) => ({ mid })),
          sessionDescription: { type: 'offer', sdp: a.sdp },
        });
        check(midsOf(r, a.mids.length, true).every((mid) => a.mids.includes(mid)));
        s.rx.mids = retained;
        reply.sdp = description(r, 'answer');
        return false;
      }
    }
  }
}
