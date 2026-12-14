import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { makrukBotStep } from './bot';
import {
  applyMakruk,
  createMakruk,
  type MakrukAction,
  type MakrukState,
  type MakrukView,
  restoreMakruk,
  viewMakruk,
} from './game';
import { MAKRUK_DEFAULTS, type MakrukRules, MakrukRulesSchema } from './rules';

/**
 * หมากรุกไทย's own client messages: a move (squares 0–63, row by row from a8; a pawn turns over by itself), starting
 * and stopping the board's honour count, draw offers and resigning.
 */
export const MAKRUK_MESSAGES = [
  v.object({ t: v.literal('move'), from: intIn(0, 63), to: intIn(0, 63) }),
  v.object({ t: v.literal('count') }),
  v.object({ t: v.literal('stopCount') }),
  v.object({ t: v.literal('offerDraw') }),
  v.object({ t: v.literal('acceptDraw') }),
  v.object({ t: v.literal('declineDraw') }),
  v.object({ t: v.literal('resign') }),
] as const;
export type MakrukMessage = MessageOf<typeof MAKRUK_MESSAGES>;

export const makrukInfo = {
  id: 'makruk',
  prefix: 'mkr',
  name: 'หมากรุกไทย',
  maxTables: 8,
  economy: 'points',
  rules: { defaults: MAKRUK_DEFAULTS },
} as const;

/** หมากรุกไทย as a game module. */
export const makruk = /* @__PURE__ */ defineGame<MakrukState, MakrukAction, MakrukView, MakrukRules>({
  ...makrukInfo,
  rules: { ...makrukInfo.rules, schema: MakrukRulesSchema },
  messages: MAKRUK_MESSAGES,
  setup: createMakruk,
  restore: restoreMakruk,
  apply: applyMakruk,
  view: viewMakruk,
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
  bot: { step: makrukBotStep },
});
