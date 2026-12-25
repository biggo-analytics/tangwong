import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { DEFAULT_FEED } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

it('tells a person the room project is not open to nothing about its feed', async () => {
  const owner = await signup('เจ้าของ');
  const guest = await signup('แขก');
  const house = await newHouse(owner.cookie, 'บ้านฟีดลับ');
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  await runInDurableObject(stub, (o: SpaceDO) => {
    const d = o as unknown as { feedOn: () => boolean; feedConfig: () => unknown };
    d.feedOn = () => true;
    d.feedConfig = () => ({ ...DEFAULT_FEED, ci: 'all' });
  });
  const a = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
  const b = await connect<M>(`/api/houses/${house.id}/ws`, guest.cookie);
  await a.next('welcome');
  await b.next('welcome');

  a.send({ t: 'mt.feed.get' });
  const mine = await a.next('mt.feed');
  expect(mine).toMatchObject({ on: true, member: true, admin: true });

  b.send({ t: 'mt.feed.get' });
  const theirs = await b.next('mt.feed');
  expect(theirs).toMatchObject({ on: false, level: 'off', admin: false, member: false });
  expect(theirs.cfg).toEqual(DEFAULT_FEED);
});
