import {
  type AnyGameModule,
  type BotStyle,
  chess,
  chessFromFen,
  chessMoves,
  type DummyState,
  dummy,
  GAMES,
  makruk,
  makrukFromFen,
  makrukMoves,
  type PokState,
  pokdeng,
  seededRng,
  spy,
  stumps,
  xo,
} from '@tangwong/games';
import { expect, it } from 'vitest';
import { rustGame } from '../src/games-rust';
import { bytes, wasm } from '../src/wasm';

function traced(seed: number) {
  const draws: number[] = [];
  const rng = seededRng(seed);
  const ctx = {
    now: 0,
    rng: {
      int(bound: number) {
        draws.push(bound);
        return rng.int(bound);
      },
    },
  };
  return { ctx, draws };
}

// Exercise the same Worker adapter that TableDO uses and compare all actions,
// including the exact number and bounds of the host draws, to the shared SDK.
function compare(g: AnyGameModule, state: unknown, seed: number) {
  const reference = traced(seed);
  const actual = traced(seed);
  const bot = rustGame(g).bot!;
  const expected = g.bot!.step(state, reference.ctx);
  const action = bot.step(state, actual.ctx);
  if (g.id === 'chess' || g.id === 'makruk') {
    for (const viewer of [null, 'p0', 'p1']) expect(rustGame(g).view(state, viewer)).toEqual(g.view(state, viewer));
    if (action) expect(rustGame(g).apply(state, action, actual.ctx)).toEqual(g.apply(state, action, reference.ctx));
  }
  expect(action).toEqual(expected);
  expect(actual.draws).toEqual(reference.draws);
  if (bot.due) expect(bot.due(state)).toBe(expected !== null);
  return action;
}

const styles: BotStyle[] = ['easy', 'bold', 'hard'];
function seated(g: AnyGameModule, n = 2, seed = 0) {
  const ctx = { now: 0, rng: seededRng(seed) };
  let s = g.setup(g.rules.defaults);
  for (let i = 0; i < n; i++) {
    const result = g.apply(
      s,
      { t: 'sit', seat: i, id: `p${i}`, name: 'Bot', chips: 1000, bot: styles[(i + seed) % 3] },
      ctx,
    );
    if (!result.ok) throw Error(result.code);
    s = result.state;
  }
  return s;
}

it('installs each server bot without mutating the shared registry and leaves future modules alone', () => {
  // สีไหนเอ่ย is for people only: its screen offers no bots, so the module's own stand-in has no Rust twin
  for (const g of GAMES.filter((game) => game.id !== 'colorcue')) {
    expect(rustGame(g).bot!.step).not.toBe(g.bot!.step);
    expect(rustGame(g).bot!.due).toBeTypeOf('function');
    compare(g, g.setup(g.rules.defaults), 1);
  }
  const future = { ...xo, id: 'future' };
  expect(rustGame(future)).toBe(future);
});

it('matches the live views of a full Pok Deng table of ten', () => {
  const ten: AnyGameModule = {
    ...pokdeng,
    setup: () => pokdeng.setup({ ...pokdeng.rules.defaults, maxSeats: 10 }),
  };
  const ctx = { now: 0, rng: seededRng(7) };
  let s = seated(ten, 10);
  const apply = (a: unknown) => {
    const r = ten.apply(s, a, ctx);
    if (!r.ok) throw Error(r.code);
    s = r.state;
  };
  for (let seat = 1; seat < 10; seat++) apply({ t: 'bet', id: `p${seat}`, amount: 10 });
  apply({ t: 'start', id: 'p1' });
  const cutter = (s as PokState).cutter!;
  apply({ t: 'cut', id: `p${cutter}`, at: 0 });
  for (const viewer of [null, 'p0', 'p9'])
    expect(rustGame(pokdeng).view(s, viewer)).toEqual(pokdeng.view(s as PokState, viewer));
});

for (const [g, n, rounds, steps] of [
  [xo, 2, 4, 10],
  [chess, 2, 1, 8],
  [makruk, 2, 1, 8],
  [stumps, 5, 2, 100],
  [pokdeng, 5, 12, 14],
  [dummy, 4, 2, 56],
] as const) {
  it(`matches live moves and RNG for ${g.id}`, () => {
    const game: AnyGameModule = g;
    for (let seed = 0; seed < rounds; seed++) {
      const ctx = { now: 0, rng: seededRng(seed + 21) };
      let s = seated(game, n, seed);
      const apply = (a: unknown) => {
        const r = game.apply(s, a, ctx);
        if (!r.ok) throw Error(r.code);
        s = r.state;
      };
      if (game.bot?.beforeStart) {
        const old = traced(seed);
        const current = traced(seed);
        const actions = rustGame(game).bot!.beforeStart!(s, current.ctx);
        expect(actions).toEqual(game.bot.beforeStart(s, old.ctx));
        expect(current.draws).toEqual(old.draws);
        for (const a of actions) apply(a);
      }
      apply({ t: 'start', id: 'p0' });
      for (let i = 0; i < steps; i++) {
        const action = compare(game, s, seed * 37 + i);
        if (!action) break;
        apply(action);
      }
    }
  }, 20000);
}

it('handles castling, en passant, promotions, draw answers and Makruk counts', () => {
  for (const fen of [
    'r3k2r/8/8/8/8/8/8/R3K2R w KQkq -',
    '4k3/8/8/3pP3/8/8/8/4K3 w - d6',
    '4k3/P7/8/8/8/8/7p/4K3 b - -',
    '4k3/8/8/8/8/8/8/3QK3 w - -',
  ]) {
    const pos = chessFromFen(fen);
    const s = { ...seated(chess), pos, phase: 'play', turn: pos.side };
    compare(chess, s, 10);
    compare(chess, { ...s, offer: 0 }, 11);
    compare(chess, { ...s, offer: 1 }, 11);
  }
  for (const fen of [
    '4k3/8/8/3P4/8/8/8/4K3 w',
    '4k2r/8/8/8/8/8/8/3KM3 w',
    '4k2m/8/8/8/8/8/8/3KR3 w',
    '4k3/8/8/8/8/8/8/R2K4 w',
    'k7/8/1K6/8/8/8/8/7R w',
  ]) {
    const pos = makrukFromFen(fen);
    const s = { ...seated(makruk), pos, phase: 'play', turn: pos.side, keys: Array(81).fill('') };
    compare(makruk, s, 21);
    compare(makruk, { ...s, count: { kind: 'board', by: 0 } }, 22);
    compare(makruk, { ...s, count: { kind: 'piece', by: 1 } }, 23);
    compare(makruk, { ...s, offer: 0 }, 24);
    compare(makruk, { ...s, offer: 1, keys: Array(161).fill('') }, 25);
  }
});

it('uses the same Dummy knock plans, layoffs, pickups and discard costs, without exposing another hand', () => {
  const s: DummyState = seated(dummy);
  s.phase = 'play';
  s.turn = 0;
  const actor = s.seats[0]!;
  s.seats[1]!.hand = ['hidden'];
  actor.born = true;
  for (const [step, hand, pile, melds] of [
    ['play', '2H 3H 4H QS', '', ''],
    ['play', '2H 3H 4H QS 5S 8D', '', ''],
    ['play', '2H 3H 4H QS 5S 8D', '', '5H 6H 7H'],
    ['play', '2H 3H 4H QS', '', '5H 6H 7H'],
    ['take', 'AH KH 9D', 'QH', ''],
    ['take', '7S 7C 9D 5C', '7H 8C', ''],
    ['last', 'AS KD 9C', '4H', ''],
    ['play', '2C QS 6S 9H 8D', '5S 4S', '9S 9D 9C'],
  ] as const) {
    actor.hand = hand.split(' ');
    s.step = step;
    s.pile = pile ? pile.split(' ').map((c) => ({ c, by: -1, mi: false, open: true })) : [];
    s.melds = melds ? [{ owner: 1, by: [1, 1, 1], cards: melds.split(' ') }] : [];
    for (const bot of styles) {
      actor.bot = bot;
      compare(dummy, s, 4);
    }
  }
  bytes().set([2, 11, 11, 0, 0]);
  expect(wasm.game_dummy(0, 1, 1, 0, 0)).toBe(0);
});

it('lets Dummy bots meld before birth but lay off only after birth', () => {
  const game = rustGame(dummy);
  const ctx = { now: 1, rng: seededRng(2) };
  for (const style of styles) {
    const s: DummyState = seated(dummy, 4);
    s.phase = 'play';
    s.step = 'play';
    s.turn = 0;
    s.rules = { ...s.rules, meldBeforeBorn: true };
    s.melds = [{ owner: 1, cards: ['5H', '6H', '7H'], by: [1, 1, 1] }];
    const actor = s.seats[0]!;
    actor.bot = style;
    actor.hand = ['4H', '2S', '7D', '9C', 'JS', '5D', '8S', 'AH'];
    const discard = compare(dummy, s, 2);
    expect(discard).toMatchObject({ t: 'discard' });
    expect(game.apply(s, discard, ctx).ok).toBe(true);

    actor.hand = ['4H', 'JS', 'JH', 'JD', '2S', '7D', '9C', 'AH'];
    const meld = compare(dummy, s, 2);
    expect(meld).toEqual({ t: 'meld', id: actor.id, cards: ['JS', 'JH', 'JD'] });
    const result = game.apply(s, meld, ctx);
    if (!result.ok) throw Error(result.code);
    expect(result.state.seats[0].born).toBe(true);
    const layoff = compare(dummy, result.state, 2);
    expect(layoff).toEqual({ t: 'layoff', id: actor.id, meld: 0, cards: ['4H'] });
    expect(game.apply(result.state, layoff, ctx).ok).toBe(true);
  }
});

it('respects public ballots, final votes and caught-spy guesses', () => {
  const s = { ...seated(spy, 4), set: ['park', 'market', 'home'], location: 'home' };
  for (let seed = 0; seed < 36; seed++) {
    const target = seed % 4;
    const hidden = (seed >> 2) % 4;
    compare(spy, { ...s, phase: 'play', spy: hidden, caught: hidden }, seed);
    for (const kind of ['accuse', 'final']) {
      const ballots = Array.from({ length: 8 }, (_, i) => (i < seed % 4 ? 1 : null));
      compare(
        spy,
        { ...s, phase: 'vote', spy: hidden, vote: { kind, target: kind === 'final' ? null : target, ballots } },
        seed,
      );
    }
  }
});

it('matches special Stumps decisions with a store, a tied richest opponent and weighted empty stumps', () => {
  const s = seated(stumps, 6);
  const active = {
    ...s,
    phase: 'choose',
    players: [0, 3, 5],
    baskets: [[5, 0, 0, 0], [], [], [4, 0, 0, 0], [], [4, 0, 0, 0]],
    stumps: [
      [0, 0, 0, 0],
      [1, 2, 0, 0],
    ],
  };
  for (let seed = 0; seed < 32; seed++) compare(stumps, active, seed);
});

it('preserves the reducer, SAN, captures, castling rights and clocks on every legal special move', () => {
  for (const [g, pos] of [
    [chess, chessFromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -')],
    [chess, chessFromFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6')],
    [chess, chessFromFen('4k3/P7/8/8/8/8/7p/4K3 b - -')],
    [makruk, makrukFromFen('4k3/8/2s5/3P4/8/8/8/4K3 w')],
  ] as const) {
    const base: AnyGameModule = g;
    const actual = rustGame(base);
    const state = { ...seated(base), phase: 'play', round: 1, pos, turn: pos.side, deadline: 0 };
    const moves = 'castle' in pos ? chessMoves(pos) : makrukMoves(pos);
    const ctx = { now: 123, rng: seededRng(7) };
    const id = pos.side ? 'p1' : 'p0';
    const options = [
      ...moves.map(({ from, to, promo }) => ({
        t: 'move',
        from,
        to,
        id,
        ...(typeof promo === 'string' ? { promo } : {}),
      })),
      { t: 'move', from: -1, to: 123, id },
      { t: 'timeout' },
    ];
    for (const a of options) expect(actual.apply(state, a, ctx)).toEqual(base.apply(state, a, ctx));
  }
});

it('keeps timeout discards deterministic before and after drawing', () => {
  const ctx = { now: 5000, rng: seededRng(2) };
  const s: DummyState = seated(dummy);
  s.phase = 'play';
  s.deadline = 0;
  s.turn = 0;
  s.stock = ['2C', '6D'];
  s.seats[0]!.bot = null;
  s.seats[0]!.hand = ['KH', 'AS', 'QS', '4D', '4S', '3S'];
  for (const step of ['take', 'play'] as const) {
    s.step = step;
    expect(rustGame(dummy).apply(s, { t: 'timeout' }, ctx)).toEqual(dummy.apply(s, { t: 'timeout' }, ctx));
  }
});
