import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

/** n people in one house, all connected; the first owns it. */
async function crowd(n: number) {
  const users = [];
  for (let i = 0; i < n; i++) users.push(await signup(`คน${i}`));
  const house = await newHouse(users[0]!.cookie, 'บ้านคุยกลุ่ม');
  const people: { uid: string; sid: number; c: Client<M> }[] = [];
  for (const [i, u] of users.entries()) {
    if (i > 0) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
    people.push({ uid: u.uid, sid: (await c.next('welcome')).sid, c });
  }
  return people;
}

it('invites, accepts, declines and leaves; the house sees only who joined, and the group ends when one is left', async () => {
  const [a, b, c] = await crowd(3);
  a!.c.send({ t: 'grp.invite', uids: [b!.uid, c!.uid] });
  expect(await b!.c.next('grp.invite')).toMatchObject({ from: a!.sid, members: [a!.sid] });
  const inv = await c!.c.next('grp.invite');
  // nothing is shown to the house until someone says yes
  expect(a!.c.msgs.some((m) => m.t === 'grp')).toBe(false);

  b!.c.send({ t: 'grp.accept', id: inv.id });
  for (const p of [a!, b!, c!])
    expect(await p.c.next('grp')).toEqual({ v: 1, t: 'grp', id: inv.id, members: [a!.sid, b!.sid] });

  // C declines: still A and B only
  c!.c.send({ t: 'grp.decline', id: inv.id });
  await sleep(50);
  expect(c!.c.msgs.some((m) => m.t === 'grp' || m.t === 'grp.end')).toBe(false);
  // C cannot join after declining
  c!.c.send({ t: 'grp.accept', id: inv.id });
  expect((await c!.c.next('error')).code).toBe('not_invited');

  // B leaves: fewer than two are left, the group ends for the whole house
  b!.c.send({ t: 'grp.leave' });
  for (const p of [a!, b!, c!]) expect(await p.c.next('grp.end')).toMatchObject({ id: inv.id });

  // a new person joining later is told about running groups
  a!.c.send({ t: 'grp.invite', uids: [b!.uid] });
  const again = await b!.c.next('grp.invite');
  b!.c.send({ t: 'grp.accept', id: again.id });
  await a!.c.next('grp', (m) => m.id === again.id);
});

it('does not let someone who was not invited join by sending accept', async () => {
  const [a, b, c] = await crowd(3);
  a!.c.send({ t: 'grp.invite', uids: [b!.uid] });
  const inv = await b!.c.next('grp.invite');
  c!.c.send({ t: 'grp.accept', id: inv.id });
  expect((await c!.c.next('error')).code).toBe('not_invited');
  c!.c.send({ t: 'grp.accept', id: 4321 });
  expect((await c!.c.next('error')).code).toBe('not_invited');
  b!.c.send({ t: 'grp.accept', id: inv.id });
  expect((await c!.c.next('grp')).members).toEqual([a!.sid, b!.sid]);
});

it('allows at most 8 people in a group, pending invites included', async () => {
  const p = await crowd(10);
  const [a, ...rest] = p;
  // seven others fit
  a!.c.send({ t: 'grp.invite', uids: rest.slice(0, 7).map((x) => x.uid) });
  for (const x of rest.slice(0, 7)) await x.c.next('grp.invite');
  // an eighth other (a ninth person) does not, even though nobody accepted yet
  a!.c.send({ t: 'grp.invite', uids: [rest[7]!.uid] });
  expect((await a!.c.next('error')).code).toBe('group_full');
  expect(rest[7]!.c.msgs.some((m) => m.t === 'grp.invite')).toBe(false);
});

it('one group at a time: accepting another leaves the old one; a disconnect removes the person', async () => {
  const [a, b, c, d] = await crowd(4);
  a!.c.send({ t: 'grp.invite', uids: [b!.uid] });
  const g1 = await b!.c.next('grp.invite');
  b!.c.send({ t: 'grp.accept', id: g1.id });
  await a!.c.next('grp', (m) => m.id === g1.id);

  c!.c.send({ t: 'grp.invite', uids: [b!.uid, d!.uid] });
  const g2 = await b!.c.next('grp.invite');
  expect(g2.id).not.toBe(g1.id);
  b!.c.send({ t: 'grp.accept', id: g2.id });
  expect(await a!.c.next('grp.end', (m) => m.id === g1.id)).toBeTruthy();
  expect((await a!.c.next('grp', (m) => m.id === g2.id)).members).toEqual([c!.sid, b!.sid]);

  // C drops: the group (B alone, D still asked) is hidden; D joining brings it back
  c!.c.ws.close(1000);
  await a!.c.next('grp.end', (m) => m.id === g2.id);
  const g2d = await d!.c.next('grp.invite');
  d!.c.send({ t: 'grp.accept', id: g2d.id });
  expect((await a!.c.next('grp', (m) => m.id === g2.id)).members).toEqual([b!.sid, d!.sid]);
  // B drops: D is left alone, the group ends
  b!.c.ws.close(1000);
  await a!.c.next('grp.end', (m) => m.id === g2.id);
});
