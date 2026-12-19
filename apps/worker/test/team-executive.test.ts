import { env, runInDurableObject } from 'cloudflare:test';
import type { TeamTask } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { executiveOverview, projectOverview } from '../src/team-overview';
import { initialProject, localChange, type Project } from '../src/team-project';
import { saveProject } from '../src/team-store';

const owner = `u${'1'.repeat(20)}`;
const admin = `u${'2'.repeat(20)}`;
const member = `u${'3'.repeat(20)}`;
const today = '2026-01-28';
const midnight = Date.parse(`${today}T00:00:00+07:00`);
const hour = 3_600_000;
const day = 24 * hour;
const now = midnight + hour;
const project = (name: string): Project => ({
  ...initialProject(),
  name,
  enabled: ['work', 'executive'],
  access: [
    { uid: admin, admin: true },
    { uid: member, admin: false },
  ],
});

function task(status: TeamTask['status'], patch: Partial<TeamTask> = {}): Project['tasks'][number] {
  return {
    id: crypto.randomUUID(),
    title: 'private',
    owner: member,
    authors: [member],
    status,
    planDay: '',
    due: '',
    result: 'private',
    remaining: '',
    blocker: '',
    help: '',
    created: midnight - 40 * day,
    updated: now,
    ...patch,
  };
}

function withHouse(run: (sql: SqlStorage) => void) {
  const stub = env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID()));
  return runInDurableObject(stub, (_, state) => {
    const { storage } = state;
    migrateHouse(storage);
    const sql = storage.sql;
    for (const uid of [owner, admin, member]) {
      sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,?,'member','{}',1)", uid, uid.slice(-2));
    }
    sql.exec("INSERT INTO rooms(id,name,x,y,w,h,by,at,meet) VALUES (2,'team',1,1,16,24,?,1,1)", owner);
    run(sql);
  });
}

it('requires active house membership, per-room administrative access and both feature flags', () =>
  withHouse((sql) => {
    const room = project('room');
    const meet = project('meet');
    meet.access = [{ uid: admin, admin: false }];
    saveProject(sql, 'meet', meet);
    saveProject(sql, 'rm2', room);
    const zones = (uid: string, builtIn = true) => executiveOverview(sql, uid, owner, builtIn, now).map((r) => r.zone);
    expect(zones(owner)).toEqual(['meet', 'rm2']);
    expect(zones(owner, false)).toEqual(['rm2']);
    expect(zones(admin)).toEqual(['rm2']);
    expect(zones(member)).toEqual([]);
    expect(zones('unregistered')).toEqual([]);
    sql.exec('UPDATE members SET banned=1 WHERE uid=?', admin);
    expect(zones(admin)).toEqual([]);
    sql.exec('UPDATE rooms SET deleted_at=1 WHERE id=2');
    expect(zones(owner)).toEqual(['meet']);
    sql.exec('UPDATE rooms SET deleted_at=NULL,meet=0 WHERE id=2');
    expect(zones(owner)).toEqual(['meet']);
    for (const feature of ['work', 'executive'] as const) {
      saveProject(sql, 'meet', { ...meet, enabled: [feature, 'dashboard'] });
      expect(zones(owner)).toEqual([]);
    }
  }));

it('returns only aggregate rows, keeps empty projects and separates active from accumulated blocker time', () =>
  withHouse((sql) => {
    saveProject(sql, 'meet', project('empty'));
    const room = project('project');
    room.tasks = [
      task('planned', { due: today }),
      task('review', { due: '2026-01-27', blockedMs: hour }),
      task('blocked', { blockedSince: now - 3 * hour, blockedMs: hour }),
      task('blocked', { blockedSince: now - hour, due: '2026-01-27' }),
      task('blocked'),
      task('done', { completedAt: now - 30 * day, blockedMs: 2 * hour }),
    ];
    saveProject(sql, 'rm2', room);
    const rows = executiveOverview(sql, admin, owner, true, now);
    const empty = {
      today,
      name: 'empty',
      zone: 'meet',
      open: 0,
      review: 0,
      late: 0,
      blocked: 0,
      timedBlocked: 0,
      longestMs: 0,
      blockedMs: 0,
      delivered: [0, 0, 0, 0],
      due: 0,
      onTime: 0,
      cycleMs: 0,
      timedDeliveries: 0,
    };
    expect(rows).toEqual([
      {
        ...empty,
        name: 'project',
        zone: 'rm2',
        open: 5,
        review: 1,
        late: 2,
        blocked: 3,
        timedBlocked: 2,
        longestMs: 3 * hour,
        blockedMs: 8 * hour,
      },
      empty,
    ]);
  }));

it('buckets final deliveries by Bangkok midnight and excludes missing cycle times, reopened tasks and future events', () =>
  withHouse((sql) => {
    const room = project('room');
    room.enabled.push('dashboard');
    room.tasks = [
      task('done', { completedAt: midnight - 27 * day - 1 }),
      task('done', { completedAt: midnight - 27 * day, due: '2026-01-01' }),
      task('done', { completedAt: midnight - 20 * day, reportedAt: now, due: '2026-01-07' }),
      task('done', { reportedAt: midnight - 13 * day }),
      task('done', { completedAt: midnight - 6 * day - 1 }),
      task('done', { completedAt: midnight - 6 * day, startedAt: midnight - 7 * day }),
      task('done', { completedAt: midnight, startedAt: midnight - hour, due: '2026-01-27' }),
      task('done', { completedAt: now, due: today }),
      task('done', { completedAt: now + 1 }),
      task('working', { completedAt: now }),
      task('done'),
    ];
    saveProject(sql, 'rm2', room);
    expect(executiveOverview(sql, owner, owner, false, now)).toMatchObject([
      { open: 1, delivered: [1, 1, 2, 3], due: 4, onTime: 2, cycleMs: day + hour, timedDeliveries: 2 },
    ]);
    expect(projectOverview(sql, member, owner, false, now)).toMatchObject([{ completed: 3 }]);
  }));

it('uses real report transitions, accumulates separate blocked intervals and counts a reopened task once', () =>
  withHouse((sql) => {
    let room = project('flow');
    const item = task('planned');
    room.tasks = [item];
    const report = (status: Exclude<TeamTask['status'], 'planned'>, hours: number) => {
      const at = now + hours * hour;
      const next = localChange(
        room,
        {
          kind: 'report',
          id: item.id,
          status,
          result: 'ready',
          remaining: 'next',
          blocker: 'waiting',
        },
        {
          owner,
          uid: member,
          zone: 'meet',
          members: [owner, member],
          admin: false,
          now: at,
          enabled: room.enabled,
          names: new Map([
            [owner, 'team'],
            [member, 'work'],
          ]),
          id: () => crypto.randomUUID(),
          todos: () => [],
          data: {},
        },
      );
      if (typeof next === 'string') throw new Error(next);
      room = next;
      saveProject(sql, 'meet', room);
      return executiveOverview(sql, owner, owner, true, at)[0]!;
    };
    report('working', 0);
    report('blocked', 1);
    expect(report('blocked', 3)).toMatchObject({ blocked: 1, longestMs: 2 * hour, blockedMs: 2 * hour });
    expect(report('review', 4)).toMatchObject({ blocked: 0, review: 1, longestMs: 0, blockedMs: 3 * hour });
    report('blocked', 6);
    expect(report('done', 7)).toMatchObject({
      blocked: 0,
      cycleMs: 7 * hour,
      blockedMs: 4 * hour,
      delivered: [0, 0, 0, 1],
    });
    expect(report('done', 8)).toMatchObject({ cycleMs: 7 * hour });
    expect(report('working', 9)).toMatchObject({ cycleMs: 0, delivered: [0, 0, 0, 0] });
    expect(report('done', 10)).toMatchObject({ cycleMs: 10 * hour, blockedMs: 4 * hour, delivered: [0, 0, 0, 1] });
  }));
