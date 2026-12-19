import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { stumpsBotStep } from './bot';
import {
  applyStumps,
  createStumps,
  restoreStumps,
  STUMPS_SEATS,
  type StumpsAction,
  type StumpsState,
  type StumpsView,
  viewStumps,
} from './game';
import { STUMPS_DEFAULTS, type StumpsRules, StumpsRulesSchema } from './rules';

/**
 * ตอไม้กลางป่า's own client message: a secret choice for this round (it can be changed until everyone has chosen).
 * `stump`: take stump `n`; `steal`: take the basket of seat `n`; `store`: put your basket in the burrow.
 */
export const STUMPS_MESSAGES = [
  v.object({
    t: v.literal('pick'),
    k: v.picklist(['stump', 'steal', 'store']),
    n: v.optional(intIn(0, STUMPS_SEATS - 1)),
  }),
] as const;
export type StumpsMessage = MessageOf<typeof STUMPS_MESSAGES>;

export const stumpsInfo = {
  id: 'stumps',
  prefix: 'stp',
  name: 'ตอไม้กลางป่า',
  maxTables: 4,
  economy: 'points',
  // the table's buttons take the first free seat as each person saw it
  anySeat: true,
  rules: { defaults: STUMPS_DEFAULTS },
} as const;

/** ตอไม้กลางป่า as a game module. */
export const stumps = /* @__PURE__ */ defineGame<StumpsState, StumpsAction, StumpsView, StumpsRules>({
  ...stumpsInfo,
  rules: { ...stumpsInfo.rules, schema: StumpsRulesSchema },
  messages: STUMPS_MESSAGES,
  setup: createStumps,
  restore: restoreStumps,
  apply: applyStumps,
  view: viewStumps,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'choose',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  bot: { step: stumpsBotStep },
});
