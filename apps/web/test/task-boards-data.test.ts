import { beforeEach, expect, it } from 'vitest';
import {
  attachError,
  boards,
  type Filter,
  findBoard,
  isMine,
  NO_FILTER,
  newBoard,
  nextItem,
  ownerAlert,
  placeCard,
  posBetween,
  search,
  storage,
  visible,
} from '../src/ui/tasks/data';

beforeEach(() => {
  storage.value = { usedMB: 410, globalMB: 3174 };
});
const b1 = () => findBoard('b1')!;
const f = (p: Partial<Filter>): Filter => ({ ...NO_FILTER, ...p });

it('filters by people and labels with "any" or "all" matching, counting open checklist items assigned to a person', () => {
  const k2 = b1().cards.find((k) => k.id === 'k2')!;
  expect(visible(k2, f({ who: ['มด'] }))).toBe(true);
  expect(visible(k2, f({ who: ['มด', 'ตุ่น'], mode: 'any' }))).toBe(true);
  expect(visible(k2, f({ who: ['มด', 'ตุ่น'], mode: 'all' }))).toBe(false);
  expect(visible(k2, f({ lbs: ['api'], due: ['late'] }))).toBe(true);
  // k1 is not Ming's card, but an open checklist item is
  const k1 = b1().cards.find((k) => k.id === 'k1')!;
  expect(visible(k1, f({ who: ['มด'] }))).toBe(true);
  expect(isMine(k1)).toBe(true);
});

it('searches every board with operators and negation', () => {
  expect(search('@มด due:overdue').map((h) => h.c.id)).toEqual(['k2']);
  expect(search('has:attachments').map((h) => h.c.id)).toEqual(['k1']);
  expect(search('-has:members board:Settlement').every((h) => h.c.who.length === 0)).toBe(true);
  expect(search('is:archived').every((h) => h.arch)).toBe(true);
  expect(search('is:archived board:Settlement').map((h) => h.c.title)).toContain('ทดลองกราฟแบบเก่า');
});

it('drops a card before another, logs it, and shows the soonest open checklist item on the front', () => {
  const b = b1();
  placeCard(b, 'k3', 'c2', 'k2', false);
  expect(b.cards.filter((k) => k.col === 'c2').map((k) => k.id)).toEqual(['k3', 'k2']);
  expect(b.cards.find((k) => k.id === 'k3')?.log[0]?.kind).toBe('reorder');
  expect(nextItem(b.cards.find((k) => k.id === 'k1')!)?.t).toBe('ใส่สีในกล่อง');
});

it('starts a board from another board: its columns, labels, fields and template cards', () => {
  const nb = newBoard('ใหม่', ['คุณ'], 'b1', 'members');
  expect(nb.cols.map((c) => c.name)).toEqual(b1().cols.map((c) => c.name));
  expect(nb.fields).toHaveLength(b1().fields.length);
  expect(nb.templates).toHaveLength(1);
  boards.value = boards.value.filter((x) => x.id !== nb.id);
});

it('refuses files over the limits, a full house and a system near its free tier, and alerts the owner at 70% and 90%', () => {
  const mb = (n: number) => n * 1_048_576;
  expect(attachError({ type: 'application/pdf', size: mb(11) })).toContain('10 MB');
  expect(attachError({ type: 'video/mp4', size: mb(90) })).toBe('');
  expect(attachError({ type: 'video/mp4', size: mb(101) })).toContain('100 MB');
  storage.value = { usedMB: 2040, globalMB: 3174 };
  expect(attachError({ type: 'application/pdf', size: mb(9) })).toContain('ลบไฟล์เก่า');
  storage.value = { usedMB: 410, globalMB: 9800 };
  expect(attachError({ type: 'image/png', size: mb(1) })).toContain('หยุดรับไฟล์ใหม่');
  storage.value = { usedMB: 410, globalMB: 7300 };
  expect(ownerAlert().level).toBe(70);
  storage.value = { usedMB: 410, globalMB: 9300 };
  expect(ownerAlert().level).toBe(90);
});

it('keeps fractional positions in step with the order of the lists (ADR 0038)', () => {
  expect(posBetween('a', 'b') > 'a' && posBetween('a', 'b') < 'b').toBe(true);
  expect(posBetween('a', 'a1') > 'a' && posBetween('a', 'a1') < 'a1').toBe(true);
  const b = b1();
  placeCard(b, 'k3', 'c2', 'k2', false);
  const col = b.cards.filter((k) => k.col === 'c2');
  expect(col.map((k) => k.pos)).toEqual([...col.map((k) => k.pos)].sort());
  expect(new Set(col.map((k) => k.pos)).size).toBe(col.length);
});
