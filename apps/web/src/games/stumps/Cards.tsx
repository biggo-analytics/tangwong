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
      const right = sl.x < 100;
      const x = right ? (sl.x + 18) * scale + j * (TOKEN + GAP) : sl.x * scale - TOKEN - j * (TOKEN + GAP);
      out.push({ seat, kind: 'steal', x, y: sl.y * scale });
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
