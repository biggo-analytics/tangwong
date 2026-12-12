import { lazyOf } from '../../lib/lazy';
import { defineClientGame } from '../kit';
import { ChessForm, chessLines, chessSummary } from './rules';

/** The screen half of หมากรุกสากล (see packages/game-chess for the rules half). It shares the OX spot with OX and ฮอส. */
export const chessScreen = defineClientGame({
  id: 'chess',
  spot: null,
  emptyText: 'หมากรุกสากล · สองคน เติมบอทได้',
  Table: lazyOf(() => import('./Table').then((m) => m.ChessTable)), // its own chunk, loaded when a table opens
  rules: { Form: ChessForm, lines: chessLines, summary: chessSummary },
});
