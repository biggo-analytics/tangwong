import { useEffect, useRef } from 'preact/hooks';
import { cardURL } from '../../art/cards.js';

/**
 * The deck in the middle of the pokdeng table, drawn as pixel art on a canvas (1 canvas pixel = 1 art pixel,
 * scaled by whole numbers in CSS so it stays crisp). The cutter works on the deck itself:
 *  - the card edges pick the cut (higher = fewer cards, the part above lifts straight up), click to cut;
 *  - the top card knocks (cut nothing);
 *  - dragging sideways splits the deck for a reshuffle.
 * Everyone at the table sees the cut / knock / reshuffle animation when it happens.
 */

export type DeckKind = 'cut' | 'knock' | 'shuffle';
export interface DeckAct {
  kind: DeckKind;
  n: number;
  key: number;
}
/** How long each animation plays, in ms. */
export const DECK_MS: Record<DeckKind, number> = { cut: 1900, knock: 900, shuffle: 2600 };

// canvas geometry, in art pixels
const W = 100;
const H = 76;
const CX = 50;
const BASE = 70; // the deck's bottom edge
/** Pixels of edges a pile of n cards shows (52 cards = 26px). */
export const thick = (n: number) => Math.max(1, Math.round(n / 2));
const EDGE_TOP = BASE - thick(52);
const DECK_TOP = EDGE_TOP - 25; // = the box the `.pdeck` element covers (51 px tall)
const HX = CX - 12; // the pointer zone: 24 wide, from 2 above the deck to 2 below it
const HW = 24;
const HY = DECK_TOP - 2;
const HH = BASE + 2 - HY;
const SHUFFLE_AT = 12; // sideways drag (art pixels) that triggers a reshuffle
const PICK_PX = 5; // screen pixels before a press is taken as vertical (choose) or horizontal (shuffle)

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const seg = (t: number, a: number, b: number) => ease(Math.min(1, Math.max(0, (t - a) / (b - a))));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const cutFromY = (y: number) => clamp(Math.round(((y - EDGE_TOP) / (BASE - EDGE_TOP)) * 52), 1, 51);

interface Props {
  /** The cutter, in the cut phase: the deck takes gestures. */
  interactive: boolean;
  act: DeckAct | null;
  /** Cards still in the deck (it gets thinner as cards are dealt off the top); 52 when left out. */
  count?: number;
  reshufflesLeft: number;
  onCut: (n: number) => void;
  onKnock: () => void;
  onShuffle: () => void;
}

interface Drag {
  x0: number;
  y0: number;
  zone: 'edge' | 'top';
  mode: 'none' | 'v' | 'h';
  dx: number;
  fired: boolean;
  unit: number;
}

export function Deck(p: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  const hit = useRef<HTMLButtonElement>(null);
  const lab = useRef<HTMLSpanElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const live = useRef<HTMLSpanElement>(null);
  const props = useRef(p);
  props.current = p;
  const st = useRef({
    anim: null as { kind: DeckKind; n: number; t0: number } | null,
    hover: null as 'edge' | 'top' | null,
    cutAt: 26,
    drag: null as Drag | null,
    focus: false,
    note: '',
    noteUntil: 0,
    raf: 0,
    back: null as HTMLImageElement | null,
  });

  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const running = (now: number) => {
    const a = st.current.anim;
    return !!a && now - a.t0 < DECK_MS[a.kind];
  };

  // ---- drawing -------------------------------------------------------------------------------------
  const frame = (now: number) => {
    const c = cv.current;
    const g = c?.getContext('2d');
    const s = st.current;
    if (!c || !g) return;
    g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    const back = s.back;
    const ready = !!back?.complete && back.naturalWidth > 0;

    /** n cards seen from the side, bottom edge at y, with the top card's back on top. */
    const pile = (x: number, y: number, n: number) => {
      if (n <= 0 || !ready || !back) return;
      x = Math.round(x);
      y = Math.round(y);
      const t = thick(n);
      g.fillStyle = 'rgba(20,35,25,.3)';
      g.fillRect(x - 8, y - 1, 21, 3);
      for (let i = 0; i < t; i++) {
        g.fillStyle = i % 2 ? '#D8D1C3' : '#EFE9DC';
        g.fillRect(x - 9, y - 1 - i, 18, 1);
      }
      g.fillStyle = '#3A3450';
      g.fillRect(x - 10, y - t, 1, t);
      g.fillRect(x + 9, y - t, 1, t);
      g.fillRect(x - 9, y, 18, 1);
      g.drawImage(back, x - 10, y - t - 26 + 1);
    };
    /** A single card flying through the air (the only thing that tilts, during the riffle). */
    const card = (x: number, y: number, a: number) => {
      if (!ready || !back) return;
      g.save();
      g.translate(Math.round(x), Math.round(y));
      g.rotate(a);
      g.fillStyle = 'rgba(20,35,25,.3)';
      g.fillRect(-8, -11, 20, 26);
      g.drawImage(back, -10, -13);
      g.restore();
    };
    const dot = (x: number, y: number) => g.fillRect(Math.round(x), Math.round(y), 1, 1);
    const setLab = (text: string, y = EDGE_TOP - 14, alpha = 1) => {
      const el = lab.current;
      if (!el) return;
      el.textContent = text;
      el.style.top = `${((y - DECK_TOP) / 51) * 100}%`;
      el.style.opacity = text ? String(alpha) : '0';
    };
    const setHint = (text: string) => {
      if (hint.current && hint.current.textContent !== text) hint.current.textContent = text;
    };

    let label = '';
    let labelY = EDGE_TOP - 14;
    let alpha = 1;
    let hintText = '';
    const a = s.anim;
    const t = a ? (now - a.t0) / DECK_MS[a.kind] : 1;
    if (!a || t >= 1) {
      if (a) s.anim = null;
      const d = s.drag;
      const noteOn = s.note && now < s.noteUntil;
      const nudge = still() ? 0 : Math.round(Math.sin(now / 180) * 1.5);
      const arrows = () => {
        g.fillStyle = 'rgba(244,238,223,.9)';
        for (const side of [-1, 1]) {
          const x = CX + side * (17 + nudge);
          const y = BASE - 22;
          // a small pixel arrow pointing away from the deck
          for (let i = 0; i < 4; i++) g.fillRect(x + side * i, y - 3 + i, 1, 7 - i * 2);
          g.fillRect(side > 0 ? x - 4 : x + 1, y - 1, 4, 3);
        }
      };
      if (d && d.mode === 'h' && Math.abs(d.dx) > 1) {
        // dragging: the deck comes apart into two halves, ready to riffle
        const k = Math.min(16, Math.abs(d.dx));
        pile(CX - k, BASE - k / 4, 26);
        pile(CX + k, BASE - k / 4, 26);
        hintText = 'ลากต่ออีกนิดเพื่อสับใหม่';
      } else if (s.hover === 'top' && !(d && d.mode === 'v')) {
        pile(CX, BASE - 3, 52);
        arrows();
        label = 'เคาะ';
        hintText = 'ลากเพื่อสับ';
      } else if (s.hover === 'edge' || s.focus || (d && d.mode === 'v')) {
        // preview: the part above the pointer is lifted straight up
        const rest = 52 - s.cutAt;
        pile(CX, BASE, rest);
        pile(CX, BASE - thick(rest) - 9, s.cutAt);
        label = s.focus ? `${s.cutAt} ใบ · Enter ตัด` : `${s.cutAt} ใบ`;
        labelY = BASE - thick(rest) - 14;
        if (!d) arrows();
        hintText = 'ลากเพื่อสับ';
      } else {
        pile(CX, BASE, props.current.count ?? 52);
      }
      if (noteOn) hintText = s.note;
    } else if (a.kind === 'cut') {
      // the top n cards are lifted and set down to the right; the rest goes on top; squared back
      const top = a.n;
      const rest = 52 - top;
      const lift = seg(t, 0, 0.34);
      const slide = seg(t, 0.4, 0.74);
      const back2 = seg(t, 0.8, 1);
      const lifted = Math.sin(Math.PI * Math.min(1, t / 0.34));
      const tx = CX + 32 * lift - 32 * back2;
      const ty = BASE - (thick(rest) + 4) * (1 - lift) - lifted * 6;
      if (slide < 1) {
        pile(CX + 32 * slide - 32 * back2, BASE - Math.sin(Math.PI * slide) * 10 - thick(top) * slide, rest);
        pile(tx, ty, top);
        // the moving part goes on top while it is in the air
        if (slide > 0) pile(CX + 32 * slide, BASE - Math.sin(Math.PI * slide) * 10 - thick(top) * slide, rest);
      } else pile(tx, BASE, 52);
    } else if (a.kind === 'knock') {
      const tap = (p0: number) => Math.max(0, 1 - Math.abs(t - p0) / 0.12);
      const sq = tap(0.2) + tap(0.55);
      // a slight squash on each tap
      const sy = 1 - 0.08 * sq;
      g.setTransform(1 + 0.04 * sq, 0, 0, sy, CX * (1 - (1 + 0.04 * sq)), BASE * (1 - sy));
      pile(CX, BASE, 52);
      g.setTransform(1, 0, 0, 1, 0, 0);
      for (const p0 of [0.2, 0.55]) {
        const q = (t - p0) / 0.35;
        if (q < 0 || q > 1) continue;
        // an expanding ring of single pixels
        g.fillStyle = `rgba(244,238,223,${1 - q})`;
        const rx = 12 + q * 14;
        const ry = 8 + q * 9;
        for (let i = 0; i < 64; i++) {
          const ang = (i / 64) * Math.PI * 2;
          dot(CX + Math.cos(ang) * rx, BASE - 26 + Math.sin(ang) * ry);
        }
        label = 'ก๊อก';
        labelY = DECK_TOP - 6 - q * 6;
        alpha = 1 - q;
      }
    } else {
      // riffle: the deck splits into a left and a right half, then cards stream in from both sides,
      // one side then the other, and build the new pile in the middle; squared up at the end
      const split = seg(t, 0, 0.2);
      const flow = Math.min(1, Math.max(0, (t - 0.22) / 0.6));
      const square = seg(t, 0.86, 1);
      const FLY = 0.07; // share of the stream one card spends in the air
      const landed = Math.min(52, Math.floor((52 * Math.max(0, flow - FLY)) / (1 - FLY)));
      const started = Math.min(52, Math.floor((52 * flow) / (1 - FLY)));
      const fromLeft = Math.ceil((52 - started) / 2);
      const fromRight = 52 - started - fromLeft;
      const SIDE = 30;
      pile(CX - SIDE * split * (1 - square), BASE, fromLeft);
      pile(CX + SIDE * split * (1 - square), BASE, fromRight);
      if (landed > 0) pile(CX, BASE, landed);
      // the cards in the air, each sliding from its half toward the middle pile
      for (let i = landed; i < started; i++) {
        const side = i % 2 ? 1 : -1;
        const start = (i / 52) * (1 - FLY);
        const k = Math.min(1, Math.max(0, (flow - start) / FLY));
        const x = CX + side * SIDE * (1 - k);
        const fromY = BASE - thick(26) - 12;
        const toY = BASE - thick(landed + 1) - 12;
        const y = fromY + (toY - fromY) * k - Math.sin(Math.PI * k) * 5;
        card(x, y, side * 0.15 * (1 - k));
      }
    }
    setLab(label, labelY, alpha);
    setHint(hintText);
  };

  const tick = () => {
    const s = st.current;
    const now = performance.now();
    frame(now);
    const noteOn = !!s.note && now < s.noteUntil;
    const busy = running(now) || !!s.hover || !!s.drag || s.focus || noteOn;
    s.raf = busy && !document.hidden ? requestAnimationFrame(tick) : 0;
    if (!busy) frame(now);
  };
  const kick = () => {
    if (!st.current.raf) st.current.raf = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const img = new Image();
    img.onload = kick;
    img.src = cardURL(0, 0);
    st.current.back = img;
    return () => {
      cancelAnimationFrame(st.current.raf);
      st.current.raf = 0;
    };
  }, []);

  // play whatever just happened at the table, then fall back to the plain deck
  const key = p.act?.key;
  useEffect(() => {
    const a = props.current.act;
    if (!a || still()) return;
    st.current.anim = { kind: a.kind, n: a.n, t0: performance.now() };
    kick();
  }, [key]);
  useEffect(() => {
    if (!p.interactive) {
      const s = st.current;
      s.hover = null;
      s.drag = null;
      s.focus = false;
    }
    kick();
  });

  // ---- input ---------------------------------------------------------------------------------------
  const announce = (text: string) => {
    if (live.current) live.current.textContent = text;
  };
  const note = (text: string) => {
    st.current.note = text;
    st.current.noteUntil = performance.now() + 2600;
    announce(text);
    kick();
  };
  const shuffle = () => {
    if (props.current.reshufflesLeft > 0) props.current.onShuffle();
    else note('ไม่เหลือสิทธิ์สับใหม่แล้ว');
  };
  const busy = () => running(performance.now());
  /** The pointer in art pixels on the canvas. */
  const where = (e: PointerEvent): [number, number] => {
    const r = hit.current?.getBoundingClientRect();
    if (!r?.width) return [CX, BASE];
    return [((e.clientX - r.left) / r.width) * HW + HX, ((e.clientY - r.top) / r.height) * HH + HY];
  };
  const zoneOf = (y: number): 'edge' | 'top' => (y >= EDGE_TOP - 1 ? 'edge' : 'top');

  const onDown = (e: PointerEvent) => {
    if (busy() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const [, y] = where(e);
    const r = hit.current?.getBoundingClientRect();
    const zone = zoneOf(y);
    st.current.drag = {
      x0: e.clientX,
      y0: e.clientY,
      zone,
      mode: 'none',
      dx: 0,
      fired: false,
      unit: r?.width ? r.width / HW : 3,
    };
    if (zone === 'edge') {
      st.current.hover = 'edge';
      st.current.cutAt = cutFromY(y);
    }
    try {
      hit.current?.setPointerCapture(e.pointerId);
    } catch {
      // synthetic pointer
    }
    kick();
  };
  const onMove = (e: PointerEvent) => {
    const s = st.current;
    if (busy()) return;
    const [, y] = where(e);
    const d = s.drag;
    if (d) {
      const dx = e.clientX - d.x0;
      const dy = e.clientY - d.y0;
      if (d.mode === 'none' && Math.max(Math.abs(dx), Math.abs(dy)) >= PICK_PX)
        d.mode = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      if (d.mode === 'v') {
        s.hover = 'edge';
        s.cutAt = cutFromY(y);
      } else if (d.mode === 'h' && !d.fired) {
        d.dx = dx / d.unit;
        if (Math.abs(d.dx) >= SHUFFLE_AT) {
          d.fired = true;
          d.dx = 0;
          s.hover = null;
          shuffle();
        }
      }
      kick();
      return;
    }
    const z = zoneOf(y);
    s.hover = z;
    if (z === 'edge') s.cutAt = cutFromY(y);
    kick();
  };
  const onUp = (e: PointerEvent) => {
    const s = st.current;
    const d = s.drag;
    s.drag = null;
    if (!d) return;
    try {
      hit.current?.releasePointerCapture(e.pointerId);
    } catch {
      // not captured
    }
    if (e.pointerType !== 'mouse') s.hover = null;
    kick();
    if (d.fired || d.mode === 'h' || busy()) return;
    const [, y] = where(e);
    if (d.mode === 'v') props.current.onCut(cutFromY(y));
    else if (d.zone === 'edge') props.current.onCut(cutFromY(y));
    else props.current.onKnock();
  };
  const onKey = (e: KeyboardEvent) => {
    const s = st.current;
    if (busy()) return;
    s.focus = true; // using the keys shows the preview even when the focus came from a click
    const setN = (n: number) => {
      s.cutAt = clamp(n, 1, 51);
      announce(`ตัดที่ใบ ${s.cutAt}`);
      kick();
    };
    switch (e.key) {
      case 'ArrowUp':
        setN(s.cutAt + 1);
        break;
      case 'ArrowDown':
        setN(s.cutAt - 1);
        break;
      case 'PageUp':
        setN(s.cutAt + 5);
        break;
      case 'PageDown':
        setN(s.cutAt - 5);
        break;
      case 'Home':
        setN(1);
        break;
      case 'End':
        setN(51);
        break;
      case 'Enter':
        props.current.onCut(s.cutAt);
        break;
      case 'k':
      case 'K':
        props.current.onKnock();
        break;
      case 's':
      case 'S':
        shuffle();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <div class={`pdeck ${p.interactive ? 'live' : ''}`}>
      <canvas ref={cv} width={W} height={H} role="img" aria-label="สำรับกลาง 52 ใบ" />
      <div class="deck-origin" aria-hidden="true" />
      {p.interactive && (
        <button
          type="button"
          ref={hit}
          class="pdeck-hit"
          aria-label="สำรับไพ่ คุณเป็นคนตัดไพ่ ใช้ลูกศรขึ้นลงเลือกจำนวนใบที่ตัด กด Enter เพื่อตัด กด K เพื่อเคาะไม่ตัด กด S เพื่อขอสับใหม่"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => {
            st.current.drag = null;
            st.current.hover = null;
            kick();
          }}
          onPointerLeave={() => {
            if (!st.current.drag) {
              st.current.hover = null;
              kick();
            }
          }}
          onKeyDown={onKey}
          onFocus={(e) => {
            if ((e.currentTarget as HTMLElement).matches(':focus-visible')) {
              st.current.focus = true;
              announce(`ตัดที่ใบ ${st.current.cutAt}`);
              kick();
            }
          }}
          onBlur={() => {
            st.current.focus = false;
            kick();
          }}
        />
      )}
      <span class="pdeck-lab" ref={lab} aria-hidden="true" />
      <span class="pdeck-hint" ref={hint} aria-hidden="true" />
      <span class="sr-only" role="status" aria-live="polite" ref={live} />
    </div>
  );
}
