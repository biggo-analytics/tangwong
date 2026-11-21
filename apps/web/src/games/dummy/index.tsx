import { defineClientGame, fmt } from '../kit';
import { DummyForm, dummyLines } from './rules';
import { DummyTable } from './Table';

export const dummyScreen = defineClientGame({
  id: 'dummy',
  spot: { act: 'sit-dummy', x: 330, y: 160, dir: 'up' },
  emptyText: 'แคร่ไม้ไผ่ · 2–4 คน เติมบอทได้',
  Table: DummyTable,
  rules: { Form: DummyForm, lines: dummyLines, summary: (r) => `เล่นถึง ${fmt(r.target)} แต้ม · ไม่ใช้ชิป` },
});
