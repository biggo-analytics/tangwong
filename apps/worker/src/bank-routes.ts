import { type LeagueRow, LOAN_KEY, LOAN_MAX, LOAN_MAX_DAYS, type LoanEvent, type LoanView } from '@tangwong/protocol';
import { type Context, Hono } from 'hono';
import * as v from 'valibot';
import { bank, member, space } from './access';
import { bangkokDay, UID_RE } from './auth';
import { type App, body, fail, limit, me } from './http';

export const bankRoutes = new Hono<App>();

bankRoutes.get('/bank', async (c) => {
  const { s, id } = await member(c);
  const b = bank(c, id);
  // An older client still gets the complete wallet. The house only polls for the current balance.
  if (c.req.query('view') === 'balance') return c.json({ balance: await b.balance(s.uid) });
  return c.json(await b.wallet(s.uid, bangkokDay()));
});

bankRoutes.post('/bank/salary', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'salary');
  const r = await bank(c, id).salary({ account: s.uid, day: bangkokDay() });
  if (!r.ok) throw fail(409, r.code);
  return c.json({ ok: true, balance: r.balances[s.uid] ?? (await bank(c, id).balance(s.uid)) });
});

bankRoutes.post('/bank/transfer', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'transfer');
  const p = await body(
    c,
    v.object({
      to: v.pipe(v.string(), v.regex(UID_RE)),
      amount: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(1_000_000)),
      key: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{8,64}$/)),
      memo: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80))),
    }),
  );
  const target = await space(c, id).access(p.to);
  if (!target.ok) throw fail(404, 'no_member');
  const r = await bank(c, id).transfer({
    from: s.uid,
    to: p.to,
    amount: p.amount,
    key: `tr:${s.uid}:${p.key}`,
    memo: p.memo,
  });
  if (!r.ok) throw fail(409, r.code);
  return c.json({ ok: true, balance: r.balances[s.uid] });
});

// ---------- chip loans between members (ADR 0020) ----------
const LOAN_ERRORS: Record<string, 400 | 403 | 404 | 409 | 429> = {
  no_loan: 404,
  not_allowed: 403,
  bad_accounts: 400,
  bad_amount: 400,
  bad_days: 400,
  nudge_wait: 429,
};
function loanFail(c: Context<App>, r: { code: string; wait?: number }) {
  const status = LOAN_ERRORS[r.code] ?? 409;
  return c.json(r.wait === undefined ? { error: r.code } : { error: r.code, wait: r.wait }, status);
}

/** The loan in the path, which the caller must be part of. */
async function loanOf(c: Context<App>, id: string, uid: string): Promise<LoanView> {
  const raw = c.req.param('loan') ?? '';
  if (!LOAN_KEY.test(raw)) throw fail(404, 'no_loan');
  const loan = await bank(c, id).loan(raw);
  if (!loan || (loan.lender !== uid && loan.borrower !== uid)) throw fail(404, 'no_loan');
  return loan;
}

/** Tell the other person of a loan, on whatever screens they have open in the house. Never fails the request. */
async function tellLoan(c: Context<App>, id: string, to: string, ev: LoanEvent, loan: LoanView, amount: number) {
  const s = me(c);
  try {
    await space(c, id).loanNotice(to, {
      ev,
      id: loan.id,
      uid: s.uid,
      name: s.name,
      amount,
      left: loan.amount - loan.repaid,
    });
  } catch {
    console.error(JSON.stringify({ msg: 'loan_notice_failed' }));
  }
}

bankRoutes.get('/loans', async (c) => {
  const { s, id } = await member(c);
  const now = Date.now();
  return c.json({ loans: await bank(c, id).loans(s.uid, now), now });
});

/** Offer chips to another member. Nothing moves until they accept. `key` makes a retry return the same offer. */
bankRoutes.post('/loans', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const p = await body(
    c,
    v.object({
      to: v.pipe(v.string(), v.regex(UID_RE, 'no_member')),
      amount: v.pipe(
        v.number(),
        v.integer('bad_amount'),
        v.minValue(1, 'bad_amount'),
        v.maxValue(LOAN_MAX, 'bad_amount'),
      ),
      days: v.pipe(v.number(), v.integer('bad_days'), v.minValue(1, 'bad_days'), v.maxValue(LOAN_MAX_DAYS, 'bad_days')),
      key: v.pipe(v.string(), v.regex(LOAN_KEY, 'bad_key')),
    }),
  );
  if (p.to === s.uid) throw fail(400, 'bad_accounts');
  if (!(await space(c, id).access(p.to)).ok) throw fail(404, 'no_member');
  const r = await bank(c, id).offerLoan({ lender: s.uid, borrower: p.to, amount: p.amount, days: p.days, key: p.key });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, p.to, 'offer', r.loan, r.loan.amount);
  return c.json({ loan: r.loan }, 201);
});

/** The borrower accepts: the chips move now. The lender must still be a member of the house. */
bankRoutes.post('/loans/:loan/accept', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  if (loan.borrower !== s.uid) throw fail(403, 'not_allowed');
  if (loan.state === 'offer' && !(await space(c, id).access(loan.lender)).ok) throw fail(409, 'lender_left');
  const r = await bank(c, id).acceptLoan({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, loan.lender, 'accept', r.loan, r.loan.amount);
  return c.json({ loan: r.loan, balance: r.balances?.[s.uid] ?? (await bank(c, id).balance(s.uid)) });
});

/** An offer goes away: the lender takes it back, or the borrower says no. */
bankRoutes.post('/loans/:loan/cancel', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const r = await bank(c, id).closeOffer({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  const lender = loan.lender === s.uid;
  if (r.changed)
    await tellLoan(c, id, lender ? loan.borrower : loan.lender, lender ? 'cancel' : 'decline', r.loan, r.loan.amount);
  return c.json({ loan: r.loan });
});

/** The borrower pays back part or all of what is left. `key` makes a retry pay once. */
bankRoutes.post('/loans/:loan/repay', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const p = await body(
    c,
    v.object({
      amount: v.pipe(
        v.number(),
        v.integer('bad_amount'),
        v.minValue(1, 'bad_amount'),
        v.maxValue(LOAN_MAX, 'bad_amount'),
      ),
      key: v.pipe(v.string(), v.regex(LOAN_KEY, 'bad_key')),
    }),
  );
  const r = await bank(c, id).repay({ id: loan.id, by: s.uid, amount: p.amount, key: p.key });
  if (!r.ok) return loanFail(c, r);
  // a retry of a repayment already made says nothing new to the lender
  if (r.changed) await tellLoan(c, id, loan.lender, 'repay', r.loan, p.amount);
  return c.json({ loan: r.loan, balance: r.balances?.[s.uid] ?? (await bank(c, id).balance(s.uid)) });
});

/** The lender reminds the borrower ("ทวง"), with a fixed polite text, at most once a day per loan. */
bankRoutes.post('/loans/:loan/nudge', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const r = await bank(c, id).nudgeLoan({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, loan.borrower, 'nudge', r.loan, r.loan.amount - r.loan.repaid);
  return c.json({ loan: r.loan });
});

/** The lender lets the rest go. No chips move. */
bankRoutes.post('/loans/:loan/forgive', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const r = await bank(c, id).forgiveLoan({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, loan.borrower, 'forgive', r.loan, r.loan.amount - r.loan.repaid);
  return c.json({ loan: r.loan });
});

bankRoutes.get('/league', async (c) => {
  const { id } = await member(c);
  const [members, rows] = await Promise.all([space(c, id).members(), bank(c, id).board(bangkokDay())]);
  const byUid = new Map(rows.map((r) => [r.uid, r]));
  const league: LeagueRow[] = members.map((m) => {
    const r = byUid.get(m.uid);
    return {
      uid: m.uid,
      name: m.name,
      look: m.look,
      balance: r?.balance ?? 0,
      rounds: r?.rounds ?? 0,
      wins: r?.wins ?? 0,
      net: r?.net ?? 0,
      best: r?.best ?? 0,
      bestLabel: r?.bestLabel ?? null,
      today: r?.today ?? { rounds: 0, wins: 0, net: 0 },
    };
  });
  league.sort((a, b) => b.balance - a.balance);
  return c.json({ league });
});

bankRoutes.get('/audit', async (c) => {
  const { id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  return c.json(await bank(c, id).audit());
});
