import { safeParse } from 'valibot';
import { expect, it } from 'vitest';
import { SpaceClientSchema, type WorkAction } from '../src';

const check = (action: unknown, req = 4) => safeParse(SpaceClientSchema, { v: 1, t: 'work', req, action }).success;
const id = '6a743236-9841-45a0-8604-d157bcdbecf1';
const base = { id, revision: 1 };
const plan = { kind: 'create', id, zone: 'rm39', title: 'ทดสอบ', due: '2026-12-19', blocker: '' } as const;
it('accepts daily work requests without relying on actor or client clock fields', () => {
  const actions: WorkAction[] = [
    plan,
    { ...plan, dueTime: '16:30' },
    { ...plan, incident: true, zone: 'meet' },
    { kind: 'list' },
    { kind: 'history', id },
    { kind: 'get', id },
    { kind: 'find', q: 'iOS' },
    {
      kind: 'report',
      ...base,
      status: 'blocked',
      result: 'ยังไม่สำเร็จ',
      remaining: 'แก้ไข',
      blocker: 'รอ\nทดสอบ',
      due: '',
    },
    { kind: 'ask', ...base, help: 'ช่วยตรวจ', target: 'a' },
    { kind: 'handoff', ...base, note: 'รับช่วงต่อ', target: 'b' },
  ];
  for (const action of actions) expect(check(action)).toBe(true);
  for (const kind of ['cancel', 'carry', 'accept', 'release', 'reopen', 'remove', 'decline', 'takeover', 'withdraw'])
    expect(check({ kind, ...base })).toBe(true);
});
it('rejects forged actors, invalid revisions, zones, payload sizes and dates', () => {
  for (const input of [
    { ...plan, owner: 'x' },
    { ...plan, zone: 'private' },
    { ...plan, due: 'tomorrow' },
    { ...plan, dueTime: '24:02' },
    { ...plan, dueTime: '08:60' },
    { ...plan, title: 'x'.repeat(141) },
    { ...plan, id: 'bad' },
    { ...plan, blocker: 'b'.repeat(301) },
    { kind: 'ask', ...base, help: 'ok', by: 'a' },
    { kind: 'find', q: '  ' },
    { kind: 'accept', id, revision: 0 },
    { kind: 'handoff', ...base, target: '', note: 'ok' },
  ])
    expect(check(input)).toBe(false);
  expect(check(plan, -1)).toBe(false);
});
