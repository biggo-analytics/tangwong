import { describe, expect, it } from 'vitest';
import { applyWork, forgetWork, type WorkChange, type WorkItem } from '../src';

const owner = { uid: 'a', name: 'ต้น' };
const helper = { uid: 'b', name: 'แพรว' };
const other = { uid: 'c', name: 'แพรว' };
const morning = Date.UTC(2028, 1, 28, 2);
const evening = Date.UTC(2028, 1, 28, 10);
const midnight = Date.UTC(2028, 1, 28, 17);
const ctx = { by: owner, now: morning };
const id = 'record-1';
const create = {
  kind: 'create',
  id,
  zone: 'rm2',
  title: ' ทดสอบ\nมือถือ ',
  due: '2028-02-28',
  blocker: '',
} as const;
const report = {
  kind: 'report',
  id,
  revision: 1,
  status: 'blocked',
  due: create.due,
  result: ' Android ผ่าน ',
  remaining: ' ทดสอบ iOS ',
  blocker: ' ไม่มีสิทธิ์ ',
} as const;
const ask = { kind: 'ask', id, revision: 1, help: ' เปิดสิทธิ์ให้หน่อย ' } as const;
const accept = { kind: 'accept', id, revision: 2 } as const;

function change(item: WorkItem | null, action: WorkChange, actor: Parameters<typeof applyWork>[2] = ctx) {
  const response = applyWork(item && Object.freeze(item), action, actor);
  if (!response.ok) throw new Error(response.error);
  if (!response.item) throw new Error('Expected an item');
  return response.item;
}
const plan = () => change(null, create);

describe('daily work', () => {
  const handoff = {
    kind: 'handoff',
    id,
    revision: 1,
    target: helper.uid,
    note: ' ตรวจ iOS ก่อนเปิดใช้\nดูเอกสารทีม ',
  } as const;
  const toHelper = { ...ctx, target: helper };
  const takeover = { kind: 'takeover', id, revision: 2 } as const;
  const interested = { ...ctx, by: helper };

  it('keeps an incident and its dates intact when the recipient takes over', () => {
    expect(applyWork(null, { ...create, incident: true }, ctx).ok).toBe(false);
    const original = change(null, { ...create, incident: true, blocker: 'เข้าใช้งานไม่ได้' });
    expect(applyWork(original, { ...report, result: '' }, ctx).ok).toBe(false);
    const reported = change(original, report);
    const needsHelp = change(reported, { ...ask, revision: 2 });
    const invited = change(needsHelp, { ...handoff, revision: 3 }, toHelper);
    expect(invited.owner).toEqual(owner);
    expect(invited.handoff).toEqual({ target: helper, note: handoff.note.trim() });
    const taken = change(invited, { ...takeover, revision: 4 }, { ...interested, now: midnight });
    expect(taken).toEqual({ ...reported, owner: helper, revision: 5, updatedAt: midnight });
    expect(taken.incident).toBe(true);
    expect(taken.reportDay).toBe('2028-02-28');
    expect(taken.remaining).toBe('ทดสอบ iOS');
    expect(taken.handoff).toBeUndefined();
    expect(applyWork(taken, { ...report, revision: 5 }, ctx).ok).toBe(false);
    expect(change(taken, { ...report, revision: 5, status: 'done' }, { ...interested, now: midnight }).closedAt).toBe(
      midnight,
    );
  });

  it('only lets a designated recipient take over or decline, and only the owner withdraw', () => {
    const item = plan();
    expect(item.incident).toBeUndefined();
    expect(applyWork(item, handoff, ctx).ok).toBe(false);
    expect(applyWork(item, handoff, { ...ctx, target: other }).ok).toBe(false);
    expect(applyWork(item, { ...handoff, target: owner.uid }, { ...ctx, target: owner }).ok).toBe(false);
    for (const note of [' ', 'ก'.repeat(301)]) expect(applyWork(item, { ...handoff, note }, toHelper).ok).toBe(false);
    const pending = change(item, handoff, toHelper);
    const decline = { kind: 'decline', id, revision: 2 } as const;
    const withdraw = { kind: 'withdraw', id, revision: 2 } as const;
    for (const action of [takeover, decline]) {
      expect(applyWork(pending, action, ctx).ok).toBe(false);
      expect(applyWork(pending, action, { ...ctx, by: other, board: true }).ok).toBe(false);
      expect(applyWork(item, { ...action, revision: 1 }, interested).ok).toBe(false);
    }
    expect(applyWork(pending, withdraw, interested).ok).toBe(false);
    expect(applyWork(item, { ...withdraw, revision: 1 }, ctx).ok).toBe(false);
    expect(applyWork(pending, { ...handoff, revision: 2 }, toHelper).ok).toBe(false);
    expect(change(pending, decline, interested)).toEqual({ ...item, revision: 3 });
    expect(change(pending, withdraw)).toEqual({ ...item, revision: 3 });
    expect(change(pending, { ...report, revision: 2, status: 'done' }).handoff).toBeUndefined();
  });

  it('clears a forgotten recipient without losing help accepted by a different member', () => {
    const asked = change(plan(), ask);
    const accepted = change(asked, accept, { ...ctx, by: other });
    const pending = change(accepted, { ...handoff, revision: 3 }, toHelper);
    expect(forgetWork(pending, helper.uid)).toEqual({ ...accepted, revision: 5 });
    expect(forgetWork(pending, other.uid)?.handoff).toEqual(pending.handoff);
    const both = change(
      change(plan(), { ...ask, target: helper.uid }, toHelper),
      { ...handoff, revision: 2 },
      toHelper,
    );
    expect(forgetWork(both, helper.uid)).toEqual({ ...plan(), revision: 4 });
  });

  it('keeps the morning snapshot intact across evening progress, accepted help and midnight', () => {
    const original = plan();
    expect(original).toEqual({
      id,
      zone: 'rm2',
      title: 'ทดสอบ มือถือ',
      owner,
      revision: 1,
      due: '2028-02-28',
      planDay: '2028-02-28',
      createdAt: morning,
      updatedAt: morning,
      status: 'planned',
      reportDay: '',
      blocker: '',
      result: '',
      remaining: '',
      help: '',
    });
    const progress = change(original, report, { by: owner, now: evening });
    expect(progress).toMatchObject({
      result: 'Android ผ่าน',
      remaining: 'ทดสอบ iOS',
      blocker: 'ไม่มีสิทธิ์',
      status: 'blocked',
      reportDay: '2028-02-28',
      updatedAt: evening,
    });
    const asked = change(progress, { ...ask, revision: 2 }, { by: owner, now: evening + 1 });
    const accepted = change(asked, { ...accept, revision: 3 }, { by: helper, now: evening + 2 });
    const carry = { kind: 'carry', id, revision: 4 } as const;
    const next = change(accepted, carry, { by: owner, now: midnight - 1 });
    expect(next).toEqual({ ...accepted, updatedAt: midnight - 1, planDay: '2028-02-29', revision: 5 });
    expect(next.helper).toEqual(helper);
    expect(next.reportDay).toBe('2028-02-28');
    expect(next.reportedAt).toBe(evening);
    expect(next.due).toBe('2028-02-28');
    expect(applyWork(next, { ...carry, revision: 5 }, { by: owner, now: midnight - 1 }).ok).toBe(false);
    expect(change(next, { ...carry, revision: 5 }, { by: owner, now: midnight }).planDay).toBe('2028-03-01');

    const done = change(
      next,
      { ...report, revision: 5, status: 'done', result: 'ผ่านทั้งคู่' },
      { by: owner, now: midnight },
    );
    expect(done).toMatchObject({
      id,
      owner,
      createdAt: morning,
      status: 'done',
      reportDay: '2028-02-29',
      closedAt: midnight,
      due: '2028-02-28',
      blocker: '',
      remaining: '',
      help: '',
      result: 'ผ่านทั้งคู่',
    });
    expect(done).not.toHaveProperty('helper');
    expect(done).not.toHaveProperty('target');
    expect(applyWork(done, { ...ask, revision: 6 }, ctx).ok).toBe(false);
    expect(applyWork(done, { ...carry, revision: 6 }, ctx).ok).toBe(false);
    const reopened = change(done, { kind: 'reopen', id, revision: 6 }, { by: owner, now: midnight + 86_400_000 });
    expect(reopened).not.toHaveProperty('closedAt');
    expect(reopened).toMatchObject({ revision: 7, planDay: '2028-03-01', status: 'working', reportDay: '' });
    expect(reopened.reportedAt).toBeUndefined();
    expect(original.status).toBe('planned');
  });

  it('handles missing deadlines and distinguishes a blocker at creation from a progress report', () => {
    const item = change(null, { ...create, blocker: '  ติดสิทธิ์\r\nรอทีม  ', due: ' ' });
    expect(item).toMatchObject({ due: '', blocker: 'ติดสิทธิ์\nรอทีม', status: 'blocked', reportDay: '' });
    const update = change(item, { ...report, status: 'working', result: '', blocker: '', due: ' 2028-02-29 ' });
    expect(update).toMatchObject({ due: '2028-02-29', status: 'working', result: '', reportDay: '2028-02-28' });
  });

  it('keeps a Bangkok deadline across old-client updates and carries, until explicitly cleared or rescheduled', () => {
    const timed = change(null, { ...create, dueTime: ' 00:00 ' });
    expect(timed.dueTime).toBe('00:00');
    const progress = change(timed, report);
    expect(progress.dueTime).toBe('00:00');
    const carried = change(progress, { kind: 'carry', id, revision: 2 });
    expect(carried).toMatchObject({ due: create.due, dueTime: '00:00', planDay: '2028-02-29' });
    expect(change(null, { ...create, dueTime: '' })).not.toHaveProperty('dueTime');
    expect(change(timed, { ...report, dueTime: '' })).not.toHaveProperty('dueTime');
    expect(change(timed, { ...report, due: '' })).not.toHaveProperty('dueTime');
    expect(change(timed, { ...report, due: '2028-02-29' })).not.toHaveProperty('dueTime');
    const rescheduled = change(timed, { ...report, due: '2028-02-29', dueTime: '23:59' });
    expect(rescheduled).toMatchObject({ due: '2028-02-29', dueTime: '23:59' });
  });

  it('rejects a deadline time without a date or outside 24-hour HH:mm on both create and report', () => {
    for (const dueTime of ['9:30', '09:1', '24:00', '23:60', '10:30:00', '09:10Z']) {
      expect(applyWork(null, { ...create, dueTime }, ctx).ok).toBe(false);
      expect(applyWork(plan(), { ...report, dueTime }, ctx).ok).toBe(false);
    }
    expect(applyWork(null, { ...create, due: '', dueTime: '09:30' }, ctx).ok).toBe(false);
    expect(applyWork(plan(), { ...report, due: ' ', dueTime: '09:30' }, ctx).ok).toBe(false);
  });

  it('rejects invalid dates, empty and oversized fields and missing report details', () => {
    for (const due of ['2027-02-29', '2028-02-31', '2028-13-01', '2028-1-3', '2028-01-01T12:00']) {
      expect(applyWork(null, { ...create, due }, ctx).ok).toBe(false);
      expect(applyWork(plan(), { ...report, due }, ctx).ok).toBe(false);
    }
    const tooLong = 'ก'.repeat(301);
    for (const fields of [{ title: '  \n ' }, { title: 'ก'.repeat(141) }, { blocker: tooLong }])
      expect(applyWork(null, { ...create, ...fields }, ctx).ok).toBe(false);
    for (const fields of [
      { result: tooLong },
      { blocker: tooLong },
      { remaining: tooLong },
      { status: 'done', result: '  ' },
      { status: 'working', remaining: ' ' },
      { blocker: '' },
    ] as const)
      expect(applyWork(plan(), { ...report, ...fields }, ctx).ok).toBe(false);
    for (const help of ['', tooLong]) expect(applyWork(plan(), { ...ask, help }, ctx).ok).toBe(false);
  });

  it('rejects repeated creates, stale writes, invalid references and unauthorized edits', () => {
    const item = plan();
    expect(applyWork(item, create, ctx).ok).toBe(false);
    expect(applyWork(null, report, ctx).ok).toBe(false);
    expect(applyWork(item, { ...report, id: 'another' }, ctx).ok).toBe(false);
    expect(applyWork(item, { ...report, revision: 0 }, ctx).ok).toBe(false);
    expect(applyWork(item, { kind: 'reopen', id, revision: 1 }, ctx).ok).toBe(false);
    for (const action of [report, ask, { kind: 'carry', id, revision: 1 }] as const)
      expect(applyWork(item, action, { ...ctx, by: other, board: true }).ok).toBe(false);
    const remove = { kind: 'remove', id, revision: 1 } as const;
    expect(applyWork(item, remove, { ...ctx, by: other }).ok).toBe(false);
    expect(applyWork(item, remove, { ...ctx, by: other, board: true })).toEqual({ ok: true, item: null });
    expect(applyWork(item, remove, ctx)).toEqual({ ok: true, item: null });
  });

  it('accepts only the invited member by stable identity, with voluntary release and owner cancellation', () => {
    const item = plan();
    const direct = { ...ask, target: helper.uid };
    expect(applyWork(item, direct, ctx).ok).toBe(false);
    expect(applyWork(item, direct, { ...ctx, target: other }).ok).toBe(false);
    expect(applyWork(item, { ...ask, target: owner.uid }, { ...ctx, target: owner }).ok).toBe(false);
    expect(applyWork(item, { ...accept, revision: 1 }, { ...ctx, by: helper }).ok).toBe(false);
    const invited = change(item, direct, { ...ctx, target: helper });
    expect(invited).toMatchObject({ target: helper, help: 'เปิดสิทธิ์ให้หน่อย' });
    expect(applyWork(invited, { ...ask, revision: 2 }, ctx).ok).toBe(false);
    expect(applyWork(invited, accept, { ...ctx, by: other }).ok).toBe(false);
    expect(applyWork(invited, accept, ctx).ok).toBe(false);
    const accepted = change(invited, accept, { ...ctx, by: helper });
    expect(accepted).toMatchObject({ owner, helper, target: helper });
    expect(applyWork(accepted, accept, { ...ctx, by: helper }).ok).toBe(false);
    expect(applyWork(accepted, { ...accept, revision: 3 }, { ...ctx, by: helper }).ok).toBe(false);
    const release = { kind: 'release', id, revision: 3 } as const;
    expect(applyWork(accepted, release, ctx).ok).toBe(false);
    const released = change(accepted, release, { ...ctx, by: helper });
    expect(released).not.toHaveProperty('helper');
    expect(released.target).toEqual(helper);
    const cancel = { kind: 'cancel', id, revision: 4 } as const;
    expect(applyWork(released, cancel, { ...ctx, by: helper }).ok).toBe(false);
    const canceled = change(released, cancel);
    expect(canceled.help).toBe('');
    expect(canceled).not.toHaveProperty('target');
    expect(applyWork(canceled, { ...cancel, revision: 5 }, ctx).ok).toBe(false);
  });

  it('erases ownership, clears directed requests and reopens public ones without mutating history', () => {
    const item = plan();
    const accepted = change(change(item, ask), accept, { ...ctx, by: helper });
    expect(forgetWork(accepted, owner.uid)).toBeNull();
    expect(forgetWork(accepted, other.uid)).toBe(accepted);
    const pending = forgetWork(accepted, helper.uid);
    expect(pending).not.toHaveProperty('helper');
    expect(pending).toMatchObject({ help: ask.help.trim(), revision: 4 });
    expect(accepted.helper).toEqual(helper);
    const directed = change(item, { ...ask, target: helper.uid }, { ...ctx, target: helper });
    const closed = forgetWork(change(directed, accept, { ...ctx, by: helper }), helper.uid);
    expect(closed).toEqual({ ...item, revision: 4 });
    expect(directed.target).toEqual(helper);
  });
});
