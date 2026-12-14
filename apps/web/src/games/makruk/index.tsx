import { lazyOf } from '../../lib/lazy';
import { defineClientGame } from '../kit';
import { MakrukForm, makrukLines, makrukSummary } from './rules';

/** The screen half of หมากรุกไทย (see packages/game-makruk for the rules half). It shares the OX spot with OX, ฮอส and chess. */
export const makrukScreen = defineClientGame({
  id: 'makruk',
  spot: null,
  emptyText: 'หมากรุกไทย · สองคน เติมบอทได้',
  Table: lazyOf(() => import('./Table').then((m) => m.MakrukTable)), // its own chunk, loaded when a table opens
  rules: { Form: MakrukForm, lines: makrukLines, summary: makrukSummary },
});
