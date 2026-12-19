import { safeParse } from 'valibot';
import { expect, it } from 'vitest';
import {
  hasTeamSource,
  TEAM_FEATURES,
  TeamRequestSchema,
  type TeamTask,
  teamLabels,
  teamReferences,
} from '../src/team';

const owner = `u${'1'.repeat(20)}`;
const id = '11111111-1111-4111-8111-111111111111';
const create = { kind: 'create', title: ' งานทีม ', owner, due: '2028-02-29' };
const request = (action: unknown, extra = {}) => safeParse(TeamRequestSchema, { revision: 0, action, ...extra });

it('accepts a named room and only its known features and request metadata', () => {
  expect(new Set(TEAM_FEATURES).size).toBe(28);
  expect(Object.keys(teamLabels).sort()).toEqual([...TEAM_FEATURES].sort());
  const change = { kind: 'configure', name: 'ทีม', enabled: TEAM_FEATURES };
  expect(request(change).success).toBe(true);
  for (const fields of [
    { revision: -1 },
    { revision: 1.5 },
    { revision: Number.MAX_SAFE_INTEGER + 1 },
    { uid: owner },
    { admin: true },
    { zone: 'meet' },
  ])
    expect(request(change, fields).success).toBe(false);
  for (const enabled of [['unknown'], [...TEAM_FEATURES, 'work'], true])
    expect(request({ ...change, enabled }).success).toBe(false);
  expect(request({ kind: 'access', role: 'owner', uid: owner }).success).toBe(false);
});

it('validates calendar dates, task identifiers, links and sources independently of UI', () => {
  expect(request(create).output).toEqual({ revision: 0, action: { ...create, title: 'งานทีม' } });
  for (const due of ['2027-02-29', '2026-04-31', '2026-00-10', 'tomorrow'])
    expect(request({ ...create, due }).success).toBe(false);
  for (const source of ['meeting:1', 'support:2', 'github:issue:10', 'github:pr:31', `trello:${'a'.repeat(24)}`])
    expect(request({ kind: 'attach', id, source }).success).toBe(true);
  for (const source of [
    'rm1:meeting:1',
    'support:0',
    'github:pull:-3',
    'github:pr:3/4',
    'trello:abc',
    'https://example.test',
  ])
    expect(request({ ...create, source }).success).toBe(false);
  for (const url of [
    'http://example.test',
    'https:example.test',
    'https://u:p@example.test',
    'javascript:void(0)',
    'https://',
    'https://bad host/',
    'https://site.test/\\wrong',
  ])
    expect(request({ ...create, url }).success).toBe(false);
  expect(request({ ...create, url: 'https://example.test/งาน' }).success).toBe(true);
  expect(request({ ...create, owner: 'u' }).success).toBe(false);
  expect(request({ ...create, title: '\n' }).success).toBe(false);
  expect(request({ kind: 'plan', ids: Array(101).fill(id) }).success).toBe(false);
});
it('does not permit spoofed authors, client timestamps or arbitrary export destinations', () => {
  const report = { kind: 'report', id, status: 'working', result: 'ก\nข', remaining: 'ค', blocker: '' };
  expect(request(report).success).toBe(true);
  for (const fields of [
    { status: 'planned' },
    { reportedAt: 1 },
    { authors: [owner] },
    { result: 'a\u0000b' },
    { result: 'a'.repeat(301) },
  ])
    expect(request({ ...report, ...fields }).success).toBe(false);
  expect(request({ kind: 'inbox', id, task: { ...create, url: 'https://example.test' } }).success).toBe(false);
  expect(
    request({ kind: 'provider', action: { op: 'slackSend', text: 'hi', webhook: 'https://example.test' } }).success,
  ).toBe(false);
  expect(request({ kind: 'withdrawSlots', slots: [1] }).success).toBe(false);
});

it('matches PR references by repository and preserves independent sources on the same task', () => {
  const url = 'https://github.com/sample/alpha/pull/7';
  const task: TeamTask = {
    id,
    title: 'งาน',
    owner,
    due: '',
    status: 'review',
    planDay: '2026-12-19',
    result: '',
    remaining: 'ตรวจ',
    blocker: '',
    help: '',
    updated: 1,
    created: 1,
  };
  expect(teamReferences(task)).toEqual([]);
  task.source = 'meeting:2';
  task.related = [{ source: 'github:pr:7', url }];
  expect(teamReferences(task)).toHaveLength(2);
  expect(hasTeamSource(task, 'meeting:2')).toBe(true);
  expect(hasTeamSource(task, 'github:pr:7', url)).toBe(true);
  expect(hasTeamSource(task, 'github:pr:7', 'https://github.com/sample/beta/pull/7')).toBe(false);
});
