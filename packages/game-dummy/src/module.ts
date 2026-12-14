import { CardCodeSchema, cardList, defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { dummyBotStep } from './bot';
import {
  applyDummy,
  createDummy,
  type DummyAction,
  type DummyRules,
  DummyRulesSchema,
  type DummyState,
  type DummyView,
  parseDummyRules,
  restoreDummy,
  viewDummy,
} from './game';

const pileIndex = intIn(0, 51);
const meldIndex = intIn(0, 40);

/** Dummy's own client messages. Cards are codes like "10H"; the engine checks they are really in the hand. */
export const DUMMY_MESSAGES = [
  v.object({ t: v.literal('draw') }),
  v.object({ t: v.literal('pick'), at: pileIndex, with: cardList(2, 12) }),
  v.object({ t: v.literal('meld'), cards: cardList(3, 13) }),
  v.object({ t: v.literal('layoff'), meld: meldIndex, cards: cardList(1, 12) }),
  v.object({ t: v.literal('discard'), card: CardCodeSchema }),
  v.object({
    t: v.literal('knock'),
    pick: v.optional(v.object({ at: pileIndex, with: cardList(2, 12) })),
    melds: v.pipe(v.array(cardList(3, 13)), v.maxLength(10)),
    layoffs: v.pipe(v.array(v.object({ meld: meldIndex, cards: cardList(1, 12) })), v.maxLength(20)),
    last: CardCodeSchema,
  }),
  /** The stock ran out: end the hand. */
  v.object({ t: v.literal('end') }),
] as const;
export type DummyMessage = MessageOf<typeof DUMMY_MESSAGES>;

export const dummyInfo = {
  id: 'dummy',
  prefix: 'dum',
  name: 'ดัมมี่',
  maxTables: 2,
  economy: 'points',
  starter: true,
  rules: { defaults: parseDummyRules({}) },
} as const;

/** ดัมมี่ as a game module: Thai rummy for match points (never chips). */
export const dummy = /* @__PURE__ */ defineGame<DummyState, DummyAction, DummyView, DummyRules>({
  ...dummyInfo,
  rules: { ...dummyInfo.rules, schema: DummyRulesSchema },
  messages: DUMMY_MESSAGES,
  setup: createDummy,
  restore: restoreDummy,
  apply: applyDummy,
  view: viewDummy,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.hand,
    live: s.phase === 'play',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next ?? null,
  }),
  bot: { step: dummyBotStep },
});
