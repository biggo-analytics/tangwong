import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { HOUSE_FILE_QUOTA } from '@tangwong/protocol';
import { TEAM_FEATURES, type TeamView } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { expireSubscription, houseLimits, SpeechMeter } from '../src/subscriptions';
import { initialProject } from '../src/team-project';
import { saveProject } from '../src/team-store';
import { api, inviteAndJoin, json, LOOK, ORIGIN, signup } from './helpers';

// Seed persisted rows instead of using the current create flow. These houses predate plans,
// even if a deployment later starts enrolling every newly created house.
async function existingHouse(map: 'v1' | 'v2') {
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 10);
  const space = env.SPACE.get(env.SPACE.idFromName(id));
  const owner = await signup('เจ้าของ');
  const admin = await signup('ผู้ดูแล');
  const first = map === 'v1' ? 'meet' : 'rm1';
  await runInDurableObject(space, (_, { storage }) => {
    const sql = storage.sql;
    migrateHouse(storage);
    sql.exec("UPDATE kv SET v=? WHERE k='map'", map);
    sql.exec(
      "INSERT INTO kv(k,v) VALUES('house',?)",
      JSON.stringify({ id, name: 'บ้านเดิม', owner: owner.uid, created: 1 }),
    );
    const members = [owner.uid, admin.uid, ...Array.from({ length: 6 }, (_, i) => `u${String(i).padStart(20, '0')}`)];
    for (const uid of members)
      sql.exec(
        'INSERT INTO members(uid,name,look,role,joined) VALUES (?,?,?,?,1)',
        uid,
        'สมาชิก',
        JSON.stringify(LOOK),
        uid === owner.uid ? 'owner' : 'member',
      );
    for (const room of map === 'v1' ? [2, 3] : [1, 2, 3])
      sql.exec("INSERT INTO rooms(id,name,x,y,w,h,by,at,meet) VALUES (?,'team',1,1,16,24,?,1,1)", room, owner.uid);
    for (const zone of [first, 'rm2']) {
      saveProject(sql, zone, {
        ...initialProject(),
        name: zone,
        revision: 4,
        enabled: zone === first ? [...TEAM_FEATURES] : ['work'],
        access: [{ uid: admin.uid, admin: zone === first }],
      });
    }
    // Re-running the schema initializer on wake must never enroll an existing house.
    migrateHouse(storage);
  });
  return { id, space, owner, admin, first, root: `/api/houses/${id}` };
}

it.each(['v1', 'v2'] as const)('retains opt-in tools in existing %s rooms without elevating members', async (map) => {
  const { owner, admin, root, first } = await existingHouse(map);
  const room = (zone: string, cookie: string, action?: unknown) =>
    api(`${root}/team/${zone}`, { cookie, body: action ? { revision: 4, action } : undefined });
  const before = await json<TeamView>(room(first, admin.cookie));
  expect(before).toMatchObject({ enabled: TEAM_FEATURES, revision: 4, admin: true, owner: false });
  expect(before.plan).toBeUndefined();
  expect(before.automation).toBeDefined();
  expect(before.resources).toBeDefined();
  const budget = { kind: 'resource', action: { kind: 'budget', satang: 100000 } };
  expect(await json(room(first, admin.cookie, budget))).toMatchObject({ resources: { budget: 100000 } });
  const all = { kind: 'configure', name: 'โครงการเดิม', enabled: TEAM_FEATURES };
  expect((await room('rm2', admin.cookie, all)).status).toBe(403);
  expect(await json(room('rm2', owner.cookie, all))).toMatchObject({ enabled: TEAM_FEATURES, revision: 5 });
  expect(await json(room('rm3', owner.cookie))).toMatchObject({ enabled: [] });
  expect((await room('rm3', admin.cookie)).status).toBe(403);
  const executive = (cookie: string) => json(api(`${root}/team-executive`, { cookie }));
  expect(await executive(owner.cookie)).toHaveLength(2);
  expect(await executive(admin.cookie)).toMatchObject([{ zone: first }]);
  expect((await api(`${root}/subscription`, { cookie: admin.cookie })).status).toBe(403);
  expect(await json(api(`${root}/subscription`, { cookie: owner.cookie }))).toMatchObject({
    managed: false,
    usage: { rooms: 2 },
  });
});

it('admits a ninth member and preserves the original file and speech allowances, including after expiry checks', async () => {
  const { id, space, owner, root } = await existingHouse('v2');
  const ninth = await signup('สมาชิกใหม่');
  await inviteAndJoin(owner.cookie, ninth.cookie, id);
  expect((await api(`${root}/team/rm1`, { cookie: ninth.cookie })).status).toBe(403);
  const files = env.FILES.get(env.FILES.idFromName(id));
  await runInDurableObject(files, (_, state) => {
    state.storage.sql.exec('UPDATE file_usage SET used=?', HOUSE_FILE_QUOTA - 1);
  });
  const upload = () =>
    SELF.fetch(`${ORIGIN}${root}/files?name=test.txt`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: ninth.cookie, 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array([1]),
    });
  expect((await upload()).status).toBe(201);
  expect(await json(upload())).toEqual({ error: 'quota_full' });
  expect(await json(api(`${root}/subscription`, { cookie: owner.cookie }))).toMatchObject({
    managed: false,
    usage: { members: 9, bytes: HOUSE_FILE_QUOTA },
  });
  await runInDurableObject(space, (_, state) => {
    const sql = state.storage.sql;
    const future = Date.now() + 366 * 86400000;
    expect(expireSubscription(sql, future)).toBe(false);
    expect(houseLimits(sql, future)).toBeUndefined();
    expect(new SpeechMeter().reserve(sql, future, 32000)).toBeUndefined();
    expect(sql.exec("SELECT k FROM kv WHERE k='subscription'").toArray()).toEqual([]);
  });
});
