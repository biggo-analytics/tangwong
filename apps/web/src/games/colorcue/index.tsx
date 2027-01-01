import { defineClientGame, lazyTable } from '../kit';
import { ColorCueForm, colorCueLines, colorCueSummary } from './rules';

/** The screen half of สีไหนเอ่ย (see packages/game-colorcue for the rules half). It opens from the side panel. */
export const colorCueScreen = defineClientGame({
  id: 'colorcue',
  spot: null,
  emptyText: 'สีไหนเอ่ย · 3 ถึง 8 คน ไม่ใช้บอท',
  Table: lazyTable(() => import('./Table').then((m) => m.ColorCueTable)),
  rules: { Form: ColorCueForm, lines: colorCueLines, summary: colorCueSummary },
});
