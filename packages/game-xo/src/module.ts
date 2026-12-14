import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { xoBotStep } from './bot';
import { applyXo, createXo, restoreXo, viewXo, type XoAction, type XoState, type XoView } from './game';
import { XO_DEFAULTS, type XoRules, XoRulesSchema } from './rules';

/** XO's own client message: put your mark in a cell (0–8, row by row). */
export const XO_MESSAGES = [v.object({ t: v.literal('mark'), cell: intIn(0, 8) })] as const;
export type XoMessage = MessageOf<typeof XO_MESSAGES>;

export const xoInfo = {
  id: 'xo',
  prefix: 'xo',
  name: 'โอเอ็กซ์',
  maxTables: 8,
  economy: 'points',
  rules: { defaults: XO_DEFAULTS },
} as const;

/** โอเอ็กซ์ as a game module. Read this file first when writing a new game: it is the whole contract. */
export const xo = /* @__PURE__ */ defineGame<XoState, XoAction, XoView, XoRules>({
  ...xoInfo,
  rules: { ...xoInfo.rules, schema: XoRulesSchema },
  messages: XO_MESSAGES,
  setup: createXo,
  restore: restoreXo,
  apply: applyXo,
  view: viewXo,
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
  bot: { step: xoBotStep },
});
