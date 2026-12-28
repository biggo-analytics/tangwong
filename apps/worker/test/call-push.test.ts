import { env, runInDurableObject } from 'cloudflare:test';
import { PUSH_MUTE, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fcmData } from '../src/fcm';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, readPush, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

async function together(muted?: number) {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านก๊วน');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const calls = fakePushService();
  const sub = await subscriberKeys();
  const body = muted === undefined ? sub.json : { ...sub.json, muted };
  expect((await api(`/api/houses/${house.id}/push`, { body, cookie: b.cookie })).ok).toBe(true);
  const ws = async (cookie: string) => {
    const c = await connect<M>(`/api/houses/${house.id}/ws`, cookie);
    return { c, sid: (await c.next('welcome')).sid };
  };
  const wa = await ws(a.cookie);
  const wb = await ws(b.cookie);
  const got = async (n: number) => {
    await waitFor(() => calls.length >= n);
    return readPush(calls[n - 1]!, sub);
  };
  return { a, b, house: { ...house, cookie: a.cookie }, calls, wa, wb, got };
}

describe('Web Push: calls, knocks and invitations', () => {
  it('tells a connected person their device too, and turns an unanswered call into a missed one', async () => {
    const { a, house, calls, wa, wb, got } = await together();
    wa.c.send({ t: 'talk', to: wb.sid, op: 'ask' });
    const tag = `${house.id}:c:${a.uid}`;
    expect(await got(1)).toMatchObject({
      title: 'ต้น · โทรหาคุณ',
      body: 'ชวนคุยส่วนตัว ที่ บ้านก๊วน แตะเพื่อรับสาย',
      tag,
      live: true,
      wait: true,
    });
    expect(Number(calls[0]!.headers.ttl)).toBe(600);
    wa.c.send({ t: 'talk', to: wb.sid, op: 'end' });
    const missed = await got(2);
    expect(missed).toMatchObject({ title: 'สายที่ไม่ได้รับจากต้น', tag, live: true });
    expect(missed.wait).toBeUndefined();
  });

  it('refuses the same ask again at once, and a knock repeated at once reaches nobody', async () => {
    const { wa, wb, got, calls } = await together();
    wa.c.send({ t: 'talk', to: wb.sid, op: 'ask' });
    await got(1);
    wa.c.send({ t: 'talk', to: wb.sid, op: 'ask' });
    expect(await wa.c.next('error')).toMatchObject({ code: 'talk_wait' });
    wa.c.send({ t: 'knock', to: wb.sid });
    wa.c.send({ t: 'knock', to: wb.sid });
    wa.c.send({ t: 'poke', to: wb.sid });
    await wb.c.next('poke');
    // one ask and one knock arrived, not two of each
    expect(wb.c.msgs.filter((m) => m.t === 'knock' || m.t === 'talk').map((m) => m.t)).toEqual(['talk', 'knock']);
    await got(3);
    await sleep(100);
    expect(calls).toHaveLength(3);
  });

  it('says nothing more once the call is answered, and a caller who drops leaves a missed call', async () => {
    const { wa, wb, got, calls } = await together();
    wa.c.send({ t: 'talk', to: wb.sid, op: 'ask' });
    await got(1);
    wb.c.send({ t: 'talk', to: wa.sid, op: 'yes' });
    await wa.c.next('talk', (m) => m.op === 'yes');
    // the other devices are told, under the same tag, to stop ringing
    expect(await got(2)).toMatchObject({ title: 'ตอบสายของ ต้น แล้ว', done: true, live: true });
    wa.c.send({ t: 'talk', to: wb.sid, op: 'end' });
    await sleep(100);
    expect(calls).toHaveLength(2);
    // the other way round is its own pair
    wb.c.send({ t: 'talk', to: wa.sid, op: 'ask' });
    await sleep(100);
    expect(calls).toHaveLength(2);
  });

  it('marks a call missed when the caller goes away', async () => {
    const { wa, wb, got } = await together();
    wa.c.send({ t: 'talk', to: wb.sid, op: 'ask' });
    await got(1);
    wa.c.ws.close();
    expect((await got(2)).title).toBe('สายที่ไม่ได้รับจากต้น');
  });

  it('keeps to each switch, and gives Google no name', async () => {
    const { wa, wb, house, calls } = await together(PUSH_MUTE.calls);
    wa.c.send({ t: 'poke', to: wb.sid });
    await wb.c.next('poke');
    await sleep(100);
    expect(calls).toEqual([]);
    const data = await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO) =>
      fcmData(env, {
        v: 1,
        title: 'ต้น · โทรหาคุณ',
        body: 'x',
        tag: `${house.id}:c:u1`,
        url: `/h/${house.id}`,
        live: true,
        wait: true,
        safeTitle: 'มีคนเรียกคุณ',
      }),
    );
    expect(data).toMatchObject({ title: 'มีคนเรียกคุณ', live: '1', call: '1' });
    expect(JSON.stringify(data)).not.toContain('ต้น');
  });

  it('drops an answer to a call nobody is making any more', async () => {
    const { wa, wb } = await together();
    wb.c.send({ t: 'talk', to: wa.sid, op: 'yes' });
    wa.c.send({ t: 'talk', to: wb.sid, op: 'ask' });
    await wb.c.next('talk');
    wa.c.send({ t: 'talk', to: wb.sid, op: 'end' });
    await wb.c.next('talk', (m) => m.op === 'end');
    wb.c.send({ t: 'talk', to: wa.sid, op: 'yes' });
    await sleep(150);
    expect(wa.c.msgs.filter((m) => m.t === 'talk')).toEqual([]);
  });

  it('does not let a third person hang up somebody else’s call', async () => {
    const { house, wa, wb } = await together();
    const c = await signup('มะลิ');
    await inviteAndJoin(house.cookie, c.cookie, house.id);
    const wc = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
    await wc.next('welcome');
    wa.c.send({ t: 'talk', to: wb.sid, op: 'ask' });
    await wb.c.next('talk');
    wc.send({ t: 'talk', to: wa.sid, op: 'end' });
    await wa.c.next('talk', (m) => m.op === 'end');
    wb.c.send({ t: 'talk', to: wa.sid, op: 'yes' });
    expect(await wa.c.next('talk', (m) => m.op === 'yes')).toMatchObject({ from: wb.sid });
  });

  it('does not knock on someone who asked not to be disturbed', async () => {
    const { wa, wb, calls } = await together();
    wb.c.send({ t: 'dnd', until: Date.now() + 3_600_000 });
    await sleep(100);
    wa.c.send({ t: 'knock', to: wb.sid });
    expect(await wa.c.next('error')).toMatchObject({ code: 'dnd' });
    await sleep(100);
    expect(wb.c.msgs.filter((m) => m.t === 'knock')).toEqual([]);
    expect(calls).toEqual([]);
  });
});
