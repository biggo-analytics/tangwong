import type { GameCtx } from '@tangwong/game-sdk';
import {
  type ChessMove,
  type ChessPosition,
  type ChessSq,
  chessColorOf,
  chessInCheck,
  chessMake,
  chessMoves,
} from './engine';
import { type ChessAction, type ChessState, seatOfColor } from './game';

const VALUE: Record<string, number> = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
const MATE = 100_000;

/** A small bonus for where a piece stands (row 0 is black's back row, so `rank` counts from the piece's own side). */
function placement(piece: ChessSq, sq: number): number {
  const color = chessColorOf(piece)!;
  const r = sq >> 3;
  const c = sq & 7;
  const rank = color === 0 ? 7 - r : r; // 0 = own back row … 7 = far row
  const centre = 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5)); // 0 at the rim … 3 in the middle
  switch (piece.toUpperCase()) {
    case 'P':
      return rank * 4 + (c === 3 || c === 4 ? rank * 2 : 0);
    case 'N':
      return centre * 6;
    case 'B':
      return centre * 4;
    case 'R':
      return rank === 6 ? 10 : 0;
    case 'Q':
      return centre * 2;
    default: // the king stays near home
      return -rank * 6 + (c <= 2 || c >= 6 ? 6 : 0);
  }
}

/** Material plus placement, in centipawns, from white's point of view. */
export function chessEval(board: readonly ChessSq[]): number {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = board[i]!;
    if (!p) continue;
    const v = VALUE[p.toUpperCase()]! + placement(p, i);
    score += chessColorOf(p) === 0 ? v : -v;
  }
  return score;
}

/** After `m`, the worst the other side can do to us, 1 ply deep (mate and stalemate are seen here). */
function afterReply(pos: ChessPosition, m: ChessMove, me: 0 | 1): number {
  const next = chessMake(pos, m);
  const replies = chessMoves(next);
  const sign = me === 0 ? 1 : -1;
  if (replies.length === 0) return chessInCheck(next) ? MATE : 0;
  let worst = Number.POSITIVE_INFINITY;
  for (const r of replies) {
    const score = sign * chessEval(chessMake(next, r).board);
    if (score < worst) worst = score;
  }
  return worst;
}

/**
 * The easy bot (มือใหม่): legal moves only, a two-ply search (its move, then the best answer) on material plus a small
 * placement bonus. It takes mate when it sees it, likes captures, and a little noise keeps it from repeating itself.
 */
export function chessBotMove(pos: ChessPosition, ctx: GameCtx): ChessMove | null {
  const moves = chessMoves(pos);
  if (moves.length === 0) return null;
  const me = pos.side;
  let best = moves[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const m of moves) {
    const score = afterReply(pos, m, me) + (m.cap ? 8 : 0) + ctx.rng.int(40);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/** The host calls this after every change; a bot whose turn it is answers with a move, and a bot answers a draw offer. */
export function chessBotStep(s: ChessState, ctx: GameCtx): ChessAction | null {
  if (s.phase !== 'play' || s.turn === null) return null;
  if (s.offer !== null) {
    // the human offered a draw: take it only when the bot is clearly worse
    const asked = s.seats[s.offer === 0 ? 1 : 0];
    if (asked?.bot) {
      const botSeat = s.offer === 0 ? 1 : 0;
      const botColor = seatOfColor(s, 0) === botSeat ? 0 : 1;
      const eval0 = chessEval(s.pos.board) * (botColor === 0 ? 1 : -1);
      return { t: eval0 <= -200 ? 'acceptDraw' : 'declineDraw', id: asked.id };
    }
  }
  const seat = s.seats[s.turn];
  if (!seat?.bot) return null;
  const m = chessBotMove(s.pos, ctx);
  return m ? { t: 'move', id: seat.id, from: m.from, to: m.to, ...(m.promo ? { promo: m.promo } : {}) } : null;
}
