import { defineClientGame } from '../kit';
import { HosForm, hosLines, hosSummary } from './rules';
import { HosTable } from './Table';

/** The screen half of หมากฮอส (see packages/game-hos for the rules half). It has no spot of its own: it shares the OX spot. */
export const hosScreen = defineClientGame({
  id: 'hos',
  spot: null,
  emptyText: 'หมากฮอสไทย · สองคน เติมบอทได้',
  Table: HosTable,
  rules: { Form: HosForm, lines: hosLines, summary: hosSummary },
});
