import { defineClientGame } from '../kit';
import { ChessForm, chessLines, chessSummary } from './rules';
import { ChessTable } from './Table';

/** The screen half of หมากรุกสากล (see packages/game-chess for the rules half). It shares the OX spot with OX and ฮอส. */
export const chessScreen = defineClientGame({
  id: 'chess',
  spot: null,
  emptyText: 'หมากรุกสากล · สองคน เติมบอทได้',
  Table: ChessTable,
  rules: { Form: ChessForm, lines: chessLines, summary: chessSummary },
});
