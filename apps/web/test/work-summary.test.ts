import { applyWork, type WorkItem } from '@tangwong/meeting';
import { expect, it } from 'vitest';
import { dueLabel, eventLine, incidentDraft, pendingEvening, workBrief, workQuery } from '../src/lib/work-summary';

const by = { uid: 'owner', name: 'ต้น' };
const now = Date.parse('2026-12-31T17:05:00Z');
const r = applyWork(
  null,
  { kind: 'create', id: '1', title: 'iOS', due: '', zone: 'meet', blocker: 'ไม่มีสิทธิ์', incident: true },
  { by, now },
);
const item = (r.ok && r.item) as WorkItem;
const e = { by, kind: 'create' as const, at: now, item };
it('keeps the agreed time separate from closure and checks for a Bangkok afternoon report', () => {
  const due = '2027-01-01';
  const morning = { ...item, due, dueTime: '16:30', reportDay: due, reportedAt: Date.parse('2027-01-01T04:59:00Z') };
  expect(dueLabel(morning)).toContain('16:30 น.');
  expect(pendingEvening(morning, due)).toBe(true);
  const updated = { ...morning, reportedAt: morning.reportedAt + 60000 };
  expect(pendingEvening(updated, due)).toBe(false);
  expect(pendingEvening(updated, '2027-01-02')).toBe(true);
  const done = { ...morning, status: 'done' as const, closedAt: Date.parse('2027-01-01T08:30:00Z') };
  expect(pendingEvening(done, due)).toBe(false);
  expect(workBrief([done], due)).toContain('ปิดงาน 1 ม.ค. 15:30 น.');
});
it('extracts Thai question keywords across a Bangkok year boundary', () => {
  expect(workQuery('เดือนก่อนเคยเจอปัญหา iOS ไหม ใครแก้ และแก้อย่างไร', '2027-01-01')).toEqual({
    q: 'iOS',
    month: '2026-12',
  });
  expect(workQuery('เดือนนี้ API   DNS', '2027-01-01')).toEqual({ q: 'API DNS', month: '2027-01' });
  expect(workQuery('เคยเจอปัญหานี้ไหม', '2027-01-01').q).toBe('');
  expect(workQuery('กราฟ', '2027-01-01').month).toBeUndefined();
});
it('preserves impact and unresolved events without inventing a root cause', () => {
  expect(incidentDraft(item, [e])).toContain('เปิดเหตุ · iOS · ผลกระทบ ไม่มีสิทธิ์');
  const done = {
    ...item,
    due: '2027-01-01',
    status: 'done' as const,
    closedAt: now,
    result: 'เปลี่ยนสิทธิ์',
    remaining: 'ตรวจ',
  };
  expect(incidentDraft(done, [e, { ...e, kind: 'report', item: done }])).toContain('ปิดเหตุ · 1 ม.ค. 00:05');
  const active = {
    ...item,
    incident: false,
    planDay: '2027-01-02',
    help: 'ตรวจ',
    target: by,
    handoff: { target: by, note: 'ต่อ' },
  };
  for (const kind of ['create', 'ask', 'carry', 'handoff', 'report'] as const)
    expect(eventLine({ ...e, kind, item: active })).toContain('ต้น');
  const brief = workBrief([active, done, { ...active, helper: by }], '2027-01-01');
  expect(brief).toContain('รับช่วย');
  expect(brief).toContain('ทำต่อ 2 ม.ค.');
  expect(brief).toContain('ยังไม่อัปเดตวันนี้');
});
