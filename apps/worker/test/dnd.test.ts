import { DND_FOREVER, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, type Client, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;

async function pair() {
  const [a, b] = [await signup('ต้น'), await signup('แพรว')];
  const house = await newHouse(a.cookie, 'บ้านห้ามรบกวน');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const sa = (await ca.next('welcome')).sid;
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const sb = (await cb.next('welcome')).sid;
  return { a, b, house, ca, cb, sa, sb };
}
const errors = (c: Client<M>) => c.msgs.filter((m) => m.t === 'error');

it('tells everyone, refuses rings and invitations with the end time, and lets them through again when it is off', async () => {
  const w = await pair();
  const until = Date.now() + 3600_000;
  w.cb.send({ t: 'dnd', until });
  const st = await w.ca.next('state', (m) => m.sid === w.sb && m.dnd === until);
  expect(st.dnd).toBe(until);

  w.ca.send({ t: 'poke', to: w.sb });
  w.ca.send({ t: 'talk', to: w.sb, op: 'ask' });
  w.ca.send({ t: 'game.invite', to: w.sb, table: 'xo-1', op: 'ask' });
  w.ca.send({ t: 'grp.invite', uids: [w.b.uid] });
  await sleep(200);
  expect(errors(w.ca).filter((e) => e.code === 'dnd' && e.reason === String(until)).length).toBeGreaterThanOrEqual(4);
  expect(w.cb.msgs.some((m) => ['poke', 'talk', 'game.invite', 'grp.invite'].includes(m.t))).toBe(false);
  // a chat message is not blocked
  w.ca.send({ t: 'chat', text: 'ฝากไว้ในกระดิ่ง', scope: 'all' });
  expect((await w.cb.next('chat')).msg.text).toBe('ฝากไว้ในกระดิ่ง');
  // the person can still hang up or answer: only a new "ask" is refused
  w.cb.send({ t: 'talk', to: w.sa, op: 'end' });
  expect(await w.ca.next('talk')).toMatchObject({ op: 'end', from: w.sb });

  // turned off: the next ring goes through
  w.cb.send({ t: 'dnd', until: 0 });
  await w.ca.next('state', (m) => m.sid === w.sb && m.dnd === 0);
  w.ca.send({ t: 'poke', to: w.sb });
  expect(await w.cb.next('poke')).toMatchObject({ from: w.sa });
});

it('is kept for the person across a reconnect, and a timed setting is capped', async () => {
  const w = await pair();
  w.cb.send({ t: 'dnd', until: DND_FOREVER });
  await w.ca.next('state', (m) => m.sid === w.sb && m.dnd === DND_FOREVER);
  w.cb.ws.close();
  await w.ca.next('leave', (m) => m.sid === w.sb);
  const again = await connect<M>(`/api/houses/${w.house.id}/ws`, w.b.cookie);
  const welcome = await again.next('welcome');
  expect(welcome.sid).toBeGreaterThan(0);
  const mine = await w.ca.next('join', (m) => m.peer.uid === w.b.uid && m.peer.sid === welcome.sid);
  expect(mine.peer.dnd).toBe(DND_FOREVER);

  // a month away is cut to 48 hours; one in the past is off
  again.send({ t: 'dnd', until: Date.now() + 30 * 86_400_000 });
  const capped = await w.ca.next('state', (m) => m.sid === mine.peer.sid && !!m.dnd && m.dnd < DND_FOREVER);
  expect(capped.dnd! - Date.now()).toBeLessThanOrEqual(48 * 3600_000);
  // a request in the past is the same as off
  again.send({ t: 'dnd', until: Date.now() - 1000 });
  await w.ca.next('state', (m) => m.sid === mine.peer.sid && m.dnd === 0);
  w.ca.send({ t: 'poke', to: mine.peer.sid });
  expect(await again.next('poke')).toMatchObject({ from: w.sa });
});

it('sends no phone notification to someone who is away and asked not to be disturbed, until it ends', async () => {
  const [a, b] = [await signup('ต้น'), await signup('แพรว')];
  const house = await newHouse(a.cookie, 'บ้านห้ามรบกวน');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const calls = fakePushService();
  const sub = await subscriberKeys();
  await api(`/api/houses/${house.id}/push`, { body: sub.json, cookie: b.cookie });
  // b sets it and goes away; a stays in the house
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb.next('welcome');
  cb.send({ t: 'dnd', until: Date.now() + 3600_000 });
  await cb.next('state', (m) => !!m.dnd);
  cb.ws.close();
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  await sleep(150);
  ca.send({ t: 'dm', to: b.uid, text: 'ไปกินข้าวกัน' });
  await sleep(100);
  await sleep(300);
  expect(calls.filter((c) => c.endpoint === sub.endpoint)).toHaveLength(0);

  // b comes back and turns it off, goes away again: the next message is pushed
  const cb2 = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  await cb2.next('welcome');
  cb2.send({ t: 'dnd', until: 0 });
  await cb2.next('state', (m) => m.dnd === 0);
  cb2.ws.close();
  await sleep(150);
  ca.send({ t: 'dm', to: b.uid, text: 'มาแล้วนะ' });
  await waitFor(() => calls.filter((c) => c.endpoint === sub.endpoint).length === 1);
});
