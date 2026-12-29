import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { describe, expect, it, vi } from 'vitest';
import { type BankDO, DAILY_SALARY, kindOf, START_GRANT } from '../src/bank-do';
import { api, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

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

  it('opens once under concurrent polls and bounds full wallet history', async () => {
    const b = bank('wallet-poll');
    const polls = await Promise.all(Array.from({ length: 24 }, () => b.balance('u-a')));
    expect(polls).toEqual(Array(24).fill(START_GRANT));
    const day = '2026-12-12';
    expect(await b.history('u-a')).toHaveLength(1);
    for (let i = 0; i < 35; i++) {
      const result = await b.transfer({ from: 'u-a', to: 'u-b', amount: 1, key: `pay-${i}` });
      expect(result.ok).toBe(true);
    }
    await b.salary({ account: 'u-a', day });
    const full = await b.wallet('u-a', day);
    expect(full.balance).toBe(START_GRANT - 35 + DAILY_SALARY);
    expect(full.salaryToday).toBe(true);
    expect(full.history).toHaveLength(30);
    expect(full.history).toEqual(await b.history('u-a', 30));
    expect(await b.audit()).toMatchObject({ sum: 0, negatives: 0 });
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

  it('tells the open pages of the people whose chips moved, and nobody else', async () => {
    const people = await Promise.all([signup('ต้น'), signup('แพรว'), signup('เจ')]);
    const [a, b, c] = people;
    const { id } = await newHouse(a.cookie);
    for (const guest of [b, c]) await inviteAndJoin(a.cookie, guest.cookie, id);
    const pages = await Promise.all(people.map((p) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, p.cookie)));
    for (const page of pages) expect(await page.next('welcome')).toMatchObject({ chips: true });
    const told = () => pages.map((page) => page.msgs.filter((m) => m.t === 'chips').length).join();
    const reach = (wanted: string) => waitFor(() => (told() === wanted ? true : undefined));

    const pay = () =>
      api(`/api/houses/${id}/bank/transfer`, { body: { to: b.uid, amount: 5, key: 'told-once' }, cookie: a.cookie });
    expect((await pay()).status).toBe(200);
    await reach('1,1,0');
    // the same payment again, and a look at the wallet, move nothing
    expect((await pay()).status).toBe(200);
    expect((await api(`/api/houses/${id}/bank?view=balance`, { cookie: c.cookie })).status).toBe(200);
    // chips that go to a table and come back
    await bank(id).buyIn({ table: 't1', account: c.uid, amount: 100, key: 'told-in' });
    await reach('1,1,1');
    await bank(id).cashOut({ table: 't1', account: c.uid, amount: 40, key: 'told-out' });
    await reach('1,1,2');
  });

  it('is idempotent: the same key never posts twice', async () => {
    const b = bank('bank-idem');
    const first = await b.transfer({ from: 'u-a', to: 'u-b', amount: 100, key: 'once' });
    const again = await b.transfer({ from: 'u-a', to: 'u-b', amount: 100, key: 'once' });
    expect(again).toEqual(first);
    expect(await b.balance('u-a')).toBe(START_GRANT - 100);
    expect(await b.balance('u-b')).toBe(START_GRANT + 100);
  });

  it('counts a round once, and forgets its key after a month without reading the newer ones', async () => {
    const b = bank('bank-rounds');
    const day = 86_400_000;
    const now = Date.UTC(2026, 11, 30);
    const round = (key: string, at: number) =>
      b.recordRound({ key, results: [{ id: 'u-a', name: 'เอ', delta: 10, label: '8 แต้ม' }], now: at });
    expect(await round('old', now - 31 * day)).toBe(true);
    expect(await round('kept', now - 30 * day)).toBe(true);
    expect(await round('kept', now - 30 * day)).toBe(false);
    await runInDurableObject(b, async (o: BankDO, state) => {
      const { sql } = state.storage;
      sql.exec(
        `INSERT INTO recorded WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
         SELECT 'x' || i, ? + i FROM n`,
        now - day,
      );
      const exec = vi.spyOn(sql, 'exec');
      try {
        expect(await o.recordRound({ key: 'new', results: [], now })).toBe(true);
        const read = exec.mock.results.reduce((n, r) => n + (r.value as { rowsRead: number }).rowsRead, 0);
        expect(read).toBeLessThan(20);
      } finally {
        exec.mockRestore();
      }
      const keys = sql.exec<{ key: string }>("SELECT key FROM recorded WHERE key NOT GLOB 'x*'").toArray();
      expect(keys.map((r) => r.key).sort()).toEqual(['kept', 'new']);
      expect(sql.exec('SELECT COUNT(*) AS n FROM recorded').one().n).toBe(502);
    });
    expect(await round('kept', now + 1)).toBe(false);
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

  it('pays a daily salary once per day', async () => {
    const b = bank('bank-salary');
    expect((await b.salary({ account: 'u-s', day: '2026-11-21' })).ok).toBe(true);
    await b.salary({ account: 'u-s', day: '2026-11-21' });
    expect(await b.balance('u-s')).toBe(START_GRANT + DAILY_SALARY);
    expect((await b.salary({ account: 'u-s', day: 'today' })).ok).toBe(false);
    expect((await b.history('u-s')).length).toBeGreaterThan(0);
    expect(await b.audit()).toMatchObject({ sum: 0, negatives: 0 });
  });
});
