import {
  applyHos,
  type BotStyle,
  type GameCtx,
  type HosAction,
  type HosState,
  hos,
  type Move,
  type Piece,
  viewHos,
} from '@tangwong/games';
import { bytes, wasm } from './wasm';

// hos_generate writes a 4-byte header and one 24-byte row per complete path.
// Level zero lists legal moves without evaluating any replies.
const ROW = 24;
const LEVEL = { easy: 1, bold: 2, hard: 3 } satisfies Record<BotStyle, number>;

function generate(board: readonly Piece[], seat: 0 | 1, level = 0) {
  if (board.length !== 64) return 0;
  bytes().set(board);
  return wasm.hos_generate(seat, level);
}

function readMove(buf: Uint8Array, i: number): Move {
  const offset = 4 + i * ROW;
  const path = offset + 2;
  const caps = offset + 11;
  return {
    path: Array.from(buf.subarray(path, path + buf[offset]!)),
    caps: Array.from(buf.subarray(caps, caps + buf[offset + 1]!)),
  };
}

const engine = {
  legalMoves(board: readonly Piece[], seat: 0 | 1) {
    const count = generate(board, seat);
    const buf = bytes();
    return Array.from({ length: count }, (_, i) => readMove(buf, i));
  },
  playMove(board: readonly Piece[], m: Move) {
    const buf = bytes();
    buf.set(board);
    buf.set(m.caps, 64);
    // Only called on paths matched against the legal list in applyHos.
    wasm.hos_play(m.path[0]!, m.path[m.path.length - 1]!, m.caps.length);
    return Array.from(bytes().subarray(0, 64)) as Piece[];
  },
};

function due(s: HosState) {
  return s.phase === 'play' && s.turn !== null && !!s.seats[s.turn]?.bot && generate(s.board, s.turn) > 0;
}

function step(s: HosState, ctx: GameCtx): HosAction | null {
  if (s.phase !== 'play' || s.turn === null) return null;
  const seat = s.seats[s.turn];
  if (!seat?.bot) return null;
  const count = generate(s.board, s.turn, LEVEL[seat.bot]);
  if (!count) return null;
  // Keep the game SDK's injected RNG, including exact bounds, order, and the
  // no-draw shortcut when a stronger bot has only one possible move.
  const buf = bytes().slice(0, 4 + count * ROW);
  const bound = buf[0]!;
  if (bound) {
    for (let i = 0; i < count; i++) buf[4 + i * ROW + 19] = ctx.rng.int(bound);
    bytes().set(buf);
  }
  const best = wasm.hos_pick(count);
  return { t: 'move', id: seat.id, path: readMove(buf, best).path };
}

export const hosWasm = {
  ...hos,
  apply: (state, action, ctx) => applyHos(state, action, ctx, engine),
  view: (state, viewer) => viewHos(state, viewer, engine),
  bot: { due, step },
} satisfies typeof hos;
