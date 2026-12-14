import { lazyOf } from '../../lib/lazy';
import { defineClientGame, fmt } from '../kit';
import { DummyForm, dummyLines } from './rules';

export const dummyScreen = defineClientGame({
  id: 'dummy',
  spot: { act: 'sit-dummy', x: 330, y: 160, dir: 'up' },
  emptyText: 'แคร่ไม้ไผ่ · 2–4 คน เติมบอทได้',
  Table: lazyOf(() => import('./Table').then((m) => m.DummyTable)), // its own chunk, loaded when a table opens
  rules: { Form: DummyForm, lines: dummyLines, summary: (r) => `เล่นถึง ${fmt(r.target)} แต้ม · ไม่ใช้ชิป` },
});
