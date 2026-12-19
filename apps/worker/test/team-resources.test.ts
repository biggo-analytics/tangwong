import { projectTime, type ResourceAction, type TeamAction } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import {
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
const other = `u${'3'.repeat(20)}`;
const task = '0c7c08fa-0569-48e4-9f0a-32bb53d7db41';
const week = '2026-04-06';
const day = '2026-04-07';
const names = new Map([
  [owner, 'Lead'],
  [member, 'A'],
  [other, 'B'],
]);
const initial: Project = {
  ...initialProject(),
  enabled: ['work', 'workload', 'timesheet'],
  access: [
    { uid: member, admin: false },
    { uid: other, admin: false },
  ],
};
function context(p: Project, uid: string): ProjectContext {
  const access = projectAccess(p, uid, owner, names);
  if (!access) throw Error('No project access');
  return {
    ...access,
    uid,
    owner,
    names,
    zone: 'room',
    now: Date.parse(day),
    enabled: p.enabled,
    id: () => task,
    todos: () => [],
    data: {},
  };
}
type Local = Exclude<TeamAction, { kind: 'provider' | 'inbox' }>;
function change(p: Project, uid: string, a: Local) {
  const next = localChange(p, a, context(p, uid));
  if (typeof next === 'string') throw Error(next);
  return next;
}
const resource = (action: ResourceAction) => ({ kind: 'resource', action }) as const;
function view(p: Project, uid: string) {
  return projectView(p, context(p, uid), [], [], []);
}
const log = resource({ kind: 'log', task, day, minutes: 60, note: 'private detail' });
const rate = resource({ kind: 'rate', uid: member, satang: 83129 });
const approve = resource({ kind: 'review', task, day, uid: member, approve: true });
const estimate = resource({ kind: 'estimate', week, task, minutes: 240 });
function approvedProject() {
  let p = change(initial, member, { kind: 'create', owner: member, title: 'Test', due: '' });
  p = change(p, member, estimate);
  p = change(p, member, resource({ kind: 'capacity', uid: member, minutes: 90, week }));
  p = change(p, owner, rate);
  p = change(p, member, log);
  return change(p, owner, approve);
}
it('loads empty legacy projects and enforces work, planning and time feature gates independently', () => {
  expect(view(initial, owner).resources?.entries).toEqual([]);
  const p = approvedProject();
  const disabled: Project = { ...p, enabled: ['timesheet', 'workload'] };
  expect(view(disabled, owner).resources).toBeUndefined();
  expect(typeof localChange(disabled, rate, context(disabled, owner))).toBe('string');
  const onlyTime: Project = { ...p, enabled: ['work', 'timesheet'] };
  expect(view(onlyTime, owner).resources?.estimates).toEqual([]);
  expect(typeof localChange(onlyTime, estimate, context(onlyTime, owner))).toBe('string');
  const onlyPlanning: Project = { ...p, enabled: ['work', 'workload'] };
  expect(view(onlyPlanning, owner).resources?.entries).toEqual([]);
  expect(view(onlyPlanning, owner).resources?.capacities).toHaveLength(1);
  expect(typeof localChange(onlyPlanning, rate, context(onlyPlanning, owner))).toBe('string');
});

it('applies task ACLs to estimates and logs, projects after demotion, and removes personal records on exit', () => {
  const p = approvedProject();
  for (const action of [estimate, rate, log, approve, { kind: 'assign', id: task, uid: other } as const]) {
    expect(typeof localChange(p, action, context(p, other))).toBe('string');
  }
  const colleague = view(p, other);
  expect(JSON.stringify(colleague)).not.toMatch(/private detail|83129/);
  const personal = view(p, member);
  expect(personal.resources?.entries[0]?.note).toBe('private detail');
  expect(JSON.stringify(personal)).not.toContain('83129');
  const promoted = change(p, owner, { kind: 'access', uid: other, role: 'admin' });
  expect(projectTime(view(promoted, other).resources!.entries).cost).toBe(83129);
  const demoted = change(promoted, owner, { kind: 'access', uid: other, role: 'member' });
  expect(view(demoted, other).resources?.entries).toEqual([]);
  const moved = change(demoted, owner, { kind: 'assign', id: task, uid: other });
  expect(moved.tasks[0]?.owner).toBe(other);
  expect(moved.resources?.estimates).toHaveLength(1);
  const removed = change(moved, owner, { kind: 'access', uid: member, role: 'remove' });
  expect(projectAccess(removed, member, owner, names)).toBeUndefined();
  expect(removed.resources).toMatchObject({ entries: [], rates: [], capacities: [] });
  expect(removeProjectMember(removed, member, true).resources?.estimates).toEqual([]);
});

it('keeps booked time when a task disappears and rejects resources over the per-project byte budget', () => {
  const p = approvedProject();
  const deleted = change(p, owner, { kind: 'delete', id: task });
  expect(deleted.resources?.estimates).toEqual([]);
  expect(projectTime(deleted.resources!.entries).cost).toBe(83129);
  const entry = p.resources!.entries[0]!;
  const large: Project = {
    ...p,
    resources: { ...p.resources!, entries: Array(800).fill({ ...entry, note: 'ก'.repeat(150) }) },
  };
  expect(localChange(large, rate, context(large, owner))).toContain('เต็ม');
});
