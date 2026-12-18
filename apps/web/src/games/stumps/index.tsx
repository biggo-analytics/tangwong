import { defineClientGame, lazyTable } from '../kit';
import { StumpsForm, stumpsLines, stumpsSummary } from './rules';

/** The screen half of ตอไม้กลางป่า (see packages/game-stumps for the rules half). It opens from the side panel. */
export const stumpsScreen = defineClientGame({
  id: 'stumps',
  spot: null,
  emptyText: 'ตอไม้กลางป่า · 3 ถึง 6 คน เติมบอทได้',
  Table: lazyTable(() => import('./Table').then((m) => m.StumpsTable)),
  rules: { Form: StumpsForm, lines: stumpsLines, summary: stumpsSummary },
});
