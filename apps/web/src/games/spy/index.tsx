import { defineClientGame, lazyTable } from '../kit';
import { SpyForm, spyLines, spySummary } from './rules';

/** The screen half of หาสายลับ (see packages/game-spy for the rules half). It has no spot on the map: it opens from the side panel. */
export const spyScreen = defineClientGame({
  id: 'spy',
  spot: null,
  emptyText: 'หาสายลับ · 3 ถึง 8 คน เติมบอทได้',
  Table: lazyTable(() => import('./Table').then((m) => m.SpyTable)),
  rules: { Form: SpyForm, lines: spyLines, summary: spySummary },
});
