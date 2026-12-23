import { INVITE_GAP_MS, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crowd(n: number) {
  const users = [];
  for (let i = 0; i < n; i++) users.push(await signup(`คน${i}`));
  const house = await newHouse(users[0]!.cookie, 'บ้านชวนเล่น');
  const people: { uid: string; sid: number; c: Client<M> }[] = [];
  for (const [i, u] of users.entries()) {
    if (i > 0) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
    people.push({ uid: u.uid, sid: (await c.next('welcome')).sid, c });
  }
  return people;
}

it('passes an invitation and its answer on to the one person, with the sender id', async () => {
  const [a, b, c] = await crowd(3);
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'ask' });
  expect(await b!.c.next('game.invite')).toEqual({ v: 1, t: 'game.invite', from: a!.sid, table: 'xo-1', op: 'ask' });
  b!.c.send({ t: 'game.invite', to: a!.sid, table: 'xo-1', op: 'no' });
  expect(await a!.c.next('game.invite')).toMatchObject({ from: b!.sid, op: 'no' });
  // the invitation is closed now: a second answer and a withdrawal go nowhere
  b!.c.send({ t: 'game.invite', to: a!.sid, table: 'xo-1', op: 'yes' });
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'end' });
  await sleep(100);
  // (`next` took the first of each out of the list, so nothing else may be waiting)
  expect(a!.c.msgs.some((m) => m.t === 'game.invite')).toBe(false);
  expect(b!.c.msgs.some((m) => m.t === 'game.invite')).toBe(false);
  expect(c!.c.msgs.some((m) => m.t === 'game.invite')).toBe(false);
});

it('passes a withdrawal on, and drops answers and withdrawals nobody asked for', async () => {
  const [a, b, c] = await crowd(3);
  // nothing was asked yet
  b!.c.send({ t: 'game.invite', to: a!.sid, table: 'xo-1', op: 'yes' });
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'end' });
  c!.c.send({ t: 'game.invite', to: a!.sid, table: 'xo-1', op: 'no' });
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'ask' });
  expect(await b!.c.next('game.invite')).toMatchObject({ op: 'ask' });
  // an answer for another table, and one from somebody who was not asked, are dropped
  b!.c.send({ t: 'game.invite', to: a!.sid, table: 'pok-1', op: 'yes' });
  c!.c.send({ t: 'game.invite', to: a!.sid, table: 'xo-1', op: 'yes' });
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'end' });
  expect(await b!.c.next('game.invite', (m) => m.op === 'end')).toMatchObject({ from: a!.sid });
  await sleep(100);
  expect(a!.c.msgs.some((m) => m.t === 'game.invite')).toBe(false);
  expect(b!.c.msgs.some((m) => m.t === 'game.invite')).toBe(false);
});

it('refuses an invitation to a table the house does not have, to nobody, and to oneself', async () => {
  const [a, b] = await crowd(2);
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-4', op: 'ask' });
  expect((await a!.c.next('error')).code).toBe('no_table');
  a!.c.send({ t: 'game.invite', to: 9999, table: 'xo-1', op: 'ask' });
  expect((await a!.c.next('error', (m) => m.code === 'no_target')).code).toBe('no_target');
  a!.c.send({ t: 'game.invite', to: a!.sid, table: 'xo-1', op: 'ask' });
  expect((await a!.c.next('error', (m) => m.code === 'no_target')).code).toBe('no_target');
  await sleep(80);
  expect(b!.c.msgs.some((m) => m.t === 'game.invite')).toBe(false);
});

it('allows one invitation per sender and target per INVITE_GAP_MS, and only for asking', async () => {
  const [a, b, c] = await crowd(3);
  expect(INVITE_GAP_MS).toBe(5_000);
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'ask' });
  await b!.c.next('game.invite');
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'ask' });
  const err = await a!.c.next('error');
  expect(err.code).toBe('invite_wait');
  expect(Number(err.reason)).toBeGreaterThan(0);
  // withdrawing, answering and asking someone else are not held back
  a!.c.send({ t: 'game.invite', to: b!.sid, table: 'xo-1', op: 'end' });
  await b!.c.next('game.invite', (m) => m.op === 'end');
  a!.c.send({ t: 'game.invite', to: c!.sid, table: 'xo-1', op: 'ask' });
  await c!.c.next('game.invite');
});
