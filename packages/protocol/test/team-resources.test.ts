import * as v from 'valibot';
import { expect, it } from 'vitest';
import type { TeamTask } from '../src/team';
import {
  applyResources,
  dropResourceTask,
  eraseResources,
  initialResources,
  MAX_TIME_ENTRIES,
  projectTime,
  type ResourceAction,
  ResourceActionSchema,
  type ResourceContext,
  type ResourceState,
  resourceDay,
  resourceWeek,
  teamWorkload,
  timeCost,
  viewResources,
} from '../src/team-resources';

const member = 'u00000000000000000001';
const head = 'u00000000000000000002';
const other = 'u00000000000000000003';
const task = '0c7c08fa-0569-48e4-9f0a-32bb53d7db41';
const second = '0c7c08fa-0569-48e4-9f0a-32bb53d7db42';
const week = '2026-03-02';
const day = '2026-03-04';
const now = Date.parse('2026-03-03T17:00:00.000Z');
const item: TeamTask = {
  id: task,
  title: 'Test',
  owner: member,
  due: '',
  planDay: '2026-02-20',
  status: 'working',
  result: '',
  remaining: '',
  blocker: '',
  help: '',
  updated: now,
  created: now,
};
const ctx: ResourceContext = {
  uid: member,
  admin: false,
  now,
  members: [member, head, other],
  enabled: ['work', 'workload', 'timesheet'],
  tasks: [item, { ...item, id: second }],
};
const admin = { ...ctx, uid: head, admin: true };
const capacity = { kind: 'capacity', week, uid: member, minutes: 60 } as const;
const estimate = { kind: 'estimate', week, task, minutes: 90 } as const;
const rate = { kind: 'rate', uid: member, satang: 12501 } as const;
const budget = { kind: 'budget', satang: 9999 } as const;
const log = { kind: 'log', task, day, minutes: 30, note: 'A' } as const;
const review = { kind: 'review', task, day, uid: member, approve: true } as const;
const withdraw = { kind: 'withdraw', task, day } as const;
const remove = { kind: 'remove', uid: member, task, day } as const;
const empty = initialResources();
function change(state: ResourceState, action: ResourceAction, c: ResourceContext = ctx) {
  const result = applyResources(state, v.parse(ResourceActionSchema, action), c);
  if (typeof result === 'string') throw Error(result);
  return result;
}
function denied(state: ResourceState, action: ResourceAction, c: ResourceContext = ctx) {
  expect(typeof applyResources(state, action, c)).toBe('string');
}

it('accepts Bangkok Mondays and calendar dates only, rejects impersonation, overflows and malformed input', () => {
  expect(resourceWeek('2026-03-01')).toBe('2026-02-23');
  expect(resourceWeek(week)).toBe(week);
  expect(resourceDay('2024-02-28', 1)).toBe('2024-02-29');
  for (const invalid of [
    { ...capacity, week: day },
    { ...capacity, week: 'not-a-date' },
    { ...capacity, week: '2026-13-01' },
    { ...capacity, week: '' },
    { ...log, day: '2026-02-30' },
    { ...log, uid: head },
    { ...log, minutes: 0 },
    { ...log, minutes: 1441 },
    { ...log, note: 'A\nB' },
    { ...log, note: 'x'.repeat(101) },
    { ...rate, satang: 0.3 },
    { ...budget, satang: -1 },
    { ...budget, satang: Number.MAX_SAFE_INTEGER },
    { ...capacity, minutes: 10081 },
    { ...estimate, task: 'abc' },
    { ...log, approvedRate: 99 },
  ]) {
    expect(v.safeParse(ResourceActionSchema, invalid).success).toBe(false);
  }
});

it('requires the project and relevant feature even for admins, and separates read permissions', () => {
  const entries = change(empty, log);
  const state = change(change(entries, capacity), estimate);
  const outsider = { ...admin, members: [member] };
  for (const c of [outsider, { ...admin, enabled: ['work'] }, { ...admin, enabled: ['timesheet', 'workload'] }]) {
    expect(viewResources(state, c)).toEqual(empty);
    denied(state, capacity, c);
    denied(state, rate, c);
  }
  const noSheet = { ...ctx, enabled: ['work', 'workload'] };
  const noLoad = { ...ctx, enabled: ['work', 'timesheet'] };
  denied(state, log, noSheet);
  denied(state, capacity, noLoad);
  expect(viewResources(state, noSheet).entries).toEqual([]);
  expect(viewResources(state, noLoad)).toEqual(entries);
  expect(viewResources(state, { ...noSheet, tasks: [] }).estimates).toEqual([]);
});

it('enforces per-member planning, task ownership, weekly expiration and bounded lookahead', () => {
  const state = change(change(empty, capacity), estimate);
  denied(state, { ...capacity, uid: head });
  denied(state, { ...capacity, uid: 'unknown' }, admin);
  denied(state, { ...capacity, week: resourceDay(week, -7) });
  denied(state, { ...estimate, week: resourceDay(week, 91) });
  denied(state, estimate, { ...ctx, uid: other });
  denied(state, estimate, { ...admin, tasks: [{ ...item, status: 'done' }] });
  denied(state, estimate, { ...admin, tasks: [] });
  const zero = change(state, { ...capacity, minutes: 0 }, admin);
  expect(zero.capacities).toEqual([{ uid: member, week, minutes: 0 }]);
  const later = change(zero, { ...capacity, week: resourceDay(week, 84) }, admin);
  const nextWeek = { ...admin, now: now + 7 * 86400000 };
  expect(viewResources(later, nextWeek).capacities).toHaveLength(1);
  expect(change(later, { ...capacity, week: resourceDay(week, 84) }, nextWeek).capacities).toHaveLength(1);
  expect(change(later, { ...estimate, minutes: 0 }, admin).estimates).toEqual([]);
  expect(dropResourceTask(later, task).estimates).toEqual([]);
  expect(state.capacities[0]?.minutes).toBe(60);
});

it('plans open tasks once, rolls over backlog, and avoids double-booking or assuming missing estimates', () => {
  const state = change(
    change(change(change(empty, { ...capacity, minutes: 0 }), estimate), { ...estimate, task: second, minutes: 60 }),
    { ...capacity, uid: head, minutes: 120 },
    admin,
  );
  const next = resourceDay(week, 7);
  const tasks = [
    ...ctx.tasks,
    { ...item, id: '3', owner: other, planDay: '', due: day },
    { ...item, id: '4', status: 'done' as const },
    { ...item, id: '5', planDay: '', due: next },
    { ...item, id: '6', planDay: '', owner: 'old' },
  ];
  const rows = teamWorkload(state, tasks, ctx.members, day, week);
  expect(rows[0]).toMatchObject({
    planned: 150,
    capacity: 0,
    unknown: 0,
    tasks: [{ target: head, minutes: 90 }, { minutes: 60 }],
  });
  expect(rows[0]?.tasks[1]?.target).toBeUndefined();
  expect(rows[2]?.unknown).toBe(1);
  expect(rows[3]?.uid).toBe('old');
  expect(teamWorkload(state, tasks, ctx.members, day, next)[0]?.tasks).toHaveLength(1);
  const partial = teamWorkload(state, [...ctx.tasks, { ...item, id: 'unestimated' }], ctx.members, day, week);
  expect(partial[0]?.tasks[2]?.target).toBeUndefined();
  const unknown = teamWorkload(state, [...tasks, { ...item, id: '7', owner: head }], ctx.members, day, week);
  expect(unknown[0]?.tasks[0]?.target).toBeUndefined();
  const enough = change(state, { ...capacity, uid: other, minutes: 240 }, admin);
  expect(teamWorkload(enough, ctx.tasks, ctx.members, day, week)[0]?.tasks.map((t) => t.target)).toEqual([
    other,
    other,
  ]);
});

it('enforces assignment and enabled assistance for time, daily limits, revision by the same author and withdrawals', () => {
  const assist = { ...ctx, tasks: [{ ...item, owner: other, helper: member }] };
  denied(empty, log, admin);
  denied(empty, log, assist);
  denied(empty, log, { ...ctx, tasks: [] });
  denied(empty, { ...log, day: resourceDay(day, 1) });
  const pending = change(empty, log, { ...assist, enabled: [...ctx.enabled, 'help'] });
  const full = change(pending, { ...log, minutes: 1440 });
  expect(full.entries).toHaveLength(1);
  denied(full, { ...log, task: second });
  denied({ ...full, entries: Array(MAX_TIME_ENTRIES).fill(full.entries[0]) }, { ...log, day: week });
  const rejected = change(full, { ...review, approve: false }, admin);
  expect(projectTime(rejected.entries)).toEqual({ pending: 0, approved: 0, cost: 0 });
  expect(projectTime(change(rejected, { ...log, task: second }).entries).pending).toBe(30);
  const revised = change(rejected, log);
  expect(revised).toEqual(pending);
  denied(revised, withdraw, admin);
  expect(change(revised, withdraw)).toEqual(empty);
});

it('requires a separate reviewer and a valid task and rate, locks history and rounds each entry to satang', () => {
  const base = change(empty, log);
  denied(base, review);
  denied(base, review, { ...ctx, admin: true });
  denied(base, rate);
  denied(base, review, admin);
  denied(base, { ...rate, uid: 'unknown' }, admin);
  denied(base, budget);
  const ready = change(change(base, rate, admin), budget, admin);
  denied(ready, review, { ...admin, tasks: [] });
  const approved = change(ready, review, admin);
  denied(approved, review, admin);
  denied(approved, log);
  denied(approved, withdraw);
  denied(approved, remove);
  denied(approved, remove, { ...ctx, admin: true });
  expect(change(approved, remove, admin).entries).toEqual([]);
  const changed = change(approved, { ...rate, satang: 0 }, admin);
  expect(timeCost(30, 12501)).toBe(6251);
  expect(projectTime(changed.entries)).toEqual({ pending: 0, approved: 30, cost: 6251 });
  const also = change(change(changed, { ...log, task: second }), { ...review, task: second }, admin);
  expect(projectTime(also.entries)).toEqual({ pending: 0, approved: 60, cost: 6251 });
  expect(projectTime(dropResourceTask(also, task).entries).cost).toBe(6251);
});

it('never sends team rates, cost or others’ notes to colleagues, including after demotion, and erases personal rows', () => {
  const state = change(change(change(change(change(empty, log), capacity), rate, admin), budget, admin), review, admin);
  expect(viewResources(state, admin)).toEqual(state);
  const own = viewResources(state, ctx);
  expect(own.entries[0]).toMatchObject({ note: 'A', status: 'approved' });
  expect(JSON.stringify(own)).not.toMatch(/approvedRate|budget|12501/);
  expect(projectTime(own.entries)).toEqual({ pending: 0, approved: 30, cost: 0 });
  const demoted = viewResources(state, { ...admin, admin: false });
  expect(demoted).toEqual({ ...empty, capacities: state.capacities });
  expect(eraseResources(state, member)).toEqual({ ...empty, budget: 9999 });
  const anonymized = eraseResources(state, head);
  expect(anonymized.entries[0]?.reviewer).toBeUndefined();
  expect(projectTime(anonymized.entries).cost).toBe(6251);
  expect(eraseResources(anonymized, other)).toEqual(anonymized);
});
