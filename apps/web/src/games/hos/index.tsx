import { defineClientGame, lazyTable } from '../kit';
import { HosForm, hosLines, hosSummary } from './rules';

/** The screen half of หมากฮอส (see packages/game-hos for the rules half). It has no spot of its own: it shares the OX spot. */
export const hosScreen = defineClientGame({
  id: 'hos',
  spot: null,
  shareSpot: 'checkers',
  emptyText: 'หมากฮอสไทย · สองคน เติมบอทได้',
  Table: lazyTable(() => import('./Table').then((m) => m.HosTable)),
  rules: { Form: HosForm, lines: hosLines, summary: hosSummary },
});
