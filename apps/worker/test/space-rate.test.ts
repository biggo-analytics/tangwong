import { env, runInDurableObject } from 'cloudflare:test';
import { encodeEmote, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { acceptFrame, MemberLimiter, SIGNAL_PER_SECOND, WorkBudget } from '../src/space-rate';
import { connect, newHouse, signup } from './helpers';

it('keeps ordinary and signalling frame budgets independent at the one-second boundary', () => {
  const p = { win: 0, count: 0, rwin: 0, rcount: 0 };
  for (let i = 0; i < 20; i++) expect(acceptFrame(p, false, 100)).toBe(true);
  expect(acceptFrame(p, false, 999)).toBe(false);
  for (let i = 0; i < 80; i++) expect(acceptFrame(p, true, 999)).toBe(true);
  expect(acceptFrame(p, true, 999)).toBe(false);
  expect(acceptFrame(p, false, 1000)).toBe(true);
  expect(acceptFrame(p, true, 1000)).toBe(true);
});

it('gives signalling a larger media budget than pen', () => {
  const p = { win: 0, count: 0, rwin: 0, rcount: 0 };
  for (let i = 0; i < SIGNAL_PER_SECOND; i++) expect(acceptFrame(p, true, 10, SIGNAL_PER_SECOND)).toBe(true);
  expect(acceptFrame(p, true, 10, SIGNAL_PER_SECOND)).toBe(false);
});

it('isolates member bursts, refills at 20/s and erases a forgotten account', () => {
  const limiter = new MemberLimiter();
  for (let i = 0; i < 30; i++) expect(limiter.accept('a', 1000)).toBe(true);
  expect(limiter.accept('a', 1049)).toBe(false);
  expect(limiter.accept('b', 1049)).toBe(true);
  expect(limiter.accept('a', 1050)).toBe(true);
  expect(limiter.accept('a', 1050)).toBe(false);
  limiter.forget('a');
  expect(limiter.accept('a', 1050)).toBe(true);
});

it('takes a page’s worth of lookups at once and then a few a second, and notices to one person now and then', () => {
  const lookups = MemberLimiter.lookups();
  const nudges = MemberLimiter.nudges();
  const taken = (limiter: MemberLimiter, key: string, at: number, tries = 100) =>
    Array.from({ length: tries }, () => limiter.accept(key, at)).filter(Boolean).length;
  expect(taken(lookups, 'a', 1000)).toBe(30);
  expect(taken(lookups, 'b', 1000)).toBe(30);
  expect(taken(lookups, 'a', 2000)).toBe(3);
  expect(taken(nudges, 'a>b', 1000)).toBe(20);
  expect(taken(nudges, 'a>b', 20_000)).toBe(0);
  expect(taken(nudges, 'a>b', 21_000)).toBe(1);
  // another pair of people has its own
  expect(taken(nudges, 'a>c', 21_000)).toBe(20);
});

it('counts work once it is done: something large always fits, and what is owed has an end', () => {
  const work = new WorkBudget(100, 10);
  expect(work.left('a', 1000)).toBe(100);
  work.charge('a', 150, 1000);
  expect(work.left('a', 1000)).toBe(-50);
  // another member has their own
  expect(work.left('b', 1000)).toBe(100);
  expect(work.left('a', 5000)).toBe(-10);
  expect(work.left('a', 7000)).toBe(10);
  work.charge('a', 0, 7000);
  work.charge('a', 9999, 7000);
  expect(work.left('a', 7000)).toBe(-200);
  // half a minute later everything is there again, and never more than that
  expect(work.left('a', 37_000)).toBe(100);
  expect(work.left('a', 38_000)).toBe(100);
});

it('shares a member budget between tabs, JSON and binary messages before fanout', async () => {
  const owner = await signup('นัท');
  const { id } = await newHouse(owner.cookie);
  const open = () => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, owner.cookie);
  const clients = await Promise.all([open(), open(), open()]);
  try {
    await Promise.all(clients.map((c) => c.next('welcome')));
    await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), async (o: SpaceDO, state) => {
      const sockets = state.getWebSockets();
      for (let i = 0; i < 39; i++) {
        const frame = i % 2 ? JSON.stringify({ v: 1, t: 'emote', e: 'wave' }) : encodeEmote('wave').buffer;
        await o.webSocketMessage(sockets[i % 3]!, frame);
      }
    });
    expect((await clients[0]!.next('error')).code).toBe('rate_limited');
  } finally {
    for (const c of clients) c.ws.close();
  }
});
