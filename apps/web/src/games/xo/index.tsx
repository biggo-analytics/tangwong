import { defineClientGame } from '../kit';
import { XoForm, xoLines, xoSummary } from './rules';
import { XoTable } from './Table';

/** The screen half of โอเอ็กซ์ (see packages/game-xo for the rules half). */
export const xoScreen = defineClientGame({
  id: 'xo',
  // the map zone keeps its old id `checkers` (ลานโอเอ็กซ์ on the map)
  spot: { act: 'checkers', x: 342, y: 304, dir: 'up' },
  emptyText: 'ลานโอเอ็กซ์ใต้ถุน · สองคน เติมบอทได้',
  Table: XoTable,
  rules: { Form: XoForm, lines: xoLines, summary: xoSummary },
});
