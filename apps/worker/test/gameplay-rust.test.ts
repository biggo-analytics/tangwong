import {
  type AnyGameModule,
  type Card,
  chess,
  chessFromFen,
  chessMoves,
  code,
  type DummyState,
  dummy,
  evaluate,
  freshDeck,
  makruk,
  makrukFromFen,
  makrukMoves,
  type PokState,
  parseCode,
  parseRules,
  payout,
  pokdeng,
  type StumpsState,
  seededRng,
  stumps,
} from '@tangwong/games';
import { expect, it } from 'vitest';
import { dummyCalculations } from '../src/dummy-rust';
import { rustGame } from '../src/games-rust';
import { pokCalculations } from '../src/pok-rust';
import { bytes, wasm } from '../src/wasm';

const context = (seed = 7) => ({ now: 9999, rng: seededRng(seed) });
function seats(g: AnyGameModule, n: number) {
  let s = g.setup(g.rules.defaults);
  for (let i = 0; i < n; i++) {
    const r = g.apply(s, { t: 'sit', seat: i, id: String(i), name: String(i), chips: 1000, bot: null }, context());
    if (!r.ok) throw Error(r.code);
    s = r.state;
  }
  return s;
}
function parity(g: AnyGameModule, state: unknown, action: unknown, seed = 7) {
  const server = rustGame(g);
  const ts = context(seed);
  const rust = context(seed);
  const before = JSON.stringify(state);
  const result = server.apply(state, action, rust);
  expect(JSON.stringify(state)).toBe(before);
  const expected = g.apply(state, action, ts);
  expect(result).toEqual(expected);
  expect(rust.rng.int(9999)).toBe(ts.rng.int(9999));
  if (result.ok && expected.ok) {
    const project = server.prepareViews?.(result.state);
    for (const viewer of [null, '0', '1', '2', '3']) {
      const reference = g.view(expected.state, viewer);
      expect(server.view(result.state, viewer)).toEqual(reference);
      if (project) expect(project(viewer)).toEqual(reference);
    }
  }
  return result;
}

for (const [g, fen] of [
  [chess, 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 15 19'],
  [chess, 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 15 19'],
  [chess, '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 3'],
  [chess, '4k3/8/8/8/3Pp3/8/8/4K3 b - d3 0 3'],
  [chess, '1r2k3/P7/8/8/8/8/7p/4K3 w - -'],
  [chess, '4k3/P7/8/8/8/8/7p/4K1R1 b - -'],
  [makruk, '4k3/8/1r6/P7/8/8/8/4K3 w'],
  [makruk, '4k3/8/8/8/7p/6R1/8/4K3 b'],
] as const) {
  it(`applies every legal move and preserves reply views for ${g.id} ${fen}`, () => {
    const pos = g === chess ? chessFromFen(fen) : makrukFromFen(fen);
    const state = { ...seats(g, 2), pos, phase: 'play', turn: pos.side, round: 1 };
    const legal = 'castle' in pos ? chessMoves(pos) : makrukMoves(pos);
    expect(legal.length).toBeGreaterThan(0);
    for (const move of legal) {
      const action = {
        t: 'move',
        id: String(pos.side),
        from: move.from,
        to: move.to,
        ...(typeof move.promo === 'string' ? { promo: move.promo } : {}),
      };
      expect(parity(g, state, action).ok).toBe(true);
    }
    expect(parity(g, state, { t: 'move', id: String(pos.side), from: 0, to: 0 }).ok).toBe(false);
  });
}

for (const g of [chess, makruk]) {
  it(`keeps ${g.id} clocks, captures, repetition and legal moves after restore`, () => {
    const rng = seededRng(814);
    const start = parity(g, seats(g, 2), { t: 'start', id: '0' });
    if (!start.ok) throw Error(start.code);
    let s = start.state;
    for (let i = 0; i < 48 && s.phase === 'play'; i++) {
      if (i % 9 === 0) s = g.restore(JSON.parse(JSON.stringify(s)));
      const moves = g === chess ? chessMoves(s.pos) : makrukMoves(s.pos);
      const m = moves[rng.int(moves.length)]!;
      const r = parity(g, s, {
        t: 'move',
        id: String(s.turn),
        from: m.from,
        to: m.to,
        ...(typeof m.promo === 'string' ? { promo: m.promo } : {}),
      });
      if (!r.ok) throw Error(r.code);
      s = r.state;
    }
  }, 20000);
}

function dummyTable(hand: string): DummyState {
  const s: DummyState = seats(dummy, 4);
  s.phase = 'play';
  s.step = 'play';
  s.turn = 0;
  s.turnNo = 12;
  s.starter = 3;
  s.deadline = 9999;
  s.seats[0]!.hand = hand.split(' ');
  s.seats[0]!.born = true;
  s.seats[1]!.hand = ['9C', 'KC'];
  s.seats[2]!.hand = ['10D', 'KD'];
  s.seats[3]!.hand = ['3C', 'AD'];
  s.seats[3]!.pen = 2;
  s.rules = { ...s.rules, headBonus: 31, knockBonus: 73, penalty: 19 };
  return s;
}

it('preserves rejection precedence, hand order, bridge layoffs and each card owner', () => {
  const s = dummyTable('4H 3H JS JD JC AS');
  s.melds = [{ owner: 1, cards: ['5H', '6H', '7H'], by: [1, 2, 1] }];
  for (const cards of [['4H', '4H'], ['4H', '7C'], ['3H'], [''], [], ['3H', '4H']]) {
    const r = parity(dummy, s, { t: 'layoff', id: '0', meld: 0, cards });
    if (r.ok) {
      expect(r.state.melds[0].by).toEqual([0, 0, 1, 2, 1]);
      expect(r.state.seats[0].hand).toEqual(['JS', 'JD', 'JC', 'AS']);
    }
  }
  for (const cards of [
    ['JC', 'JS', 'JD'],
    ['JD', 'JD', 'JC'],
    ['JS', 'JH', 'JC'],
    ['4H', '3H', 'AS'],
    ['JS', 'bad', 'JC'],
  ]) {
    parity(dummy, s, { t: 'meld', id: '0', cards });
  }
  const keep = dummyTable('3H');
  keep.melds = s.melds;
  expect(parity(dummy, keep, { t: 'layoff', id: '0', meld: 0, cards: ['3H'] })).toMatchObject({ code: 'keep_one' });
  expect(bytes().slice(0, 5)).toEqual(new Uint8Array(5));
});

it('clears the full private input after a rejected placement or invalid score payload', () => {
  const s = dummyTable('2H 3H 4H 5H 6H AH');
  const hand = s.seats[0]!.hand;
  expect(dummyCalculations.placement(hand, ['2H', 'bad', '4H'], [], [])).toBeNull();
  expect(bytes().slice(0, 9)).toEqual(new Uint8Array(9));
  // Twelve cards occupy 60 bytes with the seat headers, beyond the 56-byte result.
  hand[0] = 'bad';
  expect(() => dummyCalculations.score(s, null, null)).toThrow('Invalid Dummy score input');
  expect(bytes().slice(0, 60)).toEqual(new Uint8Array(60));
});

it('combines the pickup with cards above it and at least one owned card', () => {
  const s = dummyTable('5C 4H 8D');
  s.step = 'take';
  s.pile = ['5H', '6H', '7H', '8H'].map((c, i) => ({ c, by: i ? 1 : -1, open: true, mi: false }));
  for (const list of [
    ['6H', '7H'],
    ['4H', '6H'],
    ['4H', '3H'],
    ['4H', '4H'],
    ['5C', '8D'],
    ['bad', '4H'],
  ]) {
    const r = parity(dummy, s, { t: 'pick', id: '0', at: 0, with: list });
    expect(r.ok).toBe(list[0] === '4H' && list[1] === '6H');
    if (r.ok) expect(r.state.seats[0]).toMatchObject({ gotHead: true, hand: ['5C', '8D', '7H', '8H'] });
  }
});

it('settles an atomic dark single-suit knock with special last card, bonuses and unborn penalties', () => {
  const s = dummyTable('4H 3H JH QH KH 2C');
  s.seats[0]!.born = false;
  s.seats[0]!.gotHead = true;
  s.melds = [{ owner: 1, cards: ['5H', '6H', '7H'], by: [1, 2, 1] }];
  const a = {
    t: 'knock',
    id: '0',
    melds: [['KH', 'JH', 'QH']],
    layoffs: [{ meld: 0, cards: ['3H', '4H'] }],
    last: '2C',
  };
  expect(parity(dummy, s, { ...a, last: '3H' }).ok).toBe(false);
  const r = parity(dummy, s, a);
  if (!r.ok) throw Error(r.code);
  expect(r.state.result.mult).toBe(4);
  expect(r.state.result.rows[0].score).toBe((40 + 31 + 73 + 50) * 4);
  expect(r.state.result.rows[3].score).toBe(-38 - 40);
  expect(bytes().slice(0, 56)).toEqual(new Uint8Array(56));
});

it('handles final discards, stock depletion and timeouts with non-contiguous seats', () => {
  const s = dummyTable('QS');
  s.seats[2] = null;
  s.melds = [{ owner: 3, cards: ['4S', '4H', '4D'], by: [0, 1, 3] }];
  const r = parity(dummy, s, { t: 'discard', id: '0', card: 'QS' });
  expect(r.ok).toBe(true);
  s.step = 'last';
  expect(parity(dummy, s, { t: 'end', id: '0' }).ok).toBe(true);
  expect(parity(dummy, s, { t: 'timeout' }).ok).toBe(true);
  expect(wasm.game_dummy_place(53, 0, 0, 0)).toBe(0);
  expect(wasm.game_dummy_score(1, 4, 0, 0, 0, 0)).toBe(0);
});

it('matches every two- and three-card Pok hand under each ace rule, including custom multipliers', () => {
  const deck = freshDeck();
  let checked = 0;
  for (const aceStraight of ['low', 'high', 'both'] as const) {
    const rules = parseRules({
      aceStraight,
      dengTwo: 1,
      dengThree: 5,
      tong: 10,
      straight: 7,
      straightFlush: 9,
      sian: 8,
    });
    const dealer = evaluate([parseCode('3D'), parseCode('2C')], rules);
    const check = (cards: Card[]) => {
      const ts = evaluate(cards, rules);
      const rs = pokCalculations.evaluate(cards, rules);
      if (
        rs.cat !== ts.cat ||
        rs.pts !== ts.pts ||
        rs.mult !== ts.mult ||
        rs.pok !== ts.pok ||
        rs.label !== ts.label ||
        pokCalculations.payout(rs, dealer, 98765) !== payout(ts, dealer, 98765)
      )
        throw Error(`Divergent ${aceStraight} hand: ${cards.map(code)}`);
      checked++;
    };
    for (let a = 0; a < deck.length; a++)
      for (let b = 0; b < a; b++) {
        check([deck[a]!, deck[b]!]);
        for (let c = 0; c < b; c++) check([deck[b]!, deck[c]!, deck[a]!]);
      }
  }
  expect(checked).toBe((1326 + 22100) * 3);
  expect(() => pokCalculations.evaluate([], pokdeng.rules.defaults)).toThrow(RangeError);
}, 20000);

it('respects hidden and peek hands, catch groups and order-dependent dealer chip caps', () => {
  const s: PokState = seats(pokdeng, 4);
  s.phase = 'dealer';
  s.turn = 0;
  s.round = 1;
  for (const [i, hand] of ['2S 3D', '4C 3C', '2D AS', '5H 6H 7H'].entries()) {
    Object.assign(s.seats[i]!, { hand: hand.split(' ').map(parseCode), inRound: true, peek: i === 2, bet: 10 });
  }
  s.seats[0]!.chips = 15;
  const game = rustGame(pokdeng);
  const project = game.prepareViews!(s);
  expect(bytes().slice(0, 4 * s.seats.length)).toEqual(new Uint8Array(4 * s.seats.length));
  for (const id of [null, '0', '1', '2', '3']) expect(project(id)).toEqual(pokdeng.view(s, id));
  expect(game.view(s, '1').seats[2].label).toBeNull();
  expect(game.view(s, null).seats[2].label).not.toBeNull();
  const caught = parity(pokdeng, s, { t: 'catch', id: '0', group: 2 });
  if (!caught.ok) throw Error(caught.code);
  expect(caught.state.results.map((row: { delta: number }) => row.delta)).toEqual([15, -10]);
  const done = parity(pokdeng, caught.state, { t: 'stand', id: '0' });
  if (!done.ok) throw Error(done.code);
  expect(done.state.results.map((row: { delta: number }) => row.delta)).toEqual([15, -10, 10, -15]);
});

it('runs seeded Pok rounds through deal, draws, timeouts, rotation and restored rules', () => {
  for (let i = 0; i < 16; i++) {
    let s: PokState = seats(pokdeng, 5);
    s = pokdeng.restore({ ...s, rules: parseRules({ cut: i % 2 === 0, allowQKA: false, rotateDealerEvery: 1 }) });
    let action: unknown = { t: 'start', id: '0' };
    for (let step = 0; step < 10; step++) {
      const r = parity(pokdeng, s, action, 100 * i + step);
      if (!r.ok) throw Error(r.code);
      s = r.state;
      if (s.phase === 'settled') break;
      if (s.phase === 'cut') action = { t: 'cut', id: String(s.cutter), at: i };
      else if ((step + i) % 3 === 0) {
        s = { ...s, deadline: 9999 };
        action = { t: 'timeout' };
      } else action = { t: step % 2 ? 'draw' : 'stand', id: String(s.turn) };
    }
    expect(s.phase).toBe('settled');
  }
}, 20000);

it('applies a complete knock in order, including repeated extensions and a new group', () => {
  const s = dummyTable('4H 3H 2H JH QH KH AH 2C');
  s.melds = [{ owner: 1, cards: ['5H', '6H', '7H'], by: [1, 2, 1] }];
  const a = {
    t: 'knock' as const,
    id: '0',
    melds: [['KH', 'JH', 'QH']],
    layoffs: [
      { meld: 0, cards: ['4H'] },
      { meld: 0, cards: ['3H', '2H'] },
      { meld: 1, cards: ['AH'] },
    ],
    last: '2C',
  };
  const prepare = (action: typeof a) => dummyCalculations.batch!(s.seats[0]!.hand, s.melds, action);
  bytes().fill(0, 0, 64);
  bytes().fill(0, 1024, 1088);
  const batch = prepare(a);
  expect(batch?.length).toBe(4);
  expect(batch?.at(-1)).toEqual({ rest: ['2C'], sorted: ['JH', 'QH', 'KH', 'AH'] });
  expect(bytes().slice(1024, 1088)).toEqual(new Uint8Array(64));
  expect(parity(dummy, s, a).ok).toBe(true);
  for (const invalid of [
    { ...a, last: '2H' },
    { ...a, layoffs: [...a.layoffs, { meld: 0, cards: ['2H'] }] },
    { ...a, layoffs: [{ meld: 8, cards: ['4H'] }] },
    { ...a, layoffs: [{ meld: 0, cards: ['4H', 'invalid'] }] },
    { ...a, melds: [['4H', '4H', '4H']] },
  ]) {
    expect(prepare(invalid)).toBeNull();
    expect(bytes().slice(0, 64)).toEqual(new Uint8Array(64));
    expect(bytes().slice(1024, 1088)).toEqual(new Uint8Array(64));
    expect(parity(dummy, s, invalid).ok).toBe(false);
  }
});

it('batches placements against the state after picking a pile card', () => {
  const s = dummyTable('4H 3H JH QH KH 2C');
  s.step = 'take';
  s.pile = [
    { c: '5H', by: -1, open: true, mi: false },
    { c: '6H', by: 1, open: true, mi: false },
  ];
  expect(
    parity(dummy, s, {
      t: 'knock',
      id: '0',
      pick: { at: 0, with: ['3H', '4H'] },
      melds: [['KH', 'JH', 'QH']],
      layoffs: [{ meld: 0, cards: ['6H'] }],
      last: '2C',
    }).ok,
  ).toBe(true);
});

it('projects multiple Pok tables independently and never caches private labels or choices across commits', () => {
  const server = rustGame(pokdeng);
  const s: PokState = seats(pokdeng, 4);
  s.phase = 'dealer';
  s.turn = 0;
  for (const [i, hand] of ['4H 2S', '5H 4S', '7D 5C', '8H 9H 10H'].entries()) {
    Object.assign(s.seats[i]!, { hand: hand.split(' ').map(parseCode), inRound: true, peek: i === 2 });
  }
  const other = structuredClone(s);
  other.seats[2]!.peek = false;
  other.seats[2]!.hand = ['7D', '2D'].map(parseCode);
  const a = server.prepareViews!(s);
  const b = server.prepareViews!(other);
  for (const viewer of ['2', '1', '0', null, 'spectator']) {
    expect(a(viewer)).toEqual(pokdeng.view(s, viewer));
    expect(b(viewer)).toEqual(pokdeng.view(other, viewer));
  }
  expect(bytes().slice(0, 24)).toEqual(new Uint8Array(24));
});

it('resolves sparse Stumps seats, simultaneous theft, clashes, storage and automatic rest', () => {
  const base: StumpsState = seats(stumps, 6);
  base.seats[1] = base.seats[3] = null;
  const start = parity(stumps, base, { t: 'start', id: '0' });
  if (!start.ok) throw Error(start.code);
  const s: StumpsState = start.state;
  s.baskets[0] = [0, 0, 0, 1];
  s.baskets[2] = [1, 1, 1, 0];
  s.baskets[4] = [1, 0, 0, 0];
  const store = { k: 'store' } as const;
  const steal = (n: number) => ({ k: 'steal' as const, n });
  const pick = (n: number) => ({ k: 'stump' as const, n });
  for (const [first, second, third] of [
    [steal(2), steal(0), pick(0)],
    [store, steal(0), steal(0)],
    [pick(1), pick(1), steal(5)],
    [store, steal(0), pick(1)],
    [store, store, store],
  ] as const) {
    for (const lastTurn of [false, true]) {
      const state = { ...s, lastTurn, choices: [first, null, second, null, third, null] };
      const r = parity(stumps, state, { t: 'pick', id: '5', k: 'store' });
      expect(r.ok).toBe(true);
      expect(bytes().slice(0, 127)).toEqual(new Uint8Array(127));
    }
  }
});

it('matches full Stumps games across random timeouts, refills, restores and final scoring', () => {
  for (const n of [3, 4, 5, 6]) {
    const start = parity(stumps, seats(stumps, n), { t: 'start', id: '0' }, n);
    if (!start.ok) throw Error(start.code);
    let state: StumpsState = start.state;
    for (let turn = 0; turn < 60 && state.phase === 'choose'; turn++) {
      const restored = stumps.restore(JSON.parse(JSON.stringify({ ...state, deadline: 9999 })));
      const result = parity(stumps, restored, { t: 'timeout' }, 100 * n + turn);
      if (!result.ok) throw Error(result.code);
      state = result.state;
    }
    expect(state.phase).toBe('over');
    expect(state.winners.length).toBeGreaterThan(0);
  }
}, 20000);
