import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  AWAY_MIN_MS,
  awayDue,
  awayRows,
  awaySince,
  readSnap,
  snapKey,
  snapOf,
  whenText,
  writeSnap,
} from '../src/lib/away';
import { AwayCard } from '../src/ui/AwayCard';

const NOW = Date.parse('2026-12-25T10:00:00Z');
const H = 3_600_000;
const SINCE = NOW - 14 * H;
const note = (o: Record<string, unknown>) =>
  ({ id: 1, uid: 'u2', name: 'แพรว', text: 'นัดกินข้าว', color: 0, at: NOW - H, ...o }) as never;
const act_ = (o: Record<string, unknown>) =>
  ({
    id: 1,
    type: 'mention',
    actor: 'u2',
    ch: 0,
    at: NOW - H,
    read: false,
    msg: { id: 9, uid: 'u2', name: 'ตุ่น', text: 'hi', at: NOW - H },
    ...o,
  }) as never;
const vote = (o: Record<string, unknown>) =>
  ({
    id: 1,
    type: 'choice',
    title: 'ปาร์ตี้ปีใหม่วันไหนดี',
    by: 'x',
    at: NOW - H,
    closeAt: NOW + 20 * H,
    own: false,
    multi: false,
    named: false,
    voters: 0,
    options: [{ id: 1, text: 'a', count: 0, voted: false }],
    ...o,
  }) as never;
const input = (o: Record<string, unknown> = {}) => ({
  uid: 'me',
  now: NOW,
  since: SINCE,
  act: [],
  notes: [],
  votes: [],
  events: [],
  snap: null,
  when: (at: number) => `t${at - NOW}`,
  ...o,
});

beforeEach(() => localStorage.clear());

it('shows the card only after more than three hours away, and only when something happened', () => {
  expect(awayDue(0, NOW)).toBe(false);
  expect(awayDue(NOW - AWAY_MIN_MS, NOW)).toBe(false);
  expect(awayDue(NOW - AWAY_MIN_MS - 1, NOW)).toBe(true);
  expect(awayRows(input() as never)).toEqual([]);
});

it('puts what is about me first: mentions, replies, comments on my notes, then votes, events and notes', () => {
  const rows = awayRows(
    input({
      act: [
        act_({}),
        act_({ id: 2, actor: 'u3', msg: { id: 10, uid: 'u3', name: 'มด', text: 'x', at: NOW - H } }),
        act_({ id: 3, type: 'reply' }),
      ],
      notes: [
        note({ id: 5, uid: 'me', text: 'นัดกินข้าวปีใหม่', comments: 5, at: SINCE - H }),
        note({ id: 6, pics: ['f1'], at: NOW - 2 * H }),
        note({ id: 7, at: NOW - 3 * H, pinned: true }),
      ],
      votes: [vote({})],
      events: [
        {
          id: 1,
          uid: 'u2',
          name: 'x',
          game: 'pok',
          at: NOW + 24 * H,
          note: 'ป๊อกเด้ง',
          rsvp: { a: 'yes', b: 'yes', c: 'maybe' },
        },
      ],
      snap: { comments: { 5: 2 }, pinned: [] },
    }) as never,
  );
  expect(rows.map((r) => r.key)).toEqual(['mention', 'reply', 'comments', 'votes', 'events', 'notes']);
  expect(rows.filter((r) => r.mine).map((r) => r.key)).toEqual(['mention', 'reply', 'comments']);
  expect(rows[0]).toMatchObject({ title: 'มีคน @ ถึงคุณ 2 ครั้ง', sub: 'ตุ่น มด', target: { k: 'conv', ch: 0, id: 9 } });
  expect(rows[2]).toMatchObject({ title: 'ความคิดเห็นในโน้ตของคุณ 3', target: { k: 'note', id: 5 } });
  expect(rows[3]).toMatchObject({ title: 'โหวตที่ยังไม่ได้โหวต 1 อัน', target: { k: 'tab', tab: 'poll' } });
  expect(rows[3]?.sub).toContain('ปิด t');
  expect(rows[4]).toMatchObject({ title: 'นัดวง t86400000', sub: '"ป๊อกเด้ง" · ไป 2 คน', target: { k: 'events' } });
  expect(rows[5]).toMatchObject({ title: 'โน้ตใหม่บนบอร์ด 2', sub: 'มีรูป 1 · ปักหมุดใหม่ 1' });
});

it('leaves out what is read, mine, closed, answered, far away or declined', () => {
  const rows = awayRows(
    input({
      act: [act_({ read: true }), act_({ at: SINCE - 1 })],
      notes: [note({ uid: 'me', comments: 4 }), note({ id: 2, at: SINCE - 1 })],
      votes: [
        vote({ closedAt: NOW - 1 }),
        vote({ id: 2, options: [{ id: 1, text: 'a', count: 1, voted: true }] }),
        vote({ id: 3, type: 'signup', joined: true, entries: [] }),
        vote({ id: 4, type: 'ask', questions: [] }),
        vote({ id: 5, closeAt: NOW - 1 }),
      ],
      events: [
        { id: 1, uid: 'u', name: 'x', game: 'pok', at: NOW + 72 * H, note: '', rsvp: {} },
        { id: 2, uid: 'u', name: 'x', game: 'pok', at: NOW + H, note: '', rsvp: { me: 'no' } },
        { id: 3, uid: 'u', name: 'x', game: 'pok', at: NOW - H, note: '', rsvp: {} },
      ],
      snap: { comments: { 1: 4 }, pinned: [] },
    }) as never,
  );
  expect(rows).toEqual([]);
});

it('without a snapshot (the first visit after this feature) it says nothing about comments or pins', () => {
  const rows = awayRows(
    input({
      notes: [note({ id: 5, uid: 'me', comments: 5, at: SINCE - H }), note({ id: 7, at: SINCE - H, pinned: true })],
    }) as never,
  );
  expect(rows).toEqual([]);
});

it('says how many events and one new note by its words, and pinned-only notes by their count', () => {
  const rows = awayRows(
    input({
      events: [
        { id: 1, uid: 'u', name: 'x', game: 'pok', at: NOW + H, note: '', rsvp: {} },
        { id: 2, uid: 'u', name: 'x', game: 'pok', at: NOW + 2 * H, note: 'b', rsvp: {} },
      ],
      notes: [note({ id: 7, at: SINCE - H, pinned: true }), note({ id: 8, at: NOW - H, text: 'ใครมีสายชาร์จ' })],
      snap: { comments: {}, pinned: [] },
    }) as never,
  );
  expect(rows.find((r) => r.key === 'events')?.title).toBe('นัดวงใน 2 วันนี้ 2 นัด');
  expect(rows.find((r) => r.key === 'notes')?.sub).toBe('ปักหมุดใหม่ 1 · "ใครมีสายชาร์จ"');
  const pinnedOnly = awayRows(
    input({ notes: [note({ id: 7, at: SINCE - H, pinned: true })], snap: { comments: {}, pinned: [] } }) as never,
  );
  expect(pinnedOnly[0]?.title).toBe('ปักหมุดใหม่บนบอร์ด 1');
});

it('keeps only counts and ids of my notes on this device, per account and house', () => {
  const notes = [note({ id: 5, uid: 'me', comments: 2 }), note({ id: 6, uid: 'u2', comments: 9, pinned: true })];
  expect(snapOf('me', notes)).toEqual({ comments: { 5: 2 }, pinned: [6] });
  expect(readSnap('me', 'h')).toBeNull();
  writeSnap('me', 'h', notes);
  expect(localStorage.getItem(snapKey('me', 'h'))).toBe('{"comments":{"5":2},"pinned":[6]}');
  expect(readSnap('me', 'h')).toEqual({ comments: { 5: 2 }, pinned: [6] });
  expect(readSnap('other', 'h')).toBeNull();
  localStorage.setItem(snapKey('me', 'bad'), '{"comments":1}');
  expect(readSnap('me', 'bad')).toBeNull();
});

it('words times in days and hours', () => {
  expect(whenText(NOW + 24 * H, NOW)).toMatch(/^พรุ่งนี้ /);
  expect(whenText(NOW - 24 * H, NOW)).toMatch(/^เมื่อวาน /);
  expect(whenText(NOW, NOW)).toMatch(/^วันนี้ /);
  expect(whenText(NOW + 5 * 24 * H, NOW)).not.toMatch(/^(วันนี้|พรุ่งนี้|เมื่อวาน) /);
  expect(awaySince(NOW - 14 * H, NOW)).toContain('14 ชั่วโมงก่อน');
  expect(awaySince(NOW - 72 * H, NOW)).toContain('3 วันก่อน');
});

const host = document.createElement('div');
beforeEach(() => document.body.append(host));
afterEach(() => {
  act(() => render(null, host));
  host.remove();
});

it('the card lists the rows, goes to a row and closes, and ดูทีหลัง closes it', () => {
  const onGo = vi.fn();
  const onClose = vi.fn();
  const rows = awayRows(input({ act: [act_({})], votes: [vote({})] }) as never);
  act(() =>
    render(<AwayCard rows={rows} ago="เมื่อวาน 18:20 · 14 ชั่วโมงก่อน" sheet={false} onGo={onGo} onClose={onClose} />, host),
  );
  const btns = [...document.querySelectorAll<HTMLElement>('.aw-row')];
  expect(btns).toHaveLength(2);
  act(() => void btns[0]?.click());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onGo).toHaveBeenCalledWith({ k: 'conv', ch: 0, id: 9 });
  act(() => void [...document.querySelectorAll('button')].find((b) => b.textContent === 'ดูทีหลัง')?.click());
  expect(onClose).toHaveBeenCalledTimes(2);
});
