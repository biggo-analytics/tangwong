import { type BotStyle, code, parseCode, seededRng, verifyDeal } from '@tangwong/game-sdk';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  applyPok,
  botBets,
  botDraw,
  botStep,
  coachAdvice,
  createTable,
  type PokState,
  parseRules,
  viewPok,
} from '../src/index';

const STYLES: BotStyle[] = ['easy', 'bold', 'hard'];

/** Card codes a viewer is allowed to know right now. */
function allowed(s: PokState, viewer: string | null): Set<string> {
  const you = viewer === null ? -1 : s.seats.findIndex((x) => x?.id === viewer);
  const out = new Set<string>();
  s.seats.forEach((x, i) => {
    if (x && (i === you || x.revealed || (you < 0 && x.peek))) for (const c of x.hand) out.add(code(c));
  });
  return out;
}

function checkViews(s: PokState) {
  const viewers = [null, ...s.seats.filter(Boolean).map((x) => x!.id)];
  for (const v of viewers) {
    const view = viewPok(s, v);
    const ok = allowed(s, v);
    for (const seat of view.seats) for (const c of seat?.cards ?? []) if (c !== null) expect(ok.has(c)).toBe(true);
    for (const e of view.log) if (e.c && e.round === s.round && s.phase !== 'settled') expect(ok.has(e.c)).toBe(true);
    const json = JSON.stringify({ ...view, reveal: null });
    expect(json).not.toContain('"deck"');
    expect(json).not.toContain('"preDeck"');
    expect(json).not.toContain('"salt"');
    if (view.reveal) expect(view.reveal.round < s.round || s.phase === 'settled').toBe(true);
  }
}

it('random bot games: chips are conserved, never negative, views never leak, deals verify', async () => {
  await fc.assert(
    fc.property(
      fc.integer(),
      fc.integer({ min: 2, max: 6 }),
      fc.integer({ min: 1, max: 6 }),
      (seed, players, rounds) => {
        const rng = seededRng(seed);
        let now = 0;
        const ctx = () => ({ rng, now });
        let s = createTable(parseRules({ maxSeats: 6, rotateDealerEvery: 3 }));
        for (let i = 0; i < players; i++) {
          const r = applyPok(
            s,
            { t: 'sit', seat: i, id: `p${i}`, name: `p${i}`, chips: 200 + rng.int(3000), bot: STYLES[i % 3]! },
            ctx(),
          );
          if (!r.ok) throw new Error(r.code);
          s = r.state;
        }
        for (let i = 0; i < players; i++) {
          const r = applyPok(s, { t: 'peek', id: `p${i}`, on: rng.int(2) === 0 }, ctx());
          if (r.ok) s = r.state;
        }
        const total = s.seats.reduce((a, x) => a + (x?.chips ?? 0), 0);
        for (let round = 0; round < rounds; round++) {
          for (const a of botBets(s, ctx())) {
            const r = applyPok(s, a, ctx());
            if (r.ok) s = r.state;
          }
          const started = applyPok(s, { t: 'start', id: 'p0' }, ctx());
          if (!started.ok) break;
          s = started.state;
          checkViews(s);
          for (let guard = 0; guard < 30 && s.phase !== 'settled'; guard++) {
            now += 500;
            const a = botStep(s, ctx()) ?? { t: 'timeout' as const };
            if (a.t === 'timeout') now += 60_000;
            const r = applyPok(s, a, ctx());
            if (!r.ok) throw new Error(`${a.t}: ${r.code}`);
            s = r.state;
            checkViews(s);
          }
          expect(s.phase).toBe('settled');
          expect(s.seats.reduce((a, x) => a + (x?.chips ?? 0), 0)).toBe(total);
          expect(s.seats.every((x) => !x || x.chips >= 0)).toBe(true);
          expect(s.results.reduce((a, r) => a + r.delta, 0)).toBe(0);
          expect(verifyDeal(s.reveal!)).toEqual({ hashOk: true, cutOk: true });
        }
      },
    ),
    { numRuns: 150 },
  );
});

it('coach gives sensible advice and exact odds', async () => {
  const h = (...c: string[]) => c.map(parseCode);
  expect(coachAdvice(h('AS', '2H')).verdict).toBe('draw');
  expect(coachAdvice(h('2S', '3H')).verdict).toBe('either');
  expect(coachAdvice(h('7S', 'KH')).verdict).toBe('stand');
  expect(coachAdvice(h('2S', '2H'))).toMatchObject({ verdict: 'stand', losesDeng: true });
  expect(coachAdvice(h('9S', 'KH')).verdict).toBe('stand');
  const zero = coachAdvice(h('KS', 'QH'));
  expect(zero.points).toBe(0);
  expect(zero.better).toBeGreaterThan(60);
  await fc.assert(
    fc.property(fc.integer(), (seed) => {
      const r = seededRng(seed);
      const a = { r: (1 + r.int(13)) as 1, s: r.int(4) as 0 };
      let b = { r: (1 + r.int(13)) as 1, s: r.int(4) as 0 };
      while (b.r === a.r && b.s === a.s) b = { r: (1 + r.int(13)) as 1, s: r.int(4) as 0 };
      const adv = coachAdvice([a, b]);
      expect(adv.better).toBeGreaterThanOrEqual(0);
      expect(adv.better).toBeLessThanOrEqual(100);
      expect(adv.average).toBeGreaterThanOrEqual(0);
      expect(adv.average).toBeLessThanOrEqual(9);
    }),
  );
  expect(() => coachAdvice(h('AS'))).toThrow(RangeError);
});

it('bot personalities differ: bold draws more than hard on 5 points', () => {
  const five = ['2S', '3H'].map(parseCode);
  const count = (style: 'bold' | 'hard' | 'easy' | 'dealer') => {
    const r = seededRng(5);
    let n = 0;
    for (let i = 0; i < 400; i++) if (botDraw(five, style, r)) n++;
    return n;
  };
  expect(count('bold')).toBe(400);
  expect(count('hard')).toBeLessThan(count('bold'));
  expect(count('dealer')).toBeGreaterThan(0);
  expect(count('easy')).toBeGreaterThan(0);
});
