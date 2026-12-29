import { DurableObject } from 'cloudflare:workers';
import {
  type BankView,
  DAILY_CHIPS,
  LOAN_KEEP_MS,
  LOAN_KEY,
  LOAN_MAX,
  LOAN_MAX_DAYS,
  LOAN_MAX_OPEN,
  LOAN_MAX_PAIR,
  LOAN_NUDGE_MS,
  LOAN_OFFER_MS,
  type LoanState,
  type LoanView,
  START_CHIPS,
} from '@tangwong/protocol';
import { ACCOUNT_RE, type Leg, ledgerStatus } from './ledger-rust';
import { wasm } from './wasm';
import { wipeStorage } from './wipe';

/** Chips given to a member the first time their account opens. Chips have no cash value. */
export const START_GRANT = START_CHIPS;
export const DAILY_SALARY = DAILY_CHIPS;

export type AccountKind = 'user' | 'system' | 'escrow';
export type { Leg } from './ledger-rust';
export type PostResult = { ok: true; key: string; balances: Record<string, number> } | { ok: false; code: string };
/**
 * A loan step: the loan as it is now, whether this call changed it (false for a repeat of a step already done), and
 * the balances that moved (accept and repay).
 */
export type LoanResult =
  | { ok: true; loan: LoanView; changed: boolean; balances?: Record<string, number> }
  | { ok: false; code: string; wait?: number };

type LoanRow = {
  id: string;
  lender: string;
  borrower: string;
  amount: number;
  repaid: number;
  due: number;
  at: number;
  state: LoanState;
  days: number;
  nudged: number;
  done: number;
};
const DAY_MS = 86_400_000;
/** How long the key of a round (or of a purchase in the fight shop) is known, so that a repeat is not counted twice. */
const RECORDED_KEEP_MS = 30 * DAY_MS;
const OPEN = "state IN ('offer', 'active')";
const no = (code: string): LoanResult => ({ ok: false, code });

const KEY_RE = /^[A-Za-z0-9_.:@-]{1,120}$/;

export function kindOf(id: string): AccountKind {
  if (id.startsWith('sys:') || id.startsWith('bot:')) return 'system';
  if (id.startsWith('escrow:')) return 'escrow';
  return 'user';
}

const isAmount = (n: number, max = Number.MAX_SAFE_INTEGER) => typeof n === 'number' && !!wasm.amount_ok(n, max);

const SCHEMA = `CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, kind TEXT NOT NULL, balance INTEGER NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY AUTOINCREMENT, tx TEXT NOT NULL, account TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS entries_account ON entries(account, id);
      CREATE TABLE IF NOT EXISTS txs(key TEXT PRIMARY KEY, kind TEXT NOT NULL, memo TEXT, at INTEGER NOT NULL, result TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS stats(uid TEXT PRIMARY KEY, name TEXT NOT NULL, rounds INTEGER NOT NULL, wins INTEGER NOT NULL, net INTEGER NOT NULL, best INTEGER NOT NULL, best_label TEXT);
      CREATE TABLE IF NOT EXISTS daily(day TEXT NOT NULL, uid TEXT NOT NULL, rounds INTEGER NOT NULL, wins INTEGER NOT NULL, net INTEGER NOT NULL, PRIMARY KEY(day, uid));
      CREATE TABLE IF NOT EXISTS recorded(key TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS loans(id TEXT PRIMARY KEY, lender TEXT NOT NULL, borrower TEXT NOT NULL, amount INTEGER NOT NULL, repaid INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL, at INTEGER NOT NULL);`;

/**
 * Loans gained an offer step, a reminder time and a close time (ADR 0020). Rows from before were made by the old
 * `lend`, which moved chips at once, so they count as active.
 */
const LOAN_COLUMNS: [string, string][] = [
  ['state', "TEXT NOT NULL DEFAULT 'active'"],
  ['days', 'INTEGER NOT NULL DEFAULT 0'],
  ['nudged', 'INTEGER NOT NULL DEFAULT 0'],
  ['done', 'INTEGER NOT NULL DEFAULT 0'],
];

/**
 * One bank per house (ก๊วน): an append-only, double-entry chip ledger.
 * Every transaction's legs sum to zero; user and escrow balances never go negative;
 * a repeated idempotency key returns the first result without posting again.
 */
export class BankDO extends DurableObject<Env> {
  private sql: SqlStorage;
  /** Whose balance changed since the house was last told. */
  private moved = new Set<string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.migrate();
  }

  private migrate() {
    this.sql.exec(SCHEMA);
    const cols = this.sql.exec<{ name: string }>('PRAGMA table_info(loans)').toArray();
    for (const [name, type] of LOAN_COLUMNS)
      if (!cols.some((c) => c.name === name)) this.sql.exec(`ALTER TABLE loans ADD COLUMN ${name} ${type}`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS loans_lender ON loans(lender, state);
      CREATE INDEX IF NOT EXISTS loans_borrower ON loans(borrower, state);`);
  }

  /** The house was deleted: remove every account, entry, statistic and loan. */
  async wipe(): Promise<void> {
    await wipeStorage(this.ctx, () => this.migrate());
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
    return this.ctx.storage.transactionSync(() => this.postIn(key, kind, legs, memo));
  }

  /** `post` for a caller that already runs a transaction (a loan step that also updates its loan row). */
  private postIn(key: string, kind: string, legs: Leg[], memo: string | null = null): PostResult {
    if (!KEY_RE.test(key)) return { ok: false, code: 'bad_key' };
    const error = ledgerStatus(legs);
    if (error) return { ok: false, code: error };
    const seen = this.sql.exec<{ result: string }>('SELECT result FROM txs WHERE key = ?', key).toArray()[0];
    if (seen) return JSON.parse(seen.result) as PostResult;
    const now = Date.now();
    for (const l of legs) this.ensure(l.account, now);
    const result = this.apply(key, kind, memo, legs);
    if (result.ok) this.tellHouse(legs);
    return result;
  }

  /**
   * Tell the house whose chips changed, so that their open pages ask for the balance instead of polling it. It leaves
   * after the transaction, and nobody waits for it: a page that missed it still checks every few minutes.
   */
  private tellHouse(legs: Leg[]) {
    const house = this.ctx.id.name;
    if (!house) return;
    const waiting = this.moved.size > 0;
    for (const { account } of legs) if (kindOf(account) === 'user') this.moved.add(account);
    if (waiting || !this.moved.size) return;
    this.ctx.waitUntil(
      Promise.resolve()
        .then(() => {
          const uids = [...this.moved];
          this.moved.clear();
          return this.env.SPACE.get(this.env.SPACE.idFromName(house)).chipsChanged(uids);
        })
        .catch(() => undefined),
    );
  }

  async open(account: string): Promise<number> {
    if (!ACCOUNT_RE.test(account)) throw new Error('bad account');
    // Regular balance polls need a single indexed read. Open and grant atomically only on the first visit.
    const current = this.bal(account);
    if (current !== null) return current;
    this.ctx.storage.transactionSync(() => this.ensure(account, Date.now()));
    return this.bal(account) ?? 0;
  }

  async balance(account: string): Promise<number> {
    return this.open(account);
  }

  /** Return the full wallet in one RPC. All three local reads run before yielding to other transactions. */
  async wallet(account: string, day: string): Promise<BankView> {
    const [balance, salaryToday, history] = await Promise.all([
      this.balance(account),
      this.hasSalary(account, day),
      this.history(account, 30),
    ]);
    return { balance, salaryToday, history };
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

  /**
   * The request key deduplicates the debit. The receipt belongs to one durable attempt in SpaceDO. Only
   * that attempt can grant the item, including when the first RPC reply was lost after the ledger committed.
   */
  async spend(p: {
    account: string;
    amount: number;
    key: string;
    receipt: string;
  }): Promise<PostResult & { grant: boolean }> {
    if (!isAmount(p.amount) || kindOf(p.account) !== 'user') return { ok: false, code: 'bad_request', grant: false };
    return this.ctx.storage.transactionSync(() => {
      if (this.sql.exec('SELECT 1 FROM recorded WHERE key = ?', `fc:${p.receipt}`).toArray().length)
        return { ok: false, code: 'cancelled', grant: false };
      const r = this.postIn(
        p.key,
        'spend',
        [
          { account: p.account, amount: -p.amount },
          { account: 'sys:shop', amount: p.amount },
        ],
        p.receipt,
      );
      if (!r.ok) return { ...r, grant: false };
      const grant =
        this.sql.exec<{ memo: string }>('SELECT memo FROM txs WHERE key = ?', p.key).one().memo === p.receipt;
      return { ...r, grant };
    });
  }

  /** A member left before receiving an item. Block a late debit or reverse the exact posted legs, once. */
  async cancelSpend(receipt: string): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      const key = `fc:${receipt}`;
      if (this.sql.exec('SELECT 1 FROM recorded WHERE key = ?', key).toArray().length) return;
      this.sql.exec('INSERT INTO recorded(key, at) VALUES (?, ?)', key, Date.now());
      const debit = this.sql
        .exec<{ account: string; amount: number }>(
          "SELECT e.account, e.amount FROM entries e JOIN txs t ON e.tx = t.key WHERE t.kind = 'spend' AND t.memo = ? AND e.amount < 0 LIMIT 1",
          receipt,
        )
        .toArray()[0];
      if (!debit) return;
      const refund = this.postIn(key, 'refund', [
        { account: 'sys:shop', amount: debit.amount },
        { account: debit.account, amount: -debit.amount },
      ]);
      if (!refund.ok) throw new Error('Could not reverse a cancelled purchase');
    });
  }

  /** Daily salary: at most once per account per day (the day string is the idempotency key). */
  async salary(p: { account: string; day: string }): Promise<PostResult> {
    if (kindOf(p.account) !== 'user' || !/^\d{4}-\d{2}-\d{2}$/.test(p.day)) return { ok: false, code: 'bad_request' };
    return this.post(`salary:${p.account}:${p.day}`, 'salary', [
      { account: 'sys:mint', amount: -DAILY_SALARY },
      { account: p.account, amount: DAILY_SALARY },
    ]);
  }

  // ---------- chip loans (ADR 0020) ----------
  // A loan is an offer until the borrower accepts it, so nobody can be put in debt without saying yes. Chips move only
  // on accept and on each repayment, as ordinary ledger transactions with their own keys (`loan:<id>`,
  // `rp:<id>:<key>`), in the same SQLite transaction as the change to the loan row. Membership of the house is the
  // Worker's check; amounts, limits, who may do what and every state change are checked here.

  private loanRow(id: string): LoanRow | undefined {
    return this.sql.exec<LoanRow>('SELECT * FROM loans WHERE id = ?', id).toArray()[0];
  }

  private loanView(r: LoanRow, now: number): LoanView {
    return {
      id: r.id,
      lender: r.lender,
      borrower: r.borrower,
      amount: r.amount,
      repaid: r.repaid,
      state: r.state,
      days: r.days,
      at: r.at,
      due: r.due,
      expires: r.state === 'offer' ? r.at + LOAN_OFFER_MS : 0,
      nudged: r.nudged,
      done: r.done,
      overdue: r.state === 'active' && r.due > 0 && r.due <= now,
    };
  }

  private loanOk(id: string, now: number, changed: boolean, balances?: Record<string, number>): LoanResult {
    const r = this.loanRow(id);
    if (!r) return no('no_loan');
    const loan = this.loanView(r, now);
    return balances ? { ok: true, loan, changed, balances } : { ok: true, loan, changed };
  }

  /** Offers nobody answered in time lapse (when anyone next looks: no alarm needed, no chips are held). */
  private lapseOffers(now: number) {
    this.sql.exec(
      "UPDATE loans SET state = 'expired', done = at + ? WHERE state = 'offer' AND at <= ?",
      LOAN_OFFER_MS,
      now - LOAN_OFFER_MS,
    );
  }

  private openLoans(uid: string): number {
    return this.sql
      .exec<{ n: number }>(`SELECT COUNT(*) AS n FROM loans WHERE ${OPEN} AND (lender = ? OR borrower = ?)`, uid, uid)
      .one().n;
  }

  /** The lender offers chips. Nothing moves yet; the lender must hold the chips now and again when it is accepted. */
  async offerLoan(p: {
    lender: string;
    borrower: string;
    amount: number;
    days: number;
    key: string;
    now?: number;
  }): Promise<LoanResult> {
    const now = p.now ?? Date.now();
    if (!LOAN_KEY.test(p.key)) return no('bad_key');
    if (
      p.lender === p.borrower ||
      !ACCOUNT_RE.test(p.lender) ||
      !ACCOUNT_RE.test(p.borrower) ||
      kindOf(p.lender) !== 'user' ||
      kindOf(p.borrower) !== 'user'
    )
      return no('bad_accounts');
    if (!isAmount(p.amount, LOAN_MAX)) return no('bad_amount');
    if (!isAmount(p.days, LOAN_MAX_DAYS)) return no('bad_days');
    return this.ctx.storage.transactionSync(() => {
      const old = this.loanRow(p.key);
      // the same offer sent again (a retry) is answered with the loan it made; another one with this id is refused
      if (old)
        return old.lender === p.lender && old.borrower === p.borrower && old.amount === p.amount
          ? this.loanOk(old.id, now, false)
          : no('bad_key');
      this.lapseOffers(now);
      this.ensure(p.lender, now);
      if ((this.bal(p.lender) ?? 0) < p.amount) return no('insufficient');
      const pair = this.sql
        .exec<{ open: number; offers: number }>(
          `SELECT COUNT(*) AS open, COALESCE(SUM(state = 'offer'), 0) AS offers FROM loans
           WHERE lender = ? AND borrower = ? AND ${OPEN}`,
          p.lender,
          p.borrower,
        )
        .one();
      if (pair.offers > 0) return no('loan_waiting');
      if (pair.open >= LOAN_MAX_PAIR) return no('loan_pair_limit');
      if (this.openLoans(p.lender) >= LOAN_MAX_OPEN) return no('loan_limit');
      if (this.openLoans(p.borrower) >= LOAN_MAX_OPEN) return no('loan_limit_them');
      this.sql.exec(
        `INSERT INTO loans(id, lender, borrower, amount, repaid, due, at, state, days, nudged, done)
         VALUES (?, ?, ?, ?, 0, 0, ?, 'offer', ?, 0, 0)`,
        p.key,
        p.lender,
        p.borrower,
        p.amount,
        now,
        p.days,
      );
      return this.loanOk(p.key, now, true);
    });
  }

  /** The borrower says yes: the chips move now and the due time starts. Accepting twice moves them once. */
  async acceptLoan(p: { id: string; by: string; now?: number }): Promise<LoanResult> {
    const now = p.now ?? Date.now();
    return this.ctx.storage.transactionSync(() => {
      this.lapseOffers(now);
      const r = this.loanRow(p.id);
      if (!r) return no('no_loan');
      if (r.borrower !== p.by) return no('not_allowed');
      if (r.state === 'active' || r.state === 'paid' || r.state === 'forgiven') return this.loanOk(r.id, now, false);
      if (r.state === 'expired') return no('loan_expired');
      if (r.state !== 'offer') return no('loan_closed');
      const moved = this.postIn(
        `loan:${r.id}`,
        'loan',
        [
          { account: r.lender, amount: -r.amount },
          { account: r.borrower, amount: r.amount },
        ],
        'ยืมชิป',
      );
      if (!moved.ok) return no(moved.code === 'insufficient' ? 'lender_short' : moved.code);
      this.sql.exec("UPDATE loans SET state = 'active', due = ? WHERE id = ?", now + r.days * DAY_MS, r.id);
      return this.loanOk(r.id, now, true, moved.balances);
    });
  }

  /** An offer goes away: the lender takes it back (cancelled) or the borrower says no (declined). */
  async closeOffer(p: { id: string; by: string; now?: number }): Promise<LoanResult> {
    const now = p.now ?? Date.now();
    return this.ctx.storage.transactionSync(() => {
      this.lapseOffers(now);
      const r = this.loanRow(p.id);
      if (!r) return no('no_loan');
      if (p.by !== r.lender && p.by !== r.borrower) return no('not_allowed');
      const to: LoanState = p.by === r.lender ? 'cancelled' : 'declined';
      if (r.state === to) return this.loanOk(r.id, now, false);
      if (r.state === 'expired') return no('loan_expired');
      if (r.state !== 'offer') return no('loan_closed');
      this.sql.exec('UPDATE loans SET state = ?, done = ? WHERE id = ?', to, now, r.id);
      return this.loanOk(r.id, now, true);
    });
  }

  /** The borrower pays back some or all of what is left. The same key twice pays once. */
  async repay(p: { id: string; by: string; amount: number; key: string; now?: number }): Promise<LoanResult> {
    const now = p.now ?? Date.now();
    if (!LOAN_KEY.test(p.key)) return no('bad_key');
    return this.ctx.storage.transactionSync(() => {
      const r = this.loanRow(p.id);
      if (!r) return no('no_loan');
      if (r.borrower !== p.by) return no('not_allowed');
      const key = `rp:${r.id}:${p.key}`;
      const seen = this.sql.exec<{ result: string }>('SELECT result FROM txs WHERE key = ?', key).toArray()[0];
      if (seen) {
        const first = JSON.parse(seen.result) as PostResult;
        return this.loanOk(r.id, now, false, first.ok ? first.balances : undefined);
      }
      if (r.state !== 'active') return no('loan_closed');
      if (!isAmount(p.amount, r.amount - r.repaid)) return no('bad_amount');
      const moved = this.postIn(
        key,
        'repay',
        [
          { account: r.borrower, amount: -p.amount },
          { account: r.lender, amount: p.amount },
        ],
        'คืนชิป',
      );
      if (!moved.ok) return no(moved.code);
      const repaid = r.repaid + p.amount;
      if (repaid >= r.amount)
        this.sql.exec("UPDATE loans SET repaid = ?, state = 'paid', done = ? WHERE id = ?", repaid, now, r.id);
      else this.sql.exec('UPDATE loans SET repaid = ? WHERE id = ?', repaid, r.id);
      return this.loanOk(r.id, now, true, moved.balances);
    });
  }

  /** The lender lets the rest go (for example the borrower left the house). No chips move. */
  async forgiveLoan(p: { id: string; by: string; now?: number }): Promise<LoanResult> {
    const now = p.now ?? Date.now();
    return this.ctx.storage.transactionSync(() => {
      const r = this.loanRow(p.id);
      if (!r) return no('no_loan');
      if (r.lender !== p.by) return no('not_allowed');
      if (r.state === 'forgiven') return this.loanOk(r.id, now, false);
      if (r.state !== 'active') return no('loan_closed');
      this.sql.exec("UPDATE loans SET state = 'forgiven', done = ? WHERE id = ?", now, r.id);
      return this.loanOk(r.id, now, true);
    });
  }

  /** The lender reminds the borrower ("ทวง"): at most once per loan in LOAN_NUDGE_MS. `wait` is in ms. */
  async nudgeLoan(p: { id: string; by: string; now?: number }): Promise<LoanResult> {
    const now = p.now ?? Date.now();
    return this.ctx.storage.transactionSync(() => {
      const r = this.loanRow(p.id);
      if (!r) return no('no_loan');
      if (r.lender !== p.by) return no('not_allowed');
      if (r.state !== 'active') return no('loan_closed');
      if (r.nudged && now - r.nudged < LOAN_NUDGE_MS)
        return { ok: false, code: 'nudge_wait', wait: LOAN_NUDGE_MS - (now - r.nudged) };
      this.sql.exec('UPDATE loans SET nudged = ? WHERE id = ?', now, r.id);
      return this.loanOk(r.id, now, true);
    });
  }

  /** One loan, for the Worker to see who is part of it. */
  async loan(id: string, now = Date.now()): Promise<LoanView | null> {
    const r = this.loanRow(id);
    return r ? this.loanView(r, now) : null;
  }

  /** A member's loans: every open one first, then the ones that closed in the last week. */
  async loans(account: string, now = Date.now()): Promise<LoanView[]> {
    this.lapseOffers(now);
    return this.sql
      .exec<LoanRow>(
        `SELECT * FROM loans WHERE (lender = ? OR borrower = ?) AND (${OPEN} OR done >= ?)
         ORDER BY ${OPEN} DESC, at DESC LIMIT 60`,
        account,
        account,
        now - LOAN_KEEP_MS,
      )
      .toArray()
      .map((r) => this.loanView(r, now));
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
      // keys are added in the order of their time, so the old ones are the first rows, up to the first that is not old
      // (at the latest the one added above): no need to read every round of a month to find them
      this.sql.exec(
        'DELETE FROM recorded WHERE rowid < (SELECT rowid FROM recorded WHERE at >= ? ORDER BY rowid LIMIT 1)',
        now - RECORDED_KEEP_MS,
      );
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
