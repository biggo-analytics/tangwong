import { POKE_GAP_MS, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { type Client, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crowd(n: number) {
  const users = [];
  for (let i = 0; i < n; i++) users.push(await signup(`คน${i}`));
  const house = await newHouse(users[0]!.cookie, 'บ้านเรียก');
  const people: { uid: string; sid: number; c: Client<M> }[] = [];
  for (const [i, u] of users.entries()) {
    if (i > 0) await inviteAndJoin(users[0]!.cookie, u.cookie, house.id);
    const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
    people.push({ uid: u.uid, sid: (await c.next('welcome')).sid, c });
  }
  return people;
}

it('passes a poke on to the target only, with the sender id', async () => {
  const [a, b, c] = await crowd(3);
  a!.c.send({ t: 'poke', to: b!.sid });
  expect(await b!.c.next('poke')).toEqual({ v: 1, t: 'poke', from: a!.sid });
  await sleep(80);
  expect(c!.c.msgs.some((m) => m.t === 'poke')).toBe(false);
  expect(a!.c.msgs.some((m) => m.t === 'poke' || m.t === 'error')).toBe(false);
});

it('refuses a second poke to the same person within the gap, but not to someone else or the other way round', async () => {
  const [a, b, c] = await crowd(3);
  expect(POKE_GAP_MS).toBe(30_000);
  a!.c.send({ t: 'poke', to: b!.sid });
  await b!.c.next('poke');
  a!.c.send({ t: 'poke', to: b!.sid });
  const err = await a!.c.next('error');
  expect(err.code).toBe('poke_wait');
  expect(Number(err.reason)).toBeGreaterThan(0);
  expect(Number(err.reason)).toBeLessThanOrEqual(30);
  await sleep(80);
  expect(b!.c.msgs.filter((m) => m.t === 'poke')).toHaveLength(0);
  // another target and the reverse direction are separate
  a!.c.send({ t: 'poke', to: c!.sid });
  await c!.c.next('poke');
  b!.c.send({ t: 'poke', to: a!.sid });
  expect(await a!.c.next('poke')).toMatchObject({ from: b!.sid });
});

it('says no_target for an unknown, offline or own session', async () => {
  const [a, b] = await crowd(2);
  a!.c.send({ t: 'poke', to: 9999 });
  expect((await a!.c.next('error')).code).toBe('no_target');
  a!.c.send({ t: 'poke', to: a!.sid });
  expect((await a!.c.next('error')).code).toBe('no_target');
  const gone = b!.sid;
  b!.c.ws.close();
  await sleep(150);
  a!.c.send({ t: 'poke', to: gone });
  expect((await a!.c.next('error')).code).toBe('no_target');
});

it('passes "not now" back only as an answer to a poke, once', async () => {
  const [a, b, c] = await crowd(3);
  // no poke yet: dropped quietly
  b!.c.send({ t: 'poke.reply', to: a!.sid });
  await sleep(80);
  expect(a!.c.msgs.some((m) => m.t === 'poke.reply')).toBe(false);
  a!.c.send({ t: 'poke', to: b!.sid });
  await b!.c.next('poke');
  // a third person cannot answer for B
  c!.c.send({ t: 'poke.reply', to: a!.sid });
  b!.c.send({ t: 'poke.reply', to: a!.sid });
  expect(await a!.c.next('poke.reply')).toEqual({ v: 1, t: 'poke.reply', from: b!.sid });
  b!.c.send({ t: 'poke.reply', to: a!.sid });
  await sleep(80);
  expect(a!.c.msgs.filter((m) => m.t === 'poke.reply')).toHaveLength(0);
});

it('passes "got it" (ack) back with the answer, and older screens\' plain answer stays as it was', async () => {
  const [a, b] = await crowd(2);
  a!.c.send({ t: 'poke', to: b!.sid });
  await b!.c.next('poke');
  b!.c.send({ t: 'poke.reply', to: a!.sid, ack: true });
  expect(await a!.c.next('poke.reply')).toEqual({ v: 1, t: 'poke.reply', from: b!.sid, ack: true });
  // the next poke (after the gap is not waited for: the other direction is separate) answered the old way
  b!.c.send({ t: 'poke', to: a!.sid });
  await a!.c.next('poke');
  a!.c.send({ t: 'poke.reply', to: b!.sid });
  expect(await b!.c.next('poke.reply')).toEqual({ v: 1, t: 'poke.reply', from: a!.sid });
});
