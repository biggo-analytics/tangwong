import type { LoanEvent, LoanNotice, LoanView } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { endLoanVisit, loadLoans, loanText, myLoans, offersFor, owedLine, owedWith, putLoan } from '../src/lib/loans';
import { me, toasts } from '../src/lib/store';
import { LoansPane } from '../src/ui/Loans';
import { FakeWebSocket } from './fake-ws';

const loan = (over: Partial<LoanView>): LoanView => ({
  id: 'loan-0001',
  lender: 'me',
  borrower: 'u-b',
  amount: 300,
  repaid: 0,
  state: 'active',
  days: 3,
  at: 0,
  due: 0,
  expires: 0,
  nudged: 0,
  done: 0,
  overdue: false,
  ...over,
});
const notice = (ev: LoanEvent, amount: number, left: number): LoanNotice => ({
  ev,
  id: 'loan-0001',
  uid: 'u-a',
  name: 'ต้น',
  amount,
  left,
});

beforeEach(() => {
  myLoans.value = null;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  me.value = undefined;
  toasts.value = [];
  endLoanVisit();
});

describe('chip loans on the screen', () => {
  it('puts a loan notice in the bell and hands it on, without the wire fields', () => {
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const h = new HouseSession('abcdefghij', 'me');
    const got: LoanNotice[] = [];
    h.onLoan = (n) => got.push(n);
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive({ v: 1, t: 'loan', ...notice('offer', 300, 300) });
    expect(h.notices.value[0]?.text).toBe('ต้น เสนอให้คุณยืม 300 ชิป กดรับได้ที่ ลีก → ยืมชิป');
    expect(h.unseen.value).toBe(1);
    expect(got).toEqual([notice('offer', 300, 300)]);
    h.close();
  });

  it('says what happened in plain Thai for every event', () => {
    expect(loanText(notice('accept', 300, 300))).toBe('ต้น รับยืม 300 ชิปแล้ว');
    expect(loanText(notice('decline', 300, 300))).toBe('ต้น ไม่รับยืม 300 ชิป');
    expect(loanText(notice('cancel', 300, 300))).toBe('ต้น ยกเลิกข้อเสนอให้ยืม 300 ชิป');
    expect(loanText(notice('repay', 100, 200))).toBe('ต้น คืน 100 ชิป เหลืออีก 200');
    expect(loanText(notice('repay', 1200, 0))).toBe('ต้น คืน 1,200 ชิป ครบแล้ว');
    expect(loanText(notice('nudge', 200, 200))).toBe('ต้น ฝากเตือนเรื่อง 200 ชิปที่ยืมไว้');
    expect(loanText(notice('forgive', 50, 50))).toBe('ต้น ยก 50 ชิปที่ค้างให้แล้ว ไม่ต้องคืน');
    expect(loanText({ ...notice('accept', 1, 1), name: '' })).toBe('เพื่อน รับยืม 1 ชิปแล้ว');
  });

  it('adds up what is owed between me and one member from active loans only, in this house only', () => {
    myLoans.value = {
      house: 'h1',
      skew: 0,
      list: [
        loan({ id: 'a', lender: 'me', borrower: 'u-b', amount: 300, repaid: 100 }),
        loan({ id: 'b', lender: 'me', borrower: 'u-b', amount: 50 }),
        loan({ id: 'c', lender: 'u-b', borrower: 'me', amount: 40 }),
        loan({ id: 'd', lender: 'me', borrower: 'u-b', amount: 999, state: 'offer' }),
        loan({ id: 'e', lender: 'me', borrower: 'u-b', amount: 999, state: 'paid', repaid: 999 }),
        loan({ id: 'f', lender: 'me', borrower: 'u-c', amount: 70 }),
      ],
    };
    expect(owedWith('h1', 'me', 'u-b')).toEqual({ theyOwe: 250, iOwe: 40 });
    expect(owedLine('h1', 'me', 'u-b')).toBe('ติดคุณ 250 ชิป · คุณติดเขา 40 ชิป');
    expect(owedLine('h1', 'me', 'u-c')).toBe('ติดคุณ 70 ชิป');
    expect(owedLine('h1', 'me', 'u-x')).toBe('');
    expect(owedLine('h2', 'me', 'u-b')).toBe('');
    expect(offersFor('u-b', myLoans.value.list).map((l) => l.id)).toEqual(['d']);

    putLoan('h1', loan({ id: 'a', lender: 'me', borrower: 'u-b', amount: 300, repaid: 300, state: 'paid' }));
    putLoan('h1', loan({ id: 'g', lender: 'u-c', borrower: 'me', amount: 5 }));
    putLoan('h2', loan({ id: 'z' }));
    expect(owedWith('h1', 'me', 'u-b').theyOwe).toBe(50);
    expect(owedLine('h1', 'me', 'u-c')).toBe('ติดคุณ 70 ชิป · คุณติดเขา 5 ชิป');
    expect(myLoans.value.list.map((l) => l.id)).toEqual(['g', 'a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('keeps pending loans and late replies separate across house switches', async () => {
    const replies: ((response: Response) => void)[] = [];
    const fetch = vi.fn(() => new Promise<Response>((resolve) => replies.push(resolve)));
    vi.stubGlobal('fetch', fetch);
    const reply = (index: number, id: string) =>
      replies[index]!(new Response(JSON.stringify({ loans: [loan({ id })], now: Date.now() })));

    const first = loadLoans('h1');
    const second = loadLoans('h2');
    const current = loadLoans('h1');
    expect(fetch).toHaveBeenCalledTimes(3);
    reply(1, 'other');
    expect(await second).toEqual([loan({ id: 'other' })]);
    expect(myLoans.value).toBeNull();
    expect(loadLoans('h1')).toBe(current);

    reply(2, 'current');
    expect(await current).toEqual([loan({ id: 'current' })]);
    reply(0, 'stale');
    await first;
    expect(myLoans.value).toMatchObject({ house: 'h1', list: [loan({ id: 'current' })] });
  });

  it('starts a fresh read after a change and clears both old and pending loans when leaving', async () => {
    const result = (id: string) => ({ loans: [loan({ id })], now: Date.now() });
    let answer!: (r: ReturnType<typeof result>) => void;
    const get = vi
      .spyOn(api, 'loans')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      )
      .mockResolvedValueOnce(result('after-payment'))
      .mockResolvedValueOnce(result('new-visit'));
    const previous = loadLoans('h1');
    await loadLoans('h1', true);
    expect(myLoans.peek()?.list[0]?.id).toBe('after-payment');
    endLoanVisit();
    expect(myLoans.peek()).toBeNull();
    await loadLoans('h1');
    answer(result('before-payment'));
    await previous;
    expect(get).toHaveBeenCalledTimes(3);
    expect(myLoans.peek()?.list[0]?.id).toBe('new-visit');
  });

  it('does not reopen a previous house when accepting a loan finishes after leaving', async () => {
    me.value = { uid: 'u-b', name: 'ผู้ยืม' } as NonNullable<typeof me.value>;
    const pending = loan({ state: 'offer' });
    const get = vi
      .spyOn(api, 'loans')
      .mockResolvedValueOnce({ loans: [pending], now: Date.now() })
      .mockResolvedValue({ loans: [], now: Date.now() });
    let complete!: (r: { loan: LoanView }) => void;
    const action = new Promise<{ loan: LoanView }>((resolve) => {
      complete = resolve;
    });
    const accept = vi.spyOn(api, 'loanStep').mockReturnValue(action);
    const root = document.createElement('div');
    const onMoved = vi.fn();
    try {
      await act(() => render(h(LoansPane, { houseId: 'h1', members: [], balance: 0, onMoved }), root));
      await vi.waitFor(() => expect(root.querySelector('.loan-act .primary')).toBeTruthy());
      await act(() => root.querySelector<HTMLButtonElement>('.loan-act .primary')!.click());
      expect(accept).toHaveBeenCalledWith('h1', pending.id, 'accept');
      await act(() => render(null, root));
      endLoanVisit();
      await loadLoans('h2');
      complete({ loan: loan({}) });
      await action;
      expect(get).toHaveBeenCalledTimes(2);
      expect(onMoved).not.toHaveBeenCalled();
      expect(toasts.peek()).toEqual([]);
      expect(myLoans.peek()?.house).toBe('h2');
    } finally {
      await act(() => render(null, root));
    }
  });

  it('loads once for calls that overlap, and keeps the server clock offset', async () => {
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls++;
        expect(url).toBe('/api/houses/h1/loans');
        return new Response(JSON.stringify({ loans: [loan({})], now: Date.now() + 60_000 }), { status: 200 });
      }),
    );
    const [a, b] = await Promise.all([loadLoans('h1'), loadLoans('h1')]);
    expect(calls).toBe(1);
    expect(a).toBe(b);
    expect(myLoans.value?.house).toBe('h1');
    expect(myLoans.value?.skew).toBeGreaterThan(55_000);
    await loadLoans('h1');
    expect(calls).toBe(2);
  });
});
