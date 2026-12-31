import {
  type AnyGameModule,
  applyChess,
  applyDummy,
  applyMakruk,
  applyPok,
  applyStumps,
  type BotStyle,
  type ChessAction,
  type ChessMove,
  type ChessPosition,
  type ChessPromo,
  type ChessState,
  catchable,
  type DummyAction,
  type DummyState,
  type GameCtx,
  type MakrukAction,
  type MakrukMove,
  type MakrukPosition,
  type MakrukState,
  type PokAction,
  type PokState,
  type SpyAction,
  type SpyState,
  type StumpsAction,
  type StumpsState,
  stumpsChoosers,
  viewChess,
  viewMakruk,
  viewPok,
  type XoAction,
  type XoState,
} from '@tangwong/games';
import { dummyCalculations, dummyCode, dummyDiscardFlags, writeDummy } from './dummy-rust';
import { hosWasm } from './hos';
import { pokCalculations, pokViews } from './pok-rust';
import { resolveStumps } from './stumps-rust';
import { bytes, scratchView, wasm } from './wasm';

const style = { easy: 0, bold: 1, hard: 2 } satisfies Record<BotStyle, number>;

function due(s: XoState | DummyState) {
  return s.phase === 'play' && s.turn !== null && !!s.seats[s.turn]?.bot;
}

function xoStep(s: XoState, { rng }: GameCtx): XoAction | null {
  if (!due(s)) return null;
  const seat = s.seats[s.turn!]!;
  const roll = rng.int(s.board.filter((x) => x === 0).length);
  bytes().set(s.board);
  return { t: 'mark', id: seat.id, cell: wasm.game_xo(style[seat.bot!], s.turn! + 1, roll) };
}

function isChess(pos: ChessPosition | MakrukPosition): pos is ChessPosition {
  return 'castle' in pos;
}

function writePosition(pos: ChessPosition | MakrukPosition) {
  const buf = bytes();
  for (let i = 0; i < 64; i++) buf[i] = pos.board[i]!.charCodeAt(0) || 0;
  return isChess(pos) ? [...'KQkq'].reduce((mask, k, i) => (pos.castle.includes(k) ? mask | (1 << i) : mask), 0) : 0;
}

// Reducers replace the whole position on every move. Reuse the analysis from
// apply() in every viewer's projection, without persisting it or retaining old
// boards. Only position facts and legal moves are shared, never player views.
function boardAnalysis<P extends ChessPosition | MakrukPosition, M extends ChessMove | MakrukMove>(
  decode: (pos: P, count: number, result: Uint8Array) => M[],
) {
  function read(pos: P, legal: boolean) {
    const thai = !isChess(pos);
    const count = wasm.game_board_moves(
      Number(thai),
      pos.side,
      writePosition(pos),
      'ep' in pos ? pos.ep : -1,
      Number(legal),
    );
    return save(pos, count, legal);
  }
  function save(pos: P, count: number, legal: boolean) {
    const result = bytes();
    const p = 4 * count;
    const lone = result[p + 3]!;
    const facts = {
      check: result[p]! - 1,
      insufficient: !!result[p + 1],
      countable: result[p + 2]!,
      lone: lone === 1 ? (0 as const) : lone === 2 ? (1 as const) : null,
      pieces: result[p + 4]!,
      limit: result[p + 5]!,
    };
    const entry = { facts, moves: legal ? decode(pos, count, result) : null };
    cache.set(pos, entry);
    return entry;
  }
  const cache = new WeakMap<P, ReturnType<typeof save>>();
  function make(pos: P, move: M): P {
    const chess = isChess(pos) ? pos : null;
    const promo = typeof move.promo === 'string' ? move.promo.charCodeAt(0) : move.promo ? 70 : 0; // F in Makruk
    const count = wasm.game_board_after(
      Number(!chess),
      pos.side,
      writePosition(pos),
      chess?.ep ?? -1,
      move.from | (move.to << 8) | (promo << 16),
      chess?.half ?? 0,
      chess?.full ?? 0,
    );
    if (count < 0) throw Error('Invalid legal move');
    // The tail follows all legal replies and six position facts. Copy out
    // changes before another call can use the shared scratch buffer.
    const result = bytes();
    const offset = count * 4 + 6;
    const next = { ...pos };
    next.board = pos.board.slice();
    next.side = result[offset + 16] ? 1 : 0;
    if (isChess(next)) {
      const data = scratchView();
      next.half = data.getFloat64(offset, true);
      next.full = data.getFloat64(offset + 8, true);
      const rights = result[offset + 17]!;
      next.castle = [...next.castle].filter((k) => rights & (1 << 'KQkq'.indexOf(k))).join('');
      next.ep = result[offset + 18]! - 1;
    }
    for (let i = 0; i < result[offset + 19]!; i++) {
      const at = offset + 20 + 2 * i;
      const piece = result[at + 1]!;
      next.board[result[at]!] = (piece ? String.fromCharCode(piece) : '') as P['board'][number];
    }
    save(next, count, true);
    return next;
  }
  return {
    make,
    moves: (pos: P) => cache.get(pos)?.moves ?? read(pos, true).moves!,
    inspect: (pos: P) => (cache.get(pos) ?? read(pos, false)).facts,
  };
}

const kinds = ['move', 'double', 'ep', 'castleK', 'castleQ', 'promo'] as const;
const chessRules = boardAnalysis<ChessPosition, ChessMove>((pos, count, result) => {
  return Array.from({ length: count }, (_, i): ChessMove => {
    const from = result[4 * i]!,
      to = result[4 * i + 1]!,
      promo = result[4 * i + 2]!;
    const kind = kinds[result[4 * i + 3]!]!;
    const cap = kind === 'ep' ? (pos.side === 0 ? 'p' : 'P') : pos.board[to]!;
    return {
      from,
      to,
      piece: pos.board[from]!,
      cap,
      kind,
      ...(promo ? { promo: String.fromCharCode(promo) as ChessPromo } : {}),
    };
  });
});

const makrukRules = boardAnalysis<MakrukPosition, MakrukMove>((pos, count, result) => {
  return Array.from({ length: count }, (_, i) => {
    const from = result[4 * i]!,
      to = result[4 * i + 1]!;
    return { from, to, piece: pos.board[from]!, cap: pos.board[to]!, promo: !!result[4 * i + 2] };
  });
});

// A draw offer addressed to a bot takes priority, even during another player's turn.
function boardTurn(s: ChessState | MakrukState) {
  if (s.phase !== 'play' || s.turn === null) return null;
  const asked = s.offer === null ? null : 1 - s.offer;
  if (asked !== null && s.seats[asked]?.bot)
    return { id: s.seats[asked]!.id, answer: true, side: Number(asked !== s.white) };
  const seat = s.seats[s.turn];
  return seat?.bot ? { id: seat.id, answer: false, side: s.pos.side } : null;
}

function boardStep(s: ChessState | MakrukState, { rng }: GameCtx): ChessAction | MakrukAction | null {
  const turn = boardTurn(s);
  if (!turn) return null;
  const { id, answer, side } = turn;
  const thai = 'count' in s;
  let flags = Number(answer);
  if (thai) {
    if (s.count?.kind === 'board' && s.count.by === side) flags |= 2;
    if (s.count?.kind === 'piece') flags |= 4;
    if (s.offer === null && s.offered !== s.moves.length) flags |= 8;
  }
  const pos = s.pos;
  const castle = writePosition(pos);
  const count = wasm.game_board_search(Number(thai), side, castle, 'ep' in pos ? pos.ep : -1, s.keys.length - 1, flags);
  if (!count) return null;
  const immediate = ['acceptDraw', 'declineDraw', 'count', 'stopCount', 'offerDraw'] as const;
  if (count < 0 && count !== -6) return { t: immediate[-count - 1]!, id };
  // Each eight-byte row contains from, to, promotion, noise and the signed search score.
  // Copy before invoking the injected RNG. The actual move still goes through apply().
  let row = 0;
  if (count > 0) {
    const rows = bytes().slice(0, count * 8);
    for (let i = 0; i < count; i++) rows[i * 8 + 3] = rng.int(thai ? 30 : 40);
    bytes().set(rows);
    row = 8 * wasm.game_board_pick(count);
  }
  const output = bytes();
  const promotion = output[row + 2]!;
  return {
    t: 'move',
    id,
    from: output[row]!,
    to: output[row + 1]!,
    ...(promotion ? { promo: String.fromCharCode(promotion) as ChessPromo } : {}),
  };
}

function dummyDecision(s: DummyState, index: number, timeout: boolean) {
  const seat = s.seats[index]!;
  const p = writeDummy(s, seat.hand);
  const size = wasm.game_dummy(
    timeout ? 3 : s.step === 'play' ? 0 : s.step === 'last' ? 2 : 1,
    seat.bot ? style[seat.bot] : 0,
    Number(seat.born),
    Number(s.rules.meldBeforeBorn),
    s.pile[0]?.by === -1 ? s.rules.headBonus : 0,
  );
  const out = bytes().slice(0, size);
  bytes().fill(0, 0, Math.max(size, p));
  return out;
}

function dummyTimeout(s: DummyState, index: number) {
  return dummyCode(dummyDecision(s, index, true)[1]!);
}

function dummyStep(s: DummyState, { rng }: GameCtx): DummyAction | null {
  if (!due(s)) return null;
  const seat = s.seats[s.turn!]!;
  const id = seat.id;
  const out = dummyDecision(s, s.turn!, false);
  let i = 0;
  const read = () => dummyCode(out[i++]!);
  const list = () => Array.from({ length: out[i++]! }, read);
  switch (out[i++]) {
    case 1: {
      const last = read();
      const at = out[i++]!;
      const pick = at === 255 ? undefined : { at, with: list() };
      const melds = Array.from({ length: out[i++]! }, list);
      const layoffs = Array.from({ length: out[i++]! }, () => ({ meld: out[i++]!, cards: list() }));
      return { t: 'knock', id, ...(pick ? { pick } : {}), melds, layoffs, last };
    }
    case 2:
      return { t: 'layoff', id, meld: out[i++]!, cards: list() };
    case 3:
      return { t: 'meld', id, cards: list() };
    case 4:
      return { t: 'discard', id, card: read() };
    case 5:
      return { t: 'end', id };
    case 6:
      return { t: 'draw', id };
    case 7:
      return seat.bot === 'easy' && rng.int(3) === 0
        ? { t: 'draw', id }
        : { t: 'pick', id, at: out[i++]!, with: list() };
    default:
      return null;
  }
}

function spyTurn(s: SpyState) {
  if (s.phase === 'play' && s.caught !== null) return s.seats[s.caught]?.bot ? s.caught : -1;
  const vote = s.vote;
  if (s.phase !== 'vote' || !vote) return -1;
  return s.seats.findIndex((x, i) => x?.bot && vote.ballots[i] === null && i !== vote.target);
}

function spyStep(s: SpyState, { rng }: GameCtx): SpyAction | null {
  const seat = spyTurn(s);
  const actor = s.seats[seat];
  if (!actor?.bot) return null;
  const vote = s.vote;
  const caught = s.phase === 'play';
  const { id, bot } = actor;
  const chance = (decision: number) => !!wasm.game_spy(style[bot], decision, rng.int(1000));
  const spy = seat === s.spy;
  if (caught || (spy && chance(2)))
    return { t: 'guess', id, location: chance(3) ? s.location! : s.set[rng.int(s.set.length)]! };
  if (vote!.kind === 'accuse') return { t: 'ballot', id, yes: chance(1) };
  const others = s.seats.flatMap((x, i) => (x && i !== seat ? [i] : []));
  return { t: 'suspect', id, target: !spy && chance(0) ? s.spy! : others[rng.int(others.length)]! };
}

function stumpsTurn(s: StumpsState) {
  return s.phase === 'choose' ? stumpsChoosers(s).find((p) => s.seats[p]?.bot && s.choices[p] === null) : undefined;
}

function stumpsStep(s: StumpsState, { rng }: GameCtx): StumpsAction | null {
  const seat = stumpsTurn(s);
  if (seat === undefined) return null;
  const id = s.seats[seat]!.id;
  const roll = rng.int(100);
  const decide = (draw: number) => {
    const data = bytes();
    s.players.forEach((p, i) => {
      data.set(s.baskets[p]!, 4 * i);
    });
    s.stumps.forEach((counts, i) => {
      data.set(counts, 4 * (i + s.players.length));
    });
    return wasm.game_stumps(s.players.length, s.players.indexOf(seat), roll, draw);
  };
  const target = decide(-1);
  if (target === -1) return { t: 'pick', id, k: 'store' };
  if (target >= 0) return { t: 'pick', id, k: 'steal', n: s.players[target]! };
  return { t: 'pick', id, k: 'stump', n: decide(rng.int(-target - 1)) };
}

function pokBeforeStart(s: PokState, { rng }: GameCtx): PokAction[] {
  if (s.phase !== 'waiting' && s.phase !== 'settled') return [];
  const actions: PokAction[] = [];
  const { minBet, maxBet } = s.rules;
  s.seats.forEach((x, i) => {
    if (!x?.bot || i === s.dealer) return;
    if (x.bet < minBet || x.bet > x.chips || rng.int(3) === 0) {
      const amount = wasm.game_pok_amount(style[x.bot], x.chips, minBet, maxBet, rng.int(x.bot === 'hard' ? 4 : 3));
      actions.push({ t: 'bet', id: x.id, amount });
    }
  });
  return actions;
}
function pokDue(s: PokState) {
  if (s.phase === 'cut') return s.cutter !== null && !!s.seats[s.cutter]?.bot;
  if ((s.phase !== 'deciding' && s.phase !== 'dealer') || s.turn === null) return false;
  const seat = s.seats[s.turn];
  return !!seat?.bot && seat.hand.length >= 2;
}

function pokStep(s: PokState, { rng }: GameCtx): PokAction | null {
  if (s.phase === 'cut' && s.cutter !== null) {
    const seat = s.seats[s.cutter];
    if (seat?.bot)
      return { t: 'cut', id: seat.id, at: wasm.game_pok_cut(style[seat.bot], rng.int(100)) ? 8 + rng.int(37) : 0 };
  }
  if ((s.phase !== 'deciding' && s.phase !== 'dealer') || s.turn === null) return null;
  const actor = s.seats[s.turn];
  if (!actor?.bot) return null;
  const { id, hand, bot } = actor;
  const [a, b] = hand;
  if (!a || !b) return null;
  const dealer = s.phase === 'dealer';
  const chance = wasm.game_pok_draw(
    dealer ? 3 : style[bot],
    a.r * 4 + a.s,
    b.r * 4 + b.s,
    s.rules.dengTwo,
    dealer ? catchable(s, 3, pokCalculations).length : 0,
  );
  if (chance === -1) return { t: 'catch', id, group: 3 };
  const draw = chance === 100 || (chance > 0 && (dealer ? rng.int(2) === 0 : rng.int(100) < chance));
  return { t: draw ? 'draw' : 'stand', id };
}

/** A projection may precompute facts for one synchronous broadcast. Only view results leave the host. */
export type ServerGame = AnyGameModule & {
  prepareViews?: (state: unknown) => (viewer: string | null) => unknown;
  /**
   * For a game where everyone chooses at once: names the round in play. All the bots still to choose in it move on
   * one alarm, and people's picks do not push that alarm back.
   */
  together?: (state: unknown) => string;
};

export function rustGame(g: AnyGameModule): ServerGame {
  switch (g.id) {
    case 'hos':
      return hosWasm;
    case 'xo':
      return { ...g, bot: { due, step: xoStep } };
    case 'chess':
      return {
        ...g,
        apply: (s, a, ctx) => applyChess(s, a, ctx, chessRules.moves, chessRules.inspect, chessRules.make),
        view: (s, viewer) => viewChess(s, viewer, chessRules.moves, chessRules.inspect),
        bot: { due: (s) => !!boardTurn(s), step: boardStep },
      };
    case 'makruk':
      return {
        ...g,
        apply: (s, a, ctx) => applyMakruk(s, a, ctx, makrukRules.moves, makrukRules.inspect, makrukRules.make),
        view: (s, viewer) => viewMakruk(s, viewer, makrukRules.moves, makrukRules.inspect),
        bot: { due: (s) => !!boardTurn(s), step: boardStep },
      };
    case 'dummy':
      return {
        ...g,
        apply: (s, a, ctx) => applyDummy(s, a, ctx, dummyTimeout, dummyDiscardFlags, dummyCalculations),
        bot: { due, step: dummyStep },
      };
    case 'spy':
      return { ...g, bot: { due: (s) => spyTurn(s) >= 0, step: spyStep } };
    case 'stumps':
      return {
        ...g,
        apply: (s, a, ctx) => applyStumps(s, a, ctx, resolveStumps),
        bot: { due: (s) => stumpsTurn(s) !== undefined, step: stumpsStep },
        together: (state) => {
          const s = state as StumpsState;
          return `${s.round}:${s.turn}:${s.phase}`;
        },
      };
    case 'pokdeng':
      return {
        ...g,
        apply: (s, a, ctx) => applyPok(s, a, ctx, pokCalculations),
        view: (s, viewer) => viewPok(s, viewer, pokCalculations),
        prepareViews: (s) => pokViews(s as PokState),
        bot: { due: pokDue, step: pokStep, beforeStart: pokBeforeStart },
      };
    default:
      return g;
  }
}
