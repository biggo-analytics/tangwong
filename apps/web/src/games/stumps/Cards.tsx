import type { StumpsChoice, StumpsCounts, StumpsReveal } from '@tangwong/games';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { lzReady, mk, porSrc, sprite } from '../../art/art.js';
import { fruitCanvas } from '../../art/stumps.js';
import { Sprite } from '../board/Seat';
import { RING_STEP_MS, ringGone } from '../kit/TurnRing';
import {
  bubbleRect,
  burrowRect,
  CARD_GAP,
  CARD_H,
  CARD_W,
  chipRect,
  type Layout,
  onRight,
  type Rect,
  SCENE_W,
  settle,
  staticBoxes,
} from './layout';

export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Spot {
  seat: number;
  kind: 'stump' | 'steal' | 'store';
  /** Top-left of the card over the scene, in screen pixels. */
  x: number;
  y: number;
}

/**
 * Where each person's card goes when a round opens, beside what they picked: under the stump (several on one stump
 * fan out side by side, never over the stump), beside the victim's basket chip, or beside their own burrow.
 * `slotOf` gives a seat's place in the layout.
 */
export function cardSpots(
  choices: (StumpsChoice | null)[],
  layout: Layout,
  slotOf: (seat: number) => number,
  scale: number,
): Spot[] {
  const count = (key: string) => choices.filter((c) => c && `${c.k}${'n' in c ? c.n : ''}` === key).length;
  const used = new Map<string, number>();
  const take = (key: string) => {
    const j = used.get(key) ?? 0;
    used.set(key, j + 1);
    return j;
  };
  const out: Spot[] = [];
  choices.forEach((c, seat) => {
    if (!c) return;
    if (c.k === 'stump') {
      const st = layout.stumps[c.n];
      if (!st) return;
      const key = `stump${c.n}`;
      const m = count(key);
      const j = take(key);
      const rowW = m * (CARD_W + CARD_GAP) - CARD_GAP;
      out.push({ seat, kind: 'stump', x: st[0] * scale - rowW / 2 + j * (CARD_W + CARD_GAP), y: (st[1] + 7) * scale });
    } else if (c.k === 'steal') {
      const sl = layout.slots[slotOf(c.n)];
      if (!sl) return;
      const j = take(`steal${c.n}`);
      const chip = chipRect(sl, scale);
      const x = onRight(sl)
        ? chip.x - CARD_GAP - CARD_W - j * (CARD_W + CARD_GAP)
        : chip.x + chip.w + CARD_GAP + j * (CARD_W + CARD_GAP);
      out.push({ seat, kind: 'steal', x, y: chip.y });
    } else {
      const k = slotOf(seat);
      const sl = layout.slots[k];
      if (!sl) return;
      const b = burrowRect(sl, scale);
      // mine sits above my burrow (my chips are beside and under it); the others beside theirs, towards the middle
      if (k === 0) out.push({ seat, kind: 'store', x: b.x, y: b.y - CARD_H - CARD_GAP });
      else out.push({ seat, kind: 'store', x: onRight(sl) ? b.x - CARD_GAP - CARD_W : b.x + b.w + CARD_GAP, y: b.y });
    }
  });
  return out;
}

/** What a stump held before the round took from it and the bag refilled it. */
export function beforeStump(now: StumpsCounts, took: StumpsCounts | null, added: StumpsCounts | undefined) {
  return now.map((n, k) => n - (added?.[k] ?? 0) + (took?.[k] ?? 0)) as StumpsCounts;
}

const faceCache = new Map<string, HTMLCanvasElement>();
/**
 * The face on a card: the same front-facing frame the seat shows (the layered look once it has loaded), cropped from
 * the top of the head, so hair and a dark outfit never read as a bar across the eyes. The dog bot shows its dog face.
 */
export function faceOf(pid: string): HTMLCanvasElement {
  if (pid === 'dang') return porSrc(pid);
  const lz = lzReady(pid);
  const key = `${pid}|${lz ? 1 : 0}`;
  const hit = faceCache.get(key);
  if (hit) return hit;
  const sp = sprite(pid, 'down', 0, lz) as HTMLCanvasElement;
  const g = sp.getContext('2d');
  let top = 0;
  if (g) {
    const px = g.getImageData(0, 0, sp.width, sp.height).data;
    top = sp.height - 1;
    for (let y = 0; y < sp.height && top === sp.height - 1; y++)
      for (let x = 0; x < sp.width; x++) if (px[(y * sp.width + x) * 4 + 3]! > 0) top = y;
    if (top >= sp.height - 1) top = 0;
  }
  const out = mk(18, 15) as HTMLCanvasElement;
  out.getContext('2d')?.drawImage(sp, (sp.width - 18) / 2, top, 18, 15, 0, 0, 18, 15);
  if (lz) faceCache.set(key, out);
  return out;
}

/** Only a steal card carries the black mask over the eyes. */
export const hasMask = (kind: Spot['kind']) => kind === 'steal';

/**
 * A round card: the player's face over their name. It lands face down (the leaf back) and flips face up (about 300 ms,
 * all at once); a steal has a pink ground with a black mask over the eyes. `ghost` is my own pick shown to me alone
 * before the reveal: half transparent, face up at once.
 */
export function Card({
  spot,
  pid,
  name,
  reduced,
  ghost,
}: {
  spot: Spot;
  pid: string;
  name: string;
  reduced: boolean;
  ghost?: boolean;
}) {
  const [up, setUp] = useState(reduced || !!ghost);
  useEffect(() => {
    if (up) return;
    const t = setTimeout(() => setUp(true), 30);
    return () => clearTimeout(t);
  }, []);
  return (
    <div
      class={`stp-card ${spot.kind}${ghost ? ' ghost' : ''}`}
      data-card={spot.seat}
      data-kind={spot.kind}
      data-face={up ? 'up' : 'down'}
      data-still={reduced ? '1' : undefined}
      style={{ left: `${spot.x}px`, top: `${spot.y}px`, width: `${CARD_W}px`, height: `${CARD_H}px` }}
    >
      <div class="stp-card-in">
        <div class="stp-card-back" />
        <div class="stp-card-face">
          <span class="stp-card-head">
            <Sprite src={faceOf(pid)} scale={2} />
            {hasMask(spot.kind) && <i class="stp-mask" />}
          </span>
          <b>{name}</b>
        </div>
      </div>
    </div>
  );
}

export interface Flight {
  k: number;
  from: [number, number];
  to: [number, number];
}

/** One flight per item: every piece of the pile flies. */
export function flightsOf(counts: StumpsCounts, from: [number, number], to: [number, number]): Flight[] {
  const out: Flight[] = [];
  counts.forEach((n, k) => {
    for (let i = 0; i < n; i++) out.push({ k, from, to });
  });
  return out;
}

/** One fruit jumping in an arc (about 700 ms) from a stump or a basket to a basket. */
export function FlyingFruit({ f, delay }: { f: Flight; delay: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.animate) return;
    const dx = f.to[0] - f.from[0];
    const dy = f.to[1] - f.from[1];
    // every piece starts a hair apart and arcs a little differently, so a pile scatters instead of moving as one
    const lift = 22 + Math.random() * 26;
    el.animate(
      [
        { transform: 'translate(0,0)', opacity: 1 },
        { transform: `translate(${dx / 2}px,${dy / 2 - lift}px)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px,${dy}px)`, opacity: 1 },
      ],
      { duration: 700, delay: delay + Math.random() * 60, easing: 'ease-in-out', fill: 'both' },
    );
  }, []);
  return (
    <div
      ref={ref}
      class="stp-fly"
      aria-hidden="true"
      style={{ left: `${f.from[0] - 6}px`, top: `${f.from[1] - 6}px`, opacity: 0 }}
    >
      <Sprite src={fruitCanvas(f.k)} scale={1} />
    </div>
  );
}

const total = (n: StumpsCounts | null | undefined) => (n ? n.reduce((a, b) => a + b, 0) : 0);

/** What a person gets to read beside their character when a round opens (empty: nothing to say). */
export function bubbleLines(last: StumpsReveal, seat: number, name: (seat: number) => string): string[] {
  const out: string[] = [];
  const c = last.choices[seat];
  if (!c) {
    if (last.rested.includes(seat)) out.push('พักรอบนี้');
  } else if (c.k === 'stump') {
    const s = last.stumps[c.n];
    if (s && s.by.length > 1) out.push('ชนกัน ไม่ได้');
    else if (s?.took && total(s.took) > 0) out.push(`ได้ ${total(s.took)} ลูกจากตอ ${c.n + 1}`);
    else out.push(`ตอ ${c.n + 1} ว่าง`);
  } else if (c.k === 'steal') {
    const t = last.steals.find((x) => x.thief === seat);
    const who = name(c.n);
    if (t?.why === 'ok') out.push(`ขโมย ${who} ได้ ${total(t.got)}`);
    else if (t?.why === 'clash') out.push(`ขโมย ${who} ชนกัน ไม่ได้`);
    else if (t?.why === 'stored') out.push(`ขโมย ${who} ไม่ได้ เก็บเข้าโพรงแล้ว`);
    else out.push(`ขโมย ${who} ไม่ได้ ตะกร้าว่าง`);
  } else out.push('เก็บเข้าโพรง');
  const lost = last.steals.filter((x) => x.target === seat && x.why === 'ok').reduce((a, x) => a + total(x.got), 0);
  if (lost > 0) out.push(`โดนขโมย −${lost}`);
  return out;
}

/** A speech bubble beside a character, at a place worked out by `bubbleRect`. */
export function Bubble({ lines, x, y }: { lines: string[]; x: number; y: number }) {
  return (
    <div class="stp-bubble" data-bubble="" style={{ left: `${x}px`, top: `${y}px` }}>
      {lines.map((l) => (
        <span key={l}>{l}</span>
      ))}
    </div>
  );
}

/** The timer round a person who has not chosen yet: a full round ring (the whole circle, always) whose bright arc runs down with the clock. */
export function PickRing({ x, y, size, deadline }: { x: number; y: number; size: number; deadline: number | null }) {
  const arc = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const el = arc.current;
    if (!el) return;
    const total = deadline === null ? 0 : deadline - Date.now();
    let t = 0;
    const step = () => {
      const left = deadline === null ? 0 : deadline - Date.now();
      el.style.strokeDashoffset = ringGone(left, total).toFixed(2);
      if (left > 0) t = window.setTimeout(step, Math.min(RING_STEP_MS, left));
    };
    step();
    return () => window.clearTimeout(t);
  }, [deadline]);
  return (
    <svg
      class="stp-ring"
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="เวลาเลือก"
      style={{ left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px` }}
    >
      <circle class="stp-ring-track" cx="50" cy="50" r="46" pathLength={100} />
      <circle ref={arc} class="stp-ring-arc" cx="50" cy="50" r="46" pathLength={100} transform="rotate(-90 50 50)" />
    </svg>
  );
}

/**
 * Where the cards and speech bubbles of a revealed round settle: cards under stumps stay (they are the rule), then the
 * cards beside baskets and burrows and the bubbles each take a free place that touches no stump, chip, the result box
 * (`extra`) or other box.
 */
export function settleReveal(
  l: Layout,
  s: number,
  spots: Spot[],
  bubbleSeats: number[],
  slotOf: (seat: number) => number,
  extra: Rect[] = [],
): { spots: Spot[]; bubbles: Map<number, Rect> } {
  const bounds = { w: SCENE_W * s, h: l.h * s };
  const taken: Rect[] = [...staticBoxes(l, s), ...extra];
  const card = (sp: Spot): Rect => ({ x: sp.x, y: sp.y, w: CARD_W, h: CARD_H });
  for (const sp of spots) if (sp.kind === 'stump') taken.push(card(sp));
  const settled = spots.map((sp) => {
    if (sp.kind === 'stump') return sp;
    // a card must show: with no free place it keeps its own
    const r = settle(card(sp), taken, bounds) ?? card(sp);
    taken.push(r);
    return { ...sp, x: r.x, y: r.y };
  });
  const bubbles = new Map<number, Rect>();
  for (const seat of bubbleSeats) {
    const sl = l.slots[slotOf(seat)];
    if (!sl) continue;
    // a bubble with no free place is dropped: the cards and the result box say the same
    const r = settle(bubbleRect(sl, s), taken, bounds);
    if (!r) continue;
    taken.push(r);
    bubbles.set(seat, r);
  }
  return { spots: settled, bubbles };
}
