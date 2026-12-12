import { lazyOf } from '../../lib/lazy';
import { defineClientGame } from '../kit';
import { HosForm, hosLines, hosSummary } from './rules';

/** The screen half of หมากฮอส (see packages/game-hos for the rules half). It has no spot of its own: it shares the OX spot. */
export const hosScreen = defineClientGame({
  id: 'hos',
  spot: null,
  emptyText: 'หมากฮอสไทย · สองคน เติมบอทได้',
  Table: lazyOf(() => import('./Table').then((m) => m.HosTable)), // its own chunk, loaded when a table opens
  rules: { Form: HosForm, lines: hosLines, summary: hosSummary },
});
