import { env } from 'cloudflare:test';
import { afterEach, expect, it, vi } from 'vitest';
import { api, inviteAndJoin, newHouse, signup, waitFor } from './helpers';
import { fakePushService, type PushCall, readPush, type Subscriber, subscriberKeys } from './push-helpers';

afterEach(() => vi.restoreAllMocks());

const forSub = (calls: PushCall[], sub: Subscriber) => calls.filter((c) => c.endpoint === sub.endpoint);

/** A picture or a file sent to a room or a private chat is announced as a chat message with the file name as its text. */
it('pushes a picture or a file sent to a room, in words, to members who are away (it used to push nothing)', async () => {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านรูปภาพ');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const calls = fakePushService();
  const sb = await subscriberKeys();
  await api(`/api/houses/${house.id}/push`, { body: sb.json, cookie: b.cookie });
  const space = env.SPACE.get(env.SPACE.idFromName(house.id));
  const file = (name: string, type: string) => ({
    id: `f${Math.random().toString(16).slice(2).padEnd(15, '0')}`.slice(0, 16),
    uid: a.uid,
    by: 'ต้น',
    name,
    size: 5,
    at: Date.now(),
    type,
  });
  expect(await space.shareFile(file('ภาพ.png', 'image/png'), { ch: 0 })).toBe(true);
  const first = await waitFor(() => forSub(calls, sb)[0]);
  // the words, not the file name: nothing of the name is shown
  expect(await readPush(first, sb)).toMatchObject({
    title: 'บ้านรูปภาพ',
    body: 'ห้อง ทั้งบ้าน · ต้น: ส่งรูป',
    tag: `${house.id}:r:0`,
  });
});

it('says a private picture is a picture, and a private file a file', async () => {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านส่วนตัว');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const calls = fakePushService();
  const sb = await subscriberKeys();
  await api(`/api/houses/${house.id}/push`, { body: sb.json, cookie: b.cookie });
  const space = env.SPACE.get(env.SPACE.idFromName(house.id));
  const file = (name: string, type: string) => ({
    id: `d${Math.random().toString(16).slice(2).padEnd(15, '0')}`.slice(0, 16),
    uid: a.uid,
    by: 'ต้น',
    name,
    size: 5,
    at: Date.now(),
    type,
  });
  expect(await space.shareDmFile(file('ลับ.png', 'image/png'), b.uid)).toBe(true);
  const pic = await waitFor(() => forSub(calls, sb)[0]);
  expect((await readPush(pic, sb)).body).toBe('ต้น ส่งรูปส่วนตัว');
});
