import type { GameCtx } from '@tangwong/game-sdk';
import { type Cell, LINES, lineOf, type XoAction, type XoState } from './game';

const free = (board: readonly Cell[]) => board.flatMap((c, i) => (c === 0 ? [i] : []));

/** A cell that completes a line for `mark`, or -1. */
function finishing(board: readonly Cell[], mark: 1 | 2): number {
  for (const l of LINES) {
    const own = l.filter((i) => board[i] === mark).length;
    const empty = l.filter((i) => board[i] === 0);
    if (own === 2 && empty.length === 1) return empty[0]!;
  }
  return -1;
}

/** Best score for `mark` to move (1 win, 0 draw, −1 loss), searching the whole tree (a 3×3 board is tiny). */
function minimax(board: Cell[], mark: 1 | 2): number {
  const other = mark === 1 ? 2 : 1;
  if (lineOf(board, other)) return -1;
  const cells = free(board);
  if (cells.length === 0) return 0;
  let best = -2;
  for (const i of cells) {
    board[i] = mark;
    best = Math.max(best, -minimax(board, other));
    board[i] = 0;
    if (best === 1) break;
  }
  return best;
}

/** The cell a bot plays. easy: any free cell · bold: win or block, else any · hard: never loses. */
export function xoBotCell(board: readonly Cell[], mark: 1 | 2, style: 'easy' | 'bold' | 'hard', ctx: GameCtx): number {
  const cells = free(board);
  const any = cells[ctx.rng.int(cells.length)]!;
  if (style === 'easy') return any;
  const win = finishing(board, mark);
  if (win >= 0) return win;
  const block = finishing(board, mark === 1 ? 2 : 1);
  if (block >= 0) return block;
  if (style === 'bold') return any;
  // an empty board: the centre is a perfect opening and saves searching the whole tree
  if (cells.length === 9) return 4;
  const work = [...board];
  let best = -2;
  let pick = any;
  for (const i of cells) {
    work[i] = mark;
    const score = -minimax(work, mark === 1 ? 2 : 1);
    work[i] = 0;
    if (score > best) {
      best = score;
      pick = i;
    }
  }
  return pick;
}

/** The host calls this after every change; a bot whose turn it is answers with a move. */
export function xoBotStep(s: XoState, ctx: GameCtx): XoAction | null {
  if (s.phase !== 'play' || s.turn === null) return null;
  const seat = s.seats[s.turn];
  if (!seat?.bot) return null;
  return { t: 'mark', id: seat.id, cell: xoBotCell(s.board, (s.turn + 1) as 1 | 2, seat.bot, ctx) };
}
