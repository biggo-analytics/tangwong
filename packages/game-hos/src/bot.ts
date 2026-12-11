import type { BotStyle, GameCtx } from '@tangwong/game-sdk';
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

/** A board's worth to `seat`: pieces (a ฮอส counts as three men), men nearer their crowning row, and the middle. */
function evaluate(board: readonly Piece[], seat: 0 | 1): number {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = board[i]!;
    if (p === 0) continue;
    const mine = (p - 1) % 2 === seat;
    const r = i >> 3;
    const c = i & 7;
    let v: number;
    if (isKing(p)) v = 300;
    else {
      // rows climbed toward the far row: seat 0 climbs up (row 7 to 0), seat 1 down
      const climbed = (p - 1) % 2 === 0 ? 7 - r : r;
      v = 100 + climbed * 4;
    }
    if (c >= 2 && c <= 5 && r >= 2 && r <= 5) v += 6;
    score += mine ? v : -v;
  }
  return score;
}

/** Big enough to beat any board score, so a sure win or loss always counts first. */
const WIN = 100_000;

/**
 * Looks `depth` plies ahead (alpha-beta) and scores the end boards with {@link evaluate}. A side with no legal move
 * has lost. Captures are tried first so the cut-offs come early. `budget` caps every board looked at (leaves too), so
 * a crowded board with many ฮอส cannot make one turn slow.
 */
function search(
  board: readonly Piece[],
  toMove: 0 | 1,
  me: 0 | 1,
  depth: number,
  alpha: number,
  beta: number,
  budget: { left: number },
): number {
  // every board looked at is charged, the last ones too, so the work per turn has a hard ceiling
  if (budget.left <= 0) return evaluate(board, me);
  budget.left--;
  const moves = legalMoves(board, toMove);
  if (moves.length === 0) return toMove === me ? -WIN - depth : WIN + depth; // sooner wins score higher
  if (depth === 0) return evaluate(board, me);
  moves.sort((a, b) => b.caps.length - a.caps.length);
  const other = toMove === 0 ? 1 : 0;
  if (toMove === me) {
    let best = Number.NEGATIVE_INFINITY;
    for (const m of moves) {
      best = Math.max(best, search(playMove(board, m), other, me, depth - 1, alpha, beta, budget));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  let best = Number.POSITIVE_INFINITY;
  for (const m of moves) {
    best = Math.min(best, search(playMove(board, m), other, me, depth - 1, alpha, beta, budget));
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return best;
}

/** How far each level looks ahead, how many boards it may look at, and how much noise it adds (in board points). */
const LOOK: Record<Exclude<BotStyle, 'easy'>, { depth: number; budget: number; noise: number }> = {
  // ใจถึง: sees its own move, the reply and its answer, and still slips now and then
  bold: { depth: 3, budget: 4_000, noise: 40 },
  // เซียน: looks six plies ahead and plays the best line it finds
  hard: { depth: 6, budget: 60_000, noise: 4 },
};

/** The stronger bots: search ahead, then pick the best move (ties and the noise keep games from repeating). */
export function hosSearchMove(board: readonly Piece[], seat: 0 | 1, style: 'bold' | 'hard', ctx: GameCtx): Move | null {
  const moves = legalMoves(board, seat);
  if (moves.length <= 1) return moves[0] ?? null;
  const { depth, budget, noise } = LOOK[style];
  const other = seat === 0 ? 1 : 0;
  // each first move gets its own share, so the last ones are not judged on a spent budget
  const share = Math.max(1, Math.floor(budget / moves.length));
  let best = moves[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const m of moves) {
    const score =
      search(playMove(board, m), other, seat, depth - 1, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, {
        left: share,
      }) + ctx.rng.int(noise + 1);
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
  const m = seat.bot === 'easy' ? hosBotMove(s.board, s.turn, ctx) : hosSearchMove(s.board, s.turn, seat.bot, ctx);
  return m ? { t: 'move', id: seat.id, path: m.path } : null;
}
