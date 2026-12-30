import { beforeEach, expect, it } from 'vitest';
import { HouseSession } from '../src/lib/house';
import {
  addDmMessage,
  addRoomMessage,
  loadNotices,
  NOTICE_MAX,
  type Notice,
  noticeAgo,
  noticeDay,
  noticeInFilter,
  noticeIsAbout,
  noticesKey,
  saveNotices,
  unreadCount,
  withoutJoins,
  withoutPerson,
  writeJoinNotices,
} from '../src/lib/notices';
import { forgetHouse, me } from '../src/lib/store';

const n = (id: number, o: Partial<Notice> = {}): Notice => ({
  id,
  text: `n${id}`,
  at: Date.now() - 1000 + id,
  kind: 'info',
  ...o,
});
const ids = () => {
  let i = 100;
  return () => ++i;
};
beforeEach(() => localStorage.clear());

it('keeps the last 30 notices per house and reads them back', () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    n(i + 1, { read: i % 2 === 0, target: { k: 'conv', ch: 2, id: 9 } }),
  );
  saveNotices('a', 'u1', many);
  expect(loadNotices('a', 'u1')).toHaveLength(NOTICE_MAX);
  expect(loadNotices('a', 'u1')[0]).toMatchObject({ id: 1, read: true, target: { k: 'conv', ch: 2, id: 9 } });
  expect(loadNotices('b', 'u1')).toEqual([]);
});

it('drops damaged or unknown entries instead of failing', () => {
  localStorage.setItem(
    noticesKey('a', 'u1'),
    JSON.stringify([n(1), { id: 'x' }, n(2, { kind: 'bogus' as never }), null, n(3)]),
  );
  expect(loadNotices('a', 'u1').map((x) => x.id)).toEqual([1, 3]);
  localStorage.setItem(noticesKey('a', 'u1'), '{not json');
  expect(loadNotices('a', 'u1')).toEqual([]);
  localStorage.setItem(noticesKey('a', 'u1'), JSON.stringify({ not: 'a list' }));
  expect(loadNotices('a', 'u1')).toEqual([]);
});

it('leaving a house removes its notices', () => {
  me.value = { uid: 'u1', name: 'x' } as never;
  saveNotices('a', 'u1', [n(1)]);
  saveNotices('b', 'u1', [n(2)]);
  forgetHouse('a');
  expect(loadNotices('a', 'u1')).toEqual([]);
  expect(loadNotices('b', 'u1')).toHaveLength(1);
});

it('counts what is unread', () => {
  expect(unreadCount([n(1), n(2, { read: true }), n(3)])).toBe(2);
  expect(unreadCount([])).toBe(0);
});

it('puts room messages into one notice per room and starts a new one after it was read', () => {
  const next = ids();
  const room = { ch: 0, name: 'ห้องรวม' };
  let list: Notice[] = [n(1)];
  for (let i = 0; i < 5; i++) list = addRoomMessage(list, room, 1000 + i, next);
  expect(list.map((x) => x.text)).toEqual(['ห้องรวม · 5 ข้อความใหม่', 'n1']);
  expect(list[0]).toMatchObject({ kind: 'room', count: 5, at: 1004, target: { k: 'conv', ch: 0 } });
  // another room is its own notice, on top
  list = addRoomMessage(list, { ch: 3, name: 'ห้องงาน' }, 2000, next);
  expect(list.map((x) => x.text).slice(0, 2)).toEqual(['ห้องงาน · 1 ข้อความใหม่', 'ห้องรวม · 5 ข้อความใหม่']);
  // read, then a new message makes a fresh notice
  list = list.map((x) => (x.kind === 'room' && x.target?.k === 'conv' && x.target.ch === 0 ? { ...x, read: true } : x));
  list = addRoomMessage(list, room, 3000, next);
  expect(list[0]!.text).toBe('ห้องรวม · 1 ข้อความใหม่');
  expect(list[0]!.read).toBeFalsy();
  expect(list.filter((x) => x.kind === 'room')).toHaveLength(3);
});

it('does not grow past 30 when messages keep coming', () => {
  const next = ids();
  let list: Notice[] = Array.from({ length: 30 }, (_, i) => n(i + 1));
  list = addRoomMessage(list, { ch: 1, name: 'x' }, 5, next);
  expect(list).toHaveLength(NOTICE_MAX);
  expect(list[0]!.kind).toBe('room');
});

it('puts private messages from one person into one notice', () => {
  const next = ids();
  let list: Notice[] = [];
  list = addDmMessage(list, { uid: 'u', name: 'ตุ่น' }, 1, next);
  expect(list[0]!.text).toBe('ตุ่น ส่งข้อความส่วนตัวถึงคุณ');
  list = addDmMessage(list, { uid: 'u', name: 'ตุ่น' }, 2, next);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ count: 2, who: 'ตุ่น', text: 'ตุ่น ส่งข้อความส่วนตัวถึงคุณ · 2 ข้อความ' });
  expect(noticeIsAbout(list[0]!, { dm: 'u' })).toBe(true);
  expect(noticeIsAbout(list[0]!, { dm: 'v' })).toBe(false);
  expect(noticeIsAbout(list[0]!, { ch: 0 })).toBe(false);
});

it('sorts notices under the filter chips', () => {
  const k = (kind: Notice['kind']) => n(1, { kind });
  expect(['dm', 'room'].every((x) => noticeInFilter(k(x as never), 'msg'))).toBe(true);
  expect(['mention', 'reply'].every((x) => noticeInFilter(k(x as never), 'at'))).toBe(true);
  expect(['knock', 'missed', 'invite'].every((x) => noticeInFilter(k(x as never), 'call'))).toBe(true);
  expect(noticeInFilter(k('join'), 'msg') || noticeInFilter(k('join'), 'at') || noticeInFilter(k('join'), 'call')).toBe(
    false,
  );
  expect(noticeInFilter(k('join'), 'all')).toBe(true);
});

it('names the day and the age from the clock it is given', () => {
  const noon = new Date(2026, 11, 24, 12, 0).getTime();
  const h = 3600_000;
  expect(noticeDay(noon - 3 * h, noon)).toBe('วันนี้');
  expect(noticeDay(noon - 20 * h, noon)).toBe('เมื่อวาน');
  expect(noticeDay(noon - 72 * h, noon)).not.toMatch(/วันนี้|เมื่อวาน/);
  expect(noticeAgo(noon - 20_000, noon)).toBe('เมื่อกี้');
  expect(noticeAgo(noon - 5 * 60_000, noon)).toBe('5 นาที');
  expect(noticeAgo(noon - 2 * h, noon)).toBe('2 ชม.');
});

it('keeps one list per account, and keeps it after sign-out', () => {
  saveNotices('a', 'u1', [n(1)]);
  saveNotices('a', 'u2', [n(2), n(3)]);
  expect(loadNotices('a', 'u1').map((x) => x.id)).toEqual([1]);
  expect(loadNotices('a', 'u2').map((x) => x.id)).toEqual([2, 3]);
  expect(loadNotices('a', 'u1').map((x) => x.id)).toEqual([1]);
  expect(loadNotices('a', 'u2')).toHaveLength(2);
});

it('drops the notices about a person who erased their data', () => {
  const list = [
    n(1, { uid: 'gone' }),
    n(2, { kind: 'dm', target: { k: 'conv', dm: 'gone' } }),
    n(3, { target: { k: 'conv', dm: 'other' } }),
    n(4),
  ];
  expect(withoutPerson(list, 'gone').map((x) => x.id)).toEqual([3, 4]);
});

it('drops notices older than a week when it loads them', () => {
  const now = 10 * 86_400_000;
  saveNotices('a', 'u1', [n(1, { at: now - 1000 }), n(2, { at: now - 8 * 86_400_000 })]);
  expect(loadNotices('a', 'u1', now).map((x) => x.id)).toEqual([1]);
  expect(JSON.parse(localStorage.getItem(noticesKey('a', 'u1'))!)).toEqual([expect.objectContaining({ id: 1 })]);
});

it('never saves a notice marked for this visit only', () => {
  const h = new HouseSession('tmp', 'u1');
  h.notify('บอย มอบห้องให้คุณ', 'info', { temp: true });
  h.notify('Daily standup', 'event');
  expect(h.notices.value).toHaveLength(2);
  expect(loadNotices('tmp', 'u1').map((x) => x.text)).toEqual(['Daily standup']);
});

it('keeps an unidentified caller in this visit only, but a DM with an erasable peer can persist', () => {
  const h = new HouseSession('tmp', 'u1');
  h.notify('บอย เรียกคุณ', 'knock', { who: 'บอย', uid: undefined });
  expect(h.notices.value).toHaveLength(1);
  expect(loadNotices('tmp', 'u1')).toEqual([]);
  const dm = addDmMessage(h.notices.value, { name: 'นก', uid: 'u2' }, Date.now(), ids());
  saveNotices('tmp', 'u1', dm);
  expect(loadNotices('tmp', 'u1')).toEqual([dm[0]]);
});

it('keeps a board note target, and drops a damaged one', () => {
  const good = n(1, { kind: 'reply', who: 'บอย', uid: 'u2', target: { k: 'note', id: 7 } });
  const bad = n(2, { kind: 'reply', who: 'บอย', uid: 'u2', target: { k: 'note', id: 'x' } as never });
  saveNotices('a', 'u1', [good, bad]);
  expect(loadNotices('a', 'u1')).toEqual([good]);
});

it('takes only the join notices out', () => {
  const list = [n(1, { kind: 'join' }), n(2, { kind: 'knock' }), n(3, { kind: 'join', read: true }), n(4)];
  expect(withoutJoins(list).map((x) => x.id)).toEqual([2, 4]);
});

it('keeps join notices out of the bell while they are switched off, per account and house', () => {
  saveNotices('a', 'u1', [n(1, { kind: 'join' }), n(2)]);
  const house = new HouseSession('a', 'u1');
  expect(house.joinNotices.value).toBe(true);
  house.setJoinNotices(false);
  expect(house.notices.value.map((x) => x.id)).toEqual([2]);
  expect(loadNotices('a', 'u1').map((x) => x.id)).toEqual([2]);
  house.close();
  expect(new HouseSession('a', 'u1').joinNotices.value).toBe(false);
  expect(new HouseSession('b', 'u1').joinNotices.value).toBe(true);
  expect(new HouseSession('a', 'u2').joinNotices.value).toBe(true);
  // one saved again by an older tab does not come back
  saveNotices('a', 'u1', [n(3, { kind: 'join' })]);
  expect(loadNotices('a', 'u1')).toEqual([]);
  me.value = { uid: 'u1', name: 'x' } as never;
  writeJoinNotices('a', 'u1', false);
  forgetHouse('a');
  expect(new HouseSession('a', 'u1').joinNotices.value).toBe(true);
});
