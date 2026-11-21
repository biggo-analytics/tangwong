import { batch, signal } from '@preact/signals';
import type { DrawGuessView } from '@tangwong/games';
import type { MeetChat, MeetView } from '@tangwong/meeting';
import {
  type ChatMsg,
  type Dir,
  decodeRelay,
  type Emote,
  encodeMove,
  type HouseEvent,
  type HouseInfo,
  type Move,
  type Note,
  type PeerInfo,
  type Role,
  type RtcSignal,
  type SpaceClientMsg,
  type SpaceServerMsg,
  type Stroke,
  type TableSummary,
  type ThrowItem,
} from '@tangwong/protocol';

type WithoutV<T> = T extends unknown ? Omit<T, 'v'> : never;
export type OutMsg = WithoutV<SpaceClientMsg>;

/** Render state for another person in the house. Mutated every frame; never put in a signal. */
export interface Ent extends PeerInfo {
  tx: number;
  ty: number;
  walk: number;
  moving: boolean;
  say?: { text: string; until: number };
  emote?: { e: Emote; until: number };
}

export interface Notice {
  id: number;
  text: string;
  at: number;
  kind: 'join' | 'knock' | 'event' | 'info';
}

export type ConnStatus = 'connecting' | 'open' | 'retrying' | 'kicked' | 'deleted' | 'closed';

const MAX_CHAT = 200;

export interface GuessLine {
  id: number;
  uid: string;
  name: string;
  text: string;
  ok: boolean;
}
const wsUrl = (path: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;

/**
 * One live connection to a house (SpaceDO). Owns UI signals (roster, chat, board, schedule, tables)
 * and the per-frame render state of other people. Reconnects with backoff.
 */
export class HouseSession {
  readonly status = signal<ConnStatus>('connecting');
  readonly house = signal<HouseInfo | null>(null);
  readonly role = signal<Role>('member');
  readonly sid = signal(0);
  readonly roster = signal<PeerInfo[]>([]);
  readonly chat = signal<ChatMsg[]>([]);
  readonly unread = signal(0);
  readonly notes = signal<Note[]>([]);
  readonly events = signal<HouseEvent[]>([]);
  readonly tables = signal<TableSummary[]>([]);
  readonly notices = signal<Notice[]>([]);
  readonly unseen = signal(0);
  readonly strokeRev = signal(0);
  strokes: Stroke[] = [];
  /** Draw & guess: the game as this member may see it, its guesses, and the current drawing. */
  readonly dg = signal<DrawGuessView | null>(null);
  readonly dgLog = signal<GuessLine[]>([]);
  dgStrokes: Stroke[] = [];
  onDgStroke?: (s: Stroke | null) => void;
  /** The meeting room as every member sees it, and its whiteboard (loaded when someone opens it). */
  readonly meet = signal<MeetView | null>(null);
  meetStrokes: Stroke[] = [];
  onMeetStroke?: (s: Stroke | null) => void;
  /** The meeting chat (people in the room only), messages not read yet, and whether it is on screen. */
  readonly meetChat = signal<MeetChat[]>([]);
  readonly meetUnread = signal(0);
  meetChatOpen = false;
  onEmote?: (sid: number, e: Emote) => void;
  readonly ents = new Map<number, Ent>();
  chatOpen = false;

  onWelcome?: () => void;
  onRtc?: (from: number, data: RtcSignal) => void;
  onStroke?: (s: Stroke | null) => void;
  onThrow?: (from: number, to: number, item: ThrowItem) => void;
  onKnock?: (from: number) => void;
  onLeave?: (sid: number) => void;

  private ws: WebSocket | null = null;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private noticeId = 0;
  private guessId = 0;

  constructor(
    readonly id: string,
    readonly uid: string,
  ) {}

  connect() {
    this.stopped = false;
    if (this.timer) clearTimeout(this.timer);
    const ws = new WebSocket(wsUrl(`/api/houses/${this.id}/ws`));
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.status.value = this.retries ? 'retrying' : 'connecting';
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') this.handle(JSON.parse(e.data) as SpaceServerMsg);
      else this.relay(e.data as ArrayBuffer);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (
        this.stopped ||
        this.status.value === 'kicked' ||
        this.status.value === 'deleted' ||
        e.code === 4003 ||
        e.code === 4004
      ) {
        if (e.code === 4003) this.status.value = 'kicked';
        if (e.code === 4004) this.status.value = 'deleted';
        return;
      }
      this.status.value = 'retrying';
      const delay = Math.min(15_000, 800 * 2 ** this.retries) * (0.75 + Math.random() * 0.5);
      this.retries += 1;
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }

  close() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close(1000);
    this.ws = null;
    this.status.value = 'closed';
  }

  get open() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  send(msg: OutMsg) {
    if (this.open) this.ws!.send(JSON.stringify({ v: 1, ...msg }));
  }

  sendMove(m: Move) {
    if (this.open) this.ws!.send(encodeMove(m));
  }

  peer(sid: number): Ent | undefined {
    return this.ents.get(sid);
  }

  notify(text: string, kind: Notice['kind'] = 'info') {
    this.notices.value = [{ id: ++this.noticeId, text, at: Date.now(), kind }, ...this.notices.value].slice(0, 30);
    this.unseen.value += 1;
  }

  private relay(buf: ArrayBuffer) {
    const r = decodeRelay(buf);
    const e = r && this.ents.get(r.sid);
    if (!r || !e) return;
    e.tx = r.x;
    e.ty = r.y;
    e.dir = r.dir as Dir;
  }

  private syncRoster() {
    this.roster.value = [...this.ents.values()].map(
      ({ tx: _x, ty: _y, walk: _w, moving: _m, say: _s, emote: _e, ...p }) => p,
    );
  }

  private addEnt(p: PeerInfo) {
    this.ents.set(p.sid, { ...p, tx: p.x, ty: p.y, walk: 0, moving: false });
  }

  private handle(m: SpaceServerMsg) {
    switch (m.t) {
      case 'welcome':
        this.retries = 0;
        batch(() => {
          this.ents.clear();
          for (const p of m.peers) this.addEnt(p);
          this.sid.value = m.sid;
          this.house.value = m.house;
          this.role.value = m.role;
          this.chat.value = m.chat;
          this.notes.value = m.notes;
          this.events.value = m.events;
          this.tables.value = m.tables;
          this.strokes = m.strokes;
          this.strokeRev.value += 1;
          this.dg.value = m.dg;
          this.dgStrokes = m.dgStrokes;
          this.meet.value = m.meet;
          this.syncRoster();
          this.status.value = 'open';
        });
        this.onStroke?.(null);
        this.onDgStroke?.(null);
        this.onWelcome?.();
        return;
      case 'join':
        this.addEnt(m.peer);
        this.syncRoster();
        this.notify(`${m.peer.name} เข้าบ้านแล้ว`, 'join');
        return;
      case 'leave':
        this.ents.delete(m.sid);
        this.syncRoster();
        this.onLeave?.(m.sid);
        return;
      case 'state': {
        const e = this.ents.get(m.sid);
        if (!e) return;
        const { v: _v, t: _t, sid: _s, ...st } = m;
        Object.assign(e, st);
        this.syncRoster();
        return;
      }
      case 'chat': {
        this.chat.value = [...this.chat.value, m.msg].slice(-MAX_CHAT);
        if (!this.chatOpen && m.msg.uid !== this.uid) this.unread.value += 1;
        const e = [...this.ents.values()].find((x) => x.uid === m.msg.uid);
        if (e) e.say = { text: m.msg.text.slice(0, 60), until: performance.now() + 5000 };
        return;
      }
      case 'say': {
        const e = this.ents.get(m.sid);
        if (e) e.say = { text: m.text, until: performance.now() + 3500 };
        return;
      }
      case 'emote': {
        const e = this.ents.get(m.sid);
        if (e) e.emote = { e: m.e, until: performance.now() + 2600 };
        this.onEmote?.(m.sid, m.e);
        return;
      }
      case 'throw':
        this.onThrow?.(m.from, m.to, m.item);
        return;
      case 'knock':
        this.notify(`${this.ents.get(m.from)?.name ?? 'มีคน'} เคาะประตูห้องกระซิบ`, 'knock');
        this.onKnock?.(m.from);
        return;
      case 'rtc':
        this.onRtc?.(m.from, m.data);
        return;
      case 'note':
        this.notes.value = [m.note, ...this.notes.value.filter((n) => n.id !== m.note.id)];
        return;
      case 'note.del':
        this.notes.value = this.notes.value.filter((n) => n.id !== m.id);
        return;
      case 'event': {
        const known = this.events.value.some((e) => e.id === m.event.id);
        this.events.value = [...this.events.value.filter((e) => e.id !== m.event.id), m.event].sort(
          (a, b) => a.at - b.at,
        );
        if (!known && m.event.uid !== this.uid) this.notify(`${m.event.name} นัดวงใหม่`, 'event');
        return;
      }
      case 'event.del':
        this.events.value = this.events.value.filter((e) => e.id !== m.id);
        return;
      case 'wb.stroke':
        this.strokes.push(m.stroke);
        this.onStroke?.(m.stroke);
        return;
      case 'wb.clear':
        this.strokes = [];
        this.strokeRev.value += 1;
        this.onStroke?.(null);
        return;
      case 'tables':
        this.tables.value = m.tables;
        return;
      case 'file.del': {
        const gone = new Set(m.ids);
        this.chat.value = this.chat.value.filter((c) => !c.file || !gone.has(c.file.id));
        return;
      }
      case 'dg': {
        const prev = this.dg.value;
        this.dg.value = m.game;
        const mine = m.game.phase === 'draw' && m.game.drawer?.uid === this.uid;
        if (mine && (prev?.phase !== 'draw' || prev.drawer?.uid !== this.uid || prev.round !== m.game.round))
          this.notify('ตาคุณวาดแล้ว เปิดบอร์ด → วาดทายคำ', 'info');
        if (m.game.phase === 'draw' && prev?.round !== m.game.round) this.dgLog.value = [];
        return;
      }
      case 'dg.stroke':
        this.dgStrokes.push(m.stroke);
        this.onDgStroke?.(m.stroke);
        return;
      case 'dg.clear':
        this.dgStrokes = [];
        this.onDgStroke?.(null);
        return;
      case 'dg.guess':
        this.dgLog.value = [
          ...this.dgLog.value,
          { id: ++this.guessId, uid: m.uid, name: m.name, text: m.text, ok: m.ok },
        ].slice(-80);
        return;
      case 'mt': {
        const prev = this.meet.value;
        this.meet.value = m.meet;
        const st = m.meet.standup;
        if (st && !prev?.standup && st.by.uid !== this.uid)
          this.notify(`${st.by.name} เริ่ม Daily standup ในห้องประชุม`, 'event');
        return;
      }
      case 'mt.stroke':
        this.meetStrokes.push(m.stroke);
        this.onMeetStroke?.(m.stroke);
        return;
      case 'mt.wb.clear':
        this.meetStrokes = [];
        this.onMeetStroke?.(null);
        return;
      case 'mt.strokes':
        this.meetStrokes = m.strokes;
        this.onMeetStroke?.(null);
        return;
      case 'mt.chats':
        this.meetChat.value = m.msgs;
        return;
      case 'mt.chat': {
        this.meetChat.value = [...this.meetChat.value, m.msg].slice(-MAX_CHAT);
        if (m.msg.uid !== this.uid) {
          if (!this.meetChatOpen) this.meetUnread.value += 1;
          // in the room the words also show over the speaker's head
          const e = [...this.ents.values()].find((x) => x.uid === m.msg.uid);
          if (e) e.say = { text: m.msg.text.slice(0, 60), until: performance.now() + 5000 };
        }
        return;
      }
      case 'kicked':
        this.status.value = 'kicked';
        return;
      case 'deleted':
        this.status.value = 'deleted';
        return;
      case 'purge': {
        // a member left and erased their data: drop it from this screen too
        const gone = m.uid;
        this.chat.value = this.chat.value.filter((c) => c.uid !== gone);
        this.meetChat.value = this.meetChat.value.filter((c) => c.uid !== gone);
        this.notes.value = this.notes.value.filter((n) => n.uid !== gone);
        this.events.value = this.events.value
          .filter((e) => e.uid !== gone)
          .map((e) => {
            if (!(gone in e.rsvp)) return e;
            const { [gone]: _, ...rsvp } = e.rsvp;
            return { ...e, rsvp };
          });
        return;
      }
      case 'role': {
        if (m.uid === this.uid) this.role.value = m.role;
        let changed = false;
        for (const e of this.ents.values())
          if (e.uid === m.uid) {
            e.role = m.role;
            changed = true;
          }
        if (changed) this.syncRoster();
        this.notify(m.role === 'owner' ? 'บ้านนี้มีเจ้าของคนใหม่แล้ว' : 'บทบาทในบ้านเปลี่ยนแล้ว', 'info');
        return;
      }
      case 'error':
        this.lastError.value = m.code;
        return;
    }
  }

  readonly lastError = signal<string | null>(null);
}
