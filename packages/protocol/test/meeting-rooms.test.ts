import { safeParse } from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  isMeetRoomZone,
  isRoomZone,
  type Layout,
  meetRoomZones,
  PREFABS,
  parseMessage,
  prefabById,
  roomZone,
  SpaceClientSchema,
  STANDUP_REVIEW_MAX,
  StandupReviewSchema,
} from '../src';

it('accepts only a scoped preview or a non-empty edited Slack review with its revision', () => {
  const request = { sid: 12, room: 'rm9', id: 2, startedAt: 123456 };
  const preview = { ...request, action: 'preview' };
  const send = { ...request, action: 'send', revision: 'a'.repeat(43), text: '  แก้ไข\nแล้ว  ' };
  const check = (v: object) => safeParse(StandupReviewSchema, v);
  expect(check(preview).success).toBe(true);
  expect(check({ ...preview, ai: true }).output).toMatchObject({ ai: true });
  expect(check({ ...send, ai: 'yes' }).success).toBe(false);
  const window = { action: 'meeting-preview', sid: 12, room: 'meet', startedAt: 10, endedAt: 11 };
  expect(check(window).success).toBe(true);
  expect(check({ ...window, id: 1 }).success).toBe(false);
  expect(check({ ...window, channel: 'other' }).success).toBe(false);
  expect(check({ ...window, action: 'meeting-send' }).success).toBe(false);
  expect(check({ ...window, action: 'meeting-send', revision: send.revision, text: send.text }).success).toBe(true);
  expect(check({ ...preview, room: 'meet' }).success).toBe(true);
  expect(check(send).output).toMatchObject({ text: 'แก้ไข\nแล้ว' });
  for (const extra of [
    { uid: 'other' },
    { channel: 'other' },
    { room: 'rm0' },
    { room: 'yard' },
    { id: -1 },
    { sid: 0 },
    { startedAt: 0 },
    { text: ' ' },
    { text: 'a\0b' },
    { revision: '' },
    { text: 'ก'.repeat(STANDUP_REVIEW_MAX + 1) },
  ])
    expect(check({ ...send, ...extra }).success).toBe(false);
  expect(check({ ...preview, text: 'ส่ง' }).success).toBe(false);
});

const parse = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o }), 4000);
const room = (id: number, meet?: boolean) => ({ id, name: 'ห้อง', x: 0, y: 0, w: 14, h: 14, floor: 0, wall: 0, meet });
const layout = (rooms: ReturnType<typeof room>[]): Layout => ({ ver: 1, land: [], rooms, corridors: [] });

describe('the meeting template', () => {
  it('is a ready-made room marked as a meeting room, with a long table, 8 chairs and a whiteboard; the others are not', () => {
    const p = prefabById('meeting')!;
    expect(p.meeting).toBe(true);
    expect(p.private).toBeUndefined();
    expect([p.w, p.h]).toEqual([14, 14]);
    expect(p.pieces.filter((q) => q.item === 'meeting-table')).toHaveLength(2);
    expect(p.pieces.filter((q) => q.item === 'office-chair-grey')).toHaveLength(8);
    expect(p.pieces.some((q) => q.item === 'blank-board')).toBe(true);
    expect(PREFABS.filter((q) => q.meeting && !/-cl?$/.test(q.id)).map((q) => q.id)).toEqual([
      'meeting',
      'farm-meeting',
      'space-meeting',
    ]);
  });
});

describe('meeting rooms of a layout', () => {
  const l = layout([room(1), room(2, true), room(3, false), room(4, true)]);
  it('are the built rooms marked meet, by zone id', () => {
    expect(meetRoomZones(l)).toEqual([roomZone(2), roomZone(4)]);
    expect(isMeetRoomZone(l, 'rm2')).toBe(true);
    expect(isMeetRoomZone(l, 'rm1')).toBe(false);
    expect(isMeetRoomZone(l, 'rm3')).toBe(false);
    expect(isMeetRoomZone(l, 'rm9')).toBe(false);
  });
  it('do not include the built-in meeting room, which is not a built room', () => {
    expect(isMeetRoomZone(l, 'meet')).toBe(false);
    expect(meetRoomZones(layout([]))).toEqual([]);
  });
});

describe('meeting messages name their room', () => {
  it('may carry the built-in room or a built room, and older messages without one still parse', () => {
    expect(parse({ t: 'mt.chat', text: 'hi' }).ok).toBe(true);
    for (const room of ['meet', 'rm1', 'rm42']) {
      for (const m of [
        { t: 'mt.chat', text: 'hi' },
        { t: 'mt.lock', on: true },
        { t: 'mt.knock' },
        { t: 'mt.answer', sid: 3, allow: true },
        { t: 'mt.wb.sync' },
        { t: 'mt.wb.clear' },
        { t: 'mt.start', shuffle: false, secs: 60 },
        { t: 'mt.hand', up: true },
        { t: 'mt.add', list: 'agenda', text: 'หัวข้อ', who: '' },
        { t: 'mt.chat.sync' },
      ]) {
        const r = parse({ ...m, room });
        expect(r.ok, `${m.t} in ${room}`).toBe(true);
        if (r.ok) expect((r.msg as { room?: string }).room).toBe(room);
      }
    }
  });
  it('refuse a room that is not a zone id', () => {
    for (const room of ['yard', 'whisper', 'rm', 'rmx', 'rm1;', '', 'MEET', 7])
      expect(parse({ t: 'mt.chat', text: 'hi', room }).ok, String(room)).toBe(false);
  });
  it('refuse a second way to write a room: its lock and pass are kept under its one name', () => {
    for (const room of ['rm0', 'rm01', 'rm007', `rm${'9'.repeat(16)}`]) {
      expect(parse({ t: 'mt.chat', text: 'hi', room }).ok, room).toBe(false);
      expect(isRoomZone(room), room).toBe(false);
    }
  });
});

it('accepts ordinary transcript requests and bounded downloads with new unique tokens', () => {
  const m = { t: 'mt.transcript.sync', room: 'rm2', before: 5 };
  const download = { token: crypto.randomUUID(), from: 0, until: 12345 };
  expect(parse(m).ok).toBe(true);
  expect(parse({ ...m, download }).ok).toBe(true);
  for (const change of [{ token: 'not-a-token' }, { from: -1 }, { until: 1.25 }, { until: 0 }])
    expect(parse({ ...m, download: { ...download, ...change } }).ok).toBe(false);
});
