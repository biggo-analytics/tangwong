import { expect, it } from 'vitest';
import { LAYOUTS, SCENE_W, sceneScale } from '../src/games/stumps/layout';
import { stumpsLines, stumpsSummary } from '../src/games/stumps/rules';

it('stumps: the scene takes the largest step that fits the room it has', () => {
  expect(sceneScale(355, 700, 272)).toBeCloseTo(1.95); // a phone fits to its width
  expect(sceneScale(1000, 800, 272)).toBe(2.5); // from 2.5x a half step
  expect(sceneScale(1400, 1200, 272)).toBe(4);
  expect(sceneScale(2400, 2400, 272)).toBe(6);
  expect(sceneScale(150, 500, 272)).toBeCloseTo(0.8); // under 1x it just fits
});

it('stumps: the rules text names the time to choose', () => {
  expect(stumpsLines({ seconds: 0 })).toEqual([['เวลาเลือกต่อรอบ', 'ไม่จำกัดเวลา']]);
  expect(stumpsSummary({ seconds: 15 })).toContain('15 วินาที');
});

import type { StumpsReveal } from '@tangwong/games';
import { beforeStump, bubbleLines, cardSpots, flightsOf, hasMask, settleReveal } from '../src/games/stumps/Cards';
import {
  burrowRect,
  CARD_H,
  CARD_W,
  charRect,
  chipRect,
  histRect,
  hit,
  pillRect,
  type Rect,
  stashRect,
  stumpRect,
} from '../src/games/stumps/layout';

const SCALES = [1.95, 2.5, 4];

/** Every pair from two lists of named boxes that touch. */
const touching = (tag: string, a: [string, Rect][], b: [string, Rect][]) => {
  const out: string[] = [];
  for (const [an, ar] of a) for (const [bn, br] of b) if (an !== bn && hit(ar, br)) out.push(`${tag}: ${an} x ${bn}`);
  return out;
};
const named = (prefix: string, rects: Rect[]): [string, Rect][] => rects.map((r, i) => [`${prefix}${i}`, r]);

it('stumps: nothing that stays on screen overlaps anything else, at a phone, a laptop and a big screen', () => {
  const problems: string[] = [];
  for (const n of [3, 4, 5, 6])
    for (const s of SCALES) {
      const l = LAYOUTS[n]!;
      const items: [string, Rect][] = [
        ...named(
          'stump',
          l.stumps.map((st) => stumpRect(st, s)),
        ),
        ...named(
          'chip',
          l.slots.map((sl) => chipRect(sl, s)),
        ),
        ...named(
          'burrow',
          l.slots.map((sl) => burrowRect(sl, s)),
        ),
        ...named(
          'char',
          l.slots.map((sl) => charRect(sl, s)),
        ),
        ...named(
          'pill',
          l.slots.map((sl) => pillRect(sl, s)),
        ),
        ['stash', stashRect(l.slots[0]!, s)],
        ['hist', histRect(l, s)],
      ];
      for (const [name, r] of items)
        if (r.x < -0.5 || r.x + r.w > SCENE_W * s + 0.5 || r.y < -0.5 || r.y + r.h > l.h * s + 0.5)
          problems.push(`${n}p@${s}: ${name} leaves the scene`);
      for (const p of touching(`${n}p@${s}`, items, items))
        if (p.split(' x ')[0]! < p.split(' x ')[1]!) problems.push(p);
    }
  expect(problems).toEqual([]);
});

it('stumps: the result box is big enough to read (at least 120 x 70 px)', () => {
  for (const n of [3, 4, 5, 6])
    for (const s of SCALES) {
      const r = histRect(LAYOUTS[n]!, s);
      expect(r.w, `${n}p@${s}`).toBeGreaterThanOrEqual(120);
      expect(r.h, `${n}p@${s}`).toBeGreaterThanOrEqual(70);
    }
});

it('stumps: bubbles and round cards settle clear of every stump, chip, burrow, character and the result box', () => {
  const problems: string[] = [];
  const picks = (n: number) => [
    // everyone on the first stump, then a thief and a store, the worst crowd
    Array.from({ length: n }, (_, i) =>
      i % 3 === 0
        ? { k: 'stump' as const, n: 0 }
        : i % 3 === 1
          ? { k: 'steal' as const, n: 0 }
          : { k: 'store' as const },
    ),
    Array.from({ length: n }, (_, i) =>
      i === 0 ? { k: 'store' as const } : i < 3 ? { k: 'stump' as const, n: 1 } : { k: 'steal' as const, n: 0 },
    ),
    // two on one stump (three or more on one stump may reach a neighbour's chip: told in the hand-over)
    Array.from({ length: n }, (_, i) =>
      i === 0 ? { k: 'steal' as const, n: 1 } : i < 3 ? { k: 'stump' as const, n: 0 } : { k: 'store' as const },
    ),
  ];
  for (const n of [3, 4, 5, 6])
    for (const s of SCALES) {
      const l = LAYOUTS[n]!;
      const seats = l.slots.map((_, i) => i);
      for (const [p, choices] of picks(n).entries()) {
        const placed = settleReveal(
          l,
          s,
          cardSpots(choices, l, (x) => x, s),
          seats,
          (x) => x,
        );
        const boxes: [string, Rect][] = [
          ...named(
            `card${p}-`,
            placed.spots.map((sp) => ({ x: sp.x, y: sp.y, w: CARD_W, h: CARD_H })),
          ),
          ...[...placed.bubbles].map(([seat, r]): [string, Rect] => [`bubble${p}-${seat}`, r]),
        ];
        const still: [string, Rect][] = [
          ...named(
            'stump',
            l.stumps.map((st) => stumpRect(st, s)),
          ),
          ...named(
            'chip',
            l.slots.map((sl) => chipRect(sl, s)),
          ),
          ...named(
            'burrow',
            l.slots.map((sl) => burrowRect(sl, s)),
          ),
          ...named(
            'char',
            l.slots.map((sl) => charRect(sl, s)),
          ),
          ['stash', stashRect(l.slots[0]!, s)],
        ];
        problems.push(...touching(`${n}p@${s}`, boxes, still));
        for (const c of touching(`${n}p@${s}`, boxes, boxes))
          if (c.split(' x ')[0]! < c.split(' x ')[1]!) problems.push(c);
        for (const [name, r] of boxes)
          if (r.x < -0.5 || r.x + r.w > SCENE_W * s + 0.5 || r.y < -0.5 || r.y + r.h > l.h * s + 0.5)
            problems.push(`${n}p@${s}: ${name} leaves the scene`);
      }
    }
  expect(problems).toEqual([]);
});

it('stumps: a card lands beside what was picked', () => {
  const l = LAYOUTS[4]!;
  const spots = cardSpots(
    [{ k: 'stump', n: 0 }, { k: 'stump', n: 0 }, { k: 'steal', n: 0 }, { k: 'store' }],
    l,
    (seat) => seat,
    2,
  );
  expect(spots.map((x) => x.kind)).toEqual(['stump', 'stump', 'steal', 'store']);
  expect(spots[1]!.x - spots[0]!.x).toBeGreaterThanOrEqual(CARD_W);
  expect(spots[1]!.y).toBe(spots[0]!.y);
});

it('stumps: a stump shows what it held before the round, and every piece of a pile flies', () => {
  expect(beforeStump([1, 0, 0, 0], [2, 1, 0, 0], [0, 0, 3, 0])).toEqual([3, 1, -3, 0]);
  expect(beforeStump([2, 0, 0, 0], null, undefined)).toEqual([2, 0, 0, 0]);
  const fl = flightsOf([2, 0, 1, 9], [0, 0], [5, 5]);
  expect(fl.map((f) => f.k)).toEqual([0, 0, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
});

it('stumps: the speech bubbles tell each person what happened to them', () => {
  const name = (s: number) => ['ก', 'ข', 'ค'][s]!;
  const r: StumpsReveal = {
    turn: 1,
    choices: [{ k: 'stump', n: 1 }, { k: 'steal', n: 2 }, { k: 'stump', n: 0 }, null],
    stumps: [
      { by: [2], took: [1, 1, 0, 0] },
      { by: [0], took: [3, 0, 0, 0] },
    ],
    steals: [{ thief: 1, target: 2, got: [0, 1, 0, 1], why: 'ok' }],
    stored: [],
    rested: [3],
    added: [],
  };
  expect(bubbleLines(r, 0, name)).toEqual(['ได้ 3 ลูกจากตอ 2']);
  expect(bubbleLines(r, 1, name)).toEqual(['ขโมย ค ได้ 2']);
  expect(bubbleLines(r, 2, name)).toEqual(['ได้ 2 ลูกจากตอ 1', 'โดนขโมย −2']);
  expect(bubbleLines(r, 3, name)).toEqual(['พักรอบนี้']);
  const clash: StumpsReveal = {
    ...r,
    stumps: [
      { by: [0, 2], took: null },
      { by: [], took: null },
    ],
    steals: [],
  };
  expect(bubbleLines({ ...clash, choices: [{ k: 'stump', n: 0 }, null, null, null] }, 0, name)).toEqual(['ชนกัน ไม่ได้']);
  expect(bubbleLines({ ...r, choices: [{ k: 'store' }, null, null, null] }, 0, name)).toEqual(['เก็บเข้าโพรง']);
});

it('stumps: only a steal card has the mask over the eyes', () => {
  expect(hasMask('steal')).toBe(true);
  expect(hasMask('store')).toBe(false);
  expect(hasMask('stump')).toBe(false);
});
