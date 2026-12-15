import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { hosBotStep } from './bot';
import { applyHos, createHos, type HosAction, type HosState, type HosView, restoreHos, viewHos } from './game';
import { HOS_DEFAULTS, type HosRules, HosRulesSchema } from './rules';

/** ฮอส's own client messages: the squares of one move (a chain is one message), 0–63 row by row. */
export const HOS_MESSAGES = [
  v.object({ t: v.literal('move'), path: v.pipe(v.array(intIn(0, 63)), v.minLength(2), v.maxLength(16)) }),
  /** Give up the board: the other side wins it. */
  v.object({ t: v.literal('resign') }),
] as const;
export type HosMessage = MessageOf<typeof HOS_MESSAGES>;

export const hosInfo = {
  id: 'hos',
  prefix: 'hos',
  name: 'หมากฮอส',
  maxTables: 8,
  economy: 'points',
  rules: { defaults: HOS_DEFAULTS },
} as const;

/** หมากฮอสไทย as a game module. */
export const hos = /* @__PURE__ */ defineGame<HosState, HosAction, HosView, HosRules>({
  ...hosInfo,
  rules: { ...hosInfo.rules, schema: HosRulesSchema },
  messages: HOS_MESSAGES,
  setup: createHos,
  restore: restoreHos,
  apply: applyHos,
  view: viewHos,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'play',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  position: (s) => s.board.join(''),
  bot: { step: hosBotStep },
});
