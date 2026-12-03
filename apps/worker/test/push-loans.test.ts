import type { SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, type PushCall, readPush, type Subscriber, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

const loans = (house: string, rest = '') => `/api/houses/${house}/loans${rest}`;
const forSub = (calls: PushCall[], sub: Subscriber) => calls.filter((c) => c.endpoint === sub.endpoint);

describe('Web Push: chip loans (ADR 0020)', () => {
  it('tells the other person of a loan by push only while they are away, one notification per loan', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const house = await newHouse(a.cookie, 'บ้านริมคลอง');
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const calls = fakePushService();
    const [subA, subB] = [await subscriberKeys(), await subscriberKeys()];
    expect((await api(`/api/houses/${house.id}/push`, { body: subA.json, cookie: a.cookie })).status).toBe(200);
    expect((await api(`/api/houses/${house.id}/push`, { body: subB.json, cookie: b.cookie })).status).toBe(200);

    // nobody is in the house: the offer reaches the borrower's browser, and lasts as long as the offer does
    const offer = { to: b.uid, amount: 1000, days: 3, key: 'push-loan-1' };
    expect((await api(loans(house.id), { body: offer, cookie: a.cookie })).status).toBe(201);
    const toB = await waitFor(() => forSub(calls, subB)[0]);
    const offered = await readPush(toB, subB);
    expect(offered).toEqual({
      v: 1,
      title: 'บ้านริมคลอง',
      body: 'ต้น เสนอให้คุณยืม 1,000 ชิป กดรับได้ที่ ลีก → ยืมชิป',
      tag: `${house.id}:loan:push-loan-1`,
      url: `/h/${house.id}`,
    });
    expect(Number(toB.headers.ttl)).toBe(24 * 3600);
    expect(JSON.stringify(offered)).not.toContain(a.uid);

    // the borrower says yes from the app; the lender is away, so it is pushed with the same tag
    expect((await api(loans(house.id, '/push-loan-1/accept'), { body: {}, cookie: b.cookie })).status).toBe(200);
    const toA = await waitFor(() => forSub(calls, subA)[0]);
    expect(await readPush(toA, subA)).toMatchObject({
      body: 'แพรว รับยืม 1,000 ชิปแล้ว',
      tag: `${house.id}:loan:push-loan-1`,
    });
    expect(Number(toA.headers.ttl)).toBe(12 * 3600);

    // the lender is in the house now: a payment shows on their screen, and no push goes out
    const wa = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await wa.next('welcome');
    const pay = { amount: 300, key: 'push-repay-1' };
    expect((await api(loans(house.id, '/push-loan-1/repay'), { body: pay, cookie: b.cookie })).status).toBe(200);
    expect(await wa.next('loan')).toMatchObject({ ev: 'repay', amount: 300, left: 700 });
    // ...and so is the borrower when the lender reminds them
    const wb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await wb.next('welcome');
    expect((await api(loans(house.id, '/push-loan-1/nudge'), { body: {}, cookie: a.cookie })).status).toBe(200);
    expect(await wb.next('loan')).toMatchObject({ ev: 'nudge', amount: 700 });
    await sleep(100);
    expect(forSub(calls, subA)).toHaveLength(1);
    expect(forSub(calls, subB)).toHaveLength(1);
  });
});
