import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { spyBotStep } from './bot';
import { applySpy, createSpy, restoreSpy, SEATS, type SpyAction, type SpyState, type SpyView, viewSpy } from './game';
import { LOCATION_CHOICES, SPY_DEFAULTS, type SpyRules, SpyRulesSchema } from './rules';

/** หาสายลับ's own client messages. */
export const SPY_MESSAGES = [
  /** Before a round: how many places are in play and how long the timer runs (either can be left out). */
  v.object({
    t: v.literal('setup'),
    locations: v.optional(v.picklist(LOCATION_CHOICES)),
    minutes: v.optional(intIn(3, 15)),
  }),
  /** Start an accusation against a seat. */
  v.object({ t: v.literal('accuse'), target: intIn(0, SEATS - 1) }),
  /** Agree or not in an open accusation. */
  v.object({ t: v.literal('ballot'), yes: v.boolean() }),
  /** The final vote: the seat you think is the spy. */
  v.object({ t: v.literal('suspect'), target: intIn(0, SEATS - 1) }),
  /** The spy reveals themself and guesses the place. */
  v.object({ t: v.literal('guess'), location: v.pipe(v.string(), v.regex(/^[a-z][a-z-]{0,23}$/)) }),
] as const;
export type SpyMessage = MessageOf<typeof SPY_MESSAGES>;

export const spyInfo = {
  id: 'spy',
  prefix: 'spy',
  name: 'หาสายลับ',
  maxTables: 4,
  economy: 'points',
  // the table's buttons take the first free seat as each person saw it
  anySeat: true,
  rules: { defaults: SPY_DEFAULTS },
} as const;

/** หาสายลับ as a game module. */
export const spy = /* @__PURE__ */ defineGame<SpyState, SpyAction, SpyView, SpyRules>({
  ...spyInfo,
  rules: { ...spyInfo.rules, schema: SpyRulesSchema },
  messages: SPY_MESSAGES,
  setup: createSpy,
  restore: restoreSpy,
  apply: applySpy,
  view: viewSpy,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'play' || s.phase === 'vote',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  bot: { step: spyBotStep },
});
