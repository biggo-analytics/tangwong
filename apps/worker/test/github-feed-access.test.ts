import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import type { FeedHit } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { readProject, saveProject } from '../src/team-store';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;
const sha = 'a'.repeat(40);
const failed = (ref: string): FeedHit => ({
  card: { kind: 'ci', state: 'bad', ref, title: 'CI ล้ม', lines: ['a.spec'], links: [] },
  branch: 'main',
  defaultBranch: 'main',
});
const state = {
  t: 'state',
  zone: 'meet',
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: true,
  lock: false,
  call: false,
} as const;

it('shows GitHub cards only to people with project access: live, in the history, and once access is granted', async () => {
  const owner = await signup('เจ้าของ');
  const guest = await signup('แขก');
  const house = await newHouse(owner.cookie, 'บ้านฟีดสิทธิ์');
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  await runInDurableObject(stub, (o: SpaceDO) => {
    (o as unknown as { feedOn: () => boolean }).feedOn = () => true;
  });
  const a = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
  const b = await connect<M>(`/api/houses/${house.id}/ws`, guest.cookie);
  const sidA = (await a.next('welcome')).sid;
  const sidB = (await b.next('welcome')).sid;
  a.send(state);
  await a.next('state', (m) => m.sid === sidA && m.zone === 'meet');
  b.send(state);
  await a.next('state', (m) => m.sid === sidB && m.zone === 'meet');
  const feed = (hit: FeedHit) =>
    runInDurableObject(stub, (o: SpaceDO) =>
      (o as unknown as { githubFeed: (z: string, h: FeedHit) => void }).githubFeed('meet', hit),
    );

  await feed(failed(`ci:${sha}`));
  // the owner (always allowed) sees the card live; the guest, standing in the same room, sees nothing
  expect((await a.next('mt.chat.card')).msg.card?.ref).toBe(`ci:${sha}`);
  await sleep(60);
  expect(b.msgs.some((m) => m.t === 'mt.chat.card')).toBe(false);
  // an update in place is held back the same way
  await feed(failed(`ci:${sha}`));
  await a.next('mt.chat.card');
  await sleep(60);
  expect(b.msgs.some((m) => m.t === 'mt.chat.card')).toBe(false);

  // the guest is also told they are not a member, so the drawer stays hidden
  b.send({ t: 'mt.feed.get' });
  expect((await b.next('mt.feed')).member).toBe(false);
  a.send({ t: 'mt.feed.get' });
  expect((await a.next('mt.feed')).member).toBe(true);

  // history: the guest's page has no card (and no placeholder), the owner's has it
  const page = async (c: typeof a) => {
    c.send({ t: 'mt.chat.sync' });
    return (await c.next('mt.chats')).msgs;
  };
  expect((await page(b)).some((m) => m.uid === 'sys:github')).toBe(false);
  expect((await page(a)).filter((m) => m.uid === 'sys:github')).toHaveLength(1);

  // access granted later: the cards that were already posted show up, and new ones arrive live
  await runInDurableObject(stub, (_o: SpaceDO, st) => {
    saveProject(st.storage.sql, 'meet', {
      ...readProject(st.storage.sql, 'meet'),
      access: [{ uid: guest.uid, admin: false }],
    });
  });
  expect((await page(b)).filter((m) => m.uid === 'sys:github')).toHaveLength(1);
  await feed(failed('ci:second'));
  expect((await b.next('mt.chat.card')).msg.card?.ref).toBe('ci:second');

  // and access taken away again closes it at once
  await runInDurableObject(stub, (_o: SpaceDO, st) => {
    saveProject(st.storage.sql, 'meet', { ...readProject(st.storage.sql, 'meet'), access: [] });
  });
  expect((await page(b)).some((m) => m.uid === 'sys:github')).toBe(false);
  a.ws.close();
  b.ws.close();
});
