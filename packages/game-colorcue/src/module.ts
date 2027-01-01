import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { COLS, ROWS } from './board';
import { colorCueBotStep } from './bot';
import {
  applyColorCue,
  type ColorCueAction,
  type ColorCueState,
  type ColorCueView,
  colorCueLive,
  createColorCue,
  restoreColorCue,
  viewColorCue,
} from './game';
import { COLORCUE_DEFAULTS, type ColorCueRules, ColorCueRulesSchema, GOAL_MAX, GOAL_MIN, WAYS } from './rules';

const text = v.optional(v.pipe(v.string(), v.maxLength(60)));
const cell = { c: intIn(0, COLS - 1), r: intIn(0, ROWS - 1) };

/** สีไหนเอ่ย's own client messages. */
export const COLORCUE_MESSAGES = [
  /** The host of the table sets it up: how clues are given and the goal. */
  v.object({ t: v.literal('setup'), way: v.optional(v.picklist(WAYS)), goal: v.optional(intIn(GOAL_MIN, GOAL_MAX)) }),
  /** The hinter's secret (one of the four) and first clue; no text when the clue is said aloud. */
  v.object({ t: v.literal('clue'), opt: intIn(0, 3), text }),
  /** The second clue, or `skip`. */
  v.object({ t: v.literal('more'), text, skip: v.optional(v.boolean()) }),
  /** Mark a cell: it is pinned for me if the time runs out. */
  v.object({ t: v.literal('aim'), ...cell }),
  /** Pin a cell. */
  v.object({ t: v.literal('pin'), ...cell }),
  /** On from the reveal. */
  v.object({ t: v.literal('next') }),
] as const;
export type ColorCueMessage = MessageOf<typeof COLORCUE_MESSAGES>;

export const colorCueInfo = {
  id: 'colorcue',
  prefix: 'cue',
  name: 'สีไหนเอ่ย',
  maxTables: 4,
  economy: 'points',
  // the table's button takes the first free seat as each person saw it
  anySeat: true,
  rules: { defaults: COLORCUE_DEFAULTS },
} as const;

/** สีไหนเอ่ย as a game module. */
export const colorCue = /* @__PURE__ */ defineGame<ColorCueState, ColorCueAction, ColorCueView, ColorCueRules>({
  ...colorCueInfo,
  rules: { ...colorCueInfo.rules, schema: ColorCueRulesSchema },
  messages: COLORCUE_MESSAGES,
  setup: createColorCue,
  restore: restoreColorCue,
  apply: applyColorCue,
  view: viewColorCue,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: colorCueLive(s),
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  bot: { step: colorCueBotStep },
  finished: (prev, next) =>
    colorCueLive(prev) && next.phase === 'over'
      ? {
          key: `colorcue:${next.round}`,
          round: next.round,
          record: {
            goal: next.rules.goal,
            players: next.players.map((p) => ({ name: next.seats[p]!.name, score: next.scores[p] })),
            winners: next.winners.map((p) => next.seats[p]!.name),
            turns: next.log,
          },
          results: [],
        }
      : null,
});
