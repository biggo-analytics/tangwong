import { PEN_ERASE_MAX, PEN_ERASE_MIN, PEN_MAX, PEN_MAX_COORDS } from '@tangwong/protocol';
import { createPortal } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { type Eraser, eraseStrokes } from '../lib/pen-erase';
import { addPoints, capKept, STROKE_LIMITS, STROKE_POINTS } from '../lib/pen-kept';
import { storeGet, storeSet } from '../lib/util';
import { Icon, Video } from './common';
import { observeShareSize } from './share-size';

/** One colour per person, stable by sid. */
const PALETTE = ['#e5484d', '#2f7de1', '#1f9d55', '#f08c00', '#8e4ec6', '#0ea5a5', '#d6409f', '#6b7280'];
const colorOf = (sid: number) => PALETTE[sid % PALETTE.length]!;
/**
 * Pen on/off per sharer, remembered while that share is live: the picture is shown by different views (the small
 * floating one, the call, the meeting room) and each remount must find the pen as the person left it. The entry is
 * dropped when a view goes away because the share ended, so a new share starts with the pen off.
 */
const penOnFor = new Set<number>();

/** The colours you can pick for your own ink (indexes into PALETTE). */
const PICKS = [0, 1, 2, 3, 4, 5];

/**
 * Laser-pointer ink: every point stays bright for HOLD_MS after it was drawn, then fades out by LIFE_MS, so the
 * trail shrinks from its tail even while the pen is still moving and nothing stays on the picture.
 */
const HOLD_MS = 1000;
const LIFE_MS = 2500;
/** Fading pen: a stroke stays this long after the pen lifts, then fades over PEN_FADE_MS (about 10 s in all). */
const PEN_HOLD_MS = 9000;
const PEN_FADE_MS = 1000;
/** A pen stroke whose pen never lifted (the drawer left) fades this long after its last point. */
const PEN_STALE_MS = 8000;
/** A line that stays keeps its drawer's name tag only this long, so the tag does not cover the picture for good. */
const TAG_MS = 4000;
type Mode = 'laser' | 'pen' | 'stay' | 'erase';
const MODES: { mode: Mode; label: string; title: string; icon?: string }[] = [
  { mode: 'laser', label: 'เลเซอร์', title: 'ชี้ตำแหน่ง หายเกือบทันที' },
  { mode: 'pen', label: 'เส้นชั่วคราว', title: 'หายเองใน 10 วิ' },
  { mode: 'stay', label: 'เส้นถาวร', title: 'อยู่จนกว่าจะลบ' },
  { mode: 'erase', label: 'ยางลบ', title: 'ลากผ่านเส้นเพื่อลบเฉพาะส่วนนั้น', icon: 'eraser' },
];
/** Half the eraser's size on screen (CSS px). */
const ERASER_PX = 12;
/** Not reset when a view is remounted: a new stroke must never continue an older one that is still on the picture. */
let lastStrokeId = 0;
/**
 * Points are sent in batches this often (~30 Hz: a trail that arrives in tenths of a second moves in jerks, and a laser that
 * lags reads as broken). The server lets pen batches through on a limit of their own, see space-do.ts.
 */
const SEND_MS = 33;
/** The receiver plays a batch back over this long (a little over the send period), so the trail moves instead of jumping. */
const PLAY_MS = 40;
/** The soft alpha steps a laser trail is drawn in: neighbours in one step share one path (one glow pass instead of one per segment). */
const ALPHA_STEPS = 16;

interface Ink {
  sid: number;
  id: number;
  /** Palette index the drawer picked (their own colour when left out). */
  col?: number;
  c: number[];
  /** When each point shows here (one entry per x,y pair), for the laser fade; a received batch is spread over PLAY_MS. */
  t: number[];
  /** Pen mode (stays, then fades as a whole) rather than laser. */
  keep: boolean;
  /** Stays until erased. */
  stay?: boolean;
  /** When the pen lifted (or the last point arrived, for a stroke never closed). */
  at: number;
  ended: boolean;
}

/**
 * How bright a point of a stroke is now. A line that stays: always. Laser: each point by its own age. Pen: the whole
 * stroke stays until
 * PEN_HOLD_MS after the pen lifted (or its last point, if it never lifted), then fades.
 */
function inkAlpha(k: Ink, now: number, pointAge: number): number {
  if (k.stay) return 1;
  if (!k.keep) return pointAge <= HOLD_MS ? 1 : Math.max(0, 1 - (pointAge - HOLD_MS) / (LIFE_MS - HOLD_MS));
  const last = k.t[k.t.length - 1] ?? k.at;
  const age = now - last - (k.ended ? 0 : PEN_STALE_MS);
  return age <= PEN_HOLD_MS ? 1 : Math.max(0, 1 - (age - PEN_HOLD_MS) / PEN_FADE_MS);
}

/** Drop the start of a laser trail past the point limit. Returns how many numbers (x and y) went. */
function trimTrail(k: Ink, most = k.c.length) {
  const cut = k.keep ? 0 : Math.max(0, Math.min(most, k.c.length - STROKE_POINTS * 2));
  if (cut) {
    k.c.splice(0, cut);
    k.t.splice(0, cut / 2);
  }
  return cut;
}

/** Where the video's picture really is inside its box (object-fit: contain leaves bars). */
function contentRect(wrap: HTMLElement, video: HTMLVideoElement) {
  const w0 = wrap.getBoundingClientRect();
  const b = video.getBoundingClientRect();
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || !b.width || !b.height) return { l: 0, t: 0, w: 0, h: 0 };
  const k = Math.min(b.width / vw, b.height / vh);
  const w = vw * k;
  const h = vh * k;
  return { l: b.left - w0.left + (b.width - w) / 2, t: b.top - w0.top + (b.height - h) / 2, w, h };
}

/**
 * A shared screen with a pen on top, like a Slack huddle: anyone who sees the share can draw on it, each in their
 * own colour; laser and fading-pen ink goes by itself, a line that stays until erased. Coordinates are 0..PEN_MAX across the picture, so every window agrees.
 */
export function ShareView(props: {
  house: HouseSession;
  /** The sharer's session id (ours when we share). */
  sharer: number;
  mine: boolean;
  stream: MediaStream | null;
  class?: string;
  /** Show the pen button and its tools (pen, colour, clear, and for the sharer the "let others draw" switch). */
  tools?: boolean;
  /** Tools sit in a strip under the picture instead of floating over it (the small floating picture). */
  strip?: boolean;
  /**
   * Tells the floating picture that the pen is on and it should show the picture big to draw on (not called with
   * true while the whole page is the drawing surface).
   */
  onDrawing?: (on: boolean) => void;
}) {
  const { house, sharer, mine } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [rect, setRect] = useState({ l: 0, t: 0, w: 0, h: 0 });
  const [pen, setPenState] = useState(() => penOnFor.has(sharer));
  const setPen = (on: boolean) => {
    setPenState(on);
    if (on) penOnFor.add(sharer);
    else penOnFor.delete(sharer);
  };
  // when this view goes away because the share is over, the next share starts with the pen off
  const lastStream = useRef(props.stream);
  lastStream.current = props.stream;
  useEffect(
    () => () => {
      const live = lastStream.current?.getVideoTracks().some((t) => t.readyState === 'live');
      const sharing = mine || house.roster.value.some((p) => p.sid === sharer && p.share);
      if (!live || !sharing) penOnFor.delete(sharer);
    },
    [],
  );
  // laser (default), fading pen, a line that stays or the eraser, remembered on this device
  const [mode, setModeState] = useState<Mode>(storeGet<Mode>('tw-penmode', 'laser'));
  const setMode = (m: Mode) => {
    setModeState(m);
    storeSet('tw-penmode', m);
  };
  // my ink colour, remembered on this device (defaults to the colour everyone already knows me by)
  const [col, setColState] = useState<number>(storeGet<number>('tw-pencol', -1));
  const myCol = col >= 0 && col < PALETTE.length ? col : house.sid.value % PALETTE.length;
  const setCol = (c: number) => {
    setColState(c);
    storeSet('tw-pencol', c);
  };
  const [counts, setCounts] = useState({ live: 0, seen: 0 });
  const inks = useRef<Ink[]>([]);
  const seen = useRef(0);
  const skipped = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // Sharing THIS tab: the picture is the viewport, so the pen can cover the whole page (see `fpShow`)
  const [vp, setVp] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const f = () => setVp({ w: innerWidth, h: innerHeight });
    addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  const [fpOn, setFpOnState] = useState<boolean>(storeGet<boolean>('tw-penfull', true));
  const setFpOn = (v: boolean) => {
    setFpOnState(v);
    storeSet('tw-penfull', v);
  };
  const surface = props.stream?.getVideoTracks()[0]?.getSettings().displaySurface;
  // a browser-tab share whose picture has the shape of this window: almost surely this very tab (the browser cannot
  // tell us which tab; the "ทั้งหน้า" switch covers the case where she picked another tab of the same size)
  const tabLike = mine && surface === 'browser' && rect.h > 0 && Math.abs(rect.w / rect.h / (vp.w / vp.h) - 1) < 0.04;
  const fp = tabLike && fpOn;
  const eff = fpShowRect(fp && (pen || counts.live > 0), vp, rect);
  const rectRef = useRef(eff);
  rectRef.current = eff;
  const myId = house.sid.value;
  const closed = house.penClosed.value.has(sharer);
  const allowed = mine || !closed;
  const nameOf = (sid: number) => (sid === myId ? 'คุณ' : (house.ents.get(sid)?.name ?? ''));

  const draw = () => {
    const c = cv.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const now = Date.now();
    // a stroke is gone once its newest point has faded (a pen that never lifted simply stops getting points)
    const keep = inks.current.filter((k) => inkAlpha(k, now, now - (k.t[k.t.length - 1] ?? 0)) > 0);
    if (keep.length !== inks.current.length) {
      inks.current = keep;
      setCounts((n) => ({ ...n, live: keep.length }));
    }
    const { w, h } = rectRef.current;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!keep.length) return stop();
    const dpr = c.width / (w || 1);
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, w / 260);
    const lastOf = new Map<number, Ink>();
    const shown = new Map<Ink, number>();
    let pending = false;
    for (const k of keep) {
      const col = k.col === undefined ? colorOf(k.sid) : PALETTE[k.col]!;
      ctx.strokeStyle = ctx.fillStyle = col;
      // a soft glow in the person's colour, like a laser pointer
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      // points whose time has not come yet (a received batch plays back over PLAY_MS) are not shown
      let n = k.c.length / 2;
      while (n > 1 && (k.t[n - 1] ?? 0) > now) n--;
      if (n < k.c.length / 2) pending = true;
      shown.set(k, n);
      const px = (i: number) => (k.c[i * 2]! / PEN_MAX) * w;
      const py = (i: number) => (k.c[i * 2 + 1]! / PEN_MAX) * h;
      if (n === 1) {
        ctx.globalAlpha = inkAlpha(k, now, now - (k.t[0] ?? 0));
        ctx.beginPath();
        ctx.arc(px(0), py(0), ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // runs of segments of about the same brightness go down as one path: with the glow on, every stroke() is a blur pass
        let step = 0;
        let open = false;
        for (let i = 1; i < n; i++) {
          const a = inkAlpha(k, now, now - (k.t[i] ?? 0));
          const q = a <= 0 ? 0 : Math.max(1, Math.ceil(a * ALPHA_STEPS));
          if (q !== step && open) {
            ctx.stroke();
            open = false;
          }
          step = q;
          if (q === 0) continue;
          if (!open) {
            ctx.globalAlpha = q / ALPHA_STEPS;
            ctx.beginPath();
            ctx.moveTo(px(i - 1), py(i - 1));
            open = true;
          }
          ctx.lineTo(px(i), py(i));
        }
        if (open) ctx.stroke();
      }
      lastOf.set(k.sid, k);
    }
    ctx.shadowBlur = 0;
    // a small name tag at the end of each person's latest stroke
    ctx.font = '600 12px system-ui, sans-serif';
    for (const [sid, k] of lastOf) {
      const name = nameOf(sid);
      if (!name || (k.stay && now - (k.t[k.t.length - 1] ?? 0) > TAG_MS)) continue;
      ctx.globalAlpha = inkAlpha(k, now, now - (k.t[(shown.get(k) ?? k.t.length) - 1] ?? 0));
      const last = (shown.get(k) ?? k.c.length / 2) - 1;
      const px = (k.c[last * 2]! / PEN_MAX) * w;
      const py = (k.c[last * 2 + 1]! / PEN_MAX) * h;
      const tw = ctx.measureText(name).width + 12;
      const x = Math.min(Math.max(2, px + 8), Math.max(2, w - tw - 2));
      const y = Math.min(Math.max(2, py + 8), Math.max(2, h - 22));
      ctx.fillStyle = k.col === undefined ? colorOf(sid) : PALETTE[k.col]!;
      ctx.beginPath();
      ctx.roundRect(x, y, tw, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(name, x + 6, y + 14);
    }
    ctx.restore();
    if (pending) frame();
    // only lines that stay are left and their name tags are gone: nothing changes until the next event
    else if (keep.every((k) => k.stay && now - (k.t[k.t.length - 1] ?? 0) > TAG_MS)) stop();
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;
  /** Ink only needs redrawing while there is some (it fades); an interval keeps working in background tabs too. */
  function stop() {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }
  /** At most one redraw per screen frame however many points come in (a pointer reports 100+ times a second). */
  const raf = useRef(0);
  function frame() {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      drawRef.current();
    });
  }
  const kick = () => {
    frame();
    if (!timer.current && inks.current.length) timer.current = setInterval(() => drawRef.current(), 50);
  };

  // follow the picture's real box
  useEffect(() => {
    const w = wrap.current;
    const v = w?.querySelector('video');
    if (!w || !v) return;
    const measure = () => {
      const r = contentRect(w, v);
      setRect((o) =>
        Math.abs(o.l - r.l) + Math.abs(o.t - r.t) + Math.abs(o.w - r.w) + Math.abs(o.h - r.h) < 0.5 ? o : r,
      );
    };
    measure();
    const stopObserving = observeShareSize(measure, w, v);
    v.addEventListener('loadedmetadata', measure);
    v.addEventListener('resize', measure);
    // full screen changes the box at once; the observers catch it too, this is for browsers that report it late
    document.addEventListener('fullscreenchange', measure);
    document.addEventListener('webkitfullscreenchange', measure);
    return () => {
      document.removeEventListener('fullscreenchange', measure);
      document.removeEventListener('webkitfullscreenchange', measure);
      stopObserving();
      v.removeEventListener('loadedmetadata', measure);
      v.removeEventListener('resize', measure);
    };
  }, [props.stream]);

  // size the bitmap to the box (sharp on dense screens), then repaint
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(eff.w * dpr));
    c.height = Math.max(1, Math.round(eff.h * dpr));
    kick();
  }, [eff.w, eff.h, eff.full]);

  // the lines that stay were drawn before this view appeared: bring them back
  const full = !mine && house.penFull.value.has(sharer);
  useEffect(() => {
    inks.current = (house.penKept.get(sharer) ?? [])
      // (the sharer's page covered in ink is already in the video)
      .filter((k) => !full || k.sid === house.sid.value)
      .map((k) => ({
        ...k,
        c: [...k.c],
        t: new Array<number>(k.c.length / 2).fill(0),
        keep: true,
        at: 0,
      }));
    setCounts((n) => ({ ...n, live: inks.current.length }));
    kick();
  }, [house, sharer, full, closed]);

  /** Cut an eraser path drawn by `sid` out of what is on the picture: the person sharing erases anyone's. */
  const rub = (sid: number, eraser: Eraser) => {
    inks.current = eraseStrokes(
      inks.current,
      sid === sharer ? null : sid,
      eraser,
      (k, p, open) => {
        const t = p.from.map((i) => k.t[i]!);
        // a fading line keeps fading with the rest of the stroke it was cut from
        if (k.keep) t[t.length - 1] = k.t[k.t.length - 1]!;
        return { ...k, c: p.c, t, ended: !open };
      },
      STROKE_LIMITS,
    );
    capKept(inks.current);
    // the stroke I am drawing was cut under my pen (the sharer's eraser): it ends here
    if (mineStroke.current && !inks.current.includes(mineStroke.current.ink)) stopStroke();
    setCounts((n) => ({ ...n, live: inks.current.length }));
    kick();
  };
  const rubRef = useRef(rub);
  rubRef.current = rub;

  // other people's strokes over this share
  useEffect(() => {
    const on = (e: Parameters<Parameters<typeof house.penSubs.add>[0]>[0]) => {
      if (e.at !== sharer) return;
      if (e.kind === 'erase') rubRef.current(e.sid, e);
      else if (e.kind === 'clear') {
        inks.current = e.all ? [] : inks.current.filter((k) => k.sid !== e.sid);
        if (e.all) stopStroke();
      } else if (!mine && house.penFull.value.has(sharer)) {
        // the sharer's page already shows this ink and it is part of the video: drawing it again would ghost
        const key = `${e.sid}:${e.id}`;
        if (!skipped.current.has(key)) {
          skipped.current.add(key);
          seen.current += 1;
        }
        if (e.end) skipped.current.delete(key);
      } else {
        let k = inks.current.find((x) => x.sid === e.sid && x.id === e.id && !x.ended);
        if (!k) {
          k = { sid: e.sid, id: e.id, col: e.col, c: [], t: [], keep: e.keep, at: Date.now(), ended: false };
          if (e.stay) k.stay = true;
          inks.current.push(k);
          seen.current += 1;
        }
        // a pen line stops at the limit; a laser trail only loses its long-faded tail
        const taken = k.keep ? addPoints(k.c, e.c) : k.c.push(...e.c) && e.c.length;
        const got = Date.now();
        // play the batch back over PLAY_MS, after the points still waiting (never more than a short way behind)
        const pts = taken / 2;
        let start = Math.max(got, k.t[k.t.length - 1] ?? 0);
        if (start > got + 2 * PLAY_MS) start = got;
        for (let i = 0; i < pts; i++) k.t.push(start + (i * PLAY_MS) / pts);
        k.at = got;
        k.ended = e.end;
        trimTrail(k);
        capKept(inks.current);
      }
      setCounts((n) =>
        n.live === inks.current.length && n.seen === seen.current
          ? n
          : { live: inks.current.length, seen: seen.current },
      );
      kick();
    };
    house.penSubs.add(on);
    return () => {
      house.penSubs.delete(on);
      stop();
    };
  }, [house, sharer]);

  // tell viewers when my pen ink is part of the shared picture, so they do not draw it a second time
  const fullSent = useRef(false);
  useEffect(() => {
    if (!mine || fp === fullSent.current) return;
    fullSent.current = fp;
    house.send({ t: 'pen.cfg', full: fp });
  }, [fp, mine]);
  useEffect(
    () => () => {
      if (fullSent.current) house.send({ t: 'pen.cfg', full: false });
    },
    [],
  );
  // while the ink covers the page, the dock rises above it so it stays clickable
  useEffect(() => {
    if (!eff.full) return;
    document.body.classList.add('pen-page');
    return () => document.body.classList.remove('pen-page');
  }, [eff.full]);

  // a drawing mode that outlives its share or loses permission would trap clicks
  useEffect(() => {
    if (!allowed && pen) setPen(false);
  }, [allowed]);
  // drawing was closed to others: their lines go (they could not erase them any more)
  useEffect(() => {
    if (!closed) return;
    inks.current = inks.current.filter((k) => !k.stay || k.sid === sharer);
    setCounts((n) => ({ ...n, live: inks.current.length }));
    kick();
  }, [closed]);
  useEffect(() => {
    if (!pen) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPen(false);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [pen]);

  // my own stroke: draw at once, send in small batches
  const mineStroke = useRef<{ ink: Ink; sent: number; pointer: number; timer: ReturnType<typeof setInterval> } | null>(
    null,
  );
  function stopStroke() {
    const stroke = mineStroke.current;
    if (!stroke) return;
    clearInterval(stroke.timer);
    stroke.ink.ended = true;
    stroke.ink.at = Date.now();
    mineStroke.current = null;
  }
  // the eraser being dragged: where it last was, and the path not sent yet
  const rubbing = useRef<{
    pointer: number;
    last: readonly [number, number];
    path: number[];
    rx: number;
    ry: number;
    timer: ReturnType<typeof setInterval>;
  } | null>(null);
  const sendRub = () => {
    const r = rubbing.current;
    if (!r || r.path.length < 4) return;
    // batches overlap by one point, so the path has no gaps
    for (let i = 0; i < r.path.length - 2; i += PEN_MAX_COORDS - 2)
      house.send({ t: 'pen.erase', at: sharer, c: r.path.slice(i, i + PEN_MAX_COORDS), rx: r.rx, ry: r.ry });
    r.path = [...r.last];
  };
  function stopRub() {
    if (rubbing.current) clearInterval(rubbing.current.timer);
    rubbing.current = null;
  }
  // An unmount or revoked permission can preempt pointerup. Discard unsent points before the next timer tick.
  useLayoutEffect(
    () => () => {
      stopStroke();
      stopRub();
    },
    [house, sharer, props.stream, pen, allowed],
  );
  const sendRest = (end: boolean) => {
    const s = mineStroke.current;
    if (!s) return;
    let c = s.ink.c.slice(s.sent);
    if (!c.length && !end) return;
    // the closing message needs a point: repeat the last one
    if (!c.length) c = s.ink.c.slice(-2);
    for (let i = 0; i < c.length; i += PEN_MAX_COORDS) {
      const part = c.slice(i, i + PEN_MAX_COORDS);
      house.send({
        t: 'pen',
        at: sharer,
        id: s.ink.id,
        c: part,
        ...(end && i + PEN_MAX_COORDS >= c.length ? { end: true } : {}),
        ...(s.ink.keep ? { keep: true } : {}),
        ...(s.ink.stay ? { stay: true } : {}),
        col: myCol,
      });
    }
    s.sent = s.ink.c.length;
  };
  const at = (e: PointerEvent) => {
    const b = cv.current!.getBoundingClientRect();
    const f = (v: number, size: number) => Math.round(Math.min(1, Math.max(0, v / (size || 1))) * PEN_MAX);
    return [f(e.clientX - b.left, b.width), f(e.clientY - b.top, b.height)] as const;
  };
  const down = (e: PointerEvent) => {
    if (!allowed || e.button > 0 || mineStroke.current || rubbing.current) return;
    e.preventDefault();
    cv.current!.setPointerCapture(e.pointerId);
    if (mode === 'erase') {
      const b = cv.current!.getBoundingClientRect();
      const half = (size: number) =>
        Math.min(PEN_ERASE_MAX, Math.max(PEN_ERASE_MIN, Math.round((ERASER_PX / (size || 1)) * PEN_MAX)));
      const p = at(e);
      const rx = half(b.width);
      const ry = half(b.height);
      // a tap erases what is under it
      rubbing.current = {
        pointer: e.pointerId,
        last: p,
        path: [...p, ...p],
        rx,
        ry,
        timer: setInterval(sendRub, SEND_MS),
      };
      rub(myId, { c: [...p], rx, ry });
      return;
    }
    lastStrokeId = (lastStrokeId + 1) % 65_536;
    const [x, y] = at(e);
    const ink: Ink = {
      sid: myId,
      id: lastStrokeId,
      col: myCol,
      c: [x, y],
      t: [Date.now()],
      keep: mode !== 'laser',
      ...(mode === 'stay' ? { stay: true } : {}),
      at: Date.now(),
      ended: false,
    };
    // one of my strokes still fading under the new one stays; only the open one is tracked
    inks.current.push(ink);
    capKept(inks.current);
    mineStroke.current = { ink, sent: 2, pointer: e.pointerId, timer: setInterval(() => sendRest(false), SEND_MS) };
    setCounts((n) => ({ ...n, live: inks.current.length }));
    kick();
    house.send({
      t: 'pen',
      at: sharer,
      id: ink.id,
      c: [x, y],
      ...(ink.keep ? { keep: true } : {}),
      ...(ink.stay ? { stay: true } : {}),
      col: myCol,
    });
  };
  const move = (e: PointerEvent) => {
    const r = rubbing.current;
    if (r && r.pointer === e.pointerId) {
      const path = [...r.last];
      for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
        const p = at(ev);
        if (p[0] === r.last[0] && p[1] === r.last[1]) continue;
        path.push(...p);
        r.path.push(...p);
        r.last = p;
      }
      if (path.length > 2) rub(myId, { c: path, rx: r.rx, ry: r.ry });
      return;
    }
    const s = mineStroke.current;
    if (!s || s.pointer !== e.pointerId) return;
    // coalesced events keep fast strokes smooth
    for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const [x, y] = at(ev);
      const n = s.ink.c.length;
      if (x === s.ink.c[n - 2] && y === s.ink.c[n - 1]) continue;
      // a pen line stops at the limit, as it does on everyone else's screen
      if (s.ink.keep && n >= STROKE_POINTS * 2) break;
      s.ink.c.push(x, y);
      s.ink.t.push(Date.now());
    }
    // only what was already sent may be trimmed
    s.sent -= trimTrail(s.ink, s.sent);
    capKept(inks.current);
    s.ink.at = Date.now();
    kick();
  };
  const up = (e: PointerEvent) => {
    if (rubbing.current?.pointer === e.pointerId) {
      sendRub();
      stopRub();
      return;
    }
    const s = mineStroke.current;
    if (!s || s.pointer !== e.pointerId) return;
    sendRest(true);
    stopStroke();
    kick();
  };
  /** ลบทั้งหมด: the person sharing clears the whole picture, everyone else their own ink. */
  const clear = () => {
    const all = mine;
    inks.current = all ? [] : inks.current.filter((k) => k.sid !== myId);
    stopStroke();
    setCounts((n) => ({ ...n, live: inks.current.length }));
    kick();
    house.send({ t: 'pen.clear', at: sharer, ...(all ? { all } : {}) });
  };

  const [open, setOpen] = useState(true);
  const ready = rect.w > 0;
  // the pen on a picture that is not the page asks the floating picture to open big
  const onDrawing = props.onDrawing;
  const bigNeeded = pen && !fp;
  useEffect(() => {
    onDrawing?.(bigNeeded);
    return () => onDrawing?.(false);
  }, [bigNeeded]);
  const inkStyle = eff.full
    ? { width: `${eff.w}px`, height: `${eff.h}px` }
    : { left: `${eff.l}px`, top: `${eff.t}px`, width: `${eff.w}px`, height: `${eff.h}px` };
  const ink = (
    <canvas
      ref={cv}
      class={`shv-ink${pen ? ' on' : ''}${pen && mode === 'erase' ? ' rub' : ''}${eff.full ? ' fp' : ''}`}
      style={inkStyle}
      data-pen={pen ? 'on' : 'off'}
      data-strokes={counts.live}
      data-seen={counts.seen}
      data-full={eff.full ? 'on' : 'off'}
      onPointerDown={pen ? down : undefined}
      onPointerMove={pen ? move : undefined}
      onPointerUp={pen ? up : undefined}
      onPointerCancel={pen ? up : undefined}
    />
  );
  // on the whole page the tools float over everything (the page has no strip of its own)
  const floatTools = pen && eff.full;
  const tools = props.tools && (
    <div class={`shv-tools${props.strip && !floatTools ? ' strip' : ''}${floatTools ? ' fp' : ''}`}>
      <button
        type="button"
        class="btn xs shv-pen"
        aria-label="วาดบนจอ"
        aria-pressed={pen}
        disabled={!allowed || !ready}
        title={allowed ? 'วาดบนจอที่แชร์ กด Esc เพื่อหยุดวาด' : 'ผู้แชร์ไม่อนุญาตให้วาด'}
        onClick={() => setPen(!pen)}
      >
        <Icon name="pen" />
        วาด
      </button>
      {pen && (
        <fieldset class="shv-mode" aria-label="แบบเส้น">
          {MODES.map((m) => (
            <button
              type="button"
              key={m.mode}
              class="btn xs"
              aria-pressed={mode === m.mode}
              title={m.title}
              onClick={() => setMode(m.mode)}
            >
              {m.icon && <Icon name={m.icon} />}
              {m.label}
            </button>
          ))}
        </fieldset>
      )}
      <fieldset class="shv-cols" aria-label="สีปากกา">
        {PICKS.map((i) => (
          <button
            type="button"
            key={i}
            class="shv-col"
            aria-label={`สี ${i + 1}`}
            aria-pressed={myCol === i}
            style={{ background: PALETTE[i] }}
            onClick={() => setCol(i)}
          />
        ))}
      </fieldset>
      <button
        type="button"
        class="btn xs"
        title={mine ? 'ลบเส้นของทุกคนบนจอที่คุณแชร์' : 'ลบเส้นทั้งหมดที่ฉันวาด ของคนอื่นยังอยู่'}
        onClick={clear}
      >
        ลบทั้งหมด
      </button>
      {tabLike && (
        <button
          type="button"
          class="btn xs"
          aria-pressed={fpOn}
          title="เปิดเมื่อแชร์แท็บนี้เท่านั้น ถ้าแชร์แท็บอื่นให้ปิด"
          onClick={() => setFpOn(!fpOn)}
        >
          วาดทั้งหน้า
        </button>
      )}
      {mine && (
        <label class="shv-allow">
          <input
            type="checkbox"
            checked={open}
            onChange={(e) => {
              const on = (e.target as HTMLInputElement).checked;
              setOpen(on);
              house.send({ t: 'pen.cfg', open: on });
            }}
          />
          ให้คนอื่นวาดได้
        </label>
      )}
    </div>
  );
  const hint = pen && (
    <div class={`shv-hint${eff.full ? ' fp' : ''}`} role="status">
      ลากเพื่อวาดได้ทั่วหน้า · กด Esc เพื่อหยุดวาด
    </div>
  );
  // The fixed app root forms a stacking context. Keep the page ink and tools inside it so the dock can stay above them.
  const overlay = eff.full ? (document.getElementById('root') ?? document.body) : null;
  return (
    <div class="shv" ref={wrap}>
      <Video stream={props.stream} class={props.class} />
      {overlay ? createPortal(ink, overlay) : ink}
      {overlay && pen ? (
        createPortal(
          <>
            {hint}
            {tools}
          </>,
          overlay,
        )
      ) : (
        <>
          {hint}
          {tools}
        </>
      )}
    </div>
  );
}

/** The box the ink canvas covers: the whole window when the page itself is the drawing surface, else the picture. */
function fpShowRect(full: boolean, vp: { w: number; h: number }, r: { l: number; t: number; w: number; h: number }) {
  return full ? { l: 0, t: 0, w: vp.w, h: vp.h, full: true } : { ...r, full: false };
}
