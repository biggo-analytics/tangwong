import { env, runInDurableObject } from 'cloudflare:test';
import { TEAM_FEATURES, type TeamAction, type TeamFeature, type TeamView } from '@tangwong/protocol/team';
import { afterEach, expect, it, vi } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { enrollHouse } from '../src/subscriptions';
import { googleSlots } from '../src/team-availability';
import { teamStamps } from '../src/team-integrations';
import { executiveOverview, projectOverview } from '../src/team-overview';
import {
  invalidateTeam,
  refreshSource,
  shareSlots,
  stageShortcut,
  type TeamHost,
  teamRequest,
} from '../src/team-service';
import {
  activeProjectZones,
  forgetProjects,
  pendingSources,
  readProject,
  remember,
  reserveSource,
  resolveSource,
  saveProject,
  sources,
  teamWake,
} from '../src/team-store';

const owner = `u${'1'.repeat(20)}`;
const member = `u${'2'.repeat(20)}`;
const other = `u${'3'.repeat(20)}`;
const house = 'abcdefgh12';
const zone = 'meet';
const board = 'a'.repeat(24);
const list = 'b'.repeat(24);
const card = 'c'.repeat(24);
const secret = JSON.stringify([
  {
    house,
    zone,
    trello: { board, key: 'testtest', token: 'testtest', write: true },
    slack: { channel: 'CTEST1234', token: 'xoxb-testtest' },
  },
]);
const config = (enabled: TeamFeature[] = [...TEAM_FEATURES]) =>
  ({ kind: 'configure', name: 'ห้องงาน', enabled }) as const;
const access = (uid: string, role: 'admin' | 'member' | 'remove') => ({ kind: 'access', uid, role }) as const;
const create = (uid: string, source?: string) =>
  ({ kind: 'create', title: 'ทดสอบงาน', owner: uid, due: '', source }) as const;
const provider = { kind: 'provider', action: { op: 'trelloSync' } } as const;
const snapshot = {
  id: board,
  name: 'test',
  shortLink: 'ab123456',
  closed: false,
  lists: [{ id: list, idBoard: board, name: 'todo' }],
  cards: [{ id: card, idList: list, idBoard: board, shortLink: 'cd123456', name: 'งาน', due: null, idMembers: [] }],
  checklists: [],
  members: [],
};
type Fixture = {
  host: TeamHost;
  call: (uid: string, action?: TeamAction) => Promise<TeamView>;
  denied: (uid: string, action?: TeamAction) => Promise<void>;
  notices: string[][];
};

function withProject(run: (fixture: Fixture) => Promise<void>) {
  const stub = env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID()));
  return runInDurableObject(stub, async (_, state) => {
    const sql = state.storage.sql;
    migrateHouse(state.storage);
    for (const uid of [owner, member, other])
      sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,?,'member','{}',1)", uid, uid.slice(-2));
    const route = (await teamStamps(secret, house)).get(zone)!;
    const notices: string[][] = [];
    const host: TeamHost = {
      sql,
      transaction: (fn) => state.storage.transactionSync(fn),
      scope: (z) => (z === zone ? { owner, house, secret, route } : undefined),
      todos: () => [{ id: 7, text: 'ทดสอบ', uid: owner, name: '11', who: '22', assignee: member, done: false, at: 1 }],
      changed: (_, people) => notices.push(people),
      schedule: () => {},
    };
    const send = (uid: string, action?: TeamAction) =>
      teamRequest(
        host,
        zone,
        uid,
        action
          ? {
              revision: readProject(sql, zone).revision,
              action,
              destination: action.kind === 'provider' && action.action.op === 'slackSend' ? 'CTEST1234' : undefined,
            }
          : undefined,
      );
    const call = async (uid: string, action?: TeamAction) => {
      const result = await send(uid, action);
      if ('error' in result) throw new Error(result.error);
      return result.view;
    };
    const denied = async (uid: string, action?: TeamAction) => {
      const revision = readProject(sql, zone).revision;
      expect(await send(uid, action)).toHaveProperty('error');
      expect(readProject(sql, zone).revision).toBe(revision);
    };
    await run({ host, call, denied, notices });
  });
}
afterEach(() => vi.unstubAllGlobals());

function setPlan(sql: SqlStorage, plan: 'lite' | 'team' | 'business', expired = false) {
  const now = Date.now();
  sql.exec(
    "INSERT OR REPLACE INTO kv(k,v) VALUES('subscription',?)",
    JSON.stringify({
      revision: 1,
      history: [],
      term: {
        offer: { plan, addons: [], cycle: 'month' },
        from: now - 1000,
        until: expired ? now - 1 : now + 86400000,
        trial: false,
      },
    }),
  );
}

it('enforces the plan on new switches and preserves disabled data when a term lapses', () =>
  withProject(async ({ host, call, denied }) => {
    const { sql } = host;
    sql.exec("UPDATE kv SET v='v1' WHERE k='map'");
    enrollHouse(sql);
    await denied(owner, config(['work', 'automation']));
    await denied(owner, config(['availability']));
    await denied(owner, config(['dashboard']));
    const free = await call(owner, config(['work', 'meeting']));
    expect(free.plan).toMatchObject({ active: 1, rooms: 1, full: false });
    await call(owner, access(member, 'member'));
    expect((await call(member)).plan).toBeUndefined();
    await denied(member, config([]));
    await denied(member, { kind: 'plan', ids: [] });

    setPlan(sql, 'business');
    const tools = [
      'work',
      'availability',
      'morning',
      'trello',
      'slack',
      'automation',
      'dashboard',
      'executive',
    ] as TeamFeature[];
    const paid = await call(owner, config(tools));
    expect(shareSlots(host, zone, owner, paid.revision, [Date.now() + 3600000])).toBe(true);
    expect(stageShortcut(host, zone, 'paid', 'https://example.test/item')).toBe(true);
    expect(projectOverview(sql, member, owner, true, Date.now())).toHaveLength(1);
    expect(executiveOverview(sql, owner, owner, true, Date.now())).toHaveLength(1);
    invalidateTeam(host, zone, 'trello', 'paid');
    const [queued] = pendingSources(sql, Date.now() + 4000);
    expect(queued).toBeDefined();

    setPlan(sql, 'business', true);
    const paused = await call(owner);
    expect(paused).toMatchObject({
      enabled: ['work'],
      plan: { configured: tools },
      destinations: {},
      writable: [],
      providers: [],
    });
    expect(paused.automation).toBeUndefined();
    expect(paused.inbox).toBeUndefined();
    expect(paused.availability).toBeUndefined();
    expect(projectOverview(sql, member, owner, true, Date.now())).toEqual([]);
    expect(executiveOverview(sql, owner, owner, true, Date.now())).toEqual([]);
    expect(shareSlots(host, zone, owner, paused.revision)).toBe(false);
    expect(stageShortcut(host, zone, 'free', 'https://example.test/blocked')).toBe(false);
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    await denied(owner, provider);
    invalidateTeam(host, zone, 'trello', 'blocked');
    expect(pendingSources(sql, Date.now() + 4000)).toEqual([]);
    await refreshSource(host, queued!);
    expect(fetcher).not.toHaveBeenCalled();

    await call(owner, create(owner));
    await call(owner, { ...config(tools), name: 'เปลี่ยนชื่อ' });
    expect(readProject(sql, zone).enabled).toEqual(tools);
    setPlan(sql, 'business');
    expect(await call(owner)).toMatchObject({
      enabled: tools,
      availability: { count: 1 },
      inbox: [{ url: 'https://example.test/item' }],
    });
    setPlan(sql, 'business', true);
    await call(owner, config([]));
    await denied(owner, config(tools));
    expect(activeProjectZones(sql)).toEqual([]);
  }));

it('applies room caps across projects, counts only live rooms and releases a slot on explicit disable', () =>
  withProject(async ({ host, call, denied }) => {
    const { sql } = host;
    sql.exec("UPDATE kv SET v='v1' WHERE k='map'");
    sql.exec("INSERT INTO rooms(id,name,x,y,w,h,by,at,meet) VALUES (71,'team',1,1,16,24,?,1,1)", owner);
    const scope = host.scope(zone);
    host.scope = () => scope;
    const changes = vi.fn();
    host.capacityChanged = changes;
    const second = (action?: TeamAction) =>
      teamRequest(host, 'rm71', owner, action ? { revision: readProject(sql, 'rm71').revision, action } : undefined);
    const both = config(['work', 'dashboard']);
    setPlan(sql, 'lite');
    await call(owner, both);
    expect(await second(both)).toMatchObject({ status: 403 });
    expect(changes.mock.calls).toEqual([[zone]]);
    expect(await second()).toHaveProperty('view.plan.full', true);
    await call(owner, config([]));
    expect(await second(both)).toHaveProperty('view.plan.full', false);
    expect(changes.mock.calls).toEqual([[zone], [zone], ['rm71']]);
    await denied(owner, both);
    expect(await second(create(owner))).toHaveProperty('view.tasks.0.title', 'ทดสอบงาน');
    setPlan(sql, 'team');
    await call(owner, both);
    expect(activeProjectZones(sql)).toEqual([zone, 'rm71']);
    setPlan(sql, 'lite');
    expect(await second()).toMatchObject({ view: { enabled: [], tasks: [], plan: { full: true } } });
    expect(await second(create(owner))).toHaveProperty('status', 403);
    expect(projectOverview(sql, owner, owner, true, Date.now()).map((p) => p.zone)).toEqual([zone]);
    sql.exec("UPDATE kv SET v='v2' WHERE k='map'");
    expect(await second()).toHaveProperty('view.tasks.0.title', 'ทดสอบงาน');
    expect(activeProjectZones(sql)).toEqual(['rm71']);
    sql.exec('UPDATE rooms SET deleted_at=1 WHERE id=71');
    expect(activeProjectZones(sql)).toEqual([]);
    sql.exec('UPDATE rooms SET deleted_at=NULL,meet=0 WHERE id=71');
    expect(activeProjectZones(sql)).toEqual([]);
  }));

it('keeps the room off until enabled, authorizes every change and prevents concurrent overwrites', () =>
  withProject(async ({ host, call, denied, notices }) => {
    expect((await call(owner)).enabled).toEqual([]);
    await denied(member);
    await denied(owner, create(owner));
    await denied(owner, { kind: 'link', url: 'https://example.test', title: 'a' });
    await denied(owner, { kind: 'identity', trello: 'name', github: '' });
    await denied(owner, access(owner, 'remove'));
    await denied(owner, access('missing', 'member'));
    await call(owner, access(member, 'admin'));
    await denied(member, access(other, 'admin'));
    await denied(member, access(member, 'member'));
    await call(member, access(other, 'member'));
    expect(notices[0]).not.toContain(other);
    const view = await call(member, config(['work', 'work', 'room']));
    expect(view.enabled).toEqual(['work', 'room']);
    expect(view.owner).toBe(false);
    expect((await call(other)).audit).toEqual([]);
    await denied(other, config());
    await denied(other, access(member, 'remove'));
    await denied(other, { kind: 'link', title: 'link', url: 'https://example.test' });
    const link = { kind: 'link', title: 'link', url: 'https://example.test' } as const;
    const [first, second] = await Promise.all(
      [link, link].map((action) => teamRequest(host, zone, owner, { revision: view.revision, action })),
    );
    expect(first).toHaveProperty('view');
    expect(second).toHaveProperty('status', 409);
    expect(await teamRequest(host, 'rm3', member)).toHaveProperty('status', 403);
    const id = (await call(other)).links[0]!.id;
    await call(owner, { kind: 'unlink', id });
    expect((await call(other)).links).toEqual([]);
    await call(member, access(other, 'remove'));
    await denied(other);
    expect(notices.at(-1)).toContain(other);
    host.sql.exec('UPDATE members SET banned=1 WHERE uid=?', member);
    await denied(member);
    expect((await call(owner)).people).toHaveLength(1);
  }));

it('links a meeting once, checks assignee, help, report and disabled projections, and forgets after reassignment', () =>
  withProject(async ({ host, call, denied }) => {
    await call(owner, config());
    await call(owner, access(member, 'member'));
    await call(owner, access(other, 'member'));
    await denied(member, create(other));
    await denied(member, create(member, 'meeting:10'));
    await denied(owner, create(owner, 'meeting:7'));
    const task = (await call(member, create(member))).tasks[0]!;
    const { id } = task;
    expect(task).not.toHaveProperty('authors');
    await denied(other, { kind: 'delete', id });
    await denied(member, { kind: 'assign', id, uid: 'not-in-project' });
    await denied(other, { kind: 'plan', ids: [id] });
    await call(member, { kind: 'attach', id, source: 'meeting:7' });
    await denied(member, { kind: 'attach', id, source: 'meeting:7' });
    await denied(member, create(member, 'meeting:7'));
    await call(member, { kind: 'plan', ids: [id] });
    const report = { kind: 'report', id, result: '', remaining: '', blocker: '', status: 'done' } as const;
    await denied(member, report);
    await denied(member, { ...report, status: 'blocked', remaining: 'QA' });
    await call(member, { ...report, status: 'blocked', remaining: 'QA', blocker: 'รอตรวจ' });
    const assist = { kind: 'assist', id } as const;
    await denied(other, assist);
    await call(member, { kind: 'help', id, text: 'ขอคนตรวจ' });
    await denied(member, assist);
    await call(other, assist);
    await denied(owner, assist);
    await call(other, assist);
    const before = (await call(other, assist)).tasks[0]!;
    expect(before.helper).toBe(other);
    await call(owner, config(['work']));
    expect((await call(member)).tasks[0]).toEqual(expect.objectContaining({ help: '' }));
    expect((await call(member)).tasks[0]).not.toHaveProperty('source');
    await denied(member, { kind: 'plan', ids: [id] });
    await denied(other, assist);
    await denied(member, create(member, 'meeting:7'));
    await call(owner, config());
    await call(owner, access(other, 'remove'));
    expect((await call(owner)).tasks[0]).not.toHaveProperty('helper');
    const done = await call(member, { ...report, result: 'ผ่าน' });
    expect(done.tasks[0]).toMatchObject({ status: 'done', remaining: '', help: '', blocker: '' });
    await denied(member, { kind: 'help', text: 'a', id });
    await call(member, { ...report, status: 'working', remaining: 'ตรวจซ้ำ' });
    await call(owner, { kind: 'assign', uid: owner, id });
    await call(member, create(member));
    const newId = (await call(member)).tasks[0]!.id;
    await call(member, { kind: 'delete', id: newId });
    expect(forgetProjects(host.sql, member, false)).toEqual([zone]);
    expect((await call(owner)).tasks).toHaveLength(1);
    forgetProjects(host.sql, member, true);
    expect(JSON.stringify(readProject(host.sql, zone))).not.toContain(member);
    expect((await call(owner)).tasks).toEqual([]);
  }));

it('filters private modules and identities, removing personal records on revocation', () =>
  withProject(async ({ host, call, denied }) => {
    await call(owner, access(member, 'admin'));
    await call(member, config());
    await call(member, access(other, 'member'));
    await call(member, { kind: 'identity', github: 'cat', trello: 'owl' });
    await call(member, { kind: 'link', title: 'guide', url: 'https://example.test' });
    await call(member, { kind: 'extra', action: { kind: 'create', draft: { feature: 'checkin', mode: 'wfh' } } });
    expect((await call(other)).extras.entries).toEqual([]);
    await denied(other, {
      kind: 'extra',
      action: { kind: 'create', draft: { feature: 'hiring', title: 'a', code: 'A23' } },
    });
    expect((await call(owner)).extras.entries).toHaveLength(1);
    await call(member, config(['work', 'github']));
    const hidden = await call(member, { kind: 'identity', github: 'other', trello: '' });
    expect(hidden.people[1]).not.toHaveProperty('trello');
    expect(hidden.links).toEqual([]);
    expect(hidden.extras.entries).toEqual([]);
    expect((await call(member, config())).people[1]?.trello).toBe('owl');
    await call(owner, access(member, 'remove'));
    expect((await call(owner)).extras.entries).toEqual([]);
    forgetProjects(host.sql, member, true);
    expect((await call(owner)).links).toEqual([]);
    expect((await call(owner)).name).toBe('พื้นที่ทีม');
  }));

it('bounds snapshots, deduplicates deliveries, rejects obsolete or unscoped data and expires receipts', () =>
  withProject(async ({ host, call, denied }) => {
    const sql = host.sql,
      now = Date.now();
    expect(teamWake(sql)).toBe(null);
    await call(owner, config());
    const route = (await teamStamps(secret, house)).get(zone)!;
    const token = reserveSource(sql, zone, 'github', route, null);
    const github = {
      repo: 'test/repo',
      issues: [{ number: 2, title: 'fix', url: 'https://github.com/test/repo/issues/2', state: 'เปิด', assignees: [] }],
      pulls: [],
      deployments: [],
      limited: false,
    };
    expect(resolveSource(sql, zone, 'github', 'old', { github }, now)).toBe(false);
    expect(resolveSource(sql, zone, 'github', token, { github: { ...github, repo: 'x'.repeat(102500) } }, now)).toBe(
      false,
    );
    expect(resolveSource(sql, zone, 'github', token, { github }, now)).toBe(true);
    expect(sources(sql, zone, 'different', now).data).toEqual({});
    expect((await call(owner)).data.github).toBeUndefined();
    expect(sources(sql, zone, route, now).data.github).toEqual(github);
    await denied(owner, create(owner, 'github:pr:9'));
    expect(remember(sql, zone, 'github', 'test', now)).toBe(true);
    expect(remember(sql, zone, 'github', 'test', now)).toBe(false);
    expect(teamWake(sql)).toBe(now + 86400000);
    expect(pendingSources(sql, now + 86400000)).toEqual([]);
    expect(sources(sql, zone, route, now + 86400000).data).toEqual({});
    expect(teamWake(sql)).toBe(null);
    const p = readProject(sql, zone);
    expect(saveProject(sql, zone, { ...p, name: 'x'.repeat(1550000) })).toBe(false);
    expect(readProject(sql, zone).name).toBe(p.name);
  }));

it('uses only configured providers, schedules refresh on a verified event, and authorizes publications', () =>
  withProject(async ({ host, call, denied }) => {
    const fetcher = vi.fn(async () => Response.json(snapshot));
    vi.stubGlobal('fetch', fetcher);
    await call(owner, access(member, 'member'));
    await denied(owner, provider);
    await call(owner, config());
    await denied(member, { kind: 'provider', action: { op: 'slackSend', text: 'test' } });
    await denied(owner, { kind: 'provider', action: { op: 'githubSync' } });
    const view = await call(member, provider);
    expect(view.data.trello?.cards[0]?.id).toBe(card);
    expect(view.writable).toEqual([]);
    expect(view.destinations).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain('testtest');
    await denied(owner, provider);
    const linked = await call(member, { ...create(member, `trello:${card}`), url: 'https://example.test' });
    expect(linked.tasks[0]?.url).toBe('https://trello.com/c/cd123456');
    expect(fetcher).toHaveBeenCalledTimes(1);
    invalidateTeam(host, zone, 'trello', 'first');
    invalidateTeam(host, zone, 'trello', 'first');
    invalidateTeam(host, zone, 'trello', 'second');
    expect((await call(owner)).stale).toEqual(['trello']);
    const pending = pendingSources(host.sql, Date.now() + 4000);
    expect(pending).toHaveLength(1);
    await refreshSource(host, pending[0]!);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((await call(owner)).stale).toEqual([]);
    fetcher.mockImplementationOnce(async () => Response.json({ ok: true, channel: 'CTEST1234', ts: '1' }));
    const send = { kind: 'provider', action: { op: 'slackSend', text: 'ทดสอบ' } } as const;
    await call(owner, send);
    await denied(owner, send);
    fetcher.mockImplementationOnce(async () => Response.error());
    expect(
      await teamRequest(host, zone, owner, {
        revision: readProject(host.sql, zone).revision,
        destination: 'CTEST1234',
        action: { kind: 'provider', action: { op: 'slackSend', text: 'อีกข้อความ' } },
      }),
    ).toHaveProperty('status', 503);
    await call(owner, config([]));
    invalidateTeam(host, zone, 'trello', 'third');
    await refreshSource(host, pending[0]!);
    expect((await call(owner, config())).data).toEqual({});
  }));

it('redacts other rooms, stages verified links only for admins and binds outbound writes to the reviewed destination', () =>
  withProject(async ({ host, call, denied, notices }) => {
    const stats = (uid: string) => projectOverview(host.sql, uid, owner, true, Date.now());
    const url = 'https://test.slack.com/archives/CTEST1234/p12345';
    expect(stageShortcut(host, zone, 'a', url)).toBe(false);
    await call(owner, config());
    await call(owner, access(member, 'member'));
    await call(member, { ...create(member), due: '2020-01-01' });
    expect(stats(other)).toHaveLength(0);
    expect(stats(owner)[0]).toMatchObject({ open: 1, mine: 0, blocked: 0, late: 1, completed: 0 });
    expect(stats(member)[0]?.mine).toBe(1);
    expect(projectOverview(host.sql, member, owner, false, Date.now())).toHaveLength(0);
    expect(stageShortcut(host, zone, 'a', url)).toBe(true);
    expect(stageShortcut(host, zone, 'a', url)).toBe(true);
    expect(notices.at(-1)).toEqual([owner]);
    expect((await call(member)).inbox).toBeUndefined();
    const view = await call(owner);
    expect(view.inbox).toHaveLength(1);
    const id = view.inbox![0]!.id;
    await denied(member, { kind: 'inbox', id });
    await denied(owner, { kind: 'inbox', id, task: { owner: other, due: '', title: 'a' } });
    const result = await call(owner, { kind: 'inbox', id, task: { owner: member, due: '', title: 'b' } });
    expect(result.inbox).toHaveLength(0);
    expect(result.tasks[0]?.url).toBe(url);
    await denied(owner, { kind: 'inbox', id });
    expect(
      await teamRequest(host, zone, owner, {
        revision: result.revision,
        destination: 'CDIFFERENT',
        action: { kind: 'provider', action: { op: 'slackSend', text: 'a' } },
      }),
    ).toHaveProperty('status', 409);
    await call(owner, config(['work']));
    expect(stats(member)).toHaveLength(0);
  }));

it('offers only common slots, checks consent revision and deletes on withdrawal, scope change and expiry', () =>
  withProject(async ({ host, call }) => {
    const now = Date.parse('2026-12-21T08:00:00+07:00');
    const busy = [{ start: '2026-12-21T09:00:00+07:00', end: '2026-12-21T10:00:00+07:00' }];
    const fake = vi.fn(async () => Response.json({ calendars: { primary: { busy } } }));
    vi.stubGlobal('fetch', fake);
    const slots = await googleSlots('test', now);
    expect(slots).toHaveLength(78);
    expect(slots![0]).toBe(now + 7200000);
    fake.mockImplementationOnce(async () => Response.json({ calendars: { primary: { busy: [], errors: [{}] } } }));
    expect(await googleSlots('test', now)).toBeNull();
    fake.mockImplementationOnce(async () =>
      Response.json({ calendars: { primary: { busy: [{ start: 'bad', end: 'bad' }] } } }),
    );
    expect(await googleSlots('test', now)).toBeNull();
    const enabled = await call(owner, config(['availability']));
    const view = await call(owner, access(member, 'member'));
    const next = Date.now() + 3600000;
    expect(shareSlots(host, zone, member, enabled.revision, [next])).toBe(false);
    expect(shareSlots(host, zone, other, view.revision, [next])).toBe(false);
    expect(shareSlots(host, zone, member, view.revision)).toBe(true);
    expect(shareSlots(host, zone, member, view.revision, [next, next + 3600000])).toBe(true);
    expect((await call(owner)).availability).toMatchObject({ count: 1, common: [] });
    expect(shareSlots(host, zone, owner, view.revision, [next])).toBe(true);
    expect((await call(member)).availability?.common).toEqual([next]);
    const withdrawn = await call(member, { kind: 'withdrawSlots' });
    expect(withdrawn.availability?.sharedUntil).toBeUndefined();
    expect(withdrawn.availability?.count).toBe(1);
    pendingSources(host.sql, Date.now() + 86400001);
    expect((await call(owner)).availability?.count).toBe(0);
    await call(owner, config([]));
    expect((await call(owner)).availability).toBeUndefined();
  }));

it('rejects resolved support sources, detaches deleted links and erases copied work after reassignment', () =>
  withProject(async ({ host, call, denied }) => {
    await call(owner, config());
    await call(owner, access(member, 'member'));
    const open = async () =>
      (
        await call(member, {
          kind: 'extra',
          action: {
            kind: 'create',
            draft: {
              feature: 'support',
              title: 'งานทดสอบ',
              body: 'ช่วยตรวจ',
              feedback: false,
              slaHours: 24,
              link: 'https://example.test/ticket',
            },
          },
        })
      ).extras.entries[0]!.id;
    const first = await open();
    await call(owner, { kind: 'extra', action: { kind: 'claim', id: first } });
    await call(owner, { kind: 'extra', action: { kind: 'resolve', id: first, reply: 'ตรวจแล้ว' } });
    await denied(owner, create(owner, `support:${first}`));
    const second = await open();
    const linked = await call(owner, create(owner, `support:${second}`));
    expect(linked.tasks[0]?.url).toBe('https://example.test/ticket');
    expect(linked.tasks[0]).not.toHaveProperty('original');
    const removed = await call(member, { kind: 'extra', action: { kind: 'remove', id: second } });
    expect(removed.tasks[0]).not.toHaveProperty('source');
    expect(removed.tasks[0]).not.toHaveProperty('url');
    forgetProjects(host.sql, member, true);
    expect((await call(owner)).tasks).toHaveLength(0);
  }));

it('keeps projects across schema initialization, excludes trashed rooms, and cascades a permanent deletion', () => {
  const stub = env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID()));
  return runInDurableObject(stub, (_, state) => {
    const { storage } = state;
    migrateHouse(storage);
    const sql = storage.sql;
    sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,'team','owner','{}',1)", owner);
    sql.exec("INSERT INTO rooms(id, name,x,y,w,h,by,at,meet) VALUES (71,'team',1,1,16,24,?,1,1)", owner);
    const project = readProject(sql, 'rm71');
    project.enabled = ['work', 'dashboard'];
    project.name = 'test';
    expect(saveProject(sql, 'rm71', project)).toBe(true);
    remember(sql, 'rm71', 'slack', 'example', 1);
    reserveSource(sql, 'rm71', 'trello', 'test', 30);
    sql.exec("INSERT INTO team_slots(zone,uid,slots,expiry) VALUES ('rm71',?,'[]',10)", owner);
    sql.exec("INSERT INTO team_inbox(id,zone,route,url,at) VALUES ('test','rm71','test','https://example.test',1)");
    migrateHouse(storage);
    const overview = () => projectOverview(sql, owner, owner, false, 12);
    expect(overview()).toEqual([expect.objectContaining({ zone: 'rm71', name: 'test', open: 0 })]);
    sql.exec('UPDATE rooms SET deleted_at=2 WHERE id=71');
    expect(overview()).toEqual([]);
    expect(readProject(sql, 'rm71').name).toBe('test');
    sql.exec('UPDATE rooms SET deleted_at=NULL WHERE id=71');
    expect(overview()).toHaveLength(1);
    sql.exec('DELETE FROM rooms WHERE id=71');
    expect(readProject(sql, 'rm71')).toEqual(readProject(sql, 'meet'));
    expect(teamWake(sql)).toBeNull();
  });
});

it('stops a Trello move when the approving admin loses access during the board read', () =>
  withProject(async ({ host, call }) => {
    await call(owner, config());
    const view = await call(owner, access(member, 'admin'));
    const fetcher = vi.fn(async () => {
      await call(owner, access(member, 'remove'));
      return Response.json(snapshot);
    });
    vi.stubGlobal('fetch', fetcher);
    const reply = await teamRequest(host, zone, member, {
      revision: view.revision,
      destination: board,
      action: { kind: 'provider', action: { op: 'trelloMove', list, card } },
    });
    expect(reply).toHaveProperty('status', 403);
    expect(fetcher).toHaveBeenCalledTimes(1);
  }));

it('keeps a single task when a meeting follow-up is also tracked on a Trello card', () =>
  withProject(async ({ call, denied }) => {
    await call(owner, config());
    await call(owner, access(member, 'member'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(snapshot)),
    );
    await call(member, provider);
    const { id } = (await call(member, create(member, 'meeting:7'))).tasks[0]!;
    const attach = { kind: 'attach', id, source: `trello:${card}` } as const;
    const view = await call(member, attach);
    expect(view.tasks).toHaveLength(1);
    expect(view.tasks[0]).toMatchObject({
      source: 'meeting:7',
      related: [{ source: attach.source, url: 'https://trello.com/c/cd123456' }],
    });
    await denied(member, attach);
    await denied(member, create(member, attach.source));
    await call(member, { kind: 'report', id, status: 'review', result: 'พร้อมตรวจ', remaining: 'รอตรวจ', blocker: '' });
    const hidden = await call(owner, config(['work', 'meeting']));
    expect(hidden.tasks[0]?.status).toBe('review');
    expect(JSON.stringify(hidden.tasks)).not.toContain('trello');
  }));

it('isolates rotated credentials and rejects ambiguous bindings without exposing tokens', async () => {
  const a = { house, zone: 'rm1', slack: { channel: 'CTEST1234', token: 'xoxb-testroom' } };
  const b = { ...a, zone: 'rm2' };
  const first = await teamStamps(JSON.stringify([a, b]), house);
  const next = await teamStamps(JSON.stringify([{ ...b, slack: { ...b.slack, token: 'xoxb-replaced' } }, a]), house);
  expect(first.size).toBe(2);
  expect(first.get('rm1')).toBe(next.get('rm1'));
  expect(first.get('rm2')).not.toBe(next.get('rm2'));
  expect(first.get('rm1')).not.toContain(a.slack.token);
  expect((await teamStamps(JSON.stringify([a, a, b]), house)).has('rm1')).toBe(false);
  expect((await teamStamps(JSON.stringify([a]), 'otherhouse')).size).toBe(0);
});

it('starts closed and can stop all management tools together without losing project data or contacting a provider', () =>
  withProject(async ({ host, call, denied }) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const summary = (uid: string) => executiveOverview(host.sql, uid, owner, true, Date.now());
    const empty = await call(owner);
    expect(empty.enabled).toEqual([]);
    expect(empty.automation).toBeUndefined();
    expect(empty.resources).toBeUndefined();
    expect(summary(owner)).toEqual([]);
    const budget = { kind: 'resource', action: { kind: 'budget', satang: 123000 } } as const;
    await denied(owner, budget);
    await call(owner, access(member, 'member'));
    await call(owner, config(['work', 'manager', 'search', 'workload', 'timesheet', 'executive', 'automation']));
    const task = (await call(member, create(member))).tasks[0]!;
    const blocked = {
      kind: 'report',
      id: task.id,
      status: 'blocked',
      remaining: 'QA',
      blocker: 'รอสิทธิ์',
      result: '',
    } as const;
    await call(member, blocked);
    expect(summary(owner)[0]).toMatchObject({ open: 1, blocked: 1 });
    expect(summary(member)).toEqual([]);
    await call(member, { ...blocked, status: 'done', blocker: '', remaining: '', result: 'ยืนยันสิทธิ์แล้ว' });
    await denied(member, budget);
    const approved = await call(owner, budget);
    expect(approved.resources?.budget).toBe(123000);
    expect(approved.automation?.rules).toEqual([]);
    const scoped = await call(member);
    expect(scoped.automation).toBeUndefined();
    expect(scoped.resources?.budget).toBeUndefined();
    expect(scoped.tasks[0]?.resolutions?.[0]?.problem).toBe('รอสิทธิ์');
    const shut = await call(owner, config([]));
    expect(shut.enabled).toEqual([]);
    expect(shut.tasks).toEqual([]);
    expect(shut.resources).toBeUndefined();
    expect(shut.automation).toBeUndefined();
    expect(summary(owner)).toEqual([]);
    await denied(member, blocked);
    await denied(owner, budget);
    await denied(owner, provider);
    expect((await call(owner, config(['work']))).tasks[0]?.resolutions).toBeUndefined();
    const again = await call(owner, config(['work', 'search', 'timesheet']));
    expect(again.resources?.budget).toBe(123000);
    expect(again.tasks[0]?.resolutions).toHaveLength(1);
    expect(fetch).not.toHaveBeenCalled();
  }));
