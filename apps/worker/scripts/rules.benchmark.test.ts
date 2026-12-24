import { type AnyGameModule, chess, type DummyState, dummy, makruk, seededRng } from '@tangwong/games';
import { it } from 'vitest';
import { rustGame } from '../src/games-rust';
import { compare, type Probe } from './compare';

const context = { now: 100, rng: seededRng(42) };

const boards: AnyGameModule[] = [chess, makruk];
for (const reference of boards) {
  it(`measures a ${reference.id} move and three views, from a fresh position every iteration`, () => {
    const initial = reference.setup(reference.rules.defaults);
    const state = {
      ...initial,
      phase: 'play',
      round: 1,
      turn: 0,
      seats: ['a', 'b'].map((id) => ({ id, name: id, bot: null, wins: 0 })),
    };
    function probe(game: AnyGameModule): Probe {
      return (i) => {
        // Do not reuse the input across turns. Reuse the output as TableDO does
        // when notifying both seats and a spectator after a single commit.
        const s = { ...state, pos: { ...state.pos, board: state.pos.board.slice() } };
        const from = (game.id === 'chess' ? 48 : 40) + (i % 8);
        const r = game.apply(s, { t: 'move', id: 'a', from, to: from - 8 }, context);
        if (!r.ok) throw Error(r.code);
        const a = game.view(r.state, 'a');
        const b = game.view(r.state, 'b');
        const watcher = game.view(r.state, null);
        return a.check + b.legal.length + watcher.moves[0].length;
      };
    }
    compare(`${reference.id} apply + views`, 600, probe(reference), probe(rustGame(reference)));
  });
}

it('measures a full Dummy discard with pile and table checks through each reducer', () => {
  const state: DummyState = {
    ...dummy.setup(dummy.rules.defaults),
    phase: 'play',
    step: 'play',
    turn: 0,
    stock: ['8D'],
    pile: '5D KS 3C 4S 9C 2C 4D QH'.split(' ').map((c) => ({ c, by: 1, open: true, mi: false })),
    melds: [
      { owner: 1, cards: ['5H', '6H', '7H'], by: [1, 1, 1] },
      { owner: 0, cards: ['AS', 'AH', 'AD'], by: [0, 0, 1] },
    ],
    seats: ['a', 'b'].map((id, i) => ({
      id,
      name: id,
      bot: null,
      born: true,
      bornTurn: 1,
      gotHead: false,
      pen: 0,
      total: 0,
      hand: i === 0 ? ['4H', '9S', 'AC', 'JC', '2H', '8C'] : ['2D', '9H'],
    })),
  };
  function probe(game: AnyGameModule, state: DummyState): Probe {
    const hand = state.seats[0]!.hand;
    return (i) => {
      const r = game.apply(state, { t: 'discard', id: 'a', card: hand[i % hand.length]! }, context);
      if (!r.ok) throw Error(r.code);
      return r.state.seats[0].pen + Number(r.state.pile.at(-1).mi);
    };
  }
  const late: DummyState = {
    ...state,
    stock: '5S 6S 7S 8S 10H 8D JD 4C QC'.split(' '),
    pile: [
      ...state.pile,
      ...'6D 5C 7D 9D 10D QD 10C JH 6C 7C 2S 8H'.split(' ').map((c) => ({ c, by: 0, open: false, mi: false })),
    ],
    melds: [
      ...state.melds,
      { owner: 0, cards: ['10S', 'JS', 'QS'], by: [0, 0, 0] },
      { owner: 1, cards: ['3S', '3H', '3D'], by: [1, 1, 1] },
      { owner: 0, cards: ['KH', 'KD', 'KC'], by: [0, 0, 1] },
    ],
  };
  const server = rustGame(dummy);
  compare('Dummy discard', 4000, probe(dummy, state), probe(server, state));
  compare('Dummy discard (20 pile, 5 melds)', 4000, probe(dummy, late), probe(server, late));
});
