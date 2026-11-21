import { signal } from '@preact/signals';
import type { Dir, Emote, Look, ThrowItem } from '@tangwong/protocol';
import * as A from '../art/art.js';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { mode } from '../lib/store';
import { clamp } from '../lib/util';
import { ensurePerson, pidOf } from './people';

export const EMOJI: Record<Emote, string> = {
  wave: '👋',
  laugh: '😂',
  clap: '👏',
  heart: '❤️',
  fire: '🔥',
  cry: '😭',
  wow: '😮',
  pray: '🙏',
};
export const ITEMS: Record<ThrowItem, { name: string; spin: number; react: string[] }> = {
  egg: { name: 'ไข่', spin: 540, react: ['เฮ้ย!', 'ไข่อีกแล้ว', 'เดี๋ยวเหอะ'] },
  slipper: { name: 'รองเท้าแตะ', spin: 900, react: ['โอ๊ย!', 'ใครปาาา', 'ป๊าบ!'] },
  flower: { name: 'ดอกไม้', spin: 360, react: ['เขินนะ', 'ขอบใจจ้า', 'ว้าย'] },
  heart: { name: 'หัวใจ', spin: 0, react: ['รักเหมือนกัน', '❤️', 'ฮิ้ววว'] },
};
export const STATUS_HEX = { free: '#3DDC84', busy: '#F2B92E', away: '#9AA0B5' } as const;
/** People inside a private zone hear only each other (the server applies the same rule to near chat). */
export const PRIVATE_ZONES = new Set(['whisper', 'meet']);
/** Most peers this client opens voice/video links to (the mesh grows as n²; an SFU is the next step). */
export const MAX_MEDIA_LINKS = 8;
const WHISPER_DOOR: A.Rect = [528, 300, 6, 22];
const SPAWN = { x: 344, y: 386 };

interface Self {
  x: number;
  y: number;
  dir: Dir;
  walk: number;
  moving: boolean;
  sit: boolean;
  say?: { text: string; until: number };
  emote?: { e: Emote; until: number };
}
interface Flying {
  item: ThrowItem;
  fx: number;
  fy: number;
  to: number; // sid, or 0 for me
  t0: number;
  dur: number;
}
interface Ctx {
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  me: { uid: string; name: string; look: Look };
  status: () => 'free' | 'busy' | 'away';
  inCall: () => boolean;
  locked: () => boolean;
  /** A full-screen view (the meeting room) is open: arrow keys must not walk the character away. */
  blocked?: () => boolean;
  /** Meeting marks over avatars: the standup speaker and raised hands (uid → place in the queue, from 1). */
  marks?: () => MeetMarks | null;
  /** Someone clicked a spot on the map (e.g. the meeting whiteboard). Return true when it was handled. */
  onSpot?: (spot: string) => boolean;
  onPerson: (sid: number, at: { x: number; y: number }) => void;
}
export interface MeetMarks {
  speaker: string | null;
  hands: ReadonlyMap<string, number>;
}
const GOLD = '#F2B92E';
const TALK = '#2DB563';

const itemCache = new Map<string, HTMLCanvasElement>();
function itemSprite(name: string): HTMLCanvasElement {
  let c = itemCache.get(name);
  if (c) return c;
  const bm = A.BM[name]!;
  c = A.mk(9, 9);
  const g = c.getContext('2d')!;
  bm.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]!;
      if (ch === '.') continue;
      g.fillStyle = bm.pal[ch] ?? A.INK;
      g.fillRect(x, y, 1, 1);
    }
  });
  itemCache.set(name, c);
  return c;
}

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, c: string) {
  g.fillStyle = c;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

/**
 * The pixel house: input, movement with collision, camera, rendering of people (with live camera tiles over
 * heads when in earshot), throws and emotes, voice range for the WebRTC mesh, and position/state sync.
 */
export class World {
  readonly zone = signal<A.Zone>(A.UNDER);
  readonly nearby = signal<number[]>([]);
  /** People left out of the mesh because of {@link MAX_MEDIA_LINKS}. */
  readonly capped = signal(0);
  readonly zoomLevel = signal(2.5);
  radius = 112;
  self: Self = { ...SPAWN, dir: 'up', walk: 0, moving: false, sit: false };
  private g: CanvasRenderingContext2D | null = null;
  private S = 3;
  private dpr = 1;
  private camX = 0;
  private camY = 0;
  private ox = 0;
  private oy = 0;
  private first = true;
  private keys = new Set<string>();
  /** Analog direction from the on-screen joystick, each axis -1..1. */
  private stick = { x: 0, y: 0 };
  private target: { x: number; y: number } | null = null;
  private raf = 0;
  private last = performance.now();
  private lastSent = 0;
  private lastSig = '';
  private lastState = '';
  private lastVoice = 0;
  private flying: Flying[] = [];
  private videos = new Map<string, HTMLVideoElement>();
  private videoHost: HTMLElement;
  private ncv = A.mk(1, 1);
  private ro: ResizeObserver;
  private cleanup: (() => void)[] = [];

  constructor(
    private cv: HTMLCanvasElement,
    private c: Ctx,
  ) {
    this.zoomLevel.value = matchMedia('(max-width: 640px)').matches ? 2 : 2.5;
    this.videoHost = document.createElement('div');
    this.videoHost.className = 'rtc-video';
    document.body.append(this.videoHost);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(cv);
    this.bindInput();
    c.house.onWelcome = () => {
      this.lastSig = '';
      this.lastState = '';
      this.sync(performance.now(), true);
    };
    c.house.onThrow = (from, to, item) => this.launch(item, from, to === c.house.sid.value ? 0 : to);
  }

  start() {
    this.resize();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt, now);
      this.render(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    for (const f of this.cleanup) f();
    this.videoHost.remove();
  }

  zoom(delta: number) {
    this.zoomLevel.value = clamp(this.zoomLevel.value + delta, 1.5, 4);
    this.resize();
  }

  recenter() {
    this.first = true;
  }

  /** Walk to (and sit at) a spot, e.g. the mat when joining a table. */
  sitAt(x: number, y: number, dir: Dir) {
    Object.assign(this.self, { x, y, dir, sit: true, moving: false });
    this.target = null;
  }

  stand() {
    this.self.sit = false;
  }

  /** Sit on a free chair at the meeting table (or keep the one we sit on). False when every chair is taken. */
  sitAtMeeting(): boolean {
    const me = this.self;
    const near = (p: { x: number; y: number }, x: number, y: number) => Math.abs(p.x - x) < 4 && Math.abs(p.y - y) < 4;
    const mine = A.MEET_SEATS.find(([x, y]) => near(me, x, y));
    if (mine) {
      this.sitAt(mine[0], mine[1], mine[2]);
      return true;
    }
    const others = [...this.c.house.ents.values()].map((e) => ({ x: e.tx, y: e.ty }));
    const free = A.MEET_SEATS.find(([x, y]) => !others.some((o) => near(o, x, y)));
    if (free) {
      this.sitAt(free[0], free[1], free[2]);
      return true;
    }
    // every chair is taken: stand inside by the door
    Object.assign(me, { x: 760, y: 300, dir: 'up', sit: false, moving: false });
    this.target = null;
    return false;
  }

  /**
   * Two people may pick the same free chair at the same moment (each browser chooses on its own). The one who
   * came into the house later (higher session id) moves to another free chair.
   */
  private keepOwnChair() {
    const me = this.self;
    if (!me.sit) return;
    const near = (p: { x: number; y: number }, x: number, y: number) => Math.abs(p.x - x) < 4 && Math.abs(p.y - y) < 4;
    const mine = A.MEET_SEATS.find(([x, y]) => near(me, x, y));
    if (!mine) return;
    const mySid = this.c.house.sid.value;
    const others = [...this.c.house.ents.values()];
    if (!others.some((e) => e.sid < mySid && near({ x: e.tx, y: e.ty }, mine[0], mine[1]))) return;
    const free = A.MEET_SEATS.find(
      ([x, y]) => !others.some((e) => near({ x: e.tx, y: e.ty }, x, y)) && !near(me, x, y),
    );
    if (free) this.sitAt(free[0], free[1], free[2]);
  }

  /** Step out of the meeting room through its door. */
  leaveMeeting() {
    const [x, y] = A.MEET_EXIT;
    Object.assign(this.self, { x, y, dir: 'left', sit: false, moving: false });
    this.target = null;
  }

  say(text: string) {
    this.self.say = { text, until: performance.now() + 4000 };
  }

  emote(e: Emote) {
    this.self.emote = { e, until: performance.now() + 2600 };
  }

  /** Throw at the nearest person (or a given one). Returns their name, or null if nobody is around. */
  throwAt(item: ThrowItem, sid?: number): string | null {
    const target = sid !== undefined ? this.c.house.ents.get(sid) : this.nearest(220);
    if (!target) return null;
    this.c.house.send({ t: 'throw', item, to: target.sid });
    return target.name;
  }

  private nearest(max: number) {
    let best: ReturnType<HouseSession['ents']['get']>;
    let bd = max;
    for (const e of this.c.house.ents.values()) {
      const d = Math.hypot(e.x - this.self.x, e.y - this.self.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private launch(item: ThrowItem, from: number, to: number) {
    const src = from === this.c.house.sid.value ? this.self : this.c.house.ents.get(from);
    if (!src) return;
    A.SFX.whoosh();
    this.flying.push({ item, fx: src.x, fy: src.y - 14, to, t0: performance.now(), dur: 620 });
  }

  private resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.max(1, Math.round(r.width * this.dpr));
    this.cv.height = Math.max(1, Math.round(r.height * this.dpr));
    this.S = Math.max(1, Math.round(this.zoomLevel.value * this.dpr));
    this.g = this.cv.getContext('2d');
    this.ncv.width = this.cv.width;
    this.ncv.height = this.cv.height;
  }

  private bindInput() {
    const KEYMAP: Record<string, string> = {
      ArrowUp: 'up',
      KeyW: 'up',
      ArrowDown: 'down',
      KeyS: 'down',
      ArrowLeft: 'left',
      KeyA: 'left',
      ArrowRight: 'right',
      KeyD: 'right',
      ShiftLeft: 'shift',
      ShiftRight: 'shift',
    };
    const typing = (e: Event) => {
      const t = e.target as HTMLElement | null;
      return (
        !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      );
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e) || document.querySelector('.modal-wrap:not([hidden])')) return;
      if (e.code === 'Space' && !e.repeat) {
        this.c.media.talk(true);
        if (this.c.media.pushToTalk.value) e.preventDefault();
      }
      if (this.c.blocked?.()) return;
      const k = KEYMAP[e.code];
      if (k) {
        this.keys.add(k);
        if (k !== 'shift') e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = KEYMAP[e.code];
      if (k) this.keys.delete(k);
      if (e.code === 'Space') this.c.media.talk(false);
    };
    const blur = () => this.keys.clear();
    const click = (e: PointerEvent) => {
      const r = this.cv.getBoundingClientRect();
      const wx = ((e.clientX - r.left) * this.dpr + this.ox) / this.S;
      const wy = ((e.clientY - r.top) * this.dpr + this.oy) / this.S;
      for (const p of this.c.house.ents.values()) {
        if (Math.abs(p.x - wx) < 9 && wy > p.y - 24 && wy < p.y + 3) {
          this.c.onPerson(p.sid, { x: e.clientX, y: e.clientY });
          return;
        }
      }
      for (const s of A.SPOTS) {
        const [x, y, w, h] = s.r;
        if (wx >= x && wx < x + w && wy >= y && wy < y + h && this.c.onSpot?.(s.id)) return;
      }
      this.target = { x: clamp(wx, 4, A.WW - 4), y: clamp(wy, 4, A.WH - 4) };
      this.cv.focus();
    };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    this.cv.addEventListener('pointerdown', click);
    this.cleanup.push(() => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
      this.cv.removeEventListener('pointerdown', click);
    });
  }

  private hits(x: number, y: number): boolean {
    const l = x - 5;
    const t = y - 4;
    const w = 10;
    const h = 4;
    if (l < 2 || t < 2 || l + w > A.WW - 2 || t + h > A.WH - 2) return true;
    const blocked = (s: A.Rect) => l < s[0] + s[2] && l + w > s[0] && t < s[1] + s[3] && t + h > s[1];
    if (A.SOLIDS.some(blocked)) return true;
    const lockedByOther = [...this.c.house.ents.values()].some((e) => e.zone === 'whisper' && e.lock);
    return lockedByOther && this.zone.value.id !== 'whisper' && blocked(WHISPER_DOOR);
  }

  private tryMove(dx: number, dy: number) {
    const nx = this.self.x + dx;
    const ny = this.self.y + dy;
    if (!this.hits(nx, ny) || this.hits(this.self.x, this.self.y)) {
      this.self.x = nx;
      this.self.y = ny;
    }
  }

  private zoneAt(x: number, y: number): A.Zone {
    for (const z of A.ZONES) {
      const r = z.r;
      if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) return z;
    }
    return x >= A.FX0 && x < A.FX1 && y >= A.FY0 && y < A.FY1 ? A.UNDER : A.YARD;
  }

  /** Touch joystick input; (0, 0) releases it. */
  setStick(x: number, y: number) {
    this.stick = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  private update(dt: number, now: number) {
    const me = this.self;
    let vx = (this.keys.has('right') ? 1 : 0) - (this.keys.has('left') ? 1 : 0);
    let vy = (this.keys.has('down') ? 1 : 0) - (this.keys.has('up') ? 1 : 0);
    const push = Math.hypot(this.stick.x, this.stick.y);
    if (!vx && !vy && push > 0.2) {
      vx = this.stick.x;
      vy = this.stick.y;
    }
    if (vx || vy) this.target = null;
    else if (this.target) {
      const dx = this.target.x - me.x;
      const dy = this.target.y - me.y;
      const d = Math.hypot(dx, dy);
      if (d < 1.5) this.target = null;
      else {
        vx = dx / d;
        vy = dy / d;
      }
    }
    const len = Math.hypot(vx, vy);
    if (len > 0) {
      me.sit = false;
      vx /= len;
      vy /= len;
      const run = this.keys.has('shift') || push > 0.92;
      const sp = (run ? 122 : 74) * dt;
      const bx = me.x;
      const by = me.y;
      this.tryMove(vx * sp, 0);
      this.tryMove(0, vy * sp);
      const moved = Math.hypot(me.x - bx, me.y - by);
      me.moving = moved > 0.01;
      if (this.target && moved < sp * 0.2) this.target = null;
      me.dir = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 'left' : 'right') : vy < 0 ? 'up' : 'down';
      me.walk += dt * (run ? 13 : 9);
    } else me.moving = false;

    // others glide toward their last reported position
    for (const e of this.c.house.ents.values()) {
      const dx = e.tx - e.x;
      const dy = e.ty - e.y;
      const d = Math.hypot(dx, dy);
      if (d > 140) {
        e.x = e.tx;
        e.y = e.ty;
        e.moving = false;
      } else if (d > 0.6) {
        const s = Math.min(d, Math.max(70, d * 7) * dt);
        e.x += (dx / d) * s;
        e.y += (dy / d) * s;
        e.moving = true;
        e.walk += dt * 9;
        e.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      } else e.moving = false;
    }

    const z = this.zoneAt(me.x, me.y);
    if (z.id !== this.zone.value.id) this.zone.value = z;
    this.sync(now, false);
    if (now - this.lastVoice > 400) {
      this.lastVoice = now;
      this.voice();
      if (this.zone.value.id === 'meet') this.keepOwnChair();
    }
    this.flying = this.flying.filter((f) => {
      if (now - f.t0 < f.dur) return true;
      this.impact(f);
      return false;
    });
  }

  /** Position at most 8 times a second, state only when it changes. */
  private sync(now: number, force: boolean) {
    const me = this.self;
    const sig = `${Math.round(me.x)},${Math.round(me.y)},${me.dir}`;
    if (force || (sig !== this.lastSig && now - this.lastSent >= 125)) {
      this.lastSig = sig;
      this.lastSent = now;
      this.c.house.sendMove({ x: me.x, y: me.y, dir: me.dir });
    }
    const m = this.c.media;
    const st = {
      zone: this.zone.value.id,
      status: this.c.status(),
      mic: m.mic.value,
      cam: m.cam.value,
      share: m.share.value,
      sit: me.sit,
      lock: this.c.locked() && this.zone.value.id === 'whisper',
      call: this.c.inCall(),
    };
    const key = JSON.stringify(st);
    if (force || key !== this.lastState) {
      this.lastState = key;
      this.c.house.send({ t: 'state', ...st });
    }
  }

  /** Who can hear whom: private zones only hear themselves, otherwise distance; the house call joins everyone in it. */
  private voice() {
    const me = this.self;
    const myZone = this.zone.value.id;
    const m = this.c.media;
    const myMedia = m.mic.value || m.cam.value || m.share.value;
    const inCall = this.c.inCall();
    const wanted = new Set<number>();
    const allowed = new Set<number>();
    const near: number[] = [];
    for (const e of this.c.house.ents.values()) {
      const d = Math.hypot(e.x - me.x, e.y - me.y);
      const priv = PRIVATE_ZONES.has(myZone) || PRIVATE_ZONES.has(e.zone);
      const hear = priv ? myZone === e.zone : d <= this.radius;
      const call = inCall && e.call;
      if (hear) near.push(e.sid);
      const media = myMedia || e.mic || e.cam || e.share;
      if ((hear || call) && media) wanted.add(e.sid);
      if (call || (priv ? myZone === e.zone : d <= this.radius * 1.5 + 40)) allowed.add(e.sid);
      this.c.mesh.setVolume(e.sid, call ? 1 : hear ? clamp(1.25 - d / this.radius, 0.3, 1) : 0);
    }
    // A P2P mesh gets heavy past ~8 links: keep screen sharers first, then the nearest people.
    if (wanted.size > MAX_MEDIA_LINKS) {
      const rank = (sid: number) => {
        const e = this.c.house.ents.get(sid)!;
        return (e.share ? 0 : 1e6) + Math.hypot(e.x - me.x, e.y - me.y);
      };
      const keep = [...wanted].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_MEDIA_LINKS);
      if (this.capped.value !== wanted.size - keep.length) this.capped.value = wanted.size - keep.length;
      wanted.clear();
      for (const sid of keep) wanted.add(sid);
    } else if (this.capped.value !== 0) this.capped.value = 0;
    this.c.mesh.update(wanted, allowed);
    const prev = this.nearby.value;
    if (prev.length !== near.length || prev.some((s, i) => s !== near[i])) this.nearby.value = near;
  }

  private impact(f: Flying) {
    const target = f.to === 0 ? this.self : this.c.house.ents.get(f.to);
    if (!target) return;
    if (f.item === 'egg') A.SFX.splat();
    else if (f.item === 'slipper') A.SFX.bonk();
    else A.SFX.pop();
    const lines = ITEMS[f.item].react;
    if (f.to === 0)
      target.say = { text: lines[Math.floor(Math.random() * lines.length)]!, until: performance.now() + 2200 };
  }

  private videoFor(key: string, stream: MediaStream | null): HTMLVideoElement | null {
    let v = this.videos.get(key);
    if (!stream) {
      if (v) {
        v.srcObject = null;
        v.remove();
        this.videos.delete(key);
      }
      return null;
    }
    if (!v) {
      v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.autoplay = true;
      this.videoHost.append(v);
      this.videos.set(key, v);
    }
    if (v.srcObject !== stream) {
      v.srcObject = stream;
      void v.play().catch(() => undefined);
    }
    return v.readyState >= 2 ? v : null;
  }

  private render(now: number) {
    const g = this.g;
    if (!g) return;
    const { S, dpr: d } = this;
    const me = this.self;
    const cw = this.cv.width;
    const ch = this.cv.height;
    const vw = cw / S;
    const vh = ch / S;
    const tx = vw >= A.WW ? (A.WW - vw) / 2 : clamp(me.x - vw / 2, 0, A.WW - vw);
    const ty = vh >= A.WH ? (A.WH - vh) / 2 : clamp(me.y - 12 - vh / 2, 0, A.WH - vh);
    if (this.first) {
      this.camX = tx;
      this.camY = ty;
      this.first = false;
    } else {
      this.camX += (tx - this.camX) * 0.16;
      this.camY += (ty - this.camY) * 0.16;
    }
    const ox = Math.round(this.camX * S);
    const oy = Math.round(this.camY * S);
    this.ox = ox;
    this.oy = oy;
    const night = mode.value === 'night';
    const house = this.c.house;
    const myPid = ensurePerson(this.c.me.uid, this.c.me.name, this.c.me.look);

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#7FB95A';
    g.fillRect(0, 0, cw, ch);
    g.setTransform(S, 0, 0, S, -ox, -oy);
    g.drawImage(A.STATIC, 0, 0);
    const zone = this.zone.value;
    if (zone.act) {
      const r = zone.r;
      g.strokeStyle = 'rgba(255,236,170,.75)';
      g.lineWidth = 1;
      g.setLineDash([3, 3]);
      g.lineDashOffset = -(now / 80);
      g.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
      g.setLineDash([]);
    }
    if (this.c.media.mic.value || this.c.media.cam.value) {
      g.strokeStyle = 'rgba(255,255,255,.35)';
      g.setLineDash([2, 3]);
      g.beginPath();
      g.arc(me.x, me.y - 3, this.radius, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
    if (this.target) {
      g.fillStyle = 'rgba(255,255,255,.85)';
      const x = Math.round(this.target.x);
      const y = Math.round(this.target.y);
      g.fillRect(x - 2, y, 5, 1);
      g.fillRect(x, y - 2, 1, 5);
    }

    type Item = {
      y: number;
      prop?: A.Prop;
      pid?: string;
      e?: { x: number; y: number; dir: Dir; walk: number; moving: boolean; sit: boolean };
    };
    const list: Item[] = A.PROPS.map((p) => ({ y: p.y, prop: p }));
    list.push({ y: me.y, pid: myPid, e: me });
    for (const e of house.ents.values()) list.push({ y: e.y, pid: ensurePerson(e.uid, e.name, e.look), e });
    list.push({ y: 222, pid: 'dog' });
    list.sort((a, b) => a.y - b.y);
    const marks = this.c.marks?.() ?? null;
    const speakerPid = marks?.speaker ? (marks.speaker === this.c.me.uid ? myPid : pidOf(marks.speaker)) : null;
    for (const it of list) {
      if (it.prop) {
        it.prop.draw(g, now);
        continue;
      }
      if (it.pid === 'dog') {
        g.drawImage(A.DOG[Math.floor(now / 900) % 2]!, 113, 209);
        continue;
      }
      const e = it.e!;
      const fr = e.moving ? ([1, 0, 2, 0][Math.floor(e.walk) % 4] ?? 0) : 0;
      const x = Math.round(e.x);
      const y = Math.round(e.y);
      if (it.pid === speakerPid) {
        // the standup speaker stands in a soft gold spotlight
        const pulse = 0.35 + 0.15 * Math.sin(now / 260);
        g.fillStyle = `rgba(242,185,46,${pulse})`;
        g.beginPath();
        g.ellipse(x, y, 11, 4.5, 0, 0, Math.PI * 2);
        g.fill();
      }
      if (!e.sit) {
        g.fillStyle = 'rgba(0,0,0,.22)';
        g.fillRect(x - 5, y - 1, 10, 2);
        g.fillRect(x - 3, y + 1, 6, 1);
      }
      g.drawImage(A.sprite(it.pid!, e.dir, fr, e.sit), x - 9, y - (e.sit ? 19 : 23));
    }
    for (const [bx, by] of A.BULBS) {
      g.fillStyle = '#2A2A2A';
      g.fillRect(bx, by - 30, 1, 18);
      g.fillStyle = night ? '#FFF4C2' : '#F2E3B0';
      g.fillRect(bx - 1, by - 12, 3, 4);
    }
    // throws in flight
    for (const f of this.flying) {
      const tgt = f.to === 0 ? me : house.ents.get(f.to);
      if (!tgt) continue;
      const t = (now - f.t0) / f.dur;
      const tx2 = tgt.x;
      const ty2 = tgt.y - 14;
      const arc = Math.min(60, 20 + Math.hypot(tx2 - f.fx, ty2 - f.fy) * 0.3);
      const x = f.fx + (tx2 - f.fx) * t;
      const y = f.fy + (ty2 - f.fy) * t - arc * 4 * t * (1 - t);
      g.save();
      g.translate(x, y);
      g.rotate(((ITEMS[f.item].spin * t) / 180) * Math.PI);
      g.drawImage(itemSprite(f.item), -4.5, -4.5);
      g.restore();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);

    if (night) this.nightPass(g, now);

    // area labels
    g.textBaseline = 'middle';
    g.font = `600 ${Math.round(11 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
    for (const [lx, ly, txt] of A.LABELS) {
      const sx = Math.round(lx * S - ox);
      const sy = Math.round(ly * S - oy);
      const w = g.measureText(txt).width + 16 * d;
      const h = 20 * d;
      if (sx > cw || sy > ch || sx + w < 0 || sy + h < 0) continue;
      rrect(g, sx, sy - h, w, h, 7 * d, 'rgba(255,255,255,.88)');
      g.fillStyle = '#3A3F5C';
      g.fillText(txt, sx + 8 * d, sy - h / 2 + 0.5);
    }

    // name tags, or live tiles for people in earshot (Gather-style)
    const near = new Set(this.nearby.value);
    const remote = this.c.mesh.remote.value;
    const tagFont = `600 ${Math.round(11.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
    const talking = this.c.mesh.speaking.value;
    const people: {
      key: string;
      uid: string;
      pid: string;
      name: string;
      e: Self;
      you: boolean;
      tile: boolean;
      cam: MediaStream | null;
      mic: boolean;
      talk: boolean;
      status: keyof typeof STATUS_HEX;
    }[] = [];
    people.push({
      key: 'me',
      uid: this.c.me.uid,
      pid: myPid,
      name: 'คุณ',
      e: me,
      you: true,
      tile: near.size > 0,
      cam: this.c.media.camStream.value,
      mic: this.c.media.mic.value,
      talk: near.size > 0 && this.c.media.mic.value && this.c.media.level.value > 0.08,
      status: this.c.status(),
    });
    for (const e of house.ents.values()) {
      people.push({
        key: String(e.sid),
        uid: e.uid,
        pid: pidOf(e.uid),
        name: e.name,
        e,
        you: false,
        tile: near.has(e.sid),
        cam: e.cam ? (remote.get(e.sid)?.cam ?? null) : null,
        mic: e.mic,
        talk: talking.has(e.sid),
        status: e.status,
      });
    }
    for (const p of people) {
      const e = p.e;
      const cx = Math.round(e.x * S - ox);
      const top = Math.round((e.y - (e.sit ? 19 : 23)) * S - oy) - 3 * d;
      if (cx < -200 || cx > cw + 200 || top < -140 || top > ch + 80) continue;
      let head = top;
      g.font = tagFont;
      if (p.tile) {
        const ts = Math.round(46 * d);
        head = top - ts - 12 * d;
        const x = cx - ts / 2;
        rrect(g, x - 2 * d, head - 2 * d, ts + 4 * d, ts + 4 * d, 12 * d, 'rgba(255,255,255,.96)');
        g.save();
        g.beginPath();
        g.roundRect(x, head, ts, ts, 10 * d);
        g.clip();
        const video = this.videoFor(p.key, p.cam);
        if (video) {
          const vw2 = video.videoWidth;
          const vh2 = video.videoHeight;
          const s = Math.min(vw2, vh2);
          g.imageSmoothingEnabled = true;
          g.drawImage(video, (vw2 - s) / 2, (vh2 - s) / 2, s, s, x, head, ts, ts);
          g.imageSmoothingEnabled = false;
        } else {
          g.fillStyle = A.PEOPLE[p.pid]?.bg ?? '#3B5BB5';
          g.fillRect(x, head, ts, ts);
          g.drawImage(A.porSrc(p.pid), 1.5, 0, 15, 15, x, head + ts * 0.1, ts, ts);
        }
        g.font = `600 ${Math.round(9.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
        const nw = g.measureText(p.name).width + 8 * d;
        rrect(g, x + 3 * d, head + ts - 16 * d, nw, 13 * d, 4 * d, 'rgba(18,20,34,.72)');
        g.fillStyle = '#fff';
        g.fillText(p.name, x + 7 * d, head + ts - 9.5 * d);
        g.restore();
        const ring = p.uid === marks?.speaker ? GOLD : p.talk ? TALK : null;
        if (ring) {
          g.strokeStyle = ring;
          g.lineWidth = 3 * d;
          g.beginPath();
          g.roundRect(x - 1.5 * d, head - 1.5 * d, ts + 3 * d, ts + 3 * d, 11 * d);
          g.stroke();
        }
        if (!p.mic) {
          g.fillStyle = '#E5484D';
          g.beginPath();
          g.arc(x + ts - 3 * d, head + 3 * d, 6.5 * d, 0, 7);
          g.fill();
          g.strokeStyle = '#fff';
          g.lineWidth = 1.6 * d;
          g.beginPath();
          g.moveTo(x + ts - 6.5 * d, head - 0.5 * d);
          g.lineTo(x + ts + 0.5 * d, head + 6.5 * d);
          g.stroke();
        }
      } else {
        this.videoFor(p.key, null);
        const tw = g.measureText(p.name).width;
        const w = tw + 26 * d;
        const h = 20 * d;
        const x = cx - w / 2;
        const y = top - h;
        rrect(g, x, y, w, h, 7 * d, p.you ? 'rgba(74,79,224,.95)' : 'rgba(30,33,54,.9)');
        const ring = p.uid === marks?.speaker ? GOLD : p.talk ? TALK : null;
        if (ring) {
          g.strokeStyle = ring;
          g.lineWidth = 2 * d;
          g.beginPath();
          g.roundRect(x - 1 * d, y - 1 * d, w + 2 * d, h + 2 * d, 8 * d);
          g.stroke();
        }
        g.fillStyle = STATUS_HEX[p.status];
        g.beginPath();
        g.arc(x + 10 * d, y + h / 2, 3.2 * d, 0, 7);
        g.fill();
        g.fillStyle = '#fff';
        g.fillText(p.name, x + 18 * d, y + h / 2 + 0.5);
        head = y;
      }
      if (marks) {
        const hand = marks.hands.get(p.uid);
        const badges: { text: string; bg: string; ink: string }[] = [];
        if (p.uid === marks.speaker) badges.push({ text: 'ตาพูด', bg: GOLD, ink: '#2A2210' });
        if (hand !== undefined) badges.push({ text: `✋ ${hand}`, bg: '#FFF4D6', ink: '#5A4310' });
        if (badges.length) {
          g.font = `700 ${Math.round(10.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
          const bh = 18 * d;
          const widths = badges.map((b) => g.measureText(b.text).width + 14 * d);
          let bx = cx - (widths.reduce((a, b) => a + b, 0) + (badges.length - 1) * 4 * d) / 2;
          const by = head - bh - 4 * d;
          badges.forEach((b, i) => {
            const bw = widths[i]!;
            rrect(g, bx, by, bw, bh, 9 * d, b.bg);
            g.fillStyle = b.ink;
            g.fillText(b.text, bx + 7 * d, by + bh / 2 + 0.5);
            bx += bw + 4 * d;
          });
          head = by;
        }
      }
      const say = e.say;
      if (say && say.until > now) {
        g.font = tagFont;
        const bw = g.measureText(say.text).width + 20 * d;
        const bh = 26 * d;
        const bx = cx - bw / 2;
        const by = head - bh - 10 * d;
        g.shadowColor = 'rgba(0,0,0,.22)';
        g.shadowBlur = 8 * d;
        rrect(g, bx, by, bw, bh, 10 * d, '#fff');
        g.beginPath();
        g.moveTo(cx - 5 * d, by + bh - 1);
        g.lineTo(cx + 5 * d, by + bh - 1);
        g.lineTo(cx, by + bh + 6 * d);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#252A47';
        g.fillText(say.text, bx + 10 * d, by + bh / 2 + 0.5);
        head = by;
      }
      const em = e.emote;
      if (em && em.until > now) {
        const p2 = 1 - (em.until - now) / 2600;
        g.font = `${Math.round(26 * d)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        g.globalAlpha = Math.min(1, (1 - p2) * 3);
        g.fillText(EMOJI[em.e], cx - 13 * d, head - 18 * d - p2 * 24 * d);
        g.globalAlpha = 1;
      }
    }
    // drop videos of people who left
    for (const key of [...this.videos.keys()]) if (!people.some((p) => p.key === key)) this.videoFor(key, null);
  }

  private nightPass(g: CanvasRenderingContext2D, now: number) {
    const { S, ox, oy } = this;
    const n = this.ncv;
    const ng = n.getContext('2d')!;
    ng.globalCompositeOperation = 'source-over';
    ng.clearRect(0, 0, n.width, n.height);
    ng.fillStyle = 'rgba(14,18,44,.58)';
    ng.fillRect(0, 0, n.width, n.height);
    ng.globalCompositeOperation = 'destination-out';
    const lights: A.Light[] = [...A.LIGHTS, { x: this.self.x, y: this.self.y - 8, r: 34, c: '255,255,255' }];
    for (const L of lights) {
      const fl = L.f ? 0.94 + 0.06 * Math.sin(now / 90 + L.x) : 1;
      const sx = L.x * S - ox;
      const sy = L.y * S - oy;
      const r = L.r * S * fl;
      if (sx < -r || sy < -r || sx > n.width + r || sy > n.height + r) continue;
      const gr = ng.createRadialGradient(sx, sy, 0, sx, sy, r);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(0.5, 'rgba(0,0,0,.8)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ng.fillStyle = gr;
      ng.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    g.drawImage(n, 0, 0);
    g.globalCompositeOperation = 'lighter';
    for (const L of A.LIGHTS) {
      const sx = L.x * S - ox;
      const sy = L.y * S - oy;
      const r = L.r * S * 0.7;
      const gr = g.createRadialGradient(sx, sy, 0, sx, sy, r);
      gr.addColorStop(0, `rgba(${L.c},.2)`);
      gr.addColorStop(1, `rgba(${L.c},0)`);
      g.fillStyle = gr;
      g.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
  }
}
