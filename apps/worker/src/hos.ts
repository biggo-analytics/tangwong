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

// Copy directly into owned arrays. Most paths consist of a single hop,
// and a quiet move has no captured squares.
function readSquares(buf: Uint8Array, offset: number, length: number): number[] {
  if (length === 0) return [];
  if (length === 2) return [buf[offset]!, buf[offset + 1]!];
  const squares = new Array<number>(length);
  for (let i = 0; i < length; i++) squares[i] = buf[offset + i]!;
  return squares;
}

function readMove(buf: Uint8Array, offset: number): Move {
  return {
    path: readSquares(buf, offset + 2, buf[offset]!),
    caps: readSquares(buf, offset + 11, buf[offset + 1]!),
  };
}

function readMoves(buf: Uint8Array, count: number, start: number, stride: number): Move[] {
  const moves = new Array<Move>(count);
  for (let i = 0; i < count; i++) moves[i] = readMove(buf, start + i * stride);
  return moves;
}

// Do not let truncation to u8 turn an invalid move into a legal one.
// Length zero lets Rust distinguish an invalid path from a missed capture.
function writePath(buf: Uint8Array, path: number[] | null): number {
  if (path === null) return -1;
  if (path.length > 9) return 0;
  for (let i = 0; i < path.length; i++) {
    const square = path[i]!;
    if (!Number.isInteger(square) || square < 0 || square >= 64) return 0;
    buf[64 + i] = square;
  }
  return path.length;
}

// A reducer always replaces its board. Cache public replies by board identity
// and side, never a player view. Only the active player's view needs decoding.
const replies = new WeakMap<readonly Piece[], { seat: number; count: number; rows: Uint8Array }>();
const PATH_ROW = 19;

const engine: HosEngine = {
  legalMoves(board, seat) {
    const saved = replies.get(board);
    if (saved?.seat === seat) return readMoves(saved.rows, saved.count, 0, PATH_ROW);
    const count = generate(board, seat);
    return readMoves(bytes(), count, 4, ROW);
  },
  advance(board, seat, path) {
    if (board.length !== 64) return 'illegal';
    const buf = bytes();
    buf.set(board);
    const count = wasm.hos_advance(seat, writePath(buf, path));
    if (count < 0) return count === -1 ? 'forced' : 'illegal';
    const out = bytes();
    const next = readSquares(out, 0, 64) as Piece[];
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
  const rows = bytes();
  const bound = rows[0]!;
  if (!bound) return { t: 'move', id: seat.id, path: readSquares(rows, 6, rows[4]!) };
  const buf = rows.slice(0, 4 + count * ROW);
  for (let i = 0; i < count; i++) buf[4 + i * ROW + 19] = ctx.rng.int(bound);
  bytes().set(buf);
  const offset = 4 + wasm.hos_pick(count) * ROW;
  return { t: 'move', id: seat.id, path: readSquares(buf, offset + 2, buf[offset]!) };
}

export const hosWasm = {
  ...hos,
  apply: (state, action, ctx) => applyHos(state, action, ctx, engine),
  view: (state, viewer) => viewHos(state, viewer, engine),
  bot: { due, step },
} satisfies typeof hos;
