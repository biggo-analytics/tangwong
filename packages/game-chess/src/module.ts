import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { chessBotStep } from './bot';
import {
  applyChess,
  type ChessAction,
  type ChessState,
  type ChessView,
  createChess,
  restoreChess,
  viewChess,
} from './game';
import { CHESS_DEFAULTS, type ChessRules, ChessRulesSchema } from './rules';

/** Chess's own client messages: a move (squares 0–63, row by row from a8; promo when a pawn reaches the last row), draw offers and resigning. */
export const CHESS_MESSAGES = [
  v.object({
    t: v.literal('move'),
    from: intIn(0, 63),
    to: intIn(0, 63),
    promo: v.optional(v.picklist(['Q', 'R', 'B', 'N'])),
  }),
  v.object({ t: v.literal('offerDraw') }),
  v.object({ t: v.literal('acceptDraw') }),
  v.object({ t: v.literal('declineDraw') }),
  v.object({ t: v.literal('resign') }),
] as const;
export type ChessMessage = MessageOf<typeof CHESS_MESSAGES>;

export const chessInfo = {
  id: 'chess',
  prefix: 'chs',
  name: 'หมากรุกสากล',
  maxTables: 8,
  economy: 'points',
  rules: { defaults: CHESS_DEFAULTS },
} as const;

/** หมากรุกสากล as a game module. */
export const chess = /* @__PURE__ */ defineGame<ChessState, ChessAction, ChessView, ChessRules>({
  ...chessInfo,
  rules: { ...chessInfo.rules, schema: ChessRulesSchema },
  messages: CHESS_MESSAGES,
  setup: createChess,
  restore: restoreChess,
  apply: applyChess,
  view: viewChess,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'play',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  position: (s) => s.pos.board.map((c) => c || '.').join(''),
  bot: { step: chessBotStep },
});
