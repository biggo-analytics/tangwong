import { defineClientGame, lazyTable } from '../kit';
import { MakrukForm, makrukLines, makrukSummary } from './rules';

/** The screen half of หมากรุกไทย (see packages/game-makruk for the rules half). It shares the OX spot with OX, ฮอส and chess. */
export const makrukScreen = defineClientGame({
  id: 'makruk',
  spot: null,
  shareSpot: 'checkers',
  emptyText: 'หมากรุกไทย · สองคน เติมบอทได้',
  Table: lazyTable(() => import('./Table').then((m) => m.MakrukTable)),
  rules: { Form: MakrukForm, lines: makrukLines, summary: makrukSummary },
});
