import { env, runInDurableObject } from 'cloudflare:test';
import {
  LOAN_MAX,
  LOAN_MAX_OPEN,
  LOAN_MAX_PAIR,
  LOAN_NUDGE_MS,
  LOAN_OFFER_MS,
  type LoanView,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { type BankDO, START_GRANT } from '../src/bank-do';
import { api, connect, inviteAndJoin, json, newHouse, signup, sleep } from './helpers';

const DAY = 86_400_000;
const bank = (name: string) => env.BANK.get(env.BANK.idFromName(name));
type Stub = ReturnType<typeof bank>;

/** Offer and accept in one go; returns the loan id. */
async function lendNow(b: Stub, lender: string, borrower: string, amount: number, key: string, now?: number) {
  const o = await b.offerLoan({ lender, borrower, amount, days: 3, key, now });
  if (!o.ok) throw new Error(o.code);
  const a = await b.acceptLoan({ id: key, by: borrower, now });
  if (!a.ok) throw new Error(a.code);
  return key;
}

describe('BankDO chip loans', () => {
  it('moves nothing on the offer, moves the chips once when the borrower accepts, and starts the due time then', async () => {
    const b = bank('loan-accept');
    const t0 = Date.UTC(2026, 11, 3, 5);
    const offer = await b.offerLoan({
      lender: 'u-l',
      borrower: 'u-b',
      amount: 300,
      days: 3,
      key: 'loan-0001',
      now: t0,
    });
    expect(offer).toMatchObject({ ok: true, changed: true, loan: { state: 'offer', due: 0, amount: 300, repaid: 0 } });
    expect(offer.ok && offer.loan.expires).toBe(t0 + LOAN_OFFER_MS);
    expect(await b.balance('u-l')).toBe(START_GRANT);
    expect(await b.balance('u-b')).toBe(START_GRANT);

    // only the borrower can say yes
    expect(await b.acceptLoan({ id: 'loan-0001', by: 'u-l', now: t0 })).toEqual({ ok: false, code: 'not_allowed' });
    expect(await b.acceptLoan({ id: 'loan-0001', by: 'u-x', now: t0 })).toEqual({ ok: false, code: 'not_allowed' });
    expect(await b.acceptLoan({ id: 'nope-nope', by: 'u-b', now: t0 })).toEqual({ ok: false, code: 'no_loan' });

    const t1 = t0 + 3_600_000;
    const yes = await b.acceptLoan({ id: 'loan-0001', by: 'u-b', now: t1 });
    expect(yes).toMatchObject({ ok: true, changed: true, loan: { state: 'active', due: t1 + 3 * DAY, expires: 0 } });
    expect(yes.ok && yes.balances).toEqual({ 'u-l': START_GRANT - 300, 'u-b': START_GRANT + 300 });
    // accepting again (a retry) answers the same loan and moves nothing
    expect(await b.acceptLoan({ id: 'loan-0001', by: 'u-b', now: t1 })).toMatchObject({ ok: true, changed: false });
    expect(await b.balance('u-l')).toBe(START_GRANT - 300);
    expect(await b.balance('u-b')).toBe(START_GRANT + 300);
    // the same offer sent again (same key) is the same loan, not a new one
    const again = await b.offerLoan({
      lender: 'u-l',
      borrower: 'u-b',
      amount: 300,
      days: 3,
      key: 'loan-0001',
      now: t1,
    });
    expect(again).toMatchObject({ ok: true, changed: false, loan: { id: 'loan-0001', state: 'active' } });
    // someone else cannot take over that id
    expect(await b.offerLoan({ lender: 'u-x', borrower: 'u-b', amount: 300, days: 3, key: 'loan-0001' })).toEqual({
      ok: false,
      code: 'bad_key',
    });
    expect((await b.history('u-b'))[0]).toMatchObject({ tx: 'loan:loan-0001', amount: 300 });
    expect(await b.audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  it('refuses more than the lender has, more than the loan limit, bad days, keys and accounts', async () => {
    const b = bank('loan-refuse');
    const base = { lender: 'u-l', borrower: 'u-b', days: 3 };
    expect(await b.offerLoan({ ...base, amount: START_GRANT + 1, key: 'over-bal1' })).toEqual({
      ok: false,
      code: 'insufficient',
    });
    expect((await b.offerLoan({ ...base, amount: LOAN_MAX + 1, key: 'over-max1' })).ok).toBe(false);
    expect((await b.offerLoan({ ...base, amount: 0, key: 'zero-amt1' })).ok).toBe(false);
    expect((await b.offerLoan({ ...base, amount: 1.5, key: 'frac-amt1' })).ok).toBe(false);
    expect(await b.offerLoan({ ...base, amount: 10, days: 0, key: 'bad-days1' })).toEqual({
      ok: false,
      code: 'bad_days',
    });
    expect((await b.offerLoan({ ...base, amount: 10, days: 15, key: 'bad-days2' })).ok).toBe(false);
    expect((await b.offerLoan({ ...base, amount: 10, key: 'short' })).ok).toBe(false);
    expect((await b.offerLoan({ ...base, amount: 10, key: 'bad key!!' })).ok).toBe(false);
    expect(await b.offerLoan({ ...base, borrower: 'u-l', amount: 10, key: 'self-loan' })).toEqual({
      ok: false,
      code: 'bad_accounts',
    });
    expect((await b.offerLoan({ ...base, borrower: 'bot:hard-1', amount: 10, key: 'to-a-bot1' })).ok).toBe(false);
    expect((await b.offerLoan({ ...base, lender: 'sys:mint', amount: 10, key: 'from-mint' })).ok).toBe(false);
    expect(await b.loans('u-l')).toEqual([]);
    expect(await b.balance('u-l')).toBe(START_GRANT);
  });

  it('fails the accept when the lender no longer has the chips, and keeps the offer open', async () => {
    const b = bank('loan-short');
    await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 800, days: 1, key: 'short-001' });
    await b.transfer({ from: 'u-l', to: 'u-z', amount: 500, key: 'spent' });
    expect(await b.acceptLoan({ id: 'short-001', by: 'u-b' })).toEqual({ ok: false, code: 'lender_short' });
    expect((await b.loan('short-001'))?.state).toBe('offer');
    expect(await b.balance('u-b')).toBe(START_GRANT);
  });

  it('lets the borrower say no and the lender take an offer back; a closed offer cannot be accepted', async () => {
    const b = bank('loan-close');
    await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 100, days: 1, key: 'close-001' });
    expect(await b.closeOffer({ id: 'close-001', by: 'u-x' })).toEqual({ ok: false, code: 'not_allowed' });
    expect(await b.closeOffer({ id: 'close-001', by: 'u-b' })).toMatchObject({ ok: true, loan: { state: 'declined' } });
    expect(await b.acceptLoan({ id: 'close-001', by: 'u-b' })).toEqual({ ok: false, code: 'loan_closed' });
    await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 100, days: 1, key: 'close-002' });
    expect(await b.closeOffer({ id: 'close-002', by: 'u-l' })).toMatchObject({
      ok: true,
      loan: { state: 'cancelled' },
    });
    expect(await b.closeOffer({ id: 'close-002', by: 'u-l' })).toMatchObject({ ok: true, changed: false });
    expect(await b.acceptLoan({ id: 'close-002', by: 'u-b' })).toEqual({ ok: false, code: 'loan_closed' });
    // an accepted loan is not an offer any more
    await lendNow(b, 'u-l', 'u-b', 100, 'close-003');
    expect(await b.closeOffer({ id: 'close-003', by: 'u-b' })).toEqual({ ok: false, code: 'loan_closed' });
    expect(await b.balance('u-b')).toBe(START_GRANT + 100);
  });

  it('lets an unanswered offer lapse after a day, which also frees the slot for a new one', async () => {
    const b = bank('loan-lapse');
    const t0 = Date.UTC(2026, 11, 1);
    await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 100, days: 1, key: 'lapse-001', now: t0 });
    expect(
      await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 50, days: 1, key: 'lapse-002', now: t0 }),
    ).toEqual({ ok: false, code: 'loan_waiting' });
    const later = t0 + LOAN_OFFER_MS;
    expect(await b.acceptLoan({ id: 'lapse-001', by: 'u-b', now: later })).toEqual({ ok: false, code: 'loan_expired' });
    expect((await b.loans('u-b', later))[0]).toMatchObject({ state: 'expired', done: later, expires: 0 });
    expect(
      (await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 50, days: 1, key: 'lapse-002', now: later })).ok,
    ).toBe(true);
    expect(await b.balance('u-b')).toBe(START_GRANT);
  });

  it('caps open loans per pair and per person', async () => {
    const b = bank('loan-limits');
    for (let i = 0; i < LOAN_MAX_PAIR; i++) await lendNow(b, 'u-l', 'u-b', 10, `pair-00${i}`);
    expect(await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 10, days: 1, key: 'pair-full' })).toEqual({
      ok: false,
      code: 'loan_pair_limit',
    });
    // the other way round is another pair
    expect((await b.offerLoan({ lender: 'u-b', borrower: 'u-l', amount: 10, days: 1, key: 'pair-back' })).ok).toBe(
      true,
    );
    // u-l is in 4 open loans now; fill up to the limit with other borrowers
    for (let i = 4; i < LOAN_MAX_OPEN; i++) await lendNow(b, 'u-l', `u-o${i}`, 10, `open-00${i}`);
    expect(await b.offerLoan({ lender: 'u-l', borrower: 'u-new', amount: 10, days: 1, key: 'open-full' })).toEqual({
      ok: false,
      code: 'loan_limit',
    });
    expect(await b.offerLoan({ lender: 'u-new', borrower: 'u-l', amount: 10, days: 1, key: 'them-full' })).toEqual({
      ok: false,
      code: 'loan_limit_them',
    });
    // paying one back frees a place
    const r = await b.repay({ id: 'open-004', by: 'u-o4', amount: 10, key: 'pay-open-4' });
    expect(r).toMatchObject({ ok: true, loan: { state: 'paid' } });
    expect((await b.offerLoan({ lender: 'u-l', borrower: 'u-new', amount: 10, days: 1, key: 'open-full' })).ok).toBe(
      true,
    );
  });

  it('takes partial and full repayments, once per key, from the borrower only', async () => {
    const b = bank('loan-repay');
    await lendNow(b, 'u-l', 'u-b', 300, 'repay-001');
    expect(await b.repay({ id: 'repay-001', by: 'u-l', amount: 10, key: 'rp-wrong1' })).toEqual({
      ok: false,
      code: 'not_allowed',
    });
    expect(await b.repay({ id: 'repay-001', by: 'u-b', amount: 301, key: 'rp-over01' })).toEqual({
      ok: false,
      code: 'bad_amount',
    });
    expect((await b.repay({ id: 'repay-001', by: 'u-b', amount: 0, key: 'rp-zero01' })).ok).toBe(false);
    expect((await b.repay({ id: 'repay-001', by: 'u-b', amount: 10, key: 'bad' })).ok).toBe(false);

    const part = await b.repay({ id: 'repay-001', by: 'u-b', amount: 100, key: 'rp-part01' });
    expect(part).toMatchObject({ ok: true, changed: true, loan: { state: 'active', repaid: 100 } });
    // the same key again pays nothing more, and answers with the first result
    const twice = await b.repay({ id: 'repay-001', by: 'u-b', amount: 100, key: 'rp-part01' });
    expect(twice).toMatchObject({ ok: true, changed: false, loan: { repaid: 100 } });
    expect(twice.ok && twice.balances).toEqual(part.ok && part.balances);
    expect(await b.balance('u-b')).toBe(START_GRANT + 200);
    expect(await b.balance('u-l')).toBe(START_GRANT - 200);

    const rest = await b.repay({ id: 'repay-001', by: 'u-b', amount: 200, key: 'rp-rest01' });
    expect(rest).toMatchObject({ ok: true, loan: { state: 'paid', repaid: 300, overdue: false } });
    expect(rest.ok && rest.loan.done).toBeGreaterThan(0);
    // a retry of the last payment still says yes; a new payment on a paid loan is refused
    expect((await b.repay({ id: 'repay-001', by: 'u-b', amount: 200, key: 'rp-rest01' })).ok).toBe(true);
    expect(await b.repay({ id: 'repay-001', by: 'u-b', amount: 1, key: 'rp-more01' })).toEqual({
      ok: false,
      code: 'loan_closed',
    });
    expect(await b.balance('u-b')).toBe(START_GRANT);
    expect(await b.balance('u-l')).toBe(START_GRANT);
    expect((await b.history('u-l'))[0]).toMatchObject({ tx: 'rp:repay-001:rp-rest01', amount: 200 });
    expect(await b.audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  it('refuses a repayment the borrower cannot cover', async () => {
    const b = bank('loan-repay-short');
    await lendNow(b, 'u-l', 'u-b', 500, 'short-rp1');
    await b.transfer({ from: 'u-b', to: 'u-z', amount: START_GRANT + 200, key: 'spent' });
    expect(await b.repay({ id: 'short-rp1', by: 'u-b', amount: 400, key: 'rp-short1' })).toEqual({
      ok: false,
      code: 'insufficient',
    });
    expect((await b.loan('short-rp1'))?.repaid).toBe(0);
  });

  it('marks an active loan overdue after its due time, and never an offer or a paid one', async () => {
    const b = bank('loan-overdue');
    const t0 = Date.UTC(2026, 11, 1);
    await lendNow(b, 'u-l', 'u-b', 100, 'late-0001', t0);
    await b.offerLoan({ lender: 'u-b', borrower: 'u-l', amount: 10, days: 1, key: 'late-0002', now: t0 });
    const due = t0 + 3 * DAY;
    expect((await b.loan('late-0001', due - 1))?.overdue).toBe(false);
    expect((await b.loan('late-0001', due))?.overdue).toBe(true);
    expect((await b.loans('u-l', due + DAY)).find((l) => l.id === 'late-0001')?.overdue).toBe(true);
    expect((await b.loan('late-0002', due))?.overdue).toBe(false);
    await b.repay({ id: 'late-0001', by: 'u-b', amount: 100, key: 'late-pay1', now: due + DAY });
    expect((await b.loan('late-0001', due + 2 * DAY))?.overdue).toBe(false);
  });

  it('lets the lender remind once a day, and forgive the rest', async () => {
    const b = bank('loan-nudge');
    const t0 = Date.UTC(2026, 11, 1);
    await lendNow(b, 'u-l', 'u-b', 100, 'nudge-001', t0);
    expect(await b.nudgeLoan({ id: 'nudge-001', by: 'u-b', now: t0 })).toEqual({ ok: false, code: 'not_allowed' });
    expect(await b.nudgeLoan({ id: 'nudge-001', by: 'u-l', now: t0 })).toMatchObject({
      ok: true,
      loan: { nudged: t0 },
    });
    expect(await b.nudgeLoan({ id: 'nudge-001', by: 'u-l', now: t0 + 1000 })).toEqual({
      ok: false,
      code: 'nudge_wait',
      wait: LOAN_NUDGE_MS - 1000,
    });
    expect((await b.nudgeLoan({ id: 'nudge-001', by: 'u-l', now: t0 + LOAN_NUDGE_MS })).ok).toBe(true);

    await b.repay({ id: 'nudge-001', by: 'u-b', amount: 40, key: 'nudge-pay', now: t0 });
    expect(await b.forgiveLoan({ id: 'nudge-001', by: 'u-b' })).toEqual({ ok: false, code: 'not_allowed' });
    expect(await b.forgiveLoan({ id: 'nudge-001', by: 'u-l' })).toMatchObject({
      ok: true,
      changed: true,
      loan: { state: 'forgiven', repaid: 40 },
    });
    expect(await b.repay({ id: 'nudge-001', by: 'u-b', amount: 1, key: 'nudge-pa2' })).toEqual({
      ok: false,
      code: 'loan_closed',
    });
    expect(await b.nudgeLoan({ id: 'nudge-001', by: 'u-l', now: t0 + 9 * DAY })).toEqual({
      ok: false,
      code: 'loan_closed',
    });
    // forgiving moves no chips
    expect(await b.balance('u-b')).toBe(START_GRANT + 60);
  });

  it('lists open loans first and drops closed ones after a week', async () => {
    const b = bank('loan-list');
    const t0 = Date.UTC(2026, 11, 1);
    await lendNow(b, 'u-l', 'u-b', 10, 'list-0001', t0);
    await b.repay({ id: 'list-0001', by: 'u-b', amount: 10, key: 'list-pay1', now: t0 });
    await b.offerLoan({ lender: 'u-l', borrower: 'u-b', amount: 20, days: 1, key: 'list-0002', now: t0 - 1000 });
    expect((await b.loans('u-l', t0)).map((l) => [l.id, l.state])).toEqual([
      ['list-0002', 'offer'],
      ['list-0001', 'paid'],
    ]);
    expect((await b.loans('u-x', t0)).length).toBe(0);
    expect((await b.loans('u-l', t0 + 8 * DAY)).map((l) => l.id)).toEqual([]);
  });

  it('reads loans that an older bank stored before offers existed as active', async () => {
    const stub = bank('loan-legacy');
    await stub.open('u-l');
    await runInDurableObject(stub, (o: BankDO, state) => {
      const sql = state.storage.sql;
      sql.exec('DROP INDEX loans_lender');
      sql.exec('DROP INDEX loans_borrower');
      for (const c of ['state', 'days', 'nudged', 'done']) sql.exec(`ALTER TABLE loans DROP COLUMN ${c}`);
      sql.exec(
        "INSERT INTO loans(id, lender, borrower, amount, due, at) VALUES ('old-loan1', 'u-l', 'u-b', 50, ?, ?)",
        Date.UTC(2026, 10, 25),
        Date.UTC(2026, 10, 22),
      );
      (o as unknown as { migrate(): void }).migrate();
    });
    const [old] = await stub.loans('u-b', Date.UTC(2026, 11, 1));
    expect(old).toMatchObject({ id: 'old-loan1', state: 'active', repaid: 0, overdue: true, nudged: 0, done: 0 });
  });
});

type M = SpaceServerMsg;
const h = (house: string, path = '') => `/api/houses/${house}/loans${path}`;

describe('loan API', () => {
  it('offers, accepts, repays in parts and reminds between members, telling the other person each time', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await ca.next('welcome');
    await cb.next('welcome');

    const offer = { to: b.uid, amount: 300, days: 3, key: 'api-loan-1' };
    const made = await api(h(house.id), { body: offer, cookie: a.cookie });
    expect(made.status).toBe(201);
    const { loan } = (await made.json()) as { loan: LoanView };
    expect(loan).toMatchObject({ id: 'api-loan-1', lender: a.uid, borrower: b.uid, state: 'offer' });
    expect(await cb.next('loan')).toEqual({
      v: 1,
      t: 'loan',
      ev: 'offer',
      id: 'api-loan-1',
      uid: a.uid,
      name: 'ต้น',
      amount: 300,
      left: 300,
    });
    // sending the same offer again (a retry) makes no second loan and tells nobody again
    expect((await api(h(house.id), { body: offer, cookie: a.cookie })).status).toBe(201);
    const listed = await json<{ loans: LoanView[]; now: number }>(api(h(house.id), { cookie: b.cookie }));
    expect(listed.loans.map((l) => l.id)).toEqual(['api-loan-1']);
    expect(listed.now).toBeGreaterThan(0);

    // the lender cannot accept their own offer
    expect((await api(h(house.id, '/api-loan-1/accept'), { body: {}, cookie: a.cookie })).status).toBe(403);
    const yes = await api(h(house.id, '/api-loan-1/accept'), { body: {}, cookie: b.cookie });
    expect(yes.status).toBe(200);
    expect(await yes.json()).toMatchObject({ balance: 1300, loan: { state: 'active' } });
    expect(await ca.next('loan')).toMatchObject({ ev: 'accept', uid: b.uid, name: 'แพรว', amount: 300, left: 300 });
    // accepting twice moves the chips once
    expect(await json(api(h(house.id, '/api-loan-1/accept'), { body: {}, cookie: b.cookie }))).toMatchObject({
      balance: 1300,
    });

    const pay = { amount: 100, key: 'api-repay-1' };
    expect(await json(api(h(house.id, '/api-loan-1/repay'), { body: pay, cookie: b.cookie }))).toMatchObject({
      balance: 1200,
      loan: { repaid: 100, state: 'active' },
    });
    expect(await ca.next('loan')).toMatchObject({ ev: 'repay', amount: 100, left: 200 });
    // the same payment again pays once
    expect(await json(api(h(house.id, '/api-loan-1/repay'), { body: pay, cookie: b.cookie }))).toMatchObject({
      balance: 1200,
    });
    // only the borrower pays back
    expect(
      (await api(h(house.id, '/api-loan-1/repay'), { body: { ...pay, key: 'api-repay-x' }, cookie: a.cookie })).status,
    ).toBe(403);

    // ทวง: once a day, from the lender only
    expect((await api(h(house.id, '/api-loan-1/nudge'), { body: {}, cookie: b.cookie })).status).toBe(403);
    expect((await api(h(house.id, '/api-loan-1/nudge'), { body: {}, cookie: a.cookie })).status).toBe(200);
    expect(await cb.next('loan')).toMatchObject({ ev: 'nudge', uid: a.uid, amount: 200, left: 200 });
    const again = await api(h(house.id, '/api-loan-1/nudge'), { body: {}, cookie: a.cookie });
    expect(again.status).toBe(429);
    expect(await again.json()).toMatchObject({ error: 'nudge_wait' });

    expect(
      await json(
        api(h(house.id, '/api-loan-1/repay'), { body: { amount: 200, key: 'api-repay-2' }, cookie: b.cookie }),
      ),
    ).toMatchObject({ balance: 1000, loan: { state: 'paid', repaid: 300 } });
    expect(await ca.next('loan')).toMatchObject({ ev: 'repay', amount: 200, left: 0 });
    const over = await api(h(house.id, '/api-loan-1/repay'), {
      body: { amount: 1, key: 'api-repay-3' },
      cookie: b.cookie,
    });
    expect(over.status).toBe(409);
    expect(await over.json()).toEqual({ error: 'loan_closed' });

    await sleep(50);
    expect(ca.msgs.filter((m) => m.t === 'loan')).toEqual([]);
    expect(cb.msgs.filter((m) => m.t === 'loan')).toEqual([]);
    const { league } = await json<{ league: { uid: string; balance: number }[] }>(
      api(`/api/houses/${house.id}/league`, { cookie: a.cookie }),
    );
    expect(league.map((r) => r.balance)).toEqual([1000, 1000]);
    expect(await json(api(`/api/houses/${house.id}/audit`, { cookie: a.cookie }))).toMatchObject({
      sum: 0,
      negatives: 0,
    });
  });

  it('only lends between members, checks amounts on the server and keeps other people out of a loan', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const c = await signup('บอย');
    const stranger = await signup('คนนอก');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    const offer = (o: Record<string, unknown>, cookie = a.cookie) =>
      api(h(house.id), { body: { to: b.uid, amount: 100, days: 3, key: 'member-001', ...o }, cookie });

    expect((await offer({ to: stranger.uid })).status).toBe(404);
    expect((await offer({ to: a.uid })).status).toBe(400);
    expect(await json(offer({ amount: LOAN_MAX + 1 }))).toEqual({ error: 'bad_amount' });
    expect(await json(offer({ amount: -5 }))).toEqual({ error: 'bad_amount' });
    expect(await json(offer({ days: 30 }))).toEqual({ error: 'bad_days' });
    expect(await json(offer({ key: 'no' }))).toEqual({ error: 'bad_key' });
    const tooMuch = await offer({ amount: 1001 });
    expect(tooMuch.status).toBe(409);
    expect(await tooMuch.json()).toEqual({ error: 'insufficient' });
    // somebody outside the house can neither offer nor look
    expect((await offer({}, stranger.cookie)).status).toBe(403);
    expect((await api(h(house.id), { cookie: stranger.cookie })).status).toBe(403);
    // a page on another site cannot make an offer with the member's cookie
    expect(
      (
        await api(h(house.id), {
          body: { to: b.uid, amount: 1, days: 1, key: 'csrf-0001' },
          cookie: a.cookie,
          origin: 'https://evil.test',
        })
      ).status,
    ).toBe(403);

    expect((await offer({})).status).toBe(201);
    const waiting = await offer({ key: 'member-002' });
    expect(waiting.status).toBe(409);
    expect(await waiting.json()).toEqual({ error: 'loan_waiting' });
    // another member of the house cannot see, accept or cancel A's offer to B
    expect((await api(h(house.id, '/member-001/accept'), { body: {}, cookie: c.cookie })).status).toBe(404);
    expect((await api(h(house.id, '/member-001/cancel'), { body: {}, cookie: c.cookie })).status).toBe(404);
    expect((await json<{ loans: LoanView[] }>(api(h(house.id), { cookie: c.cookie }))).loans).toEqual([]);
    expect((await api(h(house.id, '/bad id/accept'), { body: {}, cookie: b.cookie })).status).toBe(404);

    // B says no; A hears about it
    const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await ca.next('welcome');
    expect(await json(api(h(house.id, '/member-001/cancel'), { body: {}, cookie: b.cookie }))).toMatchObject({
      loan: { state: 'declined' },
    });
    expect(await ca.next('loan')).toMatchObject({ ev: 'decline', uid: b.uid, amount: 100 });
    expect((await api(h(house.id, '/member-001/accept'), { body: {}, cookie: b.cookie })).status).toBe(409);
    expect(await json(api(`/api/houses/${house.id}/bank`, { cookie: b.cookie }))).toMatchObject({ balance: 1000 });
  });

  it('will not move chips for an offer from someone who has left the house, but lets a borrower pay back after the lender left', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const c = await signup('บอย');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    await api(h(house.id), { body: { to: c.uid, amount: 100, days: 1, key: 'left-0001' }, cookie: b.cookie });
    await api(h(house.id), { body: { to: a.uid, amount: 200, days: 1, key: 'left-0002' }, cookie: b.cookie });
    expect((await api(h(house.id, '/left-0002/accept'), { body: {}, cookie: a.cookie })).status).toBe(200);
    expect((await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: b.cookie })).status).toBe(200);

    const gone = await api(h(house.id, '/left-0001/accept'), { body: {}, cookie: c.cookie });
    expect(gone.status).toBe(409);
    expect(await gone.json()).toEqual({ error: 'lender_left' });
    expect(await json(api(`/api/houses/${house.id}/bank`, { cookie: c.cookie }))).toMatchObject({ balance: 1000 });
    // the debt to someone who left can still be paid back (or the lender could forgive it, if they come back)
    expect(
      await json(api(h(house.id, '/left-0002/repay'), { body: { amount: 200, key: 'left-pay1' }, cookie: a.cookie })),
    ).toMatchObject({ balance: 1000, loan: { state: 'paid' } });
  });

  it('lets the lender forgive what is left, and tells the borrower', async () => {
    const a = await signup('ต้น');
    const b = await signup('แพรว');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    await api(h(house.id), { body: { to: b.uid, amount: 250, days: 7, key: 'forgive-01' }, cookie: a.cookie });
    await api(h(house.id, '/forgive-01/accept'), { body: {}, cookie: b.cookie });
    const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await cb.next('welcome');
    expect((await api(h(house.id, '/forgive-01/forgive'), { body: {}, cookie: b.cookie })).status).toBe(403);
    expect(await json(api(h(house.id, '/forgive-01/forgive'), { body: {}, cookie: a.cookie }))).toMatchObject({
      loan: { state: 'forgiven' },
    });
    expect(await cb.next('loan')).toMatchObject({ ev: 'forgive', amount: 250, left: 250 });
    expect(await json(api(`/api/houses/${house.id}/bank`, { cookie: b.cookie }))).toMatchObject({ balance: 1250 });
    // the origin check covers these too
    const res = await api(h(house.id, '/forgive-01/forgive'), {
      body: {},
      cookie: a.cookie,
      origin: 'https://evil.test',
    });
    expect(res.status).toBe(403);
  });
});
