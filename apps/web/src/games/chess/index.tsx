import { defineClientGame, lazyTable } from '../kit';
import { ChessForm, chessLines, chessSummary } from './rules';

/** The screen half of หมากรุกสากล (see packages/game-chess for the rules half). It shares the OX spot with OX and ฮอส. */
export const chessScreen = defineClientGame({
  id: 'chess',
  spot: null,
  shareSpot: 'checkers',
  emptyText: 'หมากรุกสากล · สองคน เติมบอทได้',
  Table: lazyTable(() => import('./Table').then((m) => m.ChessTable)),
  rules: { Form: ChessForm, lines: chessLines, summary: chessSummary },
});
