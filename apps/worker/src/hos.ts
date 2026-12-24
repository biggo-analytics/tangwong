import {
  applyHos,
  type BotStyle,
  type GameCtx,
  type HosAction,
  type HosEngine,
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

function readMove(buf: Uint8Array, offset: number): Move {
  const path = offset + 2;
  const caps = offset + 11;
  return {
    path: Array.from(buf.subarray(path, path + buf[offset]!)),
    caps: Array.from(buf.subarray(caps, caps + buf[offset + 1]!)),
  };
}

// A reducer always replaces its board. Cache public replies by board identity
// and side, never a player view. Only the active player's view needs decoding.
const replies = new WeakMap<readonly Piece[], { seat: number; count: number; rows: Uint8Array }>();
const PATH_ROW = 19;

const engine: HosEngine = {
  legalMoves(board, seat) {
    const saved = replies.get(board);
    if (saved?.seat === seat) return Array.from({ length: saved.count }, (_, i) => readMove(saved.rows, i * PATH_ROW));
    const count = generate(board, seat);
    const buf = bytes();
    return Array.from({ length: count }, (_, i) => readMove(buf, 4 + i * ROW));
  },
  advance(board, seat, path) {
    if (board.length !== 64) return 'illegal';
    const buf = bytes();
    buf.set(board);
    // Do not let truncation to u8 turn an invalid move into a legal one.
    let length = -1;
    if (path !== null) {
      length = path.length <= 9 && path.every((q) => Number.isInteger(q) && q >= 0 && q < 64) ? path.length : 0;
      if (length) buf.set(path, 64);
    }
    const count = wasm.hos_advance(seat, length);
    if (count < 0) return count === -1 ? 'forced' : 'illegal';
    const out = bytes();
    const next = Array.from(out.subarray(0, 64)) as Piece[];
    const start = 65 + PATH_ROW;
    if (count) replies.set(next, { seat: 1 - seat, count, rows: out.slice(start, start + count * PATH_ROW) });
    return { board: next, move: readMove(out, 65), wiped: !!out[64], blocked: count === 0 };
  },
};

function due(s: HosState) {
  if (s.phase !== 'play' || s.turn === null || !s.seats[s.turn]?.bot) return false;
  return replies.get(s.board)?.seat === s.turn || generate(s.board, s.turn) > 0;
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
  return { t: 'move', id: seat.id, path: readMove(buf, 4 + best * ROW).path };
}

export const hosWasm = {
  ...hos,
  apply: (state, action, ctx) => applyHos(state, action, ctx, engine),
  view: (state, viewer) => viewHos(state, viewer, engine),
  bot: { due, step },
} satisfies typeof hos;
