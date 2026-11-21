import { DurableObject } from 'cloudflare:workers';
import { DAILY_CHIPS, START_CHIPS } from '@tangwong/protocol';
import { wipeStorage } from './wipe';

/** Chips given to a member the first time their account opens. Chips have no cash value. */
export const START_GRANT = START_CHIPS;
export const DAILY_SALARY = DAILY_CHIPS;

export type AccountKind = 'user' | 'system' | 'escrow';
export interface Leg {
  account: string;
  amount: number;
}
export type PostResult = { ok: true; key: string; balances: Record<string, number> } | { ok: false; code: string };

const ACCOUNT_RE = /^(sys:|bot:|escrow:)?[A-Za-z0-9_.:@-]{1,80}$/;
const KEY_RE = /^[A-Za-z0-9_.:@-]{1,120}$/;

export function kindOf(id: string): AccountKind {
  if (id.startsWith('sys:') || id.startsWith('bot:')) return 'system';
  if (id.startsWith('escrow:')) return 'escrow';
  return 'user';
}

const isAmount = (n: number) => Number.isSafeInteger(n) && n > 0;

const SCHEMA = `CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, kind TEXT NOT NULL, balance INTEGER NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY AUTOINCREMENT, tx TEXT NOT NULL, account TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS entries_account ON entries(account, id);
      CREATE TABLE IF NOT EXISTS txs(key TEXT PRIMARY KEY, kind TEXT NOT NULL, memo TEXT, at INTEGER NOT NULL, result TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS stats(uid TEXT PRIMARY KEY, name TEXT NOT NULL, rounds INTEGER NOT NULL, wins INTEGER NOT NULL, net INTEGER NOT NULL, best INTEGER NOT NULL, best_label TEXT);
      CREATE TABLE IF NOT EXISTS daily(day TEXT NOT NULL, uid TEXT NOT NULL, rounds INTEGER NOT NULL, wins INTEGER NOT NULL, net INTEGER NOT NULL, PRIMARY KEY(day, uid));
      CREATE TABLE IF NOT EXISTS recorded(key TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS loans(id TEXT PRIMARY KEY, lender TEXT NOT NULL, borrower TEXT NOT NULL, amount INTEGER NOT NULL, repaid INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, at INTEGER NOT NULL);`;

/**
 * One bank per house (ก๊วน): an append-only, double-entry chip ledger.
 * Every transaction's legs sum to zero; user and escrow balances never go negative;
 * a repeated idempotency key returns the first result without posting again.
 */
export class BankDO extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
  }
  /** The house was deleted: remove every account, entry and statistic. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => this.sql.exec(SCHEMA));
  }

  private bal(id: string): number | null {
    const row = this.sql.exec<{ balance: number }>('SELECT balance FROM accounts WHERE id = ?', id).toArray()[0];
    return row ? row.balance : null;
  }

  /** Create the account if missing; new user accounts receive the starting grant. Call inside a transaction. */
  private ensure(id: string, now: number) {
    if (this.bal(id) !== null) return;
    const kind = kindOf(id);
    this.sql.exec('INSERT INTO accounts(id, kind, balance, created) VALUES (?, ?, 0, ?)', id, kind, now);
    if (kind === 'user') {
      this.ensure('sys:mint', now);
      this.apply(`open:${id}`, 'open', null, [
        { account: 'sys:mint', amount: -START_GRANT },
        { account: id, amount: START_GRANT },
      ]);
    }
  }

  private apply(key: string, kind: string, memo: string | null, legs: Leg[]): PostResult {
    const now = Date.now();
    const balances: Record<string, number> = {};
    for (const leg of legs) {
      const next = (balances[leg.account] ?? this.bal(leg.account) ?? 0) + leg.amount;
      balances[leg.account] = next;
    }
    for (const [account, b] of Object.entries(balances))
      if (kindOf(account) !== 'system' && b < 0) return { ok: false, code: 'insufficient' };
    for (const leg of legs) {
      this.sql.exec('UPDATE accounts SET balance = balance + ? WHERE id = ?', leg.amount, leg.account);
      this.sql.exec(
        'INSERT INTO entries(tx, account, amount, at) VALUES (?, ?, ?, ?)',
        key,
        leg.account,
        leg.amount,
        now,
      );
    }
    const result: PostResult = { ok: true, key, balances };
    this.sql.exec(
      'INSERT INTO txs(key, kind, memo, at, result) VALUES (?, ?, ?, ?, ?)',
      key,
      kind,
      memo,
      now,
      JSON.stringify(result),
    );
    return result;
  }

  /** Validate and post a balanced transaction atomically and idempotently. */
  private post(key: string, kind: string, legs: Leg[], memo: string | null = null): PostResult {
    if (!KEY_RE.test(key)) return { ok: false, code: 'bad_key' };
    if (
      !legs.length ||
      legs.some((l) => !ACCOUNT_RE.test(l.account) || !Number.isSafeInteger(l.amount) || l.amount === 0)
    )
      return { ok: false, code: 'bad_legs' };
    if (legs.reduce((a, l) => a + l.amount, 0) !== 0) return { ok: false, code: 'unbalanced' };
    return this.ctx.storage.transactionSync(() => {
      const seen = this.sql.exec<{ result: string }>('SELECT result FROM txs WHERE key = ?', key).toArray()[0];
      if (seen) return JSON.parse(seen.result) as PostResult;
      const now = Date.now();
      for (const l of legs) this.ensure(l.account, now);
      return this.apply(key, kind, memo, legs);
    });
  }

  async open(account: string): Promise<number> {
    if (!ACCOUNT_RE.test(account)) throw new Error('bad account');
    this.ctx.storage.transactionSync(() => this.ensure(account, Date.now()));
    return this.bal(account) ?? 0;
  }

  async balance(account: string): Promise<number> {
    return this.open(account);
  }

  /** Move up to `amount` chips from an account into a table's escrow. Returns the chips actually seated. */
  async buyIn(p: {
    table: string;
    account: string;
    amount: number;
    key: string;
  }): Promise<{ ok: boolean; chips: number; code?: string }> {
    if (!isAmount(p.amount)) return { ok: false, chips: 0, code: 'bad_amount' };
    const have = kindOf(p.account) === 'system' ? p.amount : await this.open(p.account);
    const chips = Math.min(have, p.amount);
    if (chips <= 0) return { ok: false, chips: 0, code: 'insufficient' };
    const r = this.post(p.key, 'buyin', [
      { account: p.account, amount: -chips },
      { account: `escrow:${p.table}`, amount: chips },
    ]);
    return r.ok ? { ok: true, chips } : { ok: false, chips: 0, code: r.code };
  }

  async cashOut(p: { table: string; account: string; amount: number; key: string }): Promise<PostResult> {
    if (p.amount === 0) return { ok: true, key: p.key, balances: {} };
    if (!isAmount(p.amount)) return { ok: false, code: 'bad_amount' };
    return this.post(p.key, 'cashout', [
      { account: `escrow:${p.table}`, amount: -p.amount },
      { account: p.account, amount: p.amount },
    ]);
  }

  async transfer(p: { from: string; to: string; amount: number; key: string; memo?: string }): Promise<PostResult> {
    if (!isAmount(p.amount)) return { ok: false, code: 'bad_amount' };
    if (p.from === p.to || kindOf(p.from) !== 'user' || kindOf(p.to) !== 'user')
      return { ok: false, code: 'bad_accounts' };
    return this.post(
      p.key,
      'transfer',
      [
        { account: p.from, amount: -p.amount },
        { account: p.to, amount: p.amount },
      ],
      p.memo?.slice(0, 120) ?? null,
    );
  }

  /** Daily salary: at most once per account per day (the day string is the idempotency key). */
  async salary(p: { account: string; day: string }): Promise<PostResult> {
    if (kindOf(p.account) !== 'user' || !/^\d{4}-\d{2}-\d{2}$/.test(p.day)) return { ok: false, code: 'bad_request' };
    return this.post(`salary:${p.account}:${p.day}`, 'salary', [
      { account: 'sys:mint', amount: -DAILY_SALARY },
      { account: p.account, amount: DAILY_SALARY },
    ]);
  }

  async lend(p: {
    lender: string;
    borrower: string;
    amount: number;
    due: number;
    key: string;
  }): Promise<PostResult & { loan?: string }> {
    const r = await this.transfer({ from: p.lender, to: p.borrower, amount: p.amount, key: p.key, memo: 'ยืมชิป' });
    if (r.ok)
      this.sql.exec(
        'INSERT OR IGNORE INTO loans(id, lender, borrower, amount, due, at) VALUES (?, ?, ?, ?, ?, ?)',
        p.key,
        p.lender,
        p.borrower,
        p.amount,
        p.due,
        Date.now(),
      );
    return r.ok ? { ...r, loan: p.key } : r;
  }

  async repay(p: { loan: string; amount: number; key: string }): Promise<PostResult> {
    const loan = this.sql
      .exec<{ lender: string; borrower: string; amount: number; repaid: number }>(
        'SELECT lender, borrower, amount, repaid FROM loans WHERE id = ?',
        p.loan,
      )
      .toArray()[0];
    if (!loan) return { ok: false, code: 'no_loan' };
    if (!isAmount(p.amount) || p.amount > loan.amount - loan.repaid) return { ok: false, code: 'bad_amount' };
    const r = await this.transfer({ from: loan.borrower, to: loan.lender, amount: p.amount, key: p.key, memo: 'คืนชิป' });
    if (
      r.ok &&
      !this.sql.exec('SELECT 1 FROM txs WHERE key = ? AND kind = ?', `${p.key}:loan`, 'loan').toArray().length
    ) {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('UPDATE loans SET repaid = repaid + ? WHERE id = ?', p.amount, p.loan);
        this.sql.exec(
          'INSERT INTO txs(key, kind, memo, at, result) VALUES (?, ?, NULL, ?, ?)',
          `${p.key}:loan`,
          'loan',
          Date.now(),
          '{}',
        );
      });
    }
    return r;
  }

  async loans(account: string) {
    return this.sql
      .exec<{ id: string; lender: string; borrower: string; amount: number; repaid: number; due: number }>(
        'SELECT id, lender, borrower, amount, repaid, due FROM loans WHERE lender = ? OR borrower = ? ORDER BY at DESC LIMIT 50',
        account,
        account,
      )
      .toArray();
  }

  async history(account: string, limit = 50) {
    return this.sql
      .exec<{ tx: string; amount: number; at: number }>(
        'SELECT tx, amount, at FROM entries WHERE account = ? ORDER BY id DESC LIMIT ?',
        account,
        Math.min(200, limit),
      )
      .toArray();
  }

  async hasSalary(account: string, day: string): Promise<boolean> {
    return this.sql.exec('SELECT 1 FROM txs WHERE key = ?', `salary:${account}:${day}`).toArray().length > 0;
  }

  /**
   * League statistics for one finished round. Idempotent by round key. Chips themselves stay in table escrow;
   * this only counts rounds, wins and net results per member (all-time and per Thai calendar day).
   */
  async recordRound(p: {
    key: string;
    results: { id: string; name: string; delta: number; label: string }[];
    now?: number;
  }): Promise<boolean> {
    const now = p.now ?? Date.now();
    const day = new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
    return this.ctx.storage.transactionSync(() => {
      if (this.sql.exec('SELECT 1 FROM recorded WHERE key = ?', p.key).toArray().length) return false;
      this.sql.exec('INSERT INTO recorded(key, at) VALUES (?, ?)', p.key, now);
      for (const r of p.results) {
        if (kindOf(r.id) !== 'user' || !Number.isSafeInteger(r.delta)) continue;
        const win = r.delta > 0 ? 1 : 0;
        this.sql.exec(
          `INSERT INTO stats(uid, name, rounds, wins, net, best, best_label) VALUES (?, ?, 1, ?, ?, ?, ?)
           ON CONFLICT(uid) DO UPDATE SET name = excluded.name, rounds = rounds + 1, wins = wins + excluded.wins,
             net = net + excluded.net,
             best_label = CASE WHEN excluded.best > best THEN excluded.best_label ELSE best_label END,
             best = MAX(best, excluded.best)`,
          r.id,
          r.name.slice(0, 24),
          win,
          r.delta,
          Math.max(0, r.delta),
          r.delta > 0 ? r.label.slice(0, 40) : null,
        );
        this.sql.exec(
          `INSERT INTO daily(day, uid, rounds, wins, net) VALUES (?, ?, 1, ?, ?)
           ON CONFLICT(day, uid) DO UPDATE SET rounds = rounds + 1, wins = wins + excluded.wins, net = net + excluded.net`,
          day,
          r.id,
          win,
          r.delta,
        );
      }
      this.sql.exec('DELETE FROM recorded WHERE at < ?', now - 30 * 86_400_000);
      this.sql.exec('DELETE FROM daily WHERE day < ?', new Date(now - 60 * 86_400_000).toISOString().slice(0, 10));
      return true;
    });
  }

  /** Balances and statistics of every user account, for the league table. */
  async board(day: string) {
    type Row = {
      uid: string;
      balance: number;
      rounds: number | null;
      wins: number | null;
      net: number | null;
      best: number | null;
      best_label: string | null;
      d_rounds: number | null;
      d_wins: number | null;
      d_net: number | null;
    };
    return this.sql
      .exec<Row>(
        `SELECT a.id AS uid, a.balance, s.rounds, s.wins, s.net, s.best, s.best_label,
                d.rounds AS d_rounds, d.wins AS d_wins, d.net AS d_net
         FROM accounts a LEFT JOIN stats s ON s.uid = a.id LEFT JOIN daily d ON d.uid = a.id AND d.day = ?
         WHERE a.kind = 'user'`,
        day,
      )
      .toArray()
      .map((r) => ({
        uid: r.uid,
        balance: r.balance,
        rounds: r.rounds ?? 0,
        wins: r.wins ?? 0,
        net: r.net ?? 0,
        best: r.best ?? 0,
        bestLabel: r.best_label,
        today: { rounds: r.d_rounds ?? 0, wins: r.d_wins ?? 0, net: r.d_net ?? 0 },
      }));
  }

  /**
   * A member erased their data: drop the league rows that carry their name. The ledger keeps only the
   * random uid, so other members' balances still add up.
   */
  async forget(uid: string): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM stats WHERE uid = ?', uid);
      this.sql.exec('DELETE FROM daily WHERE uid = ?', uid);
    });
  }

  /** Invariants: all balances sum to zero; no user or escrow account is negative. */
  async audit(): Promise<{ sum: number; negatives: number; accounts: number }> {
    const r = this.sql
      .exec<{ sum: number; neg: number; n: number }>(
        "SELECT COALESCE(SUM(balance),0) AS sum, COALESCE(SUM(CASE WHEN kind != 'system' AND balance < 0 THEN 1 ELSE 0 END),0) AS neg, COUNT(*) AS n FROM accounts",
      )
      .one();
    return { sum: r.sum, negatives: r.neg, accounts: r.n };
  }
}
