import { defineClientGame } from '../kit';
import { PokForm, pokError, pokLines, stakeText } from './rules';
import { PokTable } from './Table';

export const pokdengScreen = defineClientGame({
  id: 'pokdeng',
  spot: { act: 'sit-pok', x: 184, y: 186, dir: 'up' },
  emptyText: 'เสื่อหน้าพัดลม · ว่างทั้งวง เติมบอทได้',
  Table: PokTable,
  rules: { Form: PokForm, lines: pokLines, summary: stakeText, error: pokError },
});
