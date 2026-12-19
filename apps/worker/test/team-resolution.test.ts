import type { TeamAction, TeamFeature } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import {
  DENIED,
  DISABLED,
  initialProject,
  localChange,
  type Project,
  type ProjectContext,
  projectAccess,
  projectView,
  removeProjectMember,
} from '../src/team-project';

const owner = `u${'1'.repeat(20)}`;
const member = `u${'2'.repeat(20)}`;
const reviewer = `u${'3'.repeat(20)}`;
const nextOwner = `u${'4'.repeat(20)}`;
const names = new Map([owner, member, reviewer, nextOwner].map((uid, i) => [uid, `Member ${i}`]));
const start = Date.parse('2026-05-03T17:00:00Z');
const id = '0c7c08fa-0569-48e4-9f0a-32bb53d7db41';
const other = '0c7c08fa-0569-48e4-9f0a-32bb53d7db42';
type Local = Exclude<TeamAction, { kind: 'provider' | 'inbox' }>;
type Report = Extract<TeamAction, { kind: 'report' }>;

function context(p: Project, uid: string, offset = 0): ProjectContext {
  const role = projectAccess(p, uid, owner, names);
  if (!role) throw Error('Not a project member');
  return {
    ...role,
    uid,
    owner,
    names,
    now: start + offset,
    zone: 'meet',
    enabled: p.enabled,
    id: () => (p.tasks.length ? other : id),
    todos: () => [],
    data: {},
  };
}
function apply(p: Project, uid: string, action: Local, offset = 0) {
  const next = localChange(p, action, context(p, uid, offset));
  if (typeof next === 'string') throw Error(next);
  return next;
}
function project(enabled: TeamFeature[] = ['work', 'search']) {
  return apply(
    {
      ...initialProject(),
      enabled,
      access: [
        { uid: member, admin: false },
        { uid: reviewer, admin: true },
        { uid: nextOwner, admin: false },
      ],
    },
    member,
    { kind: 'create', title: 'Test', owner: member, due: '' },
  );
}
const configure = (p: Project, enabled: TeamFeature[]) => apply(p, owner, { kind: 'configure', name: p.name, enabled });
const view = (p: Project, uid = member) => projectView(p, context(p, uid), [], [], []);
const report = (status: Report['status'], result: string, blocker = ''): Report => ({
  kind: 'report',
  id,
  status,
  result,
  blocker,
  remaining: status === 'done' ? '' : 'Next',
});

it('records only the transition out of a blocker, using the latest problem and server time', () => {
  const initial = project();
  const working = apply(initial, member, report('working', 'First result'), 1);
  const blocked = apply(working, member, report('blocked', 'Partial', 'Waiting'), 2);
  const revised = apply(blocked, member, report('blocked', 'Progress', 'Updated problem'), 4);
  expect(revised.tasks[0]).toMatchObject({ blockedSince: start + 2, blocker: 'Updated problem' });
  expect(revised.tasks[0]).not.toHaveProperty('resolutions');
  expect(localChange(revised, report('done', 'Unauthorized'), context(revised, nextOwner, 5))).toBe(DENIED);
  const resolved = apply(revised, member, report('review', 'Fixed', 'Ignored'), 6);
  const expected = [{ problem: 'Updated problem', result: 'Fixed', at: start + 6 }];
  expect(resolved.tasks[0]).toMatchObject({ blocker: '', blockedMs: 4, resolutions: expected });
  expect(resolved.tasks[0]).not.toHaveProperty('blockedSince');
  expect(revised.tasks[0]).not.toHaveProperty('resolutions');
  expect(apply(resolved, member, report('done', 'Reviewed'), 8).tasks[0]?.resolutions).toEqual(expected);
  const again = apply(resolved, member, report('blocked', '', 'Waiting again'), 10);
  const noResult = apply(again, member, report('working', ''), 12);
  expect(noResult.tasks[0]).toMatchObject({ resolutions: expected, blockedMs: 6 });
  expect(apply(noResult, member, report('done', 'Later'), 13).tasks[0]?.resolutions).toEqual(expected);
});

it('keeps only the newest three resolutions on a reopened task without changing older snapshots', () => {
  let p = project();
  for (let n = 1; n <= 4; n++) {
    const blocked = apply(p, member, report('blocked', '', `Issue ${n}`), n * 2);
    const before = JSON.stringify(blocked);
    p = apply(blocked, member, report('done', `Fix ${n}`), n * 2 + 1);
    expect(JSON.stringify(blocked)).toBe(before);
  }
  const expected = [4, 3, 2].map((n) => ({ problem: `Issue ${n}`, result: `Fix ${n}`, at: start + n * 2 + 1 }));
  expect(p.tasks[0]?.resolutions).toEqual(expected);
  expect(view(p, nextOwner).tasks[0]?.resolutions).toEqual(expected);
  expect(view(p, owner).tasks[0]).not.toHaveProperty('authors');
});

it('hides history even from admins when disabled and never deletes it during projection', () => {
  const p = apply(apply(project(), member, report('blocked', '', 'First'), 1), member, report('working', 'Solved'), 2);
  const disabled = configure(p, ['work']);
  const snapshot = JSON.stringify(disabled);
  for (const uid of [member, nextOwner, reviewer, owner]) {
    const item = view(disabled, uid).tasks[0];
    expect(item).not.toHaveProperty('resolutions');
    expect(item).not.toHaveProperty('authors');
    expect(item?.result).toBe('Solved');
  }
  expect(JSON.stringify(disabled)).toBe(snapshot);
  const noBoard = configure(disabled, ['search']);
  expect(view(noBoard, owner).tasks).toEqual([]);
  expect(localChange(noBoard, report('blocked', '', 'New issue'), context(noBoard, member))).toBe(DISABLED);
  const restored = configure(noBoard, ['work', 'search']);
  expect(view(restored).tasks[0]?.resolutions).toEqual([{ problem: 'First', result: 'Solved', at: start + 2 }]);
});

it('does not collect or backfill while search is off, including a blocker resolved after disabling', () => {
  const blocked = apply(project(['work']), member, report('blocked', '', 'Hidden'), 1);
  const off = apply(blocked, member, report('done', 'Not indexed'), 2);
  expect(off.tasks[0]).not.toHaveProperty('resolutions');
  const enabled = configure(off, ['work', 'search']);
  expect(view(enabled).tasks[0]).not.toHaveProperty('resolutions');
  const next = apply(enabled, member, report('blocked', '', 'Saved'), 3);
  const saved = apply(next, member, report('working', 'Recovered'), 4);
  const active = apply(saved, member, report('blocked', '', 'Skipped'), 5);
  const skipped = apply(configure(active, ['work']), member, report('done', 'Hidden fix'), 6);
  expect(skipped.tasks[0]?.resolutions).toEqual([{ problem: 'Saved', result: 'Recovered', at: start + 4 }]);
  expect(view(configure(skipped, ['search', 'work'])).tasks[0]?.resolutions).toEqual(saved.tasks[0]?.resolutions);
});

it('tracks both authors privately across reassignment and erases their task and resolutions even after access removal', () => {
  const blocked = apply(project(), member, report('blocked', '', 'First problem'), 1);
  const solved = apply(blocked, reviewer, report('working', 'Reviewer solution'), 2);
  const moved = apply(solved, member, { kind: 'assign', id, uid: nextOwner }, 3);
  const changed = apply(moved, nextOwner, report('done', 'Final result'), 4);
  const p = apply(changed, owner, { kind: 'create', owner, title: 'Unrelated', due: '' }, 5);
  expect(p.tasks.find((t) => t.id === id)?.authors).toEqual([member, reviewer, nextOwner]);
  const visible = view(p, nextOwner).tasks.find((t) => t.id === id);
  expect(visible?.resolutions).toEqual([{ problem: 'First problem', result: 'Reviewer solution', at: start + 2 }]);
  expect(visible).not.toHaveProperty('authors');
  for (const author of [member, reviewer, nextOwner]) {
    const removed = removeProjectMember(p, author, false);
    expect(projectAccess(removed, author, owner, names)).toBeUndefined();
    expect(removed.tasks).toHaveLength(2);
    const erased = removeProjectMember(configure(removed, ['work']), author, true);
    expect(erased.tasks.map((t) => t.id)).toEqual([other]);
    expect(JSON.stringify(erased)).not.toMatch(/First problem|Reviewer solution/);
    expect(view(configure(erased, ['work', 'search']), owner).tasks.map((t) => t.title)).toEqual(['Unrelated']);
  }
  expect(p.tasks).toHaveLength(2);
});
