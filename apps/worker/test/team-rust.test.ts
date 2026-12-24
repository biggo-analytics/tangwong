import type { AutomationRule, ProviderData, TeamTask } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import { matchingRefs, sourceChanges } from '../src/team-automation';
import { commonSlots, freeSlots } from '../src/team-availability';
import { initialProject, localChange, type Project, type ProjectContext } from '../src/team-project';

const halfHour = 30 * 60_000;
const day = 86_400_000;
const monday = Date.parse('2026-12-21T09:00:00+07:00');
const span = (from: number, to: number) => ({ start: new Date(from).toISOString(), end: new Date(to).toISOString() });

it('matches weekday filtering and half-open exclusions across multiple busy chunks', () => {
  for (let weekday = 0; weekday < 7; weekday++) {
    const start = monday + weekday * day;
    const now = start + (weekday - 1) * halfHour;
    const busy = [
      span(start + 4 * halfHour, start + 5 * halfHour),
      ...Array.from({ length: 1024 }, () => span(start - day, start)),
      span(start + 2 * day - 1, start + 2 * day + 1),
      span(start + 3 * day + 15 * halfHour, start + 4 * day + halfHour),
      span(start + 6 * day, start + 7 * day),
    ];
    const ranges = busy.map((r) => [Date.parse(r.start), Date.parse(r.end)] as const);
    const expected: number[] = [];
    for (let date = start; date < start + 7 * day; date += day) {
      if ([0, 6].includes(new Date(date).getUTCDay())) continue;
      for (let t = date; t < date + 16 * halfHour; t += halfHour) {
        if (t > now && !ranges.some(([from, to]) => from < t + halfHour && t < to)) expected.push(t);
      }
    }
    expect(freeSlots(start, now, busy)).toEqual(expected);
    expect(freeSlots(start, now, [...busy, span(start, start)])).toBeNull();
  }
  expect(freeSlots(monday, monday, [{ start: 'bad', end: 'bad' }])).toBeNull();
  expect(freeSlots(monday, monday - 1, [])).toHaveLength(80);
  expect(freeSlots(monday, monday, [])).toHaveLength(79);
});

it('intersects all rows and columns before applying the display cap, preserving first-seen order', () => {
  const slots = Array.from({ length: 33000 }, (_, i) => monday + (33000 - i) * halfHour);
  const first = new Set([...slots, monday, monday - 1]);
  const tail = new Set(slots.slice(-20).reverse());
  const calls = [
    [],
    [first],
    [new Set<number>(), first],
    [first, first, tail],
    [first, tail, new Set<number>()],
    [first, new Set([monday - 1, monday, monday + halfHour])],
    [...Array<Set<number>>(1000).fill(new Set(slots.slice(-80))), tail],
  ];
  for (const sets of calls) {
    const expected =
      sets.length < 2 ? [] : [...sets[0]!].filter((t) => t > monday && sets.every((s) => s.has(t))).slice(0, 12);
    expect(commonSlots(sets, monday)).toEqual(expected);
  }
});

it('preserves approval, merge and CI transition rules for missing and repeated pull requests', () => {
  const repo = 'sample/project';
  const github = (exists: boolean, approved: boolean, merged: boolean, checks: string, sha: string): ProviderData => ({
    github: {
      repo,
      deployments: [],
      issues: [],
      limited: false,
      pulls: exists
        ? [
            {
              number: 6,
              title: '',
              author: '',
              state: '',
              url: '',
              sha,
              checks,
              review: approved ? 'อนุมัติแล้ว' : 'รอรีวิว',
              mergedAt: merged ? '2026-12-21' : undefined,
            },
          ]
        : [],
    },
  });
  const rule = (event: AutomationRule['event']): AutomationRule => ({ event, source: repo, id: 1, by: 'test' });
  for (let mask = 0; mask < 256; mask++) {
    const flag = (index: number) => !!(mask & (1 << index));
    const before = github(flag(0), flag(1), flag(2), flag(3) ? 'ไม่ผ่าน' : 'สำเร็จ', 'a');
    const after = github(true, flag(4), flag(5), flag(6) ? 'เกิดข้อผิดพลาด' : 'รอผล', flag(7) ? 'b' : 'a');
    expect(matchingRefs(rule('prApproved'), before, after)).toEqual(flag(0) && !flag(1) && flag(4) ? ['6'] : []);
    expect(matchingRefs(rule('prMerged'), before, after)).toEqual(flag(0) && !flag(2) && flag(5) ? ['6'] : []);
    expect(matchingRefs(rule('checksFailed'), before, after)).toEqual(
      flag(0) && flag(6) && (!flag(3) || flag(7)) ? ['6'] : [],
    );
  }
});

it('matches task clocks after repeated reports, legacy completions, reopening and a clock change', () => {
  const id = 'sample';
  const ctx: ProjectContext = {
    uid: id,
    owner: id,
    members: [id],
    admin: true,
    zone: 'meet',
    enabled: ['work'],
    names: new Map([[id, 'Test']]),
    now: monday,
    id: () => id,
    todos: () => [],
    data: {},
  };
  const created = localChange(initialProject(), { kind: 'create', title: 'Task', owner: id, due: '' }, ctx);
  if (typeof created === 'string') throw new Error(created);
  const cases: Partial<TeamTask>[] = [
    {},
    { status: 'done' },
    { status: 'done', reportedAt: monday - 15 },
    { status: 'done', reportedAt: monday - 10, completedAt: monday - 40 },
    { status: 'blocked', blockedSince: monday - 5 },
    { status: 'blocked', blockedSince: monday + 2, blockedMs: 0 },
  ];
  const reports = ['done', 'done', 'working', 'blocked', 'blocked', 'review', 'blocked', 'done', 'working'] as const;
  const clocks = ({ startedAt, blockedSince, blockedMs, completedAt }: TeamTask) => ({
    startedAt,
    blockedSince,
    blockedMs,
    completedAt,
  });
  for (const patch of cases) {
    const expected: Project['tasks'][number] = { ...created.tasks[0]!, ...patch };
    let p: Project = { ...created, tasks: [{ ...expected }] };
    for (const [i, status] of reports.entries()) {
      const now = monday + i * 25;
      const next = localChange(
        p,
        { kind: 'report', id, status, result: 'result', remaining: 'next', blocker: 'waiting' },
        { ...ctx, now },
      );
      if (typeof next === 'string') throw new Error(next);
      p = next;
      if (expected.startedAt === undefined && status !== 'done') expected.startedAt = now;
      if (status === 'blocked') expected.blockedSince ??= now;
      else if (expected.blockedSince !== undefined) {
        expected.blockedMs = (expected.blockedMs ?? 0) + Math.max(0, now - expected.blockedSince);
        delete expected.blockedSince;
      }
      if (status === 'done') expected.completedAt ??= expected.status === 'done' ? (expected.reportedAt ?? now) : now;
      else delete expected.completedAt;
      expected.status = status;
      expected.reportedAt = now;
      expect(clocks(next.tasks[0]!)).toEqual(clocks(expected));
    }
  }
});

it('shares transitions across rule types without sharing mutable results or crossing provider boundaries', () => {
  const repo = 'sample/project';
  const pull = { number: 1, title: '', author: '', state: '', url: '', sha: 'a', checks: 'ไม่ผ่าน', review: 'รอรีวิว' };
  const before: ProviderData = { github: { repo, limited: false, issues: [], deployments: [], pulls: [pull] } };
  const changed = { ...pull, sha: 'b', mergedAt: '2026-12-24', review: 'อนุมัติแล้ว' };
  const after: ProviderData = {
    github: {
      repo,
      limited: false,
      issues: [{ number: 7, url: '', title: '', state: '', assignees: [] }],
      deployments: [],
      pulls: [changed, { ...changed, number: 2 }],
    },
  };
  const match = sourceChanges(before, after);
  const rule = (event: AutomationRule['event']): AutomationRule => ({ id: 1, by: 'u', source: repo, event });
  match(rule('prApproved')).pop();
  expect(match(rule('issueAdded'))).toEqual(['7']);
  for (const kind of ['prApproved', 'prMerged', 'checksFailed'] as const) expect(match(rule(kind))).toEqual(['1']);
  expect(match({ ...rule('prMerged'), source: 'other/project' })).toEqual([]);
  expect(sourceChanges(after, after)(rule('checksFailed'))).toEqual([]);
});

it('keeps additions in provider order on both sides of a full scratch buffer', () => {
  const repo = 'sample/project';
  const github = { repo, limited: false, issues: [], deployments: [], pulls: [] };
  const issue = { number: 1, title: '', state: '', url: '', assignees: [] };
  const issues = Array(65535)
    .fill(issue)
    .concat([
      { ...issue, number: 2 },
      { ...issue, number: 3 },
    ]);
  const rule: AutomationRule = { event: 'issueAdded', source: repo, id: 1, by: 'u' };
  expect(matchingRefs(rule, { github: { ...github, issues: [issue] } }, { github: { ...github, issues } })).toEqual([
    '2',
    '3',
  ]);
});
