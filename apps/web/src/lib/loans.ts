import { signal } from '@preact/signals';
import type { LoanView } from '@tangwong/protocol';
import { api } from './api';
import { fmt } from './util';

/**
 * My chip loans in the house on screen (ADR 0020): the league's "ยืมชิป" tab lists them and a person's card shows
 * what is owed between us. Loaded when the house opens, when the tab opens and whenever a loan notice arrives.
 * `skew` is the server's clock minus this screen's, so due times and "overdue" agree with the house.
 */
export const myLoans = signal<{ house: string; list: LoanView[]; skew: number } | null>(null);

let loading: { house: string; request: Promise<LoanView[]> } | null = null;

// A visit outlives the loans tab, but ends when we leave the house or sign out.
// Invalidate both reads and pending actions, even if the same house opens again.
let visit = new AbortController();
export const loanVisit = () => visit.signal;
export function endLoanVisit() {
  visit.abort();
  visit = new AbortController();
  loading = null;
  myLoans.value = null;
}

/** Ordinary readers share a request. A change needs a fresh snapshot taken after that change. */
export function loadLoans(house: string, refresh = false): Promise<LoanView[]> {
  if (!refresh && loading?.house === house) return loading.request;
  // After a house switch only the latest request may update the screen or clear the pending request.
  const request: Promise<LoanView[]> = api
    .loans(house)
    .then((r) => {
      if (loading?.request === request) myLoans.value = { house, list: r.loans, skew: r.now - Date.now() };
      return r.loans;
    })
    .finally(() => {
      if (loading?.request === request) loading = null;
    });
  loading = { house, request };
  return request;
}

/** Put one loan I just changed into the list without waiting for a reload. */
export function putLoan(house: string, loan: LoanView) {
  const cur = myLoans.value;
  if (!cur || cur.house !== house) return;
  const list = cur.list.some((l) => l.id === loan.id)
    ? cur.list.map((l) => (l.id === loan.id ? loan : l))
    : [loan, ...cur.list];
  myLoans.value = { ...cur, list };
}

/** Chips still owed between me and one member: what they owe me, and what I owe them. */
export function owedWith(house: string, me: string, them: string): { theyOwe: number; iOwe: number } {
  const cur = myLoans.value;
  let theyOwe = 0;
  let iOwe = 0;
  if (cur?.house === house)
    for (const l of cur.list) {
      if (l.state !== 'active') continue;
      const left = l.amount - l.repaid;
      if (l.lender === me && l.borrower === them) theyOwe += left;
      if (l.borrower === me && l.lender === them) iOwe += left;
    }
  return { theyOwe, iOwe };
}

/** The short line a person's card shows, or '' when nothing is owed either way. */
export function owedLine(house: string, me: string, them: string): string {
  const { theyOwe, iOwe } = owedWith(house, me, them);
  return [theyOwe && `ติดคุณ ${fmt(theyOwe)} ชิป`, iOwe && `คุณติดเขา ${fmt(iOwe)} ชิป`].filter(Boolean).join(' · ');
}

/** Offers waiting for my answer. */
export const offersFor = (me: string, list: LoanView[]) => list.filter((l) => l.state === 'offer' && l.borrower === me);

/** The notice line for something that happened to one of my loans (shared with the house's Web Push). */
export { loanText } from '@tangwong/protocol';
