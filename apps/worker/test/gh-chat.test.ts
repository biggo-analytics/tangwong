import { env, runInDurableObject } from 'cloudflare:test';
import { type ChatMsg, type FeedHit, HIST_PAGE, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const hit = (repo: string, n: number, title = `PR #${n}`): FeedHit => ({
  card: { kind: 'pr', state: 'ok', ref: `pr:${repo}#${n}`, title, links: [] },
  branch: 'main',
  defaultBranch: 'main',
  pr: n,
});
const gh = (c: Client<SpaceServerMsg>, action: Record<string, unknown>) => c.send({ t: 'gh', action } as never);

it('puts one repository per chat room, keeps private rooms private, and updates a card in place', async () => {
  const a = await signup('เจ้าของ');
  const b = await signup('สมาชิก');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const cb = await open(id, b.cookie);
  await cb.next('welcome');

  // two rooms: dev is open (b joins), ops is private to the owner
  ca.send({ t: 'ch.add', name: 'dev', members: [], open: true });
  const dev = (await ca.next('ch')).channel.id;
  ca.send({ t: 'ch.add', name: 'ops', members: [] });
  const ops = (await ca.next('ch', (m) => m.channel.name === 'ops')).channel.id;
  cb.send({ t: 'ch.join', id: dev });
  await cb.next('ch');

  // A queued notification checks the chat room again, independently of access to the meeting project.
  const access = await runInDurableObject(stub(id), (i) => {
    const house = i as unknown as { canReadGithubFeed(uid: string, zone: string): boolean };
    return {
      joined: house.canReadGithubFeed(b.uid, `c${dev}`),
      privateRoom: house.canReadGithubFeed(b.uid, `c${ops}`),
      memberInMeeting: house.canReadGithubFeed(b.uid, 'meet'),
      ownerInMeeting: house.canReadGithubFeed(a.uid, 'meet'),
    };
  });
  expect(access).toEqual({ joined: true, privateRoom: false, memberInMeeting: false, ownerInMeeting: true });

  // the house holds two repositories (the owner's GitHub link, seeded here)
  await runInDurableObject(stub(id), (_i, s) => {
    for (const repo of ['acme/web', 'acme/api'])
      s.storage.sql.exec(
        'INSERT INTO gh_house_repos(repo, installation, uid, at) VALUES (?, ?, ?, ?)',
        repo,
        '7',
        a.uid,
        Date.now(),
      );
  });

  // a member who does not manage the room cannot add; the owner can
  gh(cb, { op: 'add', ch: dev, repo: 'acme/web' });
  expect((await cb.next('error')).code).toBe('not_allowed');
  gh(ca, { op: 'add', ch: dev, repo: 'acme/web' });
  const state = await ca.next('gh.state');
  expect(state.state.room?.feeds.map((f) => f.repo)).toEqual(['acme/web']);
  // a member who manages nothing hears only of the repositories of a room they can read
  gh(cb, { op: 'state', ch: dev });
  expect((await cb.next('gh.state')).state.repos.map((r) => r.repo)).toEqual(['acme/web']);
  gh(cb, { op: 'state' });
  expect((await cb.next('gh.state')).state.repos).toEqual([]);
  gh(ca, { op: 'add', ch: ops, repo: 'acme/api' });
  await ca.next('gh.state', (m) => m.state.room?.ch === ops);
  // a plain member who makes an open room does not get the house's repositories (they can be private)
  cb.send({ t: 'ch.add', name: 'mine', members: [], open: true });
  const mine = (await cb.next('ch', (m) => m.channel.name === 'mine')).channel.id;
  gh(cb, { op: 'add', ch: mine, repo: 'acme/api' });
  expect((await cb.next('error')).code).toBe('not_allowed');
  gh(cb, { op: 'state', ch: mine });
  expect((await cb.next('gh.state')).state.repos).toEqual([]);
  // a repository the house does not hold is refused
  gh(ca, { op: 'add', ch: dev, repo: 'other/repo' });
  expect((await ca.next('error')).code).toBe('bad_repos');

  // a delivery for acme/web lands in dev only, and a delivery for acme/api in ops only
  await stub(id).teamGithubHook('7', 'acme/web', 'e1', hit('acme/web', 1));
  const inDev = await cb.next('chat', (m) => m.msg.gh !== undefined);
  expect(inDev.msg).toMatchObject({ uid: 'sys:github', name: 'GitHub', ch: dev, gh: { repo: 'acme/web' } });
  await stub(id).teamGithubHook('7', 'acme/api', 'e2', hit('acme/api', 5));
  const inOps = await ca.next('chat', (m) => m.msg.ch === ops && m.msg.gh !== undefined);
  expect(inOps.msg.gh?.repo).toBe('acme/api');
  // b cannot see the private room's card in any history
  cb.send({ t: 'hist', ch: ops });
  expect((await cb.next('error')).code).toBe('not_allowed');

  // the same PR again replaces its card (same id), and a redelivered event shows nothing new
  await stub(id).teamGithubHook('7', 'acme/web', 'e3', hit('acme/web', 1, 'PR #1 merged'));
  const updated = await cb.next('gh.card');
  expect(updated.msg.id).toBe(inDev.msg.id);
  expect(updated.msg.gh?.card.title).toContain('merged');
  // it keeps the time it came; the change has a time of its own
  expect(updated.msg.at).toBe(inDev.msg.at);
  expect(updated.msg.gh?.card.updated).toBeGreaterThanOrEqual(inDev.msg.at);
  await stub(id).teamGithubHook('7', 'acme/web', 'e3', hit('acme/web', 2));
  cb.send({ t: 'hist', ch: dev });
  const cards = (await cb.next('hist')).msgs.filter((m) => 'gh' in m);
  expect(cards).toHaveLength(1);

  // forgetting a repository takes its feeds and cards away
  gh(ca, { op: 'forget', repo: 'acme/web' });
  await ca.next('gh.state');
  const left = await runInDurableObject(stub(id), (_i, s) => ({
    feeds: s.storage.sql.exec('SELECT * FROM gh_chat_feeds').toArray().length,
    cards: s.storage.sql.exec('SELECT * FROM gh_chat_cards').toArray().length,
  }));
  expect(left).toEqual({ feeds: 1, cards: 1 });
});

it('does not take picks that GitHub never offered, and only the owner may pick', async () => {
  const a = await signup('เจ้าของ2');
  const b = await signup('สมาชิก2');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const cb = await open(id, b.cookie);
  await cb.next('welcome');
  gh(cb, { op: 'pick', repos: ['acme/web'] });
  expect((await cb.next('error')).code).toBe('not_allowed');
  gh(ca, { op: 'pick', repos: ['acme/web'] });
  expect((await ca.next('error')).code).toBe('expired');
  expect(await stub(id).ghHomeStage(a.uid, [{ id: 'acme/web', installation: '7' }])).toBe(true);
  expect(await stub(id).ghHomeStage(b.uid, [{ id: 'acme/web', installation: '7' }])).toBe(false);
  gh(ca, { op: 'pick', repos: ['evil/repo'] });
  expect((await ca.next('error')).code).toBe('bad_repos');
});

it('offers the staged repositories until the house holds them, and drops them with the person who linked', async () => {
  const a = await signup('เจ้าของ3');
  const { id } = await newHouse(a.cookie);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  expect(await stub(id).ghHomeStage(a.uid, [{ id: 'Acme/Web', installation: '7' }])).toBe(true);
  gh(ca, { op: 'state' });
  expect((await ca.next('gh.state')).state.offered).toEqual(['acme/web']);
  await runInDurableObject(stub(id), (_i, s) => {
    s.storage.sql.exec(
      'INSERT INTO gh_house_repos(repo, installation, uid, at) VALUES (?, ?, ?, ?)',
      'acme/web',
      '7',
      a.uid,
      Date.now(),
    );
  });
  gh(ca, { op: 'state' });
  expect((await ca.next('gh.state')).state.offered).toBeUndefined();
  const gone = await runInDurableObject(stub(id), (i, st) => {
    const dropped = (i as unknown as { ghForgetBy(u: string): boolean }).ghForgetBy(a.uid);
    return { dropped, left: st.storage.sql.exec('SELECT 1 FROM gh_house_repos').toArray().length };
  });
  expect(gone).toEqual({ dropped: true, left: 0 });
});

it('shows the cards of several chat rooms in a meeting room, to those who may read each chat room', async () => {
  const a = await signup('เจ้าของ4');
  const b = await signup('แขก4');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  const sidA = (await ca.next('welcome')).sid;
  const cb = await open(id, b.cookie);
  const sidB = (await cb.next('welcome')).sid;
  const here = {
    t: 'state',
    zone: 'meet',
    status: 'free',
    mic: false,
    cam: false,
    share: false,
    sit: true,
    lock: false,
    call: false,
  };
  ca.send(here);
  await ca.next('state', (m) => m.sid === sidA && m.zone === 'meet');
  cb.send(here);
  await ca.next('state', (m) => m.sid === sidB && m.zone === 'meet');

  ca.send({ t: 'ch.add', name: 'dev', members: [], open: true });
  const dev = (await ca.next('ch')).channel.id;
  ca.send({ t: 'ch.add', name: 'ops', members: [] });
  const ops = (await ca.next('ch', (m) => m.channel.name === 'ops')).channel.id;
  cb.send({ t: 'ch.join', id: dev });
  await cb.next('ch');
  await runInDurableObject(stub(id), (_i, s) => {
    for (const repo of ['acme/web', 'acme/api'])
      s.storage.sql.exec(
        'INSERT INTO gh_house_repos(repo, installation, uid, at) VALUES (?, ?, ?, ?)',
        repo,
        '7',
        a.uid,
        Date.now(),
      );
    s.storage.sql.exec(
      'INSERT INTO gh_chat_feeds(ch, repo, cfg) VALUES (?, ?, ?)',
      dev,
      'acme/web',
      JSON.stringify({
        pr: true,
        review: false,
        ciFail: true,
        ciPass: false,
        deploy: true,
        push: false,
        branches: 'main-prs',
        pattern: '',
      }),
    );
    s.storage.sql.exec(
      'INSERT INTO gh_chat_feeds(ch, repo, cfg) VALUES (?, ?, ?)',
      ops,
      'acme/api',
      JSON.stringify({
        pr: true,
        review: false,
        ciFail: true,
        ciPass: false,
        deploy: true,
        push: false,
        branches: 'main-prs',
        pattern: '',
      }),
    );
  });

  // only a person who runs the meeting room chooses; the options are the chat rooms with feeds that they may read
  gh(cb, { op: 'mset', chs: [dev, ops] });
  expect((await cb.next('error')).code).toBe('not_allowed');
  gh(ca, { op: 'mset', chs: [dev, ops, 999] });
  const set = (await ca.next('gh.meet')).meet;
  expect(set.chs.sort()).toEqual([dev, ops].sort());
  expect(set.rooms.map((r) => r.name).sort()).toEqual(['dev', 'ops']);

  // a delivery for each repository: the owner sees both in the meeting chat, the guest only the open room's
  await stub(id).teamGithubHook('7', 'acme/web', 'm1', hit('acme/web', 1));
  await stub(id).teamGithubHook('7', 'acme/api', 'm2', hit('acme/api', 2));
  const live = await ca.next('mt.chat.card', (m) => m.msg.src?.name === 'dev');
  expect(live.msg.id).toBeLessThan(0);
  await ca.next('mt.chat.card', (m) => m.msg.src?.name === 'ops');
  await cb.next('mt.chat.card', (m) => m.msg.src?.name === 'dev');
  await sleep(60);
  expect(cb.msgs.some((m) => m.t === 'mt.chat.card' && m.msg.src?.name === 'ops')).toBe(false);

  // the history carries them too, with the same rule
  const page = async (c: typeof ca) => {
    c.send({ t: 'mt.chat.sync' });
    return (await c.next('mt.chats')).msgs.filter((m) => m.src).map((m) => m.src?.name);
  };
  expect((await page(ca)).sort()).toEqual(['dev', 'ops']);
  expect(await page(cb)).toEqual(['dev']);
});

it('gives an older house the new tables when its object wakes', async () => {
  const a = await signup('เจ้าของ5');
  const { id } = await newHouse(a.cookie);
  const left = await runInDurableObject(stub(id), (_i, s) => {
    // a house made before ADR 0040 has none of the three tables; waking runs the schema again
    for (const t of ['gh_house_repos', 'gh_chat_feeds', 'gh_chat_cards']) s.storage.sql.exec(`DROP TABLE ${t}`);
    migrateHouse(s.storage);
    return s.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE name LIKE 'gh\\_%' ESCAPE '\\' ORDER BY name")
      .toArray()
      .map((r) => r.name);
  });
  expect(left).toEqual(expect.arrayContaining(['gh_chat_cards', 'gh_chat_feeds', 'gh_house_repos']));
});

it('tells the owner alone whether the list was fetched and where to allow more repositories', async () => {
  const a = await signup('เจ้าของ5');
  const b = await signup('สมาชิก5');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  const cb = await open(id, b.cookie);
  await cb.next('welcome');

  // not fetched yet: no `pulled`, so the screen shows the first look
  gh(ca, { op: 'state' });
  const first = (await ca.next('gh.state')).state;
  expect(first.pulled).toBeUndefined();
  expect(first.offered).toBeUndefined();

  // fetched, and nothing new came of it: the list is empty but `pulled` says it was asked
  await runInDurableObject(stub(id), (_i, s) => {
    s.storage.sql.exec(
      'INSERT INTO gh_house_repos(repo, installation, uid, at) VALUES (?, ?, ?, ?)',
      'acme/web',
      '7',
      a.uid,
      Date.now(),
    );
  });
  expect(await stub(id).ghHomeStage(a.uid, [{ id: 'acme/web', installation: '7' }])).toBe(true);
  gh(ca, { op: 'state' });
  const none = (await ca.next('gh.state')).state;
  expect(none.pulled).toBe(true);
  expect(none.offered).toBeUndefined();

  // the install page is kept once known and goes to the owner only
  await runInDurableObject(stub(id), (i) => {
    (i as unknown as { setKv(k: string, v: string): void }).setKv(
      'gh:install',
      'https://github.com/apps/tangwong-test/installations/new',
    );
  });
  gh(ca, { op: 'state' });
  expect((await ca.next('gh.state')).state.install).toBe('https://github.com/apps/tangwong-test/installations/new');
  gh(cb, { op: 'state' });
  const other = (await cb.next('gh.state')).state;
  expect(other.install).toBeUndefined();
  expect(other.pulled).toBeUndefined();
});

it('has no made-up news without E2E_FAKE_TEAM: the route is not there and the state does not offer it', async () => {
  const a = await signup('เจ้าของ6');
  const { id } = await newHouse(a.cookie);
  const res = await api(`/api/houses/${id}/github/fake-news`, {
    cookie: a.cookie,
    body: { repo: 'acme/web', part: 'sample' },
  });
  expect(res.status).toBe(404);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  gh(ca, { op: 'state' });
  expect((await ca.next('gh.state')).state.sample).toBeUndefined();
});

it('keeps every GitHub card as room history, page by page', async () => {
  const a = await signup('เจ้าของประวัติ');
  const { id } = await newHouse(a.cookie);
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  ca.send({ t: 'ch.add', name: 'ci', members: [], open: true });
  const ch = (await ca.next('ch')).channel.id;
  await runInDurableObject(stub(id), (_i, s) => {
    s.storage.sql.exec(
      'INSERT INTO gh_house_repos(repo, installation, uid, at) VALUES (?, ?, ?, ?)',
      'acme/web',
      '7',
      a.uid,
      Date.now(),
    );
  });
  gh(ca, { op: 'add', ch, repo: 'acme/web' });
  await ca.next('gh.state');
  // more than one page; the cards of earlier minutes are aged so the limit a minute does not stop the next ones
  const total = 75;
  for (let n = 1; n <= total; n++) {
    await stub(id).teamGithubHook('7', 'acme/web', `d${n}`, hit('acme/web', n));
    if (n % 10 === 0)
      await runInDurableObject(stub(id), (_i, s) => {
        s.storage.sql.exec('UPDATE chat SET at = at - 120000');
      });
  }
  ca.send({ t: 'ch.sync', id: ch });
  const latest = (await ca.next('ch.chats')).msgs;
  expect(latest).toHaveLength(HIST_PAGE);
  expect(latest.at(-1)?.gh?.card.title).toBe(`PR #${total}`);
  ca.send({ t: 'hist', ch, before: latest[0]!.id });
  const older = await ca.next('hist');
  expect(older.before).toBe(false);
  expect(older.msgs.map((m) => (m as ChatMsg).gh?.card.title)).toEqual(
    Array.from({ length: total - HIST_PAGE }, (_, i) => `PR #${i + 1}`),
  );
});
