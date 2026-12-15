import { env, runInDurableObject } from 'cloudflare:test';
import { encodeEmote, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { acceptFrame, MemberLimiter, SIGNAL_PER_SECOND } from '../src/space-rate';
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
