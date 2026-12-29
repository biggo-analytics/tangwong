import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CALL_KEEP_MS } from '../src/push';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, readPush, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

/** ต้น is in the house; แพรว has turned notifications on and is away. */
async function oneAway() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านก๊วน');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const calls = fakePushService();
  const sub = await subscriberKeys();
  expect((await api(`/api/houses/${house.id}/push`, { body: sub.json, cookie: b.cookie })).ok).toBe(true);
  const come = async (cookie: string) => {
    const c = await connect<M>(`/api/houses/${house.id}/ws`, cookie);
    return { c, welcome: await c.next('welcome') };
  };
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const rows = () =>
    runInDurableObject(stub, (_o: SpaceDO, state) =>
      state.storage.sql.exec('SELECT caller, callee, pushed, missed FROM calls').toArray(),
    );
  const got = async (n: number) => {
    await waitFor(() => calls.length >= n);
    return readPush(calls[n - 1]!, sub);
  };
  return { a, b, house, calls, come, rows, got, stub };
}

describe('calling someone who is away', () => {
  it('rings their devices, then their screen when they come in, and answers as a talk', async () => {
    const { a, b, house, come, rows, got, calls } = await oneAway();
    const wa = await come(a.cookie);
    wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
    expect(await wa.c.next('call.state')).toMatchObject({ uid: b.uid, state: 'sent' });
    expect(await got(1)).toMatchObject({ title: 'ต้น · โทรหาคุณ', tag: `${house.id}:c:${a.uid}` });
    // asking again straight away is the same call
    wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
    await wa.c.next('call.state');
    expect(await rows()).toHaveLength(1);
    await sleep(100);
    expect(calls).toHaveLength(1);

    const wb = await come(b.cookie);
    expect(wb.welcome).not.toHaveProperty('calls');
    expect(await wb.c.next('talk')).toMatchObject({ from: wa.welcome.sid, op: 'ask' });
    expect(await wa.c.next('call.state', (m) => m.state === 'opened')).toMatchObject({ sid: wb.welcome.sid });
    wb.c.send({ t: 'talk', to: wa.welcome.sid, op: 'yes' });
    expect(await wa.c.next('talk')).toMatchObject({ from: wb.welcome.sid, op: 'yes' });
    expect(await rows()).toEqual([]);
  });

  it('leaves a missed call, told once, when the caller gives up or goes', async () => {
    const { a, b, come, rows, got } = await oneAway();
    const wa = await come(a.cookie);
    wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
    await got(1);
    wa.c.ws.close();
    expect((await got(2)).title).toBe('สายที่ไม่ได้รับจากต้น');
    expect(await rows()).toMatchObject([{ missed: 1 }]);
    const wb = await come(b.cookie);
    expect(wb.welcome).toMatchObject({ calls: [{ uid: a.uid, name: 'ต้น' }] });
    expect(await rows()).toEqual([]);
  });

  it('drops old calls on the alarm, and says so when they asked not to be disturbed', async () => {
    const { a, b, come, rows, stub } = await oneAway();
    const wa = await come(a.cookie);
    wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
    await wa.c.next('call.state');
    wa.c.send({ t: 'call', uid: b.uid, op: 'end' });
    await waitFor(async () => (await rows()).some((r) => r.missed === 1));
    await runInDurableObject(stub, (_o: SpaceDO, state) => {
      state.storage.sql.exec('UPDATE calls SET at = at - ?', CALL_KEEP_MS);
      state.storage.setAlarm(Date.now() + 60_000);
    });
    await runDurableObjectAlarm(stub);
    expect(await rows()).toEqual([]);

    await runInDurableObject(stub, (_o: SpaceDO, state) => {
      state.storage.sql.exec(
        'INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)',
        `dnd:${b.uid}`,
        String(Date.now() + 3600_000),
      );
    });
    wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
    expect(await wa.c.next('call.state')).toMatchObject({ state: 'dnd' });
    expect(await rows()).toEqual([]);
  });

  it('is only for members, and forget-me removes both sides', async () => {
    const { a, b, house, come, rows } = await oneAway();
    const wa = await come(a.cookie);
    wa.c.send({ t: 'call', uid: 'nobody', op: 'ask' });
    expect(await wa.c.next('error')).toMatchObject({ code: 'no_target' });
    wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
    await wa.c.next('call.state');
    expect(await rows()).toHaveLength(1);
    expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: b.cookie })).status).toBe(200);
    expect(await rows()).toEqual([]);
  });

  it('keeps the limit on ringing across hang-ups, and tells one missed call once', async () => {
    const { a, b, come, calls, got, rows } = await oneAway();
    const wa = await come(a.cookie);
    const callAndGiveUp = async () => {
      wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
      await wa.c.next('call.state');
      wa.c.send({ t: 'call', uid: b.uid, op: 'end' });
    };
    await callAndGiveUp();
    await got(2);
    await callAndGiveUp();
    await callAndGiveUp();
    await sleep(150);
    expect(calls).toHaveLength(2);
    expect(await rows()).toHaveLength(1);
  });

  it('does not ring the screen of someone who asked not to be disturbed while the call waited', async () => {
    const { a, b, come, stub } = await oneAway();
    const wa = await come(a.cookie);
    wa.c.send({ t: 'call', uid: b.uid, op: 'ask' });
    await wa.c.next('call.state');
    await runInDurableObject(stub, (_o: SpaceDO, state) => {
      state.storage.sql.exec(
        'INSERT OR REPLACE INTO kv(k, v) VALUES (?, ?)',
        `dnd:${b.uid}`,
        String(Date.now() + 3_600_000),
      );
    });
    const wb = await come(b.cookie);
    expect(await wa.c.next('call.state', (m) => m.state === 'dnd')).toBeTruthy();
    expect(wb.welcome).toMatchObject({ calls: [{ uid: a.uid }] });
    await sleep(100);
    expect(wb.c.msgs.filter((m) => m.t === 'talk')).toEqual([]);
  });
});
