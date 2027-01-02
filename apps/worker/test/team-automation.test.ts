import { env, runInDurableObject } from 'cloudflare:test';
import type { AutomationRule, ProviderData } from '@tangwong/protocol/team';
import { afterEach, expect, it, vi } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { applySource, matchingRefs } from '../src/team-automation';
import { invalidateTeam, oldBoards, refreshSource, type TeamHost, teamRequest } from '../src/team-service';
import { pendingSources, readProject, reserveSource, saveProject, sources } from '../src/team-store';

const owner = `u${'1'.repeat(20)}`;
const approver = `u${'2'.repeat(20)}`;
const house = 'abcdefgh12';
const zone = 'meet';
const board = 'a'.repeat(24);
const list = 'b'.repeat(24);
const channel = 'C00000001';
const secret = JSON.stringify([
  {
    house,
    zone,
    trello: { board, key: crypto.randomUUID(), token: crypto.randomUUID() },
    slack: { channel, token: `xoxb-${crypto.randomUUID()}` },
  },
]);
const scope = { house, owner, secret, route: 'route' };
const rule: AutomationRule = { id: 1, by: owner, event: 'cardAdded', source: board, slack: { by: approver, channel } };
const move: AutomationRule = { ...rule, id: 2, event: 'cardMoved', list };
const card = {
  id: 'c'.repeat(24),
  list,
  title: 'private <!channel>',
  url: 'https://trello.com/c/12345678',
  checks: [],
  members: ['private'],
};
const other = { ...card, id: 'd'.repeat(24), url: 'https://trello.com/c/87654321' };
const data = (cards: (typeof card)[], limited = false): ProviderData => ({
  trello: { name: 'private', url: 'https://trello.com/b/12341234', lists: [], cards, limited },
});
const repo = 'sample/project';
const pull = {
  number: 4,
  title: 'private',
  url: '',
  state: 'เปิด',
  author: 'demo',
  review: 'รอรีวิว',
  checks: 'สำเร็จ',
  sha: 'a'.repeat(40),
  mergedAt: undefined as string | undefined,
};
const issue = { number: 9, title: 'private', url: '', state: 'เปิด', assignees: [] };
const snapshot = (pulls: (typeof pull)[], issues: (typeof issue)[] = [], limited = false): ProviderData => ({
  github: { repo, issues, pulls, deployments: [], limited },
});

afterEach(() => vi.unstubAllGlobals());

it('detects visible additions and real moves into a selected list, ignoring partial or untrusted additions', () => {
  const now = data([card, other]);
  expect(matchingRefs(rule, {}, now)).toEqual([]);
  expect(matchingRefs(rule, data([], true), now)).toEqual([]);
  expect(matchingRefs(rule, data([other]), now)).toEqual(['12345678']);
  expect(matchingRefs(rule, data([]), data([{ ...card, url: 'https://else.invalid/c/12345678' }]))).toEqual([]);
  expect(matchingRefs(move, data([card]), now)).toEqual([]);
  expect(matchingRefs(move, data([{ ...card, list: board }], true), now)).toEqual(['12345678']);
  expect(matchingRefs(move, now, data([{ ...card, list: board }]))).toEqual([]);
});

it('detects only comparable GitHub changes and one CI transition per failing head', () => {
  const changed = { ...pull, review: 'อนุมัติแล้ว', mergedAt: '2026-01-01T00:00:00Z', checks: 'ไม่ผ่าน' };
  const first = snapshot([pull]);
  const second = snapshot([changed], [issue]);
  const one = (event: AutomationRule['event']): AutomationRule => ({ ...rule, event, source: repo });
  for (const event of ['prMerged', 'prApproved', 'checksFailed', 'issueAdded'] as const) {
    expect(matchingRefs(one(event), first, second)).toEqual([event === 'issueAdded' ? '9' : '4']);
    expect(matchingRefs(one(event), second, second)).toEqual([]);
    expect(matchingRefs(one(event), {}, second)).toEqual([]);
    expect(matchingRefs({ ...one(event), source: 'other/repo' }, first, second)).toEqual([]);
  }
  expect(matchingRefs(one('issueAdded'), snapshot([], [], true), second)).toEqual([]);
  expect(matchingRefs(one('prMerged'), snapshot([]), second)).toEqual([]);
  expect(matchingRefs(one('checksFailed'), second, snapshot([{ ...changed, checks: 'เกิดข้อผิดพลาด' }]))).toEqual([]);
  expect(matchingRefs(one('checksFailed'), second, snapshot([{ ...changed, sha: 'b'.repeat(40) }]))).toEqual(['4']);
});

function fixture(test: (host: TeamHost) => Promise<void>) {
  const stub = env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID()));
  return runInDurableObject(stub, async (_, state) => {
    migrateHouse(state.storage);
    const sql = state.storage.sql;
    for (const uid of [owner, approver])
      sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,?,'member','{}',1)", uid, uid.slice(-2));
    const p = readProject(sql, zone);
    p.enabled = ['trello', 'automation', 'slack'];
    p.access = [{ uid: approver, admin: true }];
    p.automation = { next: 3, rules: [rule, move], history: [] };
    saveProject(sql, zone, p);
    await test({
      sql,
      scope: () => scope,
      transaction: (fn) => state.storage.transactionSync(fn),
      todos: () => [],
      changed: () => {},
      schedule: () => {},
    });
  });
}
const reserve = (host: TeamHost) => ({
  zone,
  route: scope.route,
  provider: 'trello' as const,
  token: reserveSource(host.sql, zone, 'trello', scope.route, null),
});
const refresh = (host: TeamHost, input: ProviderData, revision = readProject(host.sql, zone).revision) =>
  applySource(host, reserve(host), input, revision);
const history = (host: TeamHost) => readProject(host.sql, zone).automation!.history;
function afterCooldown(host: TeamHost) {
  const project = readProject(host.sql, zone);
  project.automation!.lastAttempt = Date.now() - 60_000;
  saveProject(host.sql, zone, project);
}
const delivered = () => Response.json({ ok: true, channel, ts: '1.23' });

it('keeps permitted syncs working while paused paid rules cannot draft or post', () =>
  fixture(async (host) => {
    const post = vi.fn();
    vi.stubGlobal('fetch', post);
    await refresh(host, data([]));
    const now = Date.now();
    host.sql.exec("UPDATE kv SET v='v1' WHERE k='map'");
    host.sql.exec(
      "INSERT INTO kv(k,v) VALUES('subscription',?)",
      JSON.stringify({
        revision: 1,
        history: [],
        term: { offer: { plan: 'team', addons: [], cycle: 'month' }, from: now, until: now + 86400000, trial: false },
      }),
    );
    await refresh(host, data([card]));
    expect(sources(host.sql, zone, scope.route, Date.now()).data).toEqual(data([card]));
    expect(history(host)).toEqual([]);
    expect(readProject(host.sql, zone).automation?.rules).toEqual([rule, move]);
    expect(post).not.toHaveBeenCalled();
  }));

it('reserves one message before delivery, deduplicates replays and rate-limits bursts without publishing free text', () =>
  fixture(async (host) => {
    const post = vi.fn(async (_url: string, _init: RequestInit) => {
      expect(history(host).map((h) => h.status)).toEqual(['uncertain', 'uncertain']);
      return delivered();
    });
    vi.stubGlobal('fetch', post);
    await refresh(host, data([{ ...card, list: board }]));
    expect(post).not.toHaveBeenCalled();
    const row = reserve(host);
    await applySource(host, row, data([card, other]), 0);
    expect(history(host).map((h) => h.status)).toEqual(['sent', 'sent']);
    const [url, req] = post.mock.calls[0]!;
    expect(url).toBe('https://slack.com/api/chat.postMessage');
    const payload = JSON.parse(String(req.body));
    expect(payload.channel).toBe(channel);
    expect(payload.blocks[0].text.text).toContain('12345678');
    expect(payload.blocks[0].text.text).toContain('87654321');
    expect(JSON.stringify(payload)).not.toMatch(/private|https:|<!channel>/);
    await applySource(host, row, data([]), 2);
    expect(sources(host.sql, zone, scope.route, Date.now()).data).toEqual(data([card, other]));
    await refresh(host, data([card, other]));
    expect(history(host)).toHaveLength(2);
    await refresh(host, data([]));
    await refresh(host, data([card]));
    expect(history(host)[0]?.status).toBe('limited');
    expect(post).toHaveBeenCalledOnce();
  }));

it('rejects stale tokens, disabled rooms, superseded route stamps, expired baselines and incomplete snapshots', () =>
  fixture(async (host) => {
    const post = vi.fn();
    vi.stubGlobal('fetch', post);
    await refresh(host, data([]));
    const old = reserve(host);
    const row = reserve(host);
    await applySource(host, old, data([card]), 0);
    await applySource(host, { ...row, route: 'changed' }, data([card]), 0);
    await applySource(host, row, {}, 0);
    host.sql.exec('UPDATE team_sources SET expiry=1');
    await applySource(host, row, data([card]), 0);
    await refresh(host, data([]));
    host.sql.exec('UPDATE members SET banned=1 WHERE uid=?', owner);
    await refresh(host, data([card]));
    const p = readProject(host.sql, zone);
    p.enabled = [];
    saveProject(host.sql, zone, p);
    await refresh(host, data([other]));
    expect(history(host)).toEqual([]);
    expect(post).not.toHaveBeenCalled();
  }));

it('only keeps drafts on concurrent edits, disabled publication or revoked approver access, with bounded retention', () =>
  fixture(async (host) => {
    const post = vi.fn();
    vi.stubGlobal('fetch', post);
    await refresh(host, data([]));
    await refresh(host, data([card]), -1);
    expect(history(host)[0]?.status).toBe('draft');
    host.sql.exec('UPDATE members SET banned=1 WHERE uid=?', approver);
    for (let n = 0; n < 31; n++) await refresh(host, data([n % 2 === 0 ? other : card]));
    expect(history(host)).toHaveLength(30);
    expect(history(host).every((h) => h.status === 'draft')).toBe(true);
    const p = readProject(host.sql, zone);
    p.automation!.rules = [
      { ...rule, source: list },
      { ...move, by: approver },
    ];
    saveProject(host.sql, zone, p);
    await refresh(host, data([card]));
    expect(readProject(host.sql, zone).revision).toBe(p.revision);
    expect(post).not.toHaveBeenCalled();
  }));

it('never retries an unknown Slack result or a revoked destination between reservation and dispatch', () =>
  fixture(async (host) => {
    const post = vi.fn().mockRejectedValue(new Error('unknown'));
    vi.stubGlobal('fetch', post);
    await refresh(host, data([]));
    await refresh(host, data([card]));
    expect(history(host)[0]?.status).toBe('uncertain');
    await refresh(host, data([card]));
    afterCooldown(host);
    let live = true;
    host.scope = () => (live ? scope : undefined);
    const transaction = host.transaction;
    host.transaction = (fn) => {
      const batch = transaction(fn);
      live = false;
      return batch;
    };
    await refresh(host, data([other]));
    expect(post).toHaveBeenCalledOnce();
  }));

it('preserves unrelated concurrent edits and cannot restore an erased rule after Slack responds', () =>
  fixture(async (host) => {
    const post = vi.fn(async () => {
      const p = readProject(host.sql, zone);
      p.name = 'แก้ไขแล้ว';
      p.revision++;
      if (p.automation!.history.length > 1) p.automation = { next: 9, rules: [], history: [] };
      saveProject(host.sql, zone, p);
      return delivered();
    });
    vi.stubGlobal('fetch', post);
    await refresh(host, data([]));
    await refresh(host, data([card]));
    expect(readProject(host.sql, zone).name).toBe('แก้ไขแล้ว');
    expect(history(host)[0]?.status).toBe('sent');
    afterCooldown(host);
    await refresh(host, data([other]));
    expect(post).toHaveBeenCalledTimes(2);
    expect(history(host)).toEqual([]);
  }));

it('follows the scheduled SQL refresh path, revokes a demoted administrator mid-read and keeps rules private', () =>
  fixture(async (host) => {
    await refresh(host, data([]));
    const authorize = { kind: 'authorize', event: 'cardAdded', source: board, id: 1, channel, confirm: true } as const;
    expect(
      await teamRequest(host, zone, owner, {
        revision: 0,
        action: { kind: 'automation', action: { ...authorize, channel: 'C00000002' } },
      }),
    ).toHaveProperty('status', 403);
    const read = vi.fn(async () => {
      const demote = await teamRequest(host, zone, owner, {
        revision: 0,
        action: { kind: 'access', uid: approver, role: 'member' },
      });
      expect(demote).toHaveProperty('view');
      return Response.json({
        id: board,
        shortLink: '12341234',
        name: 'test',
        closed: false,
        lists: [{ id: list, name: 'inbox', idBoard: board }],
        cards: [
          {
            id: card.id,
            shortLink: '12345678',
            idList: list,
            idBoard: board,
            name: card.title,
            due: null,
            idMembers: [],
          },
        ],
        members: [],
        checklists: [],
      });
    });
    vi.stubGlobal('fetch', read);
    invalidateTeam(host, zone, 'trello', 'delivery');
    invalidateTeam(host, zone, 'trello', 'delivery');
    const pending = pendingSources(host.sql, Date.now() + 4000);
    expect(pending).toHaveLength(1);
    await refreshSource(host, pending[0]!);
    const p = readProject(host.sql, zone);
    expect(p.automation?.rules[0]?.slack).toBeUndefined();
    expect(history(host)[0]?.status).toBe('draft');
    expect(await teamRequest(host, zone, approver)).not.toHaveProperty('view.automation');
    expect(
      await teamRequest(host, zone, approver, {
        revision: p.revision,
        action: { kind: 'automation', action: authorize },
      }),
    ).toHaveProperty('status', 403);
    invalidateTeam(host, zone, 'trello', 'delivery');
    expect(pendingSources(host.sql, Date.now() + 4000)).toHaveLength(0);
    expect(read).toHaveBeenCalledOnce();
  }));

it('finds a change when the calendar reads the board again, and not once more when its webhook comes later', () =>
  fixture(async (host) => {
    await refresh(host, data([]));
    const row = { id: card.id, shortLink: '12345678', idList: list, idBoard: board, name: card.title };
    const posts = vi.fn(delivered);
    vi.stubGlobal('fetch', async (url: string) =>
      url.startsWith('https://slack.com/')
        ? posts()
        : Response.json({
            id: board,
            shortLink: '12341234',
            name: 'test',
            closed: false,
            lists: [{ id: list, name: 'inbox', idBoard: board }],
            cards: [{ ...row, due: null, idMembers: [] }],
            members: [],
            checklists: [],
          }),
    );
    // it was read a moment ago, and the calendar shows that
    expect(oldBoards(host, [zone], 15_000)).toEqual([]);
    const old = oldBoards(host, [zone], 15_000, Date.now() + 20_000);
    expect(old).toHaveLength(1);
    await refreshSource(host, old[0]!);
    const found = history(host);
    expect(found.map((h) => [h.rule, h.refs, h.status])).toEqual([[1, ['12345678'], 'sent']]);
    invalidateTeam(host, zone, 'trello', 'later');
    await refreshSource(host, pendingSources(host.sql, Date.now() + 4000)[0]!);
    expect(history(host)).toEqual(found);
    expect(posts).toHaveBeenCalledOnce();
  }));

it('checks the live room again after reserving a batch', () =>
  fixture(async (host) => {
    const post = vi.fn();
    vi.stubGlobal('fetch', post);
    await refresh(host, data([]));
    const transaction = host.transaction;
    host.transaction = (fn) => {
      const result = transaction(fn);
      const p = readProject(host.sql, zone);
      p.enabled = ['trello'];
      p.revision++;
      saveProject(host.sql, zone, p);
      return result;
    };
    await refresh(host, data([card]));
    expect(post).not.toHaveBeenCalled();
  }));

it('protects a pending webhook and its in-flight read from a manual sync and releases the claim after failure', () =>
  fixture(async (host) => {
    await refresh(host, data([]));
    const sync = () =>
      teamRequest(host, zone, owner, { revision: 0, action: { kind: 'provider', action: { op: 'trelloSync' } } });
    const post = vi.fn(async () => Response.error());
    vi.stubGlobal('fetch', post);
    invalidateTeam(host, zone, 'trello', 'pending');
    expect(await sync()).toMatchObject({ status: 409 });
    const pending = pendingSources(host.sql, Date.now() + 4000);
    expect(await sync()).toMatchObject({ status: 409 });
    expect(post).not.toHaveBeenCalled();
    const reading = refreshSource(host, pending[0]!);
    await reading;
    expect(post).toHaveBeenCalledTimes(1);
    expect(await sync()).toMatchObject({ status: 503 });
    expect(post).toHaveBeenCalledTimes(2);
  }));

it('an abandoned refresh claim expires, while a superseded read cannot clear a newer claim', () =>
  fixture(async (host) => {
    await refresh(host, data([]));
    const sync = () =>
      teamRequest(host, zone, owner, { revision: 0, action: { kind: 'provider', action: { op: 'trelloSync' } } });
    const post = vi.fn(async () => Response.error());
    vi.stubGlobal('fetch', post);
    invalidateTeam(host, zone, 'trello', 'one');
    const first = pendingSources(host.sql, Date.now() + 4000)[0]!;
    invalidateTeam(host, zone, 'trello', 'two');
    pendingSources(host.sql, Date.now() + 4000);
    await refreshSource(host, first);
    expect(await sync()).toMatchObject({ status: 409 });
    host.sql.exec("UPDATE team_receipts SET at=? WHERE event LIKE 'refresh:%'", Date.now() - 61_000);
    expect(await sync()).toMatchObject({ status: 503 });
  }));

it('keeps a newer webhook scheduled even when a manual read already started', () =>
  fixture(async (host) => {
    await refresh(host, data([]));
    const pull = vi.fn(async () => {
      invalidateTeam(host, zone, 'trello', 'arrived');
      return Response.json({
        id: board,
        shortLink: '12341234',
        name: 'later',
        closed: false,
        lists: [],
        cards: [],
        members: [],
        checklists: [],
      });
    });
    vi.stubGlobal('fetch', pull);
    const result = await teamRequest(host, zone, owner, {
      revision: 0,
      action: { kind: 'provider', action: { op: 'trelloSync' } },
    });
    expect(result).toMatchObject({ status: 409 });
    expect(sources(host.sql, zone, scope.route, Date.now()).data).toEqual(data([]));
    expect(pendingSources(host.sql, Date.now() + 4000)).toHaveLength(1);
  }));

it('starts local, requires a separate opt-in, and never resumes approvals after Slack is disabled', () =>
  fixture(async (host) => {
    const project = readProject(host.sql, zone);
    delete project.automation;
    saveProject(host.sql, zone, project);
    const post = vi.fn(async () => delivered());
    vi.stubGlobal('fetch', post);
    await refresh(host, data([]));
    const add = { kind: 'add', event: 'cardAdded', source: board } as const;
    expect(
      await teamRequest(host, zone, owner, { revision: 0, action: { kind: 'automation', action: add } }),
    ).toHaveProperty('view.automation.rules.0.by', owner);
    await refresh(host, data([card]));
    expect(history(host)[0]?.status).toBe('draft');
    expect(post).not.toHaveBeenCalled();
    const authorize = { ...add, kind: 'authorize', confirm: true, id: 1, channel } as const;
    expect(
      await teamRequest(host, zone, approver, { revision: 2, action: { kind: 'automation', action: authorize } }),
    ).toHaveProperty('view.automation.rules.0.slack.by', approver);
    await refresh(host, data([other]));
    expect(post).toHaveBeenCalledOnce();
    for (const enabled of [project.enabled.filter((f) => f !== 'slack'), project.enabled]) {
      const response = await teamRequest(host, zone, owner, {
        revision: readProject(host.sql, zone).revision,
        action: { kind: 'configure', name: 'test', enabled },
      });
      expect(response).toHaveProperty('view');
      expect(response).not.toHaveProperty('view.automation.rules.0.slack');
    }
    afterCooldown(host);
    await refresh(host, data([card]));
    expect(history(host)[0]?.status).toBe('draft');
    expect(post).toHaveBeenCalledOnce();
  }));

it('permits additions with unrelated metadata truncation and safely skips ambiguous legacy snapshots', () => {
  const before = data([], true);
  const after = data([card], true);
  const issues = { ...rule, event: 'issueAdded', source: repo } as const;
  const first = snapshot([], [], true);
  const second = snapshot([], [issue], true);
  expect(matchingRefs(rule, before, after)).toEqual([]);
  expect(matchingRefs(issues, first, second)).toEqual([]);
  before.trello!.cardsLimited = false;
  first.github!.issuesLimited = false;
  expect(matchingRefs(rule, before, after)).toEqual([]);
  expect(matchingRefs(issues, first, second)).toEqual([]);
  after.trello!.cardsLimited = false;
  second.github!.issuesLimited = false;
  expect(matchingRefs(rule, before, after)).toEqual(['12345678']);
  expect(matchingRefs(issues, first, second)).toEqual(['9']);
  before.trello!.cardsLimited = true;
  second.github!.issuesLimited = true;
  expect(matchingRefs(rule, before, after)).toEqual([]);
  expect(matchingRefs(issues, first, second)).toEqual([]);
});
