import { accept, type BotStyle, type CoreAction, type GameCtx, type Result, reject } from '@tangwong/game-sdk';
import { safeXoRules, type XoRules } from './rules';

/**
 * โอเอ็กซ์ (XO, tic-tac-toe), the reference game module. Two seats: seat 0 plays X, seat 1 plays O.
 * A match is a series of games; the first to `rules.target` wins takes it. Who starts alternates.
 *
 * Like every module it is a pure reducer: `applyXo(state, action, ctx)` returns a new state or a rejection.
 * Randomness and time come only from `ctx`, so the same seed always plays the same game.
 */
export type Cell = 0 | 1 | 2; // empty, X (seat 0), O (seat 1)
export type XoPhase = 'waiting' | 'play' | 'gameover' | 'matchover';

export interface XoSeat {
  id: string;
  name: string;
  bot: BotStyle | null;
  wins: number;
}

export interface XoState {
  v: 1;
  rules: XoRules;
  /** Rules set during a game; they take over when the game ends. */
  next: XoRules | null;
  phase: XoPhase;
  /** Games started so far. */
  round: number;
  seats: [XoSeat | null, XoSeat | null];
  board: Cell[];
  turn: 0 | 1 | null;
  /** Who starts the next game. */
  starter: 0 | 1;
  deadline: number | null;
  /** The last game: who won (null for a draw) and the winning line. */
  winner: 0 | 1 | null;
  line: number[] | null;
}

export type XoAction = CoreAction<XoRules> | { t: 'mark'; id: string; cell: number };

export const LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function createXo(rules: XoRules): XoState {
  return {
    v: 1,
    rules,
    next: null,
    phase: 'waiting',
    round: 0,
    seats: [null, null],
    board: Array.from({ length: 9 }, () => 0 as Cell),
    turn: null,
    starter: 0,
    deadline: null,
    winner: null,
    line: null,
  };
}

/** Tables saved by an older version: nothing to fill in yet, but keep the hook for later fields. */
export const restoreXo = (saved: XoState): XoState => ({ ...saved, next: saved.next ?? null });

export const xoSeat = (s: XoState, id: string): number => s.seats.findIndex((x) => x?.id === id);
const live = (s: XoState) => s.phase === 'play';

/** The winning line for `mark` on this board, or null. */
export function lineOf(board: readonly Cell[], mark: 1 | 2): number[] | null {
  const hit = LINES.find((l) => l.every((i) => board[i] === mark));
  return hit ? [...hit] : null;
}

/** End a game: count the win, maybe end the match, hand the start to the other seat, apply waiting rules. */
function endGame(s: XoState, winner: 0 | 1 | null, line: number[] | null): XoState {
  const seats = s.seats.map((x, i) => (x && i === winner ? { ...x, wins: x.wins + 1 } : x)) as XoState['seats'];
  const over = winner !== null && seats[winner]!.wins >= s.rules.target;
  const ended: XoState = {
    ...s,
    seats,
    phase: over ? 'matchover' : 'gameover',
    turn: null,
    deadline: null,
    winner,
    line,
    starter: s.starter === 0 ? 1 : 0,
  };
  return ended.next ? { ...ended, rules: ended.next, next: null } : ended;
}

function mark(s: XoState, seat: 0 | 1, cell: number, now: number): Result<XoState> {
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) return reject('bad_cell', 'ไม่มีช่องนี้');
  if (s.board[cell] !== 0) return reject('cell_taken', 'ช่องนี้มีคนลงแล้ว');
  const board = s.board.map((c, i) => (i === cell ? ((seat + 1) as Cell) : c));
  const line = lineOf(board, (seat + 1) as 1 | 2);
  const placed = { ...s, board };
  if (line) return accept(endGame(placed, seat, line));
  if (board.every((c) => c !== 0)) return accept(endGame(placed, null, null));
  const turn = seat === 0 ? 1 : 0;
  return accept({ ...placed, turn, deadline: now + s.rules.turnSeconds * 1000 });
}

export function applyXo(s: XoState, a: XoAction, ctx: GameCtx): Result<XoState> {
  switch (a.t) {
    case 'sit': {
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยนั่ง');
      if (a.seat !== 0 && a.seat !== 1) return reject('bad_seat', 'ไม่มีที่นั่งนี้');
      if (s.seats[a.seat]) return reject('seat_taken', 'มีคนนั่งที่นี่แล้ว');
      if (xoSeat(s, a.id) >= 0) return reject('already_seated', 'คุณนั่งอยู่แล้ว');
      const seats = [...s.seats] as XoState['seats'];
      seats[a.seat] = { id: a.id, name: a.name.slice(0, 40), bot: a.bot, wins: 0 };
      return accept({ ...s, seats });
    }
    case 'leave': {
      const me = xoSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'คุณไม่ได้นั่งอยู่');
      if (live(s)) return reject('in_round', 'รอจบกระดานนี้ก่อนค่อยลุก');
      // a new opponent starts a new match
      const seats = s.seats.map((x, i) => (i === me || !x ? null : { ...x, wins: 0 })) as XoState['seats'];
      return accept({ ...s, seats, phase: 'waiting', winner: null, line: null });
    }
    case 'start': {
      if (live(s)) return reject('in_round', 'กำลังเล่นอยู่');
      if (xoSeat(s, a.id) < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!s.seats[0] || !s.seats[1]) return reject('need_players', 'ต้องมีสองคน เติมบอทได้');
      const fresh = s.phase === 'matchover' || s.phase === 'waiting';
      const seats = fresh ? (s.seats.map((x) => x && { ...x, wins: 0 }) as XoState['seats']) : s.seats;
      return accept({
        ...s,
        seats,
        phase: 'play',
        round: s.round + 1,
        board: Array.from({ length: 9 }, () => 0 as Cell),
        turn: s.starter,
        deadline: ctx.now + s.rules.turnSeconds * 1000,
        winner: null,
        line: null,
      });
    }
    case 'rules': {
      const rules = safeXoRules(a.rules);
      if (!rules) return reject('bad_rules', 'กติกาไม่ถูกต้อง');
      if (!live(s)) return accept({ ...s, rules, next: null });
      return accept({ ...s, next: JSON.stringify(rules) === JSON.stringify(s.rules) ? null : rules });
    }
    case 'timeout': {
      if (!live(s) || s.turn === null || s.deadline === null || ctx.now < s.deadline)
        return reject('not_due', 'ยังไม่หมดเวลา');
      // the table moves for a player who ran out of time: the first free cell
      return mark(s, s.turn, s.board.indexOf(0), ctx.now);
    }
    case 'mark': {
      const me = xoSeat(s, a.id);
      if (me < 0) return reject('not_seated', 'ต้องนั่งก่อน');
      if (!live(s)) return reject('not_playing', 'ยังไม่เริ่มกระดาน');
      if (s.turn !== me) return reject('not_your_turn', 'ยังไม่ถึงตาคุณ');
      return mark(s, me as 0 | 1, a.cell, ctx.now);
    }
    default:
      return reject('unknown_action', 'ไม่รู้จักคำสั่งนี้');
  }
}

export interface XoView {
  phase: XoPhase;
  round: number;
  rules: XoRules;
  next: XoRules | null;
  /** Your seat, or null for a spectator. */
  you: 0 | 1 | null;
  seats: XoState['seats'];
  board: Cell[];
  turn: 0 | 1 | null;
  deadline: number | null;
  winner: 0 | 1 | null;
  line: number[] | null;
}

/** XO has no secrets, so every viewer sees the whole table plus which seat is theirs. */
export function viewXo(s: XoState, viewer: string | null): XoView {
  const you = viewer === null ? -1 : xoSeat(s, viewer);
  return {
    phase: s.phase,
    round: s.round,
    rules: s.rules,
    next: s.next,
    you: you === 0 || you === 1 ? you : null,
    seats: s.seats,
    board: s.board,
    turn: s.turn,
    deadline: s.deadline,
    winner: s.winner,
    line: s.line,
  };
}
