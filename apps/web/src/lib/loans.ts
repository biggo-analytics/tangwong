import { signal } from '@preact/signals';
import { isOpenLoan, type LoanNotice, type LoanView } from '@tangwong/protocol';
import { api } from './api';
import { fmt } from './util';

/**
 * My chip loans in the house on screen (ADR 0020): the league's "ยืมชิป" tab lists them and a person's card shows
 * what is owed between us. Loaded when the house opens, when the tab opens and whenever a loan notice arrives.
 * `skew` is the server's clock minus this screen's, so due times and "overdue" agree with the house.
 */
export const myLoans = signal<{ house: string; list: LoanView[]; skew: number } | null>(null);

let loading: Promise<LoanView[]> | null = null;

export function loadLoans(house: string): Promise<LoanView[]> {
  loading ??= api
    .loans(house)
    .then((r) => {
      myLoans.value = { house, list: r.loans, skew: r.now - Date.now() };
      return r.loans;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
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
export const openLoans = (list: LoanView[]) => list.filter(isOpenLoan);

/** The notice line for something that happened to one of my loans. */
export function loanText(n: LoanNotice): string {
  const who = n.name || 'เพื่อน';
  const chips = `${fmt(n.amount)} ชิป`;
  switch (n.ev) {
    case 'offer':
      return `${who} เสนอให้คุณยืม ${chips} กดรับได้ที่ ลีก → ยืมชิป`;
    case 'accept':
      return `${who} รับยืม ${chips}แล้ว`;
    case 'decline':
      return `${who} ไม่รับยืม ${chips}`;
    case 'cancel':
      return `${who} ยกเลิกข้อเสนอให้ยืม ${chips}`;
    case 'repay':
      return n.left > 0 ? `${who} คืน ${chips} เหลืออีก ${fmt(n.left)}` : `${who} คืน ${chips} ครบแล้ว`;
    case 'nudge':
      return `${who} ฝากเตือนเรื่อง ${chips}ที่ยืมไว้`;
    case 'forgive':
      return `${who} ยก ${chips}ที่ค้างให้แล้ว ไม่ต้องคืน`;
  }
}
