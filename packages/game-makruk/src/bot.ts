import type { GameCtx } from '@tangwong/game-sdk';
import {
  MAKRUK_VALUE,
  type MakrukColor,
  type MakrukMove,
  type MakrukPosition,
  type MakrukSq,
  makrukColorOf,
  makrukInCheck,
  makrukKindOf,
  makrukMake,
  makrukMaterial,
  makrukMoves,
} from './engine';
import { type MakrukAction, type MakrukState, makrukCanCount, makrukColorOfSeat } from './game';

const MATE = 100_000;

/** A small bonus for where a piece stands (`rank` counts rows from the piece's own side: 0 = its back row). */
function placement(piece: MakrukSq, sq: number): number {
  const color = makrukColorOf(piece)!;
  const r = sq >> 3;
  const c = sq & 7;
  const rank = color === 0 ? 7 - r : r;
  const centre = 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5)); // 0 at the rim … 3 in the middle
  switch (makrukKindOf(piece)) {
    case 'P':
      return (rank - 2) * 6 + (c >= 2 && c <= 5 ? 4 : 0);
    case 'N':
      return centre * 6;
    case 'S':
    case 'M':
    case 'F':
      return centre * 3 + Math.min(rank, 4) * 2;
    case 'R':
      return rank >= 5 ? 8 : 0;
    default: // the ขุน stays back
      return -rank * 5;
  }
}

/** Material plus placement, in centipawns, from white's point of view. */
export function makrukEval(board: readonly MakrukSq[]): number {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = board[i]!;
    if (!p) continue;
    const v = MAKRUK_VALUE[makrukKindOf(p)] + placement(p, i);
    score += makrukColorOf(p) === 0 ? v : -v;
  }
  return score;
}

/** After `m`, the worst the other side can do to us, one ply deep (mate and stalemate are seen here). */
function afterReply(pos: MakrukPosition, m: MakrukMove, me: MakrukColor): number {
  const next = makrukMake(pos, m);
  const replies = makrukMoves(next);
  const sign = me === 0 ? 1 : -1;
  if (replies.length === 0) return makrukInCheck(next) ? MATE : 0;
  let worst = Number.POSITIVE_INFINITY;
  for (const r of replies) {
    const after = makrukMake(next, r);
    // a reply that mates us is the worst of all (look for a check first: listing every answer is the slow part)
    const score = makrukInCheck(after) && makrukMoves(after).length === 0 ? -MATE : sign * makrukEval(after.board);
    if (score < worst) worst = score;
  }
  return worst;
}

/** A move that mates at once, if there is one. */
export const makrukMateInOne = (pos: MakrukPosition): MakrukMove | null =>
  makrukMoves(pos).find((m) => {
    const next = makrukMake(pos, m);
    return makrukInCheck(next) && makrukMoves(next).length === 0;
  }) ?? null;

/**
 * The easy bot (มือใหม่): legal moves only, a two-ply search (its move, then the best answer) on material plus a small
 * placement bonus. It takes a mate when it sees one, likes captures and pushing pawns, and a little noise keeps it from
 * repeating itself.
 */
export function makrukBotMove(pos: MakrukPosition, ctx: GameCtx): MakrukMove | null {
  const moves = makrukMoves(pos);
  if (moves.length === 0) return null;
  const me = pos.side;
  let best = moves[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const m of moves) {
    const pawn = m.piece === 'P' || m.piece === 'p';
    const score = afterReply(pos, m, me) + (m.cap ? 8 : 0) + (pawn ? 4 : 0) + ctx.rng.int(30);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/** Plies without a capture or pawn move after which the bot is happy to call it a draw in an even position. */
export const MAKRUK_BOT_QUIET = 80;
/** ... and after which it takes or offers a draw whatever the position (a locked board would never end). */
export const MAKRUK_BOT_BORED = 160;

/**
 * The host calls this after every change. A bot answers a draw offer; on its turn it starts the board's honour count
 * when it is not ahead, stops its count to mate or when it got ahead, offers a draw on a long quiet board, and moves.
 */
export function makrukBotStep(s: MakrukState, ctx: GameCtx): MakrukAction | null {
  if (s.phase !== 'play' || s.turn === null) return null;
  const quiet = s.keys.length - 1;
  if (s.offer !== null) {
    const botSeat = s.offer === 0 ? 1 : 0;
    const asked = s.seats[botSeat];
    if (asked?.bot) {
      const score = makrukEval(s.pos.board) * (makrukColorOfSeat(s, botSeat) === 0 ? 1 : -1);
      const take = score <= -200 || (quiet >= MAKRUK_BOT_QUIET && score < 150) || quiet >= MAKRUK_BOT_BORED;
      return { t: take ? 'acceptDraw' : 'declineDraw', id: asked.id };
    }
  }
  const seat = s.seats[s.turn];
  if (!seat?.bot) return null;
  const color = s.pos.side;
  const foe: MakrukColor = color === 0 ? 1 : 0;
  const counting = s.count?.kind === 'board' && s.count.by === color;
  // a mate wins, but not while counting (that would only be a draw): stop counting first
  const mate = makrukMateInOne(s.pos);
  if (mate)
    return counting ? { t: 'stopCount', id: seat.id } : { t: 'move', id: seat.id, from: mate.from, to: mate.to };
  if (counting) {
    if (makrukMaterial(s.pos.board, color) - makrukMaterial(s.pos.board, foe) >= 150)
      return { t: 'stopCount', id: seat.id };
  } else if (makrukCanCount(s, color)) return { t: 'count', id: seat.id };
  const score = makrukEval(s.pos.board) * (color === 0 ? 1 : -1);
  if (
    s.offer === null &&
    s.offered !== s.moves.length &&
    quiet % 40 < 2 &&
    ((quiet >= MAKRUK_BOT_QUIET && Math.abs(score) < 150) || quiet >= MAKRUK_BOT_BORED)
  )
    return { t: 'offerDraw', id: seat.id };
  const m = makrukBotMove(s.pos, ctx);
  return m ? { t: 'move', id: seat.id, from: m.from, to: m.to } : null;
}
