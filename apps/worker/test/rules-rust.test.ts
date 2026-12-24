import {
  type AnyGameModule,
  chess,
  chessFromFen,
  type DummyState,
  dummy,
  makruk,
  makrukFromFen,
  seededRng,
} from '@tangwong/games';
import { expect, it } from 'vitest';
import { rustGame } from '../src/games-rust';

const context = () => ({ now: 5000, rng: seededRng(71) });
const square = (s: string) => (8 - Number(s[1])) * 8 + 'abcdefgh'.indexOf(s[0]!);
function board(g: AnyGameModule, fen: string) {
  const pos = g.id === 'chess' ? chessFromFen(fen) : makrukFromFen(fen);
  return {
    ...g.setup(g.rules.defaults),
    pos,
    round: 1,
    phase: 'play',
    turn: pos.side,
    deadline: 5000,
    seats: ['a', 'b'].map((id) => ({ id, name: id, bot: null, wins: 0 })),
  };
}

function parity(g: AnyGameModule, state: unknown, action: unknown) {
  const server = rustGame(g);
  const views = (s: unknown) => {
    // On restore, a spectator may connect before the player needs the legal moves.
    for (const id of [null, 'a', 'b', null]) expect(server.view(s, id)).toEqual(g.view(s, id));
  };
  views(state);
  const result = server.apply(state, action, context());
  expect(result).toEqual(g.apply(state, action, context()));
  if (result.ok) {
    views(result.state);
    views(g.restore(JSON.parse(JSON.stringify(result.state))));
  }
  return result;
}

for (const [game, fen, from, to, reason] of [
  [chess, '7k/8/6K1/8/8/8/8/R7 w - - 99 60', 'a1', 'a8', 'mate'],
  [chess, '7k/8/5K2/8/8/8/8/6Q1 w - -', 'g1', 'g6', 'stalemate'],
  [chess, '4k3/8/8/8/8/8/n7/1B2K3 w - -', 'b1', 'a2', 'material'],
  [chess, '2b1k3/8/8/8/8/8/8/2B1K3 w - -', 'c1', 'b2', null],
  [chess, '3bk3/8/8/8/8/8/8/2B1K3 w - -', 'c1', 'b2', 'material'],
  [makruk, 'k7/8/1K6/8/8/8/8/7R w', 'h1', 'h8', 'mate'],
  [makruk, 'k2M4/8/1K6/8/8/8/8/8 w', 'd8', 'c7', 'stalemate'],
  [makruk, '4k3/8/8/8/8/8/3r4/4K3 w', 'e1', 'd2', 'material'],
] as const) {
  it(`matches ${game.id} end rules, notation and checked squares for ${fen}`, () => {
    const s = board(game, fen);
    const r = parity(game, s, { t: 'move', id: 'a', from: square(from), to: square(to) });
    expect(r).toMatchObject({ ok: true, state: { reason } });
  });
}

it('preserves board count eligibility for either side, and mate while counting is a draw', () => {
  for (const fen of [
    'r3k3/8/8/8/8/8/8/R3K3 w',
    'r3k3/8/8/8/8/8/8/R3K2N w',
    'r3k3/8/8/8/8/P7/8/R3K2N b',
    'r3k3/8/8/8/8/F7/8/R3K2N b',
  ]) {
    const s = board(makruk, fen);
    parity(makruk, s, { t: 'count', id: s.turn ? 'b' : 'a' });
  }
  const s = board(makruk, 'r3S1NN/8/8/8/8/6m1/5k2/7K b');
  const count = parity(makruk, s, { t: 'count', id: 'b' });
  if (!count.ok) throw Error(count.code);
  expect(parity(makruk, count.state, { t: 'move', id: 'b', from: 0, to: 56 })).toMatchObject({
    ok: true,
    state: { reason: 'countmate' },
  });
});

it('starts pieces’ honour with the right side and limit, then keeps that limit after a capture', () => {
  for (const [back, limit] of [
    ['R3K2R', 8],
    ['R3K3', 16],
    ['S3K2S', 22],
    ['S3K1NN', 44],
    ['N3K2N', 32],
    ['M3K3', 64],
  ] as const) {
    const s = board(makruk, `4k3/8/8/8/8/8/8/${back} w`);
    const action = { t: 'move', id: 'a', from: square('e1'), to: square('e2') };
    expect(parity(makruk, s, action)).toMatchObject({ ok: true, state: { count: { kind: 'piece', by: 1, limit } } });
  }
  const s = board(makruk, '4k3/3R4/8/8/8/8/8/K6R b');
  s.count = { kind: 'piece', by: 1, n: 5, limit: 8 };
  expect(parity(makruk, s, { t: 'move', id: 'b', from: 4, to: 11 })).toMatchObject({
    ok: true,
    state: { count: { by: 1, n: 6, limit: 8 } },
  });
  const white = board(makruk, 'r3k3/8/8/8/8/8/8/4K3 b');
  expect(parity(makruk, white, { t: 'move', id: 'b', from: 4, to: 12 })).toMatchObject({
    ok: true,
    state: { count: { by: 0, limit: 16 } },
  });
});

it('keeps deadlines and ordered timeout moves through the Worker adapter', () => {
  for (const g of [chess, makruk]) {
    const s = board(g, g === chess ? '4k3/P7/8/8/8/8/8/4K3 w - -' : '4k3/8/8/P7/8/8/8/R3K3 w');
    expect(parity(g, s, { t: 'timeout' }).ok).toBe(true);
    expect(parity(g, { ...s, deadline: 5001 }, { t: 'timeout' }).ok).toBe(false);
  }
});

function dummyTurn(card: string, pile: string, meld: string) {
  const s: DummyState = {
    ...dummy.setup(dummy.rules.defaults),
    phase: 'play',
    step: 'play',
    turn: 0,
    deadline: 5000,
    stock: ['8D'],
    pile: pile.split(' ').map((c) => ({ c, by: 1, open: true, mi: false })),
    melds: [{ owner: 1, cards: meld.split(' '), by: [1, 1, 1] }],
    seats: ['a', 'b'].map((id, i) => ({
      id,
      name: id,
      bot: null,
      born: true,
      bornTurn: 1,
      gotHead: false,
      pen: 0,
      total: 0,
      hand: i === 0 ? [card, '9S'] : ['7D'],
    })),
  };
  return s;
}

it('matches discard penalties for sets, high aces, non-wrapping runs, and immediate layoffs', () => {
  for (const [card, pile, meld, full, mi] of [
    ['4H', '4S 4D', '5H 6H 7H', true, true],
    ['4H', '3H 5H', '6H 7H 8H', true, false],
    ['AH', 'QH KH', 'AS AD AC', true, true],
    ['AH', '2H 3H', '5S 6S 7S', false, false],
    ['2H', '3H 4H', '2S 2D 2C', true, true],
    ['KH', 'KC 9H', '10H JH QH', false, true],
  ] as const) {
    const s = dummyTurn(card, pile, meld);
    const r = parity(dummy, s, { t: 'discard', id: 'a', card });
    if (!r.ok) throw Error(r.code);
    expect(r.state.seats[0].pen).toBe(Number(full));
    expect(r.state.pile.at(-1).mi).toBe(mi);
    expect(parity(dummy, s, { t: 'timeout' }).ok).toBe(true);
  }
});
