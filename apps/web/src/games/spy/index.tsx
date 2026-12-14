import { lazyOf } from '../../lib/lazy';
import { defineClientGame } from '../kit';
import { SpyForm, spyLines, spySummary } from './rules';

/** The screen half of หาสายลับ (see packages/game-spy for the rules half). It has no spot on the map: it opens from the side panel. */
export const spyScreen = defineClientGame({
  id: 'spy',
  spot: null,
  emptyText: 'หาสายลับ · 3 ถึง 8 คน เติมบอทได้',
  Table: lazyOf(() => import('./Table').then((m) => m.SpyTable)), // its own chunk, loaded when a table opens
  rules: { Form: SpyForm, lines: spyLines, summary: spySummary },
});
