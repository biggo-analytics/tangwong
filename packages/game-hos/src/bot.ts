import type { GameCtx } from '@tangwong/game-sdk';
import { type HosAction, type HosState, isKing, legalMoves, type Move, type Piece, playMove } from './game';

/** Most pieces the other side could take on its next move. */
function worstReply(board: readonly Piece[], other: 0 | 1): number {
  return Math.max(0, ...legalMoves(board, other).map((m) => m.caps.length));
}

/**
 * The easy bot: legal moves only. It prefers captures that take more pieces, likes a new ฮอส, and looks one move
 * ahead to avoid leaving a piece the other side can take straight away. A little noise keeps it from repeating itself.
 */
export function hosBotMove(board: readonly Piece[], seat: 0 | 1, ctx: GameCtx): Move | null {
  const moves = legalMoves(board, seat);
  if (moves.length === 0) return null;
  const other = seat === 0 ? 1 : 0;
  let best = moves[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const m of moves) {
    const after = playMove(board, m);
    const from = board[m.path[0]!]!;
    const crowned = !isKing(from) && isKing(after[m.path[m.path.length - 1]!]!);
    const advance = isKing(from) ? 0 : Math.abs(m.path[m.path.length - 1]! - m.path[0]!) / 16;
    const score =
      m.caps.length * 10 + (crowned ? 4 : 0) - worstReply(after, other) * 7 + advance + ctx.rng.int(30) / 10;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/** The host calls this after every change; a bot whose turn it is answers with a move. */
export function hosBotStep(s: HosState, ctx: GameCtx): HosAction | null {
  if (s.phase !== 'play' || s.turn === null) return null;
  const seat = s.seats[s.turn];
  if (!seat?.bot) return null;
  const m = hosBotMove(s.board, s.turn, ctx);
  return m ? { t: 'move', id: seat.id, path: m.path } : null;
}
