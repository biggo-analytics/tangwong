import type { TkNotice } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { noticeInFilter } from '../src/lib/notices';
import { TASK_KINDS, TASK_LOOK, taskNoticeLines, taskNoticeTarget } from '../src/lib/task-notices';

const n = (over: Partial<TkNotice> = {}): TkNotice => ({
  id: 1,
  kind: 'assign',
  board: 4,
  card: 9,
  actor: 'u2',
  at: 1,
  read: false,
  ...over,
});

it('writes a bold name and what happened, with the board last', () => {
  expect(taskNoticeLines(n(), 'ตุ่น', 'งานทีม')).toEqual(['ตุ่น', 'มอบหมายงานให้คุณ · งานทีม']);
  expect(taskNoticeLines(n({ item: 5 }), 'ตุ่น', undefined)).toEqual(['ตุ่น', 'มอบหมายรายการเช็กลิสต์ให้คุณ']);
  expect(taskNoticeLines(n({ kind: 'mention' }), 'ตุ่น', 'บ')).toEqual(['ตุ่น', 'กล่าวถึงคุณในความคิดเห็น · บ']);
  expect(taskNoticeLines(n({ kind: 'update' }), undefined, undefined)).toEqual(['มีคน', 'อัปเดตการ์ดที่คุณติดตาม']);
  // the assistant of a meeting and a rule are not members, and are named all the same
  const meet = taskNoticeLines(n({ actor: 'sys:meet' }), undefined, 'งานทีม');
  expect(meet).toEqual(['ผู้ช่วยประชุม', 'มอบหมายงานให้คุณ · งานทีม']);
  expect(taskNoticeLines(n({ actor: 'sys:rule' }), undefined, undefined)[0]).toBe('ระบบอัตโนมัติ');
  // a due notice is the system's: one bold line, the board under it
  expect(taskNoticeLines(n({ kind: 'due', actor: '' }), undefined, 'งานทีม')).toEqual(['งานของคุณใกล้ครบกำหนด', 'งานทีม']);
});

it('goes to the board and the card, and has an icon and a switch for every kind', () => {
  expect(taskNoticeTarget(n())).toEqual({ k: 'task', board: 4, card: 9 });
  expect(Object.keys(TASK_LOOK).sort()).toEqual(['assign', 'due', 'mention', 'update']);
  expect(TASK_KINDS.map((k) => k[0]).sort()).toEqual(['assign', 'due', 'mention', 'update']);
});

it('keeps task notices out of the device list under every filter', () => {
  for (const f of ['all', 'msg', 'at', 'call', 'task'] as const)
    expect(noticeInFilter({ id: 1, text: 'x', at: 1, kind: 'dm' }, f)).toBe(f === 'all' || f === 'msg');
});
