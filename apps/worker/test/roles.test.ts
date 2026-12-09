import { env, runInDurableObject } from 'cloudflare:test';
import { DEFAULT_ROLES, MAX_ROLES, PERMS, type Perm, type SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, json, newHouse, signup } from './helpers';

type M = SpaceServerMsg;
type Role = { id: string; name: string; color: string; perms: Perm[] };

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const sqlOf = <T>(id: string, q: string, ...args: (string | number)[]) =>
  runInDurableObject(
    stub(id),
    (_o: SpaceDO, s) => s.storage.sql.exec<Record<string, never>>(q, ...args).toArray() as T[],
  );

/** An owner and three members (b, c, d) in one house; people share it because sign-ups are rate limited. */
async function setup(people = 4) {
  const a = await signup('เจ้าของ');
  const b = await signup('บี');
  const c = people > 2 ? await signup('ซี') : b;
  const d = people > 3 ? await signup('ดี') : b;
  const house = await newHouse(a.cookie, 'บ้านบทบาท');
  for (const u of new Set([b, c, d])) await inviteAndJoin(a.cookie, u.cookie, house.id);
  const role = async (cookie: string, body: unknown) => api(`/api/houses/${house.id}/roles`, { body, cookie });
  const make = async (name: string, perms: Perm[], color = '#4a4fe0') => {
    const r = await role(a.cookie, { name, color, perms });
    expect(r.status).toBe(201);
    return (await json<{ role: Role }>(r)).role;
  };
  const give = (cookie: string, uid: string, roleId: string, on = true) =>
    api(`/api/houses/${house.id}/members/${uid}/roles`, { body: { role: roleId, on }, cookie });
  return { a, b, c, d, house, make, role, give };
}

describe('roles', () => {
  it('a new house has the two default roles, nobody holds them, and the owner can do everything', async () => {
    const { a, b, house } = await setup();
    const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    const w = await ca.next('welcome');
    expect(w.roleDefs).toEqual(DEFAULT_ROLES);
    expect(w.memberRoles).toEqual({});
    expect(DEFAULT_ROLES.map((r) => r.name)).toEqual(['ผู้ช่วยดูแล', 'ช่างตกแต่ง']);
    expect(DEFAULT_ROLES[0]).toMatchObject({ color: '#4a4fe0', perms: PERMS.filter((p) => p !== 'assign') });
    expect(DEFAULT_ROLES[0]!.perms).not.toContain('assign');
    expect(DEFAULT_ROLES[1]).toMatchObject({ color: '#2f9e6b', perms: ['decor'] });
    for (const p of PERMS)
      expect(await runInDurableObject(stub(house.id), (o: SpaceDO) => o.allowed(a.uid, p))).toBe(true);
    for (const p of PERMS)
      expect(await runInDurableObject(stub(house.id), (o: SpaceDO) => o.allowed(b.uid, p))).toBe(false);
  });

  it('migrates a house from mod and decorers: helpers hold ผู้ช่วยดูแล, decorators hold ช่างตกแต่ง, once', async () => {
    const { a, b, c, d, house } = await setup();
    // make it what an old house is: no roles, a mod, a member allowed to decorate, the schema one step behind
    await runInDurableObject(stub(house.id), (o: SpaceDO, s) => {
      const sql = s.storage.sql;
      sql.exec("DELETE FROM kv WHERE k = 'roles'");
      sql.exec("UPDATE members SET roles = '[]'");
      sql.exec("UPDATE members SET role = 'mod' WHERE uid = ?", b.uid);
      sql.exec('UPDATE members SET decor = 1 WHERE uid = ?', c.uid);
      sql.exec("UPDATE kv SET v = CAST(v AS INTEGER) - 3 WHERE k = 'schema'");
      (o as unknown as { migrate(): void }).migrate();
      // running it again changes nothing
      sql.exec("UPDATE kv SET v = CAST(v AS INTEGER) - 3 WHERE k = 'schema'");
      (o as unknown as { migrate(): void }).migrate();
    });
    const rows = await sqlOf<{ uid: string; role: string; roles: string }>(
      house.id,
      'SELECT uid, role, roles FROM members',
    );
    const of = (uid: string) => rows.find((r) => r.uid === uid)!;
    expect(of(b.uid)).toMatchObject({ role: 'member', roles: '["helper"]' });
    expect(of(c.uid)).toMatchObject({ role: 'member', roles: '["decorator"]' });
    expect(of(d.uid)).toMatchObject({ role: 'member', roles: '[]' });
    expect(of(a.uid)).toMatchObject({ role: 'owner', roles: '[]' });
    const kv = await sqlOf<{ v: string }>(house.id, "SELECT v FROM kv WHERE k = 'roles'");
    expect(JSON.parse(kv[0]!.v)).toEqual(DEFAULT_ROLES);
    // and what they hold works
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    const wb = await cb.next('welcome');
    expect(wb.memberRoles).toEqual({ [b.uid]: ['helper'], [c.uid]: ['decorator'] });
    cb.send({ t: 'land.add', x: 59, y: 0, w: 8, h: 8 });
    await cb.next('layout', (m) => m.did === 'land');
    // a migrated mod gains nothing it did not have: it cannot hand out roles (only the owner could before)
    expect(
      (
        await api(`/api/houses/${house.id}/members/${d.uid}/roles`, {
          body: { role: 'decorator', on: true },
          cookie: b.cookie,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await api(`/api/houses/${house.id}/members/${d.uid}/roles`, {
          body: { role: 'decorator', on: true },
          cookie: a.cookie,
        })
      ).status,
    ).toBe(200);
    // and as a helper it kicks a plain member but not another helper
    const kick = (uid: string) => api(`/api/houses/${house.id}/members/${uid}/kick`, { body: {}, cookie: b.cookie });
    await api(`/api/houses/${house.id}/members/${c.uid}/roles`, {
      body: { role: 'helper', on: true },
      cookie: a.cookie,
    });
    expect((await kick(c.uid)).status).toBe(403);
    expect((await kick(d.uid)).status).toBe(200);
  });

  it('each permission opens its own action and nothing else', async () => {
    const { a, b, c, house, make, give } = await setup();
    const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await ca.next('welcome');
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    const cc = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
    await cc.next('welcome');
    const denied = async (cl: typeof cb, msg: Record<string, unknown>) => {
      cl.send(msg);
      expect((await cl.next('error')).code).toBe('not_allowed');
    };

    // nothing yet
    await denied(cb, { t: 'decor.add', item: 'lamp-2', x: 10, y: 20 });
    await denied(cb, { t: 'land.add', x: 59, y: 0, w: 8, h: 8 });
    await denied(cb, { t: 'ch.add', name: 'ห้อง', members: [] });
    expect((await api(`/api/houses/${house.id}/tables`, { body: { game: 'dummy' }, cookie: b.cookie })).status).toBe(
      403,
    );

    // decor: furniture, not rooms
    const decor = await make('แต่ง', ['decor']);
    await give(a.cookie, b.uid, decor.id);
    expect((await cb.next('mroles')).roles).toEqual([decor.id]);
    cb.send({ t: 'decor.add', item: 'lamp-2', x: 10, y: 20 });
    await ca.next('decor', (m) => m.decor.item === 'lamp-2');
    await denied(cb, { t: 'land.add', x: 59, y: 0, w: 8, h: 8 });
    await denied(cb, { t: 'ch.add', name: 'ห้อง', members: [] });

    // build: rooms, not furniture
    const build = await make('สร้าง', ['build']);
    await give(a.cookie, c.uid, build.id);
    await cc.next('mroles');
    cc.send({ t: 'land.add', x: 59, y: 0, w: 8, h: 8 });
    await ca.next('layout', (m) => m.did === 'land');
    await denied(cc, { t: 'decor.add', item: 'lamp-2', x: 30, y: 20 });

    // tables
    const tables = await make('วง', ['tables']);
    await give(a.cookie, b.uid, tables.id);
    expect((await api(`/api/houses/${house.id}/tables`, { body: { game: 'dummy' }, cookie: b.cookie })).status).toBe(
      201,
    );
    expect((await api(`/api/houses/${house.id}/tables`, { body: { game: 'dummy' }, cookie: c.cookie })).status).toBe(
      403,
    );

    // chat: make rooms and delete others' messages
    const chat = await make('แชท', ['chat']);
    await give(a.cookie, b.uid, chat.id);
    cb.send({ t: 'ch.add', name: 'ห้องของบี', members: [b.uid] });
    const room = (await cb.next('ch')).channel;
    await denied(cc, { t: 'ch.del', id: room.id });
    ca.send({ t: 'chat', text: 'ของเจ้าของ', scope: 'all' });
    const msg = (await cc.next('chat')).msg;
    cb.send({ t: 'msg.del', id: msg.id });
    await cc.next('msg.gone');

    // board: delete a note someone else posted
    const board = await make('บอร์ด', ['board']);
    ca.send({ t: 'note.add', text: 'โน้ตเจ้าของ', color: 1 });
    const note = (await cc.next('note')).note;
    await denied(cc, { t: 'note.del', id: note.id });
    await give(a.cookie, c.uid, board.id);
    await cc.next('mroles');
    cc.send({ t: 'note.del', id: note.id });
    await ca.next('note.del');

    // seeall: the private room shows up on their list at once, and goes when the role does
    const see = await make('เห็นหมด', ['seeall']);
    expect(room.members).toEqual([b.uid]);
    await give(a.cookie, c.uid, see.id);
    expect((await cc.next('ch')).channel.id).toBe(room.id);
    await give(a.cookie, c.uid, see.id, false);
    expect((await cc.next('ch.gone')).id).toBe(room.id);

    // desk and assign: checked at the source
    const desk = await make('โต๊ะ', ['desk']);
    await give(a.cookie, c.uid, desk.id);
    const can = (uid: string, p: Perm) => runInDurableObject(stub(house.id), (o: SpaceDO) => o.allowed(uid, p));
    expect(await can(c.uid, 'desk')).toBe(true);
    expect(await can(c.uid, 'assign')).toBe(false);
    expect(await can(c.uid, 'kick')).toBe(false);
    expect(await can(b.uid, 'desk')).toBe(false);
  });

  it('kicking needs the kick permission, and nobody but the owner removes another kicker', async () => {
    const { a, b, c, d, house, make, give } = await setup();
    const kick = await make('เตะ', ['kick']);
    const kick2 = await make('เตะ2', ['kick', 'chat']);
    await give(a.cookie, b.uid, kick.id);
    await give(a.cookie, c.uid, kick2.id);
    const kickReq = (cookie: string, uid: string) =>
      api(`/api/houses/${house.id}/members/${uid}/kick`, { body: {}, cookie });
    expect((await kickReq(d.cookie, b.uid)).status).toBe(403);
    expect((await kickReq(b.cookie, c.uid)).status).toBe(403);
    expect((await kickReq(b.cookie, a.uid)).status).toBe(403);
    expect((await kickReq(b.cookie, d.uid)).status).toBe(200);
    expect((await kickReq(a.cookie, c.uid)).status).toBe(200);
    // a kicked member loses their roles
    expect((await sqlOf<{ roles: string }>(house.id, 'SELECT roles FROM members WHERE uid = ?', c.uid))[0]!.roles).toBe(
      '[]',
    );
  });

  it('assign: only roles within your own permissions, only to members, and the owner holds none', async () => {
    const { a, b, c, d, house, make, give } = await setup();
    const lead = await make('หัวหน้า', ['assign', 'decor', 'chat']);
    const small = await make('เล็ก', ['decor']);
    const wide = await make('กว้าง', ['decor', 'kick']);
    const same = await make('ซ้ำสิทธิ์', ['assign', 'decor']);
    await give(a.cookie, b.uid, lead.id);
    // b may hand out roles that are a subset of theirs (own and those with assign)
    expect((await give(b.cookie, c.uid, small.id)).status).toBe(200);
    expect((await give(b.cookie, c.uid, same.id)).status).toBe(200);
    // not one with a permission b lacks
    expect((await give(b.cookie, c.uid, wide.id)).status).toBe(403);
    // nor take away a role beyond them
    await give(a.cookie, c.uid, wide.id);
    expect((await give(b.cookie, c.uid, wide.id, false)).status).toBe(403);
    // c holds `ซ้ำสิทธิ์` and so assign, but only up to decor+assign
    expect((await give(c.cookie, d.uid, small.id)).status).toBe(200);
    expect((await give(c.cookie, d.uid, lead.id)).status).toBe(403);
    // without assign, nothing
    expect((await give(d.cookie, c.uid, small.id, false)).status).toBe(403);
    // the owner holds no roles; a role that does not exist is not found
    expect((await give(a.cookie, a.uid, small.id)).status).toBe(404);
    expect((await give(a.cookie, d.uid, 'nope')).status).toBe(404);
    expect((await give(a.cookie, 'nobody', small.id)).status).toBe(404);
    const held = await sqlOf<{ uid: string; roles: string }>(house.id, 'SELECT uid, roles FROM members');
    expect(JSON.parse(held.find((r) => r.uid === d.uid)!.roles)).toEqual([small.id]);
  });

  it('only the owner makes, changes and deletes roles, with limits on names, colours and how many', async () => {
    const { a, b, house, make, role } = await setup();
    const given = await make('คนช่วย', ['assign', 'decor', 'kick', 'chat', 'build']);
    await api(`/api/houses/${house.id}/members/${b.uid}/roles`, {
      body: { role: given.id, on: true },
      cookie: a.cookie,
    });
    // a member, even with every permission, cannot edit roles
    expect((await role(b.cookie, { name: 'ลอบ', color: '#000000', perms: [] })).status).toBe(403);
    expect(
      (
        await api(`/api/houses/${house.id}/roles/${given.id}`, {
          body: { name: 'x', color: '#000000', perms: [] },
          cookie: b.cookie,
        })
      ).status,
    ).toBe(403);
    expect((await api(`/api/houses/${house.id}/roles/${given.id}/delete`, { body: {}, cookie: b.cookie })).status).toBe(
      403,
    );

    // names: trimmed, 1 to 24 characters, no control characters, no duplicates
    const bad = async (body: Record<string, unknown>) =>
      (await role(a.cookie, { color: '#112233', perms: [], ...body })).status;
    expect(await bad({ name: '' })).toBe(400);
    expect(await bad({ name: '   ' })).toBe(400);
    expect(await bad({ name: 'ก'.repeat(25) })).toBe(400);
    expect(await bad({ name: 'a\nb' })).toBe(400);
    expect(await bad({ name: 'a\u0000b' })).toBe(400);
    expect(await bad({ name: 'คนช่วย' })).toBe(409);
    expect(await bad({ name: 'ถูกต้อง', color: 'red' })).toBe(400);
    expect(await bad({ name: 'ถูกต้อง', color: '#12345' })).toBe(400);
    expect(await bad({ name: 'ถูกต้อง', perms: ['fly'] })).toBe(400);
    const ok = await role(a.cookie, { name: '  สั้น  ', color: '#ABCDEF', perms: ['kick', 'decor', 'decor'] });
    expect(ok.status).toBe(201);
    const made = (await json<{ role: Role }>(ok)).role;
    expect(made).toMatchObject({ name: 'สั้น', color: '#abcdef', perms: ['decor', 'kick'] });

    // edit and delete (deleting takes it from whoever held it)
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    const upd = await api(`/api/houses/${house.id}/roles/${given.id}`, {
      body: { name: 'คนช่วยใหม่', color: '#2f9e6b', perms: ['decor'] },
      cookie: a.cookie,
    });
    expect(upd.status).toBe(200);
    const defs = await cb.next('roledefs', (m) => m.roles.some((r) => r.name === 'คนช่วยใหม่'));
    expect(defs.roles.find((r) => r.id === given.id)).toMatchObject({ color: '#2f9e6b', perms: ['decor'] });
    expect((await api(`/api/houses/${house.id}/roles/${given.id}/delete`, { body: {}, cookie: a.cookie })).status).toBe(
      200,
    );
    expect(await cb.next('mroles')).toMatchObject({ uid: b.uid, roles: [] });
    expect((await api(`/api/houses/${house.id}/roles/${given.id}/delete`, { body: {}, cookie: a.cookie })).status).toBe(
      404,
    );

    // at most MAX_ROLES (two defaults and the one made above are there)
    const have = (await sqlOf<{ v: string }>(house.id, "SELECT v FROM kv WHERE k = 'roles'"))[0]!.v;
    const n = (JSON.parse(have) as unknown[]).length;
    await runInDurableObject(stub(house.id), (_o: SpaceDO, s) => {
      const list = JSON.parse(have) as Role[];
      for (let i = n; i < MAX_ROLES; i++)
        list.push({ id: `filler${i}`, name: `เต็ม ${i}`, color: '#000000', perms: [] });
      s.storage.sql.exec("UPDATE kv SET v = ? WHERE k = 'roles'", JSON.stringify(list));
    });
    expect(await bad({ name: 'เกิน' })).toBe(409);
  });

  it('people connected hear of new roles and of what they and others hold, and the old role endpoint still works', async () => {
    const { a, b, c, house, make, give } = await setup();
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    const r = await make('เจ้ามือ', ['tables'], '#d9534f');
    expect((await cb.next('roledefs', (m) => m.roles.length === 3)).roles[2]).toEqual({
      id: r.id,
      name: 'เจ้ามือ',
      color: '#d9534f',
      perms: ['tables'],
    });
    await give(a.cookie, c.uid, r.id);
    expect(await cb.next('mroles')).toMatchObject({ uid: c.uid, roles: [r.id] });
    // 'mod' by the old endpoint = the helper role; 'member' takes every role away
    expect(
      (await api(`/api/houses/${house.id}/members/${c.uid}/role`, { body: { role: 'mod' }, cookie: a.cookie })).status,
    ).toBe(200);
    expect(await cb.next('mroles', (m) => m.roles.length === 2)).toMatchObject({ uid: c.uid, roles: [r.id, 'helper'] });
    expect(
      (await api(`/api/houses/${house.id}/members/${c.uid}/role`, { body: { role: 'member' }, cookie: a.cookie }))
        .status,
    ).toBe(200);
    expect(await cb.next('mroles')).toMatchObject({ uid: c.uid, roles: [] });
    expect(
      (await api(`/api/houses/${house.id}/members/${c.uid}/role`, { body: { role: 'owner' }, cookie: a.cookie }))
        .status,
    ).toBe(400);
    expect(
      (await api(`/api/houses/${house.id}/members/${c.uid}/role`, { body: { role: 'mod' }, cookie: b.cookie })).status,
    ).toBe(403);
    // a late joiner sees the same in welcome
    await give(a.cookie, b.uid, r.id);
    const late = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
    const w = await late.next('welcome');
    expect(w.roleDefs?.map((x) => x.id)).toEqual(['helper', 'decorator', r.id]);
    expect(w.memberRoles).toEqual({ [b.uid]: [r.id] });
    // the member list carries the roles too
    const view = await json<{ house: { members: { uid: string; roles?: string[] }[] } }>(
      api(`/api/houses/${house.id}`, { cookie: a.cookie }),
    );
    expect(view.house.members.find((m) => m.uid === b.uid)?.roles).toEqual([r.id]);
  });

  it('handing the house over leaves the old owner a helper and the new owner without roles', async () => {
    const { a, b, house, give } = await setup(2);
    await give(a.cookie, b.uid, 'decorator');
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    expect((await api(`/api/houses/${house.id}/transfer`, { body: { to: b.uid }, cookie: a.cookie })).status).toBe(200);
    expect(await cb.next('role', (m) => m.uid === a.uid)).toMatchObject({ role: 'member' });
    const rows = await sqlOf<{ uid: string; role: string; roles: string }>(
      house.id,
      'SELECT uid, role, roles FROM members',
    );
    expect(rows.find((r) => r.uid === a.uid)).toMatchObject({ role: 'member', roles: '["helper"]' });
    expect(rows.find((r) => r.uid === b.uid)).toMatchObject({ role: 'owner', roles: '[]' });
    // the old owner is a helper now: everything except what is the owner's
    expect(await runInDurableObject(stub(house.id), (o: SpaceDO) => o.allowed(a.uid, 'kick'))).toBe(true);
    expect(
      (
        await api(`/api/houses/${house.id}/roles`, {
          body: { name: 'ใหม่', color: '#000000', perms: [] },
          cookie: a.cookie,
        })
      ).status,
    ).toBe(403);
  });
});
