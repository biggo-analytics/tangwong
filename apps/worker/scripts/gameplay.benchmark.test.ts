import {
  type AnyGameModule,
  chess,
  chessFromFen,
  type DummyState,
  dummy,
  hos,
  makruk,
  makrukFromFen,
  type PokState,
  parseCode,
  pokdeng,
  seededRng,
  stumps,
} from '@tangwong/games';
import { it } from 'vitest';
import { rustGame, type ServerGame } from '../src/games-rust';
import { compare, type Probe } from './compare';

const ctx = { now: 100, rng: seededRng(8) };
function seated(g: AnyGameModule, n: number) {
  let s = g.setup(g.rules.defaults);
  for (let i = 0; i < n; i++) {
    const r = g.apply(s, { t: 'sit', seat: i, id: String(i), name: String(i), chips: 1000, bot: null }, ctx);
    if (!r.ok) throw Error(r.code);
    s = r.state;
  }
  return s;
}

for (const g of [chess, makruk]) {
  it(`measures a full ${g.id} special move, reply analysis and three views`, () => {
    const state = { ...seated(g, 2), phase: 'play', round: 1, turn: 0 };
    const chessBoard = g === chess;
    const pos = chessBoard
      ? chessFromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 21 30')
      : makrukFromFen('4k3/8/1r6/P7/8/8/8/4K3 w');
    function probe(game: AnyGameModule): Probe {
      return (i) => {
        const fresh = { ...state, pos: { ...pos, board: pos.board.slice() } };
        const from = chessBoard ? 60 : 24;
        const to = chessBoard ? (i % 2 ? 62 : 58) : i % 2 ? 16 : 17;
        const r = game.apply(fresh, { t: 'move', id: '0', from, to }, ctx);
        if (!r.ok) throw Error(r.code);
        return (
          game.view(r.state, '0').moves[0].length +
          game.view(r.state, '1').legal.length +
          game.view(r.state, null).check
        );
      };
    }
    compare(`${g.id} special move + replies + 3 views`, 500, probe(g), probe(rustGame(g)));
  });
}

it('measures actual Dummy meld, bridge layoff and four-player scoring', () => {
  const base: DummyState = seated(dummy, 4);
  const hands = ['4H 3H JH QH KH 2C', '9C KC', '10D KD', '3C AD'];
  const s: DummyState = {
    ...base,
    phase: 'play',
    step: 'play',
    turn: 0,
    starter: 3,
    turnNo: 12,
    seats: base.seats.map((x, i) => x && { ...x, hand: hands[i]!.split(' '), born: i !== 3, pen: i % 2 }),
    melds: [{ owner: 1, cards: ['5H', '6H', '7H'], by: [1, 2, 1] }],
  };
  const meld = { t: 'meld', id: '0', cards: ['KH', 'JH', 'QH'] };
  const layoff = { t: 'layoff', id: '0', meld: 0, cards: ['3H', '4H'] };
  const knock = { t: 'knock', id: '0', melds: [meld.cards], layoffs: [{ meld: 0, cards: layoff.cards }], last: '2C' };
  const server = rustGame(dummy);
  for (const action of [meld, layoff, knock]) {
    function probe(game: AnyGameModule): Probe {
      return () => {
        const r = game.apply(s, action, ctx);
        if (!r.ok) throw Error(r.code);
        return r.state.result?.rows[0].score ?? r.state.seats[0].hand.length + r.state.melds[0].cards.length;
      };
    }
    compare(`Dummy ${action.t}`, 3000, probe(dummy), probe(server));
  }
});

it('measures Pok catchability, settlement and visible labels for the full table', () => {
  const s: PokState = seated(pokdeng, 6);
  s.phase = 'dealer';
  s.turn = 0;
  s.round = 1;
  for (const [i, hand] of ['2S 3D', '4C 3C', '2D AS', '5H 6H 7H', 'JS QD KC', '7D 7C 7S'].entries()) {
    Object.assign(s.seats[i]!, { hand: hand.split(' ').map(parseCode), inRound: true, peek: i === 2, bet: 10 });
  }
  const server = rustGame(pokdeng);
  function probe(g: ServerGame, settle: boolean): Probe {
    return () => {
      let viewState = s;
      if (settle) {
        const r = g.apply(s, { t: 'stand', id: '0' }, ctx);
        if (!r.ok) throw Error(r.code);
        viewState = r.state;
      }
      let sum = viewState.seats[0]!.chips;
      const project = g.prepareViews?.(viewState);
      for (const viewer of [null, '0', '1', '2', '3', '4', '5']) {
        const view = project ? (project(viewer) as ReturnType<typeof pokdeng.view>) : g.view(viewState, viewer);
        sum += view.catchable[3] + (view.seats[2].label?.length ?? 0);
      }
      return sum;
    };
  }
  compare('Pok before settlement + 7 private views', 1000, probe(pokdeng, false), probe(server, false));
  compare('Pok settlement + 7 reveal views', 1000, probe(pokdeng, true), probe(server, true));
});

it('measures checkers validation, board transition and reply projection', () => {
  const start = hos.apply(seated(hos, 2), { t: 'start', id: '0' }, ctx);
  if (!start.ok) throw Error(start.code);
  const state = start.state;
  const paths = hos.view(state, '0').legal;
  function probe(g: AnyGameModule): Probe {
    return (i) => {
      const r = g.apply(state, { t: 'move', id: '0', path: paths[i % paths.length]! }, ctx);
      if (!r.ok) throw Error(r.code);
      return g.view(r.state, '1').legal.length + r.state.last[1];
    };
  }
  compare('Checkers move + reply view', 1500, probe(hos), probe(rustGame(hos)));
});

it('measures a simultaneous six-seat Stumps reveal and final scores', () => {
  const start = stumps.apply(seated(stumps, 6), { t: 'start', id: '0' }, ctx);
  if (!start.ok) throw Error(start.code);
  const state = start.state;
  state.lastTurn = true;
  state.baskets[0] = [1, 1, 1, 1];
  state.choices = [
    { k: 'stump', n: 0 },
    { k: 'steal', n: 0 },
    { k: 'store' },
    { k: 'steal', n: 2 },
    { k: 'stump', n: 1 },
    null,
  ];
  function probe(g: AnyGameModule): Probe {
    return (i) => {
      const r = g.apply(state, { t: 'pick', id: '5', k: 'stump', n: i % 5 }, ctx);
      if (!r.ok) throw Error(r.code);
      return r.state.winners[0] + r.state.scores[0].points;
    };
  }
  compare('Stumps six choices and scores', 3000, probe(stumps), probe(rustGame(stumps)));
});
