// Chip loans between members of one house (ยืมชิป, ADR 0020). The lender offers, the borrower accepts, and only then
// do chips move; the borrower pays back in parts. Chips have no money value: a loan is a favour between friends that
// the house keeps track of, never credit. The house's bank (BankDO) checks every rule below; the screen only mirrors them.

/** At most this many chips in one loan. */
export const LOAN_MAX = 5000;
/** Days to pay back that the screen offers. The server takes any whole number of days from 1 to LOAN_MAX_DAYS. */
export const LOAN_DAYS = [1, 3, 7] as const;
export const LOAN_MAX_DAYS = 14;
/** Open loans (waiting offers included) from one lender to one borrower. */
export const LOAN_MAX_PAIR = 3;
/** Open loans one person may be part of, lending and borrowing together. */
export const LOAN_MAX_OPEN = 10;
/** An offer nobody answered lapses after this long. */
export const LOAN_OFFER_MS = 24 * 3_600_000;
/** A lender may remind ("ทวง") about one loan once in this long. */
export const LOAN_NUDGE_MS = 24 * 3_600_000;
/** Closed loans stay in the list this long. */
export const LOAN_KEEP_MS = 7 * 86_400_000;
/** A loan id (the lender's idempotency key when offering) and a repayment's idempotency key. */
export const LOAN_KEY = /^[A-Za-z0-9_-]{8,40}$/;

/**
 * offer: waiting for the borrower · active: chips moved, not all paid back · paid: all paid back ·
 * declined (by the borrower), cancelled (by the lender), expired (nobody answered): an offer that never moved chips ·
 * forgiven: the lender let the rest go.
 */
export type LoanState = 'offer' | 'active' | 'paid' | 'declined' | 'cancelled' | 'expired' | 'forgiven';

export interface LoanView {
  id: string;
  lender: string;
  borrower: string;
  amount: number;
  repaid: number;
  state: LoanState;
  /** Days to pay back, counted from when the borrower accepts. */
  days: number;
  /** When it was offered. */
  at: number;
  /** When it should be paid back (0 while it is an offer). */
  due: number;
  /** When a waiting offer lapses (0 otherwise). */
  expires: number;
  /** When the lender last reminded (0 = never). */
  nudged: number;
  /** When it closed (0 while open). */
  done: number;
  /** Active and past its due time. */
  overdue: boolean;
}

/** What happened to a loan, told to the other person (server → client message `loan`). */
export type LoanEvent = 'offer' | 'accept' | 'decline' | 'cancel' | 'repay' | 'nudge' | 'forgive';
export interface LoanNotice {
  ev: LoanEvent;
  id: string;
  /** Who did it, and their name. */
  uid: string;
  name: string;
  /** The chips this is about: offered, lent, paid back now, or still owed (nudge, forgive). */
  amount: number;
  /** Still owed after this. */
  left: number;
}

export const isOpenLoan = (l: Pick<LoanView, 'state'>) => l.state === 'offer' || l.state === 'active';

const num = (n: number) => Math.round(n).toLocaleString('en-US');
const chips = (n: number) => `${num(n)} ชิป`;

/**
 * The line for something that happened to one of my loans: the house's bell and toast, and the Web Push notification
 * when I am away (ADR 0019). Only a name and amounts, never a uid.
 */
export function loanText(n: LoanNotice): string {
  const who = n.name || 'เพื่อน';
  const c = chips(n.amount);
  switch (n.ev) {
    case 'offer':
      return `${who} เสนอให้คุณยืม ${c} กดรับได้ที่ ลีก → ยืมชิป`;
    case 'accept':
      return `${who} รับยืม ${c}แล้ว`;
    case 'decline':
      return `${who} ไม่รับยืม ${c}`;
    case 'cancel':
      return `${who} ยกเลิกข้อเสนอให้ยืม ${c}`;
    case 'repay':
      return n.left > 0 ? `${who} คืน ${c} เหลืออีก ${num(n.left)}` : `${who} คืน ${c} ครบแล้ว`;
    case 'nudge':
      return `${who} ฝากเตือนเรื่อง ${c}ที่ยืมไว้`;
    case 'forgive':
      return `${who} ยก ${c}ที่ค้างให้แล้ว ไม่ต้องคืน`;
  }
}
