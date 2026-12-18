import type { StumpsCounts, StumpsReveal } from '@tangwong/games';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { porSrc } from '../../art/art.js';
import { fruitCanvas } from '../../art/stumps.js';
import { Sprite } from '../board/Seat';
import type { Layout } from './layout';

export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Width of a token in screen pixels, and the gap between tokens in a row. */
export const TOKEN = 26;
const GAP = 3;
/** Half the width of a basket chip, in screen pixels. */
export const CHIP_HALF = 38;

export interface Spot {
  seat: number;
  kind: 'stump' | 'steal' | 'store';
  /** Top-left of the token over the scene, in screen pixels. */
  x: number;
  y: number;
}

/**
 * Where each person's token goes when a round opens: beside the stump they picked (several on one stump line up in a
 * row), beside the basket they steal from, or beside their own burrow. `slotOf` gives a seat's place in the layout.
 */
export function tokenSpots(
  last: StumpsReveal,
  layout: Layout,
  slotOf: (seat: number) => number,
  scale: number,
): Spot[] {
  const rows = new Map<string, number>();
  const nextInRow = (key: string) => {
    const j = rows.get(key) ?? 0;
    rows.set(key, j + 1);
    return j;
  };
  const out: Spot[] = [];
  last.choices.forEach((c, seat) => {
    if (!c) return;
    if (c.k === 'stump') {
      const at = layout.stumps[c.n];
      if (!at) return;
      const j = nextInRow(`s${c.n}`);
      out.push({ seat, kind: 'stump', x: at[0] * scale + 18 * scale + j * (TOKEN + GAP), y: (at[1] - 16) * scale });
    } else if (c.k === 'steal') {
      const sl = layout.slots[slotOf(c.n)];
      if (!sl) return;
      const j = nextInRow(`t${c.n}`);
      // beside the victim's basket chip (it sits under their character), not on the character or its speech bubble
      const cx = (sl.x + 8) * scale;
      const right = sl.x < 100;
      const x = right ? cx + CHIP_HALF + 3 + j * (TOKEN + GAP) : cx - CHIP_HALF - 3 - TOKEN - j * (TOKEN + GAP);
      out.push({ seat, kind: 'steal', x, y: (sl.y + 36) * scale + 8 });
    } else {
      const sl = layout.slots[slotOf(seat)];
      if (!sl) return;
      out.push({ seat, kind: 'store', x: (sl.bx + 14) * scale, y: (sl.by - 16) * scale });
    }
  });
  return out;
}

/** What a stump held before the round took from it and the bag refilled it. */
export function beforeStump(now: StumpsCounts, took: StumpsCounts | null, added: StumpsCounts | undefined) {
  return now.map((n, k) => n - (added?.[k] ?? 0) + (took?.[k] ?? 0)) as StumpsCounts;
}

/** A round token: the player's head in a circle; a steal has a pink ground and a black mask bar over the eyes. */
export function Token({ spot, pid, reduced }: { spot: Spot; pid: string; reduced: boolean }) {
  return (
    <div
      class={`stp-token ${spot.kind}`}
      data-token={spot.seat}
      data-kind={spot.kind}
      data-still={reduced ? '1' : undefined}
      style={{ left: `${spot.x}px`, top: `${spot.y}px`, width: `${TOKEN}px`, height: `${TOKEN}px` }}
    >
      <Sprite src={porSrc(pid)} scale={1} />
      {spot.kind === 'steal' && <i class="stp-mask" />}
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

/** A speech bubble beside a character; `onLeft` puts it on their left when the right side would run off the scene. */
export function Bubble({ lines, x, y, onLeft }: { lines: string[]; x: number; y: number; onLeft: boolean }) {
  return (
    <div
      class="stp-bubble"
      data-bubble=""
      style={onLeft ? { right: `${x}px`, top: `${y}px` } : { left: `${x}px`, top: `${y}px` }}
    >
      {lines.map((l) => (
        <span key={l}>{l}</span>
      ))}
    </div>
  );
}
