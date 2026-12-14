import { lazyOf } from '../../lib/lazy';
import { defineClientGame } from '../kit';
import { PokForm, pokError, pokLines, stakeText } from './rules';

export const pokdengScreen = defineClientGame({
  id: 'pokdeng',
  spot: { act: 'sit-pok', x: 184, y: 186, dir: 'up' },
  emptyText: 'เสื่อหน้าพัดลม · ว่างทั้งวง เติมบอทได้',
  Table: lazyOf(() => import('./Table').then((m) => m.PokTable)), // its own chunk, loaded when a table opens
  rules: { Form: PokForm, lines: pokLines, summary: stakeText, error: pokError },
});
