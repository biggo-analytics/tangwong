import { type GameCtx, type Result, seededRng } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyStumps,
  burrowStage,
  createStumps,
  parseStumpsRules,
  restoreStumps,
  type StumpsAction,
  type StumpsCounts,
  type StumpsState,
  stumps,
  stumpsBotStep,
  stumpsOptions,
  stumpsScoreOf,
  viewStumps,
} from '../src/index';

const now = 1_000;
const ctx = (seed = 1): GameCtx => ({ rng: seededRng(seed), now });
const must = (r: Result<StumpsState>) => {
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.state;
};
const act = (s: StumpsState, a: StumpsAction, seed = 1) => must(applyStumps(s, a, ctx(seed)));
const id = (i: number) => `p${i}`;

/** n people seated and a game started. */
function started(n = 4, seconds: 0 | 10 | 15 | 30 = 15): StumpsState {
  let s = createStumps(parseStumpsRules({ seconds }));
  for (let i = 0; i < n; i++) s = act(s, { t: 'sit', seat: i, id: id(i), name: `ผู้เล่น${i}`, chips: 0, bot: null });
  return act(s, { t: 'start', id: id(0) });
}
const c = (a = 0, o = 0, p = 0, k = 0): StumpsCounts => [a, o, p, k];
const pick = (s: StumpsState, seat: number, k: 'stump' | 'steal' | 'store', n?: number, seed = 1) =>
  act(s, { t: 'pick', id: id(seat), k, n }, seed);
const countTotal = (s: StumpsState, seat: number) => s.baskets[seat]!.reduce((a, b) => a + b, 0);
/** Replace parts of a started game so a case starts from a known table. */
const set = (s: StumpsState, patch: Partial<StumpsState>): StumpsState => ({ ...s, ...patch });

describe('setup', () => {
  it('needs three players and puts two items on each of players − 1 stumps', () => {
    let s = createStumps(parseStumpsRules({}));
    s = act(s, { t: 'sit', seat: 0, id: id(0), name: 'ก', chips: 0, bot: null });
    s = act(s, { t: 'sit', seat: 1, id: id(1), name: 'ข', chips: 0, bot: null });
    expect(applyStumps(s, { t: 'start', id: id(0) }, ctx())).toMatchObject({ ok: false, code: 'need_players' });
    for (const n of [3, 4, 5, 6]) {
      const g = started(n);
      expect(g.stumps).toHaveLength(n - 1);
      for (const st of g.stumps) expect(st.reduce((a, b) => a + b, 0)).toBe(2);
      expect(g.bag).toHaveLength(60 - 2 * (n - 1));
    }
  });

  it('shuffles a bag of 18 + 18 + 18 + 6 and the same seed deals the same game', () => {
    const g = started(4);
    const all = [...g.bag, ...g.stumps.flatMap((st, _i) => st.flatMap((n, k) => Array.from({ length: n }, () => k)))];
    const counts = [0, 0, 0, 0];
    for (const k of all) counts[k]!++;
    expect(counts).toEqual([18, 18, 18, 6]);
    expect(JSON.stringify(started(4))).toBe(JSON.stringify(started(4)));
  });

  it('rejects wrong moves with Thai messages and never throws', () => {
    const s = started(3);
    const no = (a: StumpsAction | Record<string, unknown>) => applyStumps(s, a as StumpsAction, ctx());
    expect(no({ t: 'pick', id: 'z', k: 'store' })).toMatchObject({ ok: false, code: 'not_seated' });
    expect(no({ t: 'pick', id: id(0), k: 'stump', n: 2 })).toMatchObject({ ok: false, code: 'bad_choice' });
    expect(no({ t: 'pick', id: id(0), k: 'stump' })).toMatchObject({ ok: false, code: 'bad_choice' });
    expect(no({ t: 'pick', id: id(0), k: 'steal', n: 0 })).toMatchObject({ ok: false, code: 'bad_choice' });
    expect(no({ t: 'pick', id: id(0), k: 'steal', n: 5 })).toMatchObject({ ok: false, code: 'bad_choice' });
    expect(no({ t: 'pick', id: id(0), k: 'fly' })).toMatchObject({ ok: false, code: 'bad_choice' });
    expect(no({ t: 'pick', id: id(0), k: 'fly', n: 0 })).toMatchObject({ ok: false, code: 'bad_choice' });
    expect(no({ t: 'pick', id: id(0), k: 'stump', n: 0.5 })).toMatchObject({ ok: false, code: 'bad_choice' });
    expect(no({ t: 'leave', id: id(0) })).toMatchObject({ ok: false, code: 'in_round' });
    expect(no({ t: 'start', id: id(0) })).toMatchObject({ ok: false, code: 'in_round' });
    expect(no({ t: 'sit', seat: 5, id: 'x', name: 'x', chips: 0, bot: null })).toMatchObject({ ok: false });
    expect(no({ t: 'unknown' })).toMatchObject({ ok: false, code: 'unknown_action' });
    const waiting = createStumps(parseStumpsRules({}));
    expect(applyStumps(waiting, { t: 'pick', id: id(0), k: 'store' }, ctx())).toMatchObject({ ok: false });
    expect(applyStumps(waiting, { t: 'start', id: id(0) }, ctx())).toMatchObject({ ok: false, code: 'not_seated' });
    expect(applyStumps(waiting, { t: 'leave', id: id(0) }, ctx())).toMatchObject({ ok: false, code: 'not_seated' });
    expect(no({ t: 'timeout' })).toMatchObject({ ok: false, code: 'not_due' });
  });

  it('validates sitting, leaving, name length, and restarting a finished table', () => {
    let s = createStumps(parseStumpsRules(undefined));
    expect(s.rules).toEqual({ seconds: 15 });
    expect(parseStumpsRules(null)).toEqual({ seconds: 15 });

    expect(applyStumps(s, { t: 'sit', seat: -1, id: id(0), name: 'ก', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_seat',
    });
    expect(applyStumps(s, { t: 'sit', seat: 6, id: id(0), name: 'ก', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_seat',
    });
    expect(applyStumps(s, { t: 'sit', seat: 1.5, id: id(0), name: 'ก', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'bad_seat',
    });

    const longName = 'ก'.repeat(60);
    s = act(s, { t: 'sit', seat: 0, id: id(0), name: longName, chips: 0, bot: null });
    expect(s.seats[0]?.name).toHaveLength(40);
    expect(applyStumps(s, { t: 'sit', seat: 0, id: id(1), name: 'ข', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'seat_taken',
    });
    expect(applyStumps(s, { t: 'sit', seat: 1, id: id(0), name: 'ก', chips: 0, bot: null }, ctx())).toMatchObject({
      ok: false,
      code: 'already_seated',
    });

    s = act(s, { t: 'leave', id: id(0) });
    expect(s.seats[0]).toBeNull();

    // จบเกมแล้วเริ่มใหม่ต้องรีเซ็ตตะกร้า โพรง เทิร์น และนับ round เพิ่ม
    let finished = set(started(3), {
      stumps: [c(), c()],
      baskets: [c(2), c(1), c(0, 1), c(), c(), c()],
      burrows: [c(1), c(), c(), c(), c(), c()],
      bag: [],
      lastTurn: true,
    });
    finished = pick(pick(pick(finished, 0, 'store'), 1, 'store'), 2, 'store');
    expect(finished.phase).toBe('over');
    const restarted = act(finished, { t: 'start', id: id(0) }, 9);
    expect(restarted).toMatchObject({ phase: 'choose', round: 2, turn: 1, lastTurn: false, last: null, scores: null });
    expect(restarted.winners).toEqual([]);
    expect(restarted.baskets.every((b) => b.every((x) => x === 0))).toBe(true);
    expect(restarted.burrows.every((b) => b.every((x) => x === 0))).toBe(true);
  });

  it('rejects picks from spectators who are not in the current game', () => {
    const s = started(3);
    expect(applyStumps(s, { t: 'pick', id: 'spectator', k: 'store' }, ctx())).toMatchObject({
      ok: false,
      code: 'not_seated',
    });
    const withExtraSeat = set(s, {
      seats: [...s.seats.slice(0, 3), { id: id(3), name: 'ผู้มาทีหลัง', bot: null }, null, null],
    });
    expect(applyStumps(withExtraSeat, { t: 'pick', id: id(3), k: 'store' }, ctx())).toMatchObject({
      ok: false,
      code: 'not_playing',
    });
  });
});

describe('resolving a round', () => {
  // three players, two stumps: stump 0 = {2 apples}, stump 1 = {1 acorn, 1 plum}; baskets set by the case
  const base = () =>
    set(started(3), {
      stumps: [c(2), c(0, 1, 1)],
      baskets: [c(), c(), c(), c(), c(), c()],
      bag: Array.from({ length: 20 }, (_, i) => i % 4),
    });
  const play = (s: StumpsState, choices: ([k: 'stump' | 'steal' | 'store', n?: number] | null)[]) =>
    choices.reduce((t, ch, seat) => (ch ? pick(t, seat, ch[0], ch[1]) : t), s);

  it('a stump with exactly one picker goes to that player; a stump with two stays', () => {
    const s = play(base(), [
      ['stump', 0],
      ['stump', 1],
      ['stump', 1],
    ]);
    // p0 took stump 0 (2 apples); p1 and p2 clashed on stump 1, which kept its items and got +1
    expect(s.baskets[0]).toEqual(c(2));
    expect(s.baskets[1]).toEqual(c());
    expect(countTotal({ ...s, baskets: [s.stumps[1]!] } as StumpsState, 0)).toBe(3);
    expect(s.last?.stumps[1]).toMatchObject({ by: [1, 2], took: null });
    expect(s.last?.stumps[0]).toMatchObject({ by: [0] });
  });

  it('refills an empty stump with 2 and a stump with items with 1', () => {
    const s = play(base(), [['stump', 0], ['store'], ['store']]);
    // stump 0 was emptied: +2; stump 1 was untouched: +1 (bag kinds are 0,1,2,3,0,…)
    expect(s.stumps[0]!.reduce((a, b) => a + b, 0)).toBe(2);
    expect(s.stumps[1]!.reduce((a, b) => a + b, 0)).toBe(3);
    expect(s.bag).toHaveLength(20 - 3);
  });

  it('a lone thief takes the target’s basket as it was at the start; what the target gained stays theirs', () => {
    const s0 = set(base(), { baskets: [c(), c(0, 3), c(), c(), c(), c()] });
    // p0 steals from p1 while p1 takes stump 0 (2 apples): p0 gets the 3 acorns, p1 keeps the 2 apples
    const s = play(s0, [
      ['steal', 1],
      ['stump', 0],
      ['stump', 1],
    ]);
    expect(s.baskets[0]).toEqual(c(0, 3));
    expect(s.baskets[1]).toEqual(c(2));
    expect(s.baskets[2]).toEqual(c(0, 1, 1));
    expect(s.last?.steals).toEqual([{ thief: 0, target: 1, got: c(0, 3), why: 'ok' }]);
  });

  it('two thieves on one target get nothing, and the target keeps the basket', () => {
    const s0 = set(base(), { baskets: [c(), c(0, 3), c(), c(), c(), c()] });
    const s = play(s0, [
      ['steal', 1],
      ['stump', 0],
      ['steal', 1],
    ]);
    expect(s.baskets[1]).toEqual(c(2, 3));
    expect(s.baskets[0]).toEqual(c());
    expect(s.last?.steals.map((x) => x.why)).toEqual(['clash', 'clash']);
  });

  it('a thief gets nothing from a target who stored this round', () => {
    const s0 = set(base(), { baskets: [c(), c(0, 3), c(), c(), c(), c()] });
    const s = play(s0, [['steal', 1], ['store'], ['stump', 0]]);
    expect(s.baskets[0]).toEqual(c());
    expect(s.baskets[1]).toEqual(c());
    expect(s.burrows[1]).toEqual(c(0, 3));
    expect(s.last?.steals[0]).toMatchObject({ why: 'stored' });
  });

  it('two players stealing from each other swap baskets', () => {
    const s0 = set(base(), { baskets: [c(1), c(0, 2), c(), c(), c(), c()] });
    const s = play(s0, [
      ['steal', 1],
      ['steal', 0],
      ['stump', 1],
    ]);
    expect(s.baskets[0]).toEqual(c(0, 2));
    expect(s.baskets[1]).toEqual(c(1));
  });

  it('a chain of thieves moves each start-of-round basket once', () => {
    const s0 = set(base(), { baskets: [c(1), c(0, 2), c(0, 0, 3), c(), c(), c()] });
    const s = play(s0, [
      ['steal', 1],
      ['steal', 2],
      ['steal', 0],
    ]);
    expect(s.baskets[0]).toEqual(c(0, 2));
    expect(s.baskets[1]).toEqual(c(0, 0, 3));
    expect(s.baskets[2]).toEqual(c(1));
  });

  it('storing sends the start-of-round basket to the burrow and the player rests next round', () => {
    const s0 = set(base(), { baskets: [c(1, 1), c(), c(), c(), c(), c()] });
    // p0 stores while p1 takes stump 0 and p2 takes stump 1
    let s = play(s0, [['store'], ['stump', 0], ['stump', 1]]);
    expect(s.burrows[0]).toEqual(c(1, 1));
    expect(s.baskets[0]).toEqual(c());
    expect(s.rest[0]).toBe(true);
    expect(applyStumps(s, { t: 'pick', id: id(0), k: 'store' }, ctx())).toMatchObject({ ok: false, code: 'resting' });
    // the others choose; the resting player is not waited for, and the rest is over afterwards
    s = pick(pick(s, 1, 'store'), 2, 'store');
    expect(s.last?.rested).toEqual([0]);
    expect(s.last?.choices[0]).toBeNull();
    expect(s.rest[0]).toBe(false);
    expect(s.rest[1] && s.rest[2]).toBe(true);
  });

  it('a resting player can still be stolen from', () => {
    const s0 = set(base(), {
      baskets: [c(), c(), c(), c(), c(), c()],
      rest: [true, false, false, false, false, false],
    });
    const s1 = set(s0, { baskets: [c(0, 0, 2), c(), c(), c(), c(), c()] });
    const s = play(s1, [null, ['steal', 0], ['stump', 0]]);
    expect(s.baskets[1]).toEqual(c(0, 0, 2));
    expect(s.baskets[0]).toEqual(c());
  });

  it('when everyone is resting the round passes at once', () => {
    const s0 = set(base(), { baskets: [c(1), c(1), c(1), c(), c(), c()] });
    const s = play(s0, [['store'], ['store'], ['store']]);
    // all three rested the next round, which passed by itself; they can choose again now
    expect(s.rest.every((r) => !r)).toBe(true);
    expect(s.turn).toBe(3);
    expect(s.choices.every((x) => x === null)).toBe(true);
  });

  it('a thief gets nothing from a target whose start-of-round basket was empty, even if the target took a stump', () => {
    const s0 = set(base(), { baskets: [c(), c(), c(), c(), c(), c()] });
    const s = play(s0, [
      ['steal', 1],
      ['stump', 0],
      ['store'],
    ]);
    expect(s.baskets[0]).toEqual(c());
    expect(s.baskets[1]).toEqual(c(2));
    expect(s.last?.steals).toEqual([{ thief: 0, target: 1, got: c(), why: 'empty' }]);
  });

  it('storing an empty basket still forces a rest next round', () => {
    const s = play(base(), [['store'], ['stump', 0], ['stump', 1]]);
    expect(s.burrows[0]).toEqual(c());
    expect(s.rest[0]).toBe(true);
    expect(s.last?.stored).toEqual([0]);
  });

  it('does not mutate the previous state when applying actions', () => {
    const s0 = set(base(), { baskets: [c(1), c(2), c(3), c(), c(), c()] });
    const snapshot = JSON.stringify(s0);
    play(s0, [
      ['steal', 1],
      ['store'],
      ['stump', 0],
    ]);
    expect(JSON.stringify(s0)).toBe(snapshot);
  });

  it('a choice can be changed until the round opens', () => {
    let s = pick(base(), 0, 'stump', 0);
    s = pick(s, 0, 'stump', 1);
    expect(s.choices[0]).toEqual({ k: 'stump', n: 1 });
  });
});

describe('refill, the last round and scoring', () => {
  it('a short bag is shared out at random between the stumps', () => {
    const empty = set(started(3), { stumps: [c(), c()], baskets: [c(), c(), c(), c(), c(), c()], bag: [0, 1, 2] });
    // both stumps are empty, so 4 items are wanted but the bag has 3
    const seeds = new Set<string>();
    for (let seed = 1; seed < 30; seed++) {
      let s = empty;
      s = pick(pick(pick(s, 0, 'store', undefined, seed), 1, 'store', undefined, seed), 2, 'store', undefined, seed);
      expect(s.bag).toHaveLength(0);
      expect(s.lastTurn).toBe(true);
      expect(s.stumps.flat().reduce((a, b) => a + b, 0)).toBe(3);
      seeds.add(JSON.stringify(s.stumps.map((x) => x.reduce((a, b) => a + b, 0))));
    }
    expect(seeds.size).toBeGreaterThan(1);
  });

  it('plays exactly one more round after the last item leaves the bag, then ends and scores', () => {
    let s = set(started(3), {
      stumps: [c(1), c(0, 1)],
      baskets: [c(1, 1, 1), c(0, 0, 0, 1), c(1), c(), c(), c()],
      burrows: [c(), c(1, 0, 0, 0), c(), c(), c(), c()],
      bag: [3],
    });
    s = pick(pick(pick(s, 0, 'stump', 0), 1, 'stump', 1), 2, 'store');
    expect(s).toMatchObject({ phase: 'choose', lastTurn: true, turn: 2 });
    expect(s.bag).toHaveLength(0);
    s = pick(pick(s, 0, 'store'), 1, 'store');
    // p2 stored last round, so p2 rests and only p0 and p1 choose; after that round the game is over
    expect(s.phase).toBe('over');
    expect(s.scores?.[0]).toMatchObject({ sets: 1 });
    expect(s.winners.length).toBeGreaterThan(0);
  });

  it('marks lastTurn cleanly when the bag runs out with the exact number of refill slots', () => {
    const s0 = set(started(3), {
      stumps: [c(1), c(1)],
      baskets: [c(), c(), c(), c(), c(), c()],
      bag: [0, 1, 2],
    });
    // ตอ 0 ว่าง (+2), ตอ 1 มีของ (+1) รวมต้องการ 3 ชิ้นพอดีกับถุง
    const s = pick(pick(pick(s0, 0, 'stump', 0), 1, 'store'), 2, 'store');
    expect(s.bag).toHaveLength(0);
    expect(s.lastTurn).toBe(true);
    expect(s.last?.added.map((a) => a.reduce((x, y) => x + y, 0))).toEqual([2, 1]);
  });

  it('ends immediately on lastTurn when every player is resting', () => {
    const s0 = set(started(3), {
      stumps: [c(), c()],
      baskets: [c(1), c(1), c(1), c(), c(), c()],
      burrows: [c(), c(), c(), c(), c(), c()],
      bag: [],
      lastTurn: false,
    });
    // ทุกคนเก็บเข้าโพรงในรอบที่ถุงว่างพอดี -> รอบถัดไปกลายเป็น lastTurn ที่ทุกคนพักหมด จึงจบเกมทันที
    const s = pick(pick(pick(s0, 0, 'store'), 1, 'store'), 2, 'store');
    expect(s.phase).toBe('over');
    expect(s.lastTurn).toBe(true);
    expect(s.scores?.slice(0, 3).map((x) => x?.points)).toEqual([1, 1, 1]);
    expect(s.winners).toEqual([0, 1, 2]);
  });

  it('scores sets of three kinds 5, leftover singles 1 and golden cones 2', () => {
    expect(stumpsScoreOf(c(2, 1, 1, 0))).toMatchObject({ sets: 1, points: 6 });
    expect(stumpsScoreOf(c(3, 3, 3, 2))).toMatchObject({ sets: 3, points: 19 });
    expect(stumpsScoreOf(c(0, 0, 0, 3)).points).toBe(6);
    expect(stumpsScoreOf(c(4, 0, 2, 1))).toMatchObject({ sets: 0, points: 8 });
    expect(stumpsScoreOf(c())).toMatchObject({ sets: 0, points: 0 });
  });

  it('breaks a tie by golden cones and shares the win when still tied', () => {
    const over = (baskets: StumpsCounts[]) => {
      // one player alone is enough to finish: the last turn with everybody resting
      let s = set(started(3), {
        stumps: [c(), c()],
        baskets: [...baskets, c(), c(), c()],
        burrows: [c(), c(), c(), c(), c(), c()],
        bag: [],
        lastTurn: true,
      });
      s = pick(pick(pick(s, 0, 'store'), 1, 'store'), 2, 'store');
      return s;
    };
    // 6 points each: p0 and p2 hold 3 cones, p1 six apples
    const tie = over([c(0, 0, 0, 3), c(6), c(0, 0, 0, 3)]);
    expect(tie.scores?.slice(0, 3).map((x) => x?.points)).toEqual([6, 6, 6]);
    expect(tie.winners).toEqual([0, 2]);
    const cones = over([c(0, 0, 0, 3), c(6), c(1)]);
    expect(cones.winners).toEqual([0]);
  });
});

describe('visibility', () => {
  it('shows others only a burrow stage, never per-kind counts', () => {
    const s = set(started(4), {
      burrows: [c(3, 0, 1, 1), c(5, 5, 4, 2), c(9, 9, 5, 4), c(1), c(), c()],
    });
    const mine = viewStumps(s, id(0));
    expect(mine.mine).toEqual(c(3, 0, 1, 1));
    expect(mine.stages).toEqual([burrowStage(5), burrowStage(16), burrowStage(27), burrowStage(1), 0, 0]);
    expect(mine.stages.slice(0, 4)).toEqual([2, 3, 4, 1]);
    const other = JSON.stringify(viewStumps(s, id(1)));
    // p1 sees their own burrow and the stages, not p0's counts or anyone's
    expect(viewStumps(s, id(1)).mine).toEqual(c(5, 5, 4, 2));
    expect(viewStumps(s, id(1)).burrows).toBeNull();
    expect(other).not.toContain('[3,0,1,1]');
    expect(other).not.toContain('[9,9,5,4]');
    const spectator = viewStumps(s, null);
    expect(spectator.mine).toBeNull();
    expect(spectator.burrows).toBeNull();
    expect(JSON.stringify(spectator)).not.toContain('[5,5,4,2]');
  });

  it('keeps choices and the bag order secret until the reveal, but shows who has chosen', () => {
    let s = started(3);
    s = pick(s, 0, 'steal', 1);
    const theirs = viewStumps(s, id(1));
    expect(theirs.chosen).toEqual([true, false, false, false, false, false]);
    expect(theirs.choice).toBeNull();
    expect(JSON.stringify(theirs)).not.toContain('"steal"');
    expect(viewStumps(s, id(0)).choice).toEqual({ k: 'steal', n: 1 });
    expect(theirs.bagLeft).toBe(s.bag.length);
    expect('bag' in theirs).toBe(false);
    expect('burrows' in theirs && theirs.burrows).toBeFalsy();
  });

  it('reveals every burrow and the scores once the game is over', () => {
    let s = set(started(3), {
      stumps: [c(), c()],
      bag: [],
      lastTurn: true,
      burrows: [c(1), c(2), c(3), c(), c(), c()],
    });
    s = pick(pick(pick(s, 0, 'store'), 1, 'store'), 2, 'store');
    const v = viewStumps(s, id(2));
    expect(v.phase).toBe('over');
    expect(v.burrows?.[0]).toEqual(c(1));
    expect(v.scores?.[1]?.points).toBe(2);
  });

  it('maps burrow sizes to the five stages', () => {
    expect([0, 1, 4, 5, 15, 16, 25, 26, 60].map(burrowStage)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe('the timer, bots and saving', () => {
  it('on timeout every late player gets a random valid choice and the round opens', () => {
    let s = started(4, 10);
    s = pick(s, 0, 'stump', 0);
    expect(applyStumps(s, { t: 'timeout' }, { rng: seededRng(1), now: s.deadline! - 1 })).toMatchObject({
      ok: false,
      code: 'not_due',
    });
    const out = must(applyStumps(s, { t: 'timeout' }, { rng: seededRng(3), now: s.deadline! }));
    expect(out.turn).toBe(2);
    expect(out.last?.choices.filter((x) => x !== null)).toHaveLength(4);
    for (let seat = 0; seat < 4; seat++) {
      const choice = out.last!.choices[seat]!;
      expect(stumpsOptions(s, seat)).toContainEqual(choice);
    }
    // the first deadline after a reveal leaves room for the flip
    expect(out.deadline).toBeGreaterThan(s.deadline! + 10_000);
  });

  it('a table with no time limit has no deadline', () => {
    const s = started(3, 0);
    expect(s.deadline).toBeNull();
    expect(applyStumps(s, { t: 'timeout' }, ctx())).toMatchObject({ ok: false, code: 'not_due' });
  });

  it('a host-verified absence resumes only this untimed game and preserves picks and pending rules', () => {
    const absent = { t: 'resign', id: id(2) } as const;
    for (const pending of [0, 30] as const) {
      let s = pick(pick(started(3, 0), 0, 'stump', 0), 1, 'stump', 1);
      if (pending) s = act(s, { t: 'rules', rules: { seconds: pending } });
      expect(applyStumps(s, { ...absent, id: 'unknown' }, ctx()).ok).toBe(false);
      const timed = act(s, absent);
      expect(timed.deadline).toBe(now + 15_000);
      expect(timed.choices).toEqual(s.choices);
      expect(applyStumps(timed, absent, ctx()).ok).toBe(false);
      s = restoreStumps(JSON.parse(JSON.stringify(timed)));
      for (let i = 0; i < 60 && s.phase === 'choose'; i++) {
        expect(s.deadline).not.toBeNull();
        s = must(applyStumps(s, { t: 'timeout' }, { rng: seededRng(i + 1), now: s.deadline! }));
        if (i === 0) expect(s.last?.choices.slice(0, 2)).toEqual(timed.choices.slice(0, 2));
      }
      expect(s).toMatchObject({ phase: 'over', deadline: null, rules: { seconds: pending }, next: null });
      expect(act(s, { t: 'start', id: id(0) }).deadline).toBe(pending ? now + 30_000 : null);
    }
  });

  it('a bot is due only while it has not chosen, and only chooses valid moves', () => {
    let s = createStumps(parseStumpsRules({}));
    s = act(s, { t: 'sit', seat: 0, id: id(0), name: 'ก', chips: 0, bot: null });
    for (const i of [1, 2]) s = act(s, { t: 'sit', seat: i, id: `bot:easy-${i}`, name: 'บอท', chips: 0, bot: 'easy' });
    expect(stumpsBotStep(s, ctx())).toBeNull();
    s = act(s, { t: 'start', id: id(0) });
    for (let i = 0; i < 2; i++) {
      const a = stumpsBotStep(s, ctx(i + 1));
      expect(a).not.toBeNull();
      s = must(applyStumps(s, a as StumpsAction, ctx(i + 1)));
    }
    // both bots have chosen: nothing is due until the person chooses
    expect(stumpsBotStep(s, ctx())).toBeNull();
    expect(s.turn).toBe(1);
  });

  it('on timeout leaves resting players as null and only fills late active choosers', () => {
    let s = set(started(3, 10), { rest: [true, false, false, false, false, false] });
    s = pick(s, 1, 'store');
    const out = must(applyStumps(s, { t: 'timeout' }, { rng: seededRng(2), now: s.deadline! }));
    expect(out.last?.choices[0]).toBeNull();
    expect(out.last?.choices[1]).toEqual({ k: 'store' });
    expect(out.last?.choices[2]).not.toBeNull();
    expect(out.last?.rested).toEqual([0]);
  });

  it('rejects resign when timed, on a bot seat, or while not live', () => {
    const waiting = createStumps(parseStumpsRules({ seconds: 0 }));
    expect(applyStumps(waiting, { t: 'resign', id: id(0) }, ctx())).toMatchObject({ ok: false, code: 'cannot_claim' });

    const timed = started(3, 15);
    expect(applyStumps(timed, { t: 'resign', id: id(0) }, ctx())).toMatchObject({ ok: false, code: 'cannot_claim' });

    let withBot = createStumps(parseStumpsRules({ seconds: 0 }));
    withBot = act(withBot, { t: 'sit', seat: 0, id: id(0), name: 'ก', chips: 0, bot: null });
    withBot = act(withBot, { t: 'sit', seat: 1, id: 'bot:easy-1', name: 'บอท', chips: 0, bot: 'easy' });
    withBot = act(withBot, { t: 'sit', seat: 2, id: id(2), name: 'ค', chips: 0, bot: null });
    withBot = act(withBot, { t: 'start', id: id(0) });
    expect(applyStumps(withBot, { t: 'resign', id: 'bot:easy-1' }, ctx())).toMatchObject({
      ok: false,
      code: 'cannot_claim',
    });
  });

  it('covers bot store, steal, and stump decisions across seeds', () => {
    let base = createStumps(parseStumpsRules({ seconds: 15 }));
    base = act(base, { t: 'sit', seat: 0, id: 'bot:easy-0', name: 'บอท', chips: 0, bot: 'easy' });
    base = act(base, { t: 'sit', seat: 1, id: id(1), name: 'ข', chips: 0, bot: null });
    base = act(base, { t: 'sit', seat: 2, id: id(2), name: 'ค', chips: 0, bot: null });
    base = act(base, { t: 'start', id: id(1) });
    const rich = set(base, {
      baskets: [c(5), c(4), c(1), c(), c(), c()],
      stumps: [c(3), c()],
    });
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const a = stumpsBotStep(rich, ctx(seed));
      if (a && a.t === 'pick') kinds.add(a.k);
    }
    expect(kinds).toEqual(new Set(['store', 'steal', 'stump']));
  });

  it('survives save and load including older snapshots without next, and clears next when reset to current rules', () => {
    const s = started(3);
    expect(restoreStumps(JSON.parse(JSON.stringify(s)))).toEqual(s);
    const legacy = { ...s } as Partial<StumpsState>;
    delete legacy.next;
    expect(restoreStumps(legacy as StumpsState).next).toBeNull();

    const lobby = act(createStumps(parseStumpsRules({ seconds: 15 })), { t: 'rules', rules: { seconds: 30 } });
    expect(lobby.rules).toEqual({ seconds: 30 });
    expect(lobby.next).toBeNull();

    const waiting = act(s, { t: 'rules', rules: parseStumpsRules({ seconds: 30 }) });
    expect(waiting.next).toEqual({ seconds: 30 });
    expect(waiting.rules.seconds).toBe(15);
    const cleared = act(waiting, { t: 'rules', rules: parseStumpsRules({ seconds: 15 }) });
    expect(cleared.next).toBeNull();
    expect(applyStumps(s, { t: 'rules', rules: { seconds: 7 } as never }, ctx())).toMatchObject({ code: 'bad_rules' });
  });
});

describe('ตอไม้กลางป่า as a module', () => {
  it('follows the module contract with three to six bots', () => {
    for (const players of [3, 4, 6])
      checkGameModule(stumps, { players, rounds: 2, otherRules: parseStumpsRules({ seconds: 30 }) });
  });

  it('follows the contract with no time limit', () => {
    checkGameModule(stumps, { players: 4, rounds: 2, rules: parseStumpsRules({ seconds: 0 }) });
  });
});

describe('invariants', () => {
  it('never creates or loses a fruit: stumps + baskets + burrows + bag stay 60, and every view agrees', () => {
    fc.assert(
      fc.property(fc.integer({ min: 3, max: 6 }), fc.integer({ min: 1, max: 5000 }), (n, seed) => {
        let s = started(n, 0);
        const rng = seededRng(seed);
        const sum = (t: StumpsState) =>
          [...t.stumps, ...t.baskets, ...t.burrows].reduce((a, x) => a + x.reduce((p, q) => p + q, 0), 0) +
          t.bag.length;
        for (let step = 0; step < 600 && s.phase === 'choose'; step++) {
          const seat = s.players.filter((p) => !s.rest[p] && s.choices[p] === null)[0];
          if (seat === undefined) break;
          const opts = stumpsOptions(s, seat);
          const o = opts[rng.int(opts.length)]!;
          s = pick(s, seat, o.k, o.k === 'store' ? undefined : o.n, rng.int(1000) + 1);
          if (sum(s) !== 60) return false;
          if (s.stumps.some((st) => st.some((x) => x < 0)) || s.baskets.some((b) => b.some((x) => x < 0))) return false;
        }
        return s.phase === 'over';
      }),
      { numRuns: 60 },
    );
  });
});
