import { defineClientGame, fmt, lazyTable } from '../kit';
import { DummyForm, dummyLines } from './rules';

export const dummyScreen = defineClientGame({
  id: 'dummy',
  spot: { act: 'sit-dummy', x: 330, y: 160, dir: 'up' },
  emptyText: 'แคร่ไม้ไผ่ · 2–4 คน เติมบอทได้',
  Table: lazyTable(() => import('./Table').then((m) => m.DummyTable)),
  rules: { Form: DummyForm, lines: dummyLines, summary: (r) => `เล่นถึง ${fmt(r.target)} แต้ม · ไม่ใช้ชิป` },
});
