import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { DAILY_SALARY, kindOf, START_GRANT } from '../src/bank-do';

const bank = (name: string) => env.BANK.get(env.BANK.idFromName(name));

describe('BankDO ledger', () => {
  it('opens accounts once with the starting grant and classifies kinds', async () => {
    const b = bank('bank-open');
    expect(await b.open('u-1')).toBe(START_GRANT);
    expect(await b.open('u-1')).toBe(START_GRANT);
    expect(kindOf('sys:mint')).toBe('system');
    expect(kindOf('bot:hard-2')).toBe('system');
    expect(kindOf('escrow:t1')).toBe('escrow');
    expect(await b.audit()).toEqual({ sum: 0, negatives: 0, accounts: 2 });
  });

  it('buy-in is capped at the balance and cash-out returns chips', async () => {
    const b = bank('bank-buyin');
    const r = await b.buyIn({ table: 't1', account: 'u-a', amount: 5000, key: 'k1' });
    expect(r).toEqual({ ok: true, chips: START_GRANT });
    expect(await b.balance('u-a')).toBe(0);
    expect((await b.buyIn({ table: 't1', account: 'u-a', amount: 10, key: 'k2' })).ok).toBe(false);
    expect((await b.cashOut({ table: 't1', account: 'u-a', amount: 400, key: 'k3' })).ok).toBe(true);
    expect(await b.balance('u-a')).toBe(400);
    expect(await b.balance('escrow:t1')).toBe(600);
    expect((await b.cashOut({ table: 't1', account: 'u-a', amount: 601, key: 'k4' })).ok).toBe(false);
    expect((await b.buyIn({ table: 't1', account: 'bot:hard-1', amount: 1000, key: 'k5' })).chips).toBe(1000);
    expect(await b.audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  it('is idempotent: the same key never posts twice', async () => {
    const b = bank('bank-idem');
    const first = await b.transfer({ from: 'u-a', to: 'u-b', amount: 100, key: 'once' });
    const again = await b.transfer({ from: 'u-a', to: 'u-b', amount: 100, key: 'once' });
    expect(again).toEqual(first);
    expect(await b.balance('u-a')).toBe(START_GRANT - 100);
    expect(await b.balance('u-b')).toBe(START_GRANT + 100);
  });

  it('rejects overdrafts, bad amounts and self transfers without changing balances', async () => {
    const b = bank('bank-reject');
    expect(await b.transfer({ from: 'u-a', to: 'u-b', amount: START_GRANT + 1, key: 'x1' })).toEqual({
      ok: false,
      code: 'insufficient',
    });
    expect((await b.transfer({ from: 'u-a', to: 'u-b', amount: -5, key: 'x2' })).ok).toBe(false);
    expect((await b.transfer({ from: 'u-a', to: 'u-a', amount: 5, key: 'x3' })).ok).toBe(false);
    expect((await b.transfer({ from: 'u-a', to: 'u-b', amount: 5, key: 'bad key!' })).ok).toBe(false);
    expect(await b.balance('u-a')).toBe(START_GRANT);
  });

  it('keeps invariants under many concurrent transfers', async () => {
    const b = bank('bank-concurrent');
    const users = ['u-1', 'u-2', 'u-3', 'u-4'];
    await Promise.all(users.map((u) => b.open(u)));
    const ops = Array.from({ length: 80 }, (_, i) =>
      b.transfer({ from: users[i % 4]!, to: users[(i * 3 + 1) % 4]!, amount: 1 + ((i * 37) % 300), key: `c${i}` }),
    );
    await Promise.all(ops);
    const total = (await Promise.all(users.map((u) => b.balance(u)))).reduce((a, x) => a + x, 0);
    expect(total).toBe(START_GRANT * users.length);
    expect(await b.audit()).toMatchObject({ sum: 0, negatives: 0 });
  });

  it('pays a daily salary once per day and tracks loans', async () => {
    const b = bank('bank-salary');
    expect((await b.salary({ account: 'u-s', day: '2026-11-21' })).ok).toBe(true);
    await b.salary({ account: 'u-s', day: '2026-11-21' });
    expect(await b.balance('u-s')).toBe(START_GRANT + DAILY_SALARY);
    expect((await b.salary({ account: 'u-s', day: 'today' })).ok).toBe(false);
    const loan = await b.lend({
      lender: 'u-s',
      borrower: 'u-t',
      amount: 300,
      due: Date.now() + 86_400_000,
      key: 'loan1',
    });
    expect(loan.ok && loan.loan).toBe('loan1');
    expect((await b.repay({ loan: 'loan1', amount: 400, key: 'r0' })).ok).toBe(false);
    expect((await b.repay({ loan: 'loan1', amount: 100, key: 'r1' })).ok).toBe(true);
    await b.repay({ loan: 'loan1', amount: 100, key: 'r1' });
    expect((await b.loans('u-t'))[0]).toMatchObject({ amount: 300, repaid: 100 });
    expect((await b.repay({ loan: 'nope', amount: 1, key: 'r2' })).ok).toBe(false);
    expect((await b.history('u-t')).length).toBeGreaterThan(0);
    expect(await b.audit()).toMatchObject({ sum: 0, negatives: 0 });
  });
});
