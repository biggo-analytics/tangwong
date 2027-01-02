import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { botBets, botStep } from './bot';
import { applyPok, createTable, type PokAction, type PokState, type PokView, restoreTable, viewPok } from './game';
import { DEFAULT_RULES, type HouseRules, HouseRulesSchema, rulesProblem } from './rules';

/** Pok Deng's own client messages (sit, leave, bots, start, say and throw come from the host). */
export const POK_MESSAGES = [
  v.object({ t: v.literal('bet'), amount: intIn(0, 100_000) }),
  v.object({ t: v.literal('cut'), at: intIn(0, 51) }),
  v.object({ t: v.literal('reshuffle') }),
  v.object({ t: v.literal('draw') }),
  v.object({ t: v.literal('stand') }),
  /** Dealer only, before the third card: settle everyone holding 3 (or 2) cards now (เจ้ามือจับ). */
  v.object({ t: v.literal('catch'), group: v.picklist([2, 3]) }),
  /** Let spectators see my cards (teaching mode). */
  v.object({ t: v.literal('peek'), on: v.boolean() }),
] as const;
export type PokMessage = MessageOf<typeof POK_MESSAGES>;

const live = (s: PokState) => s.phase !== 'waiting' && s.phase !== 'settled';

export const pokdengInfo = {
  id: 'pokdeng',
  prefix: 'pok',
  name: 'ป๊อกเด้ง',
  maxTables: 4,
  economy: 'chips',
  starter: true,
  rules: { defaults: DEFAULT_RULES },
} as const;

/** ป๊อกเด้ง as a game module: chips, a rotating dealer, commit–reveal deals with a player cut. */
export const pokdeng = /* @__PURE__ */ defineGame<PokState, PokAction, PokView, HouseRules>({
  ...pokdengInfo,
  rules: { ...pokdengInfo.rules, schema: HouseRulesSchema, check: rulesProblem },
  messages: POK_MESSAGES,
  setup: createTable,
  restore: restoreTable,
  apply: applyPok,
  view: viewPok,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: x.chips }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: live(s),
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  buyIn: (r) => r.buyIn,
  mustFinish: (s) => s.phase === 'deciding' || s.phase === 'dealer',
  bot: { step: botStep, beforeStart: botBets },
  finished(prev, next, table) {
    if (next.phase !== 'settled' || (prev.phase === 'settled' && prev.round === next.round)) return null;
    const people = next.results.filter((r) => !next.seats[r.seat]?.bot);
    return {
      key: `${table}:${next.round}:${next.commit.slice(0, 16)}`,
      round: next.round,
      record: { log: next.log.filter((e) => e.round === next.round), results: next.results, reveal: next.reveal },
      // one person alone with bots is practice: the chips move, the house league does not count it
      results: (people.length > 1 ? people : []).map((r) => ({
        id: r.id,
        name: next.seats[r.seat]?.name ?? '',
        delta: r.delta,
        label: r.label,
      })),
    };
  },
});
