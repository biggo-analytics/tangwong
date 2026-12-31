import { nextDaily as referenceDaily } from '@tangwong/meeting';
import { expect, it } from 'vitest';
import { nextDaily } from '../src/bangkok';
import { acceptFrame, MemberLimiter } from '../src/space-rate';
import { periodEnd } from '../src/subscriptions';
import { thaiHour, thaiMidnight } from '../src/usage';
import { bytes, scratchView, wasm } from '../src/wasm';

it('honors Bangkok midnight, month-end clamping, leap centuries and annual renewals', () => {
  const offset = 7 * 3600000;
  for (const year of [1900, 1999, 2000, 2024, 2026, 2100])
    for (let m = 0; m < 12; m++)
      for (const hour of [16, 17, 18]) {
        const now = Date.UTC(year, m + 1, 0, hour, 0, 1, 123);
        const local = new Date(now + offset);
        expect(thaiHour(now)).toBe(local.getUTCHours());
        expect(thaiMidnight(now)).toBe(
          Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset,
        );
        for (const cycle of ['month', 'year'] as const) {
          const d = new Date(local.getTime());
          d.setUTCMonth(d.getUTCMonth() + (cycle === 'year' ? 13 : 2), 0);
          d.setUTCDate(Math.min(local.getUTCDate(), d.getUTCDate()));
          expect(periodEnd(now, cycle)).toBe(d.getTime() - offset);
        }
      }
});

it('isolates media bursts from chat, handles clock changes and refills exactly one token', () => {
  const state = { count: 0, rcount: 0, win: 0, rwin: 0 };
  for (let n = 0; n <= 240; n++) {
    expect(acceptFrame(state, false, 1)).toBe(n < 20);
    expect(acceptFrame(state, true, 1, 240)).toBe(n < 240);
  }
  expect(acceptFrame(state, true, 999)).toBe(false);
  expect(acceptFrame(state, true, 1000)).toBe(true);
  expect(state).toEqual({ count: 20, rcount: 1, win: 0, rwin: 1000 });
  const limiter = new MemberLimiter();
  for (let i = 0; i < 30; i++) expect(limiter.accept('one', 1000)).toBe(true);
  for (const at of [990, 1000, 1049]) expect(limiter.accept('one', at)).toBe(false);
  expect(limiter.accept('one', 1050)).toBe(true);
  expect(limiter.accept('two', 1050)).toBe(true);
});

it('keeps permissions and exact boundaries on SFU transitions', () => {
  for (const privateCall of [0, 1])
    for (const meeting of [0, 1])
      for (const call of [0, 1]) {
        expect(wasm.sfu_route(privateCall, meeting, call)).toBe(privateCall ? 0 : meeting ? 1 : call ? 2 : 0);
      }
  expect(wasm.sfu_capacity(0, 0, 1, 64)).toBe(0);
  expect(wasm.sfu_capacity(1, 50, 14, 64)).toBe(1);
  expect(wasm.sfu_capacity(1, 50, 15, 64)).toBe(0);
});

it('compares totals and quotas without truncating amounts to 32 bits', () => {
  for (const value of [-1, 0, 0.1, Number.NaN, Infinity, 2 ** 53])
    expect(wasm.amount_ok(value, Number.MAX_SAFE_INTEGER)).toBe(0);
  const values = scratchView();
  [2 ** 41, 1, -(2 ** 41)].forEach((v, i) => {
    values.setFloat64(i * 8, v, true);
  });
  expect(wasm.ledger_sum(3, -1)).toBe(0);
  expect(wasm.plan_fits(5, 2, 5e9, 5, 2, 5000)).toBe(1);
  expect(wasm.plan_fits(5, 2, 5e9 + 1, 5, 2, 5000)).toBe(0);
  expect(wasm.speech_exceeds(1, 1, 1919998, 1, 32000)).toBe(0);
  expect(wasm.speech_exceeds(1, 1, 1919999, 1, 32000)).toBe(1);
});

it('does not reuse a complete signature of a picture or a PDF after a short read', () => {
  const samples = [
    [137, 80, 78, 71, 13, 10, 26, 10],
    [255, 216, 255],
    [71, 73, 70, 56, 55, 97],
    [82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80],
    [0, 0, 0, 12, 102, 116, 121, 112, 97, 118, 105, 102],
    [37, 80, 68, 70, 45],
  ];
  for (const [i, s] of samples.entries()) {
    bytes().set(s);
    expect(wasm.image_matches(i, s.length)).toBe(1);
    for (let n = 0; n < s.length; n++) expect(wasm.image_matches(i, n)).toBe(0);
    expect(wasm.image_matches((i + 1) % samples.length, s.length)).toBe(0);
  }
});

it('matches shared standup scheduling through midnight, the grace minute and weekly rollover', () => {
  for (const daily of ['', '24:01', '00:00', '09:00', '23:59'])
    for (const days of [[], [0], [5, 6], [1, 2, 3, 4, 5], [9, -1, 1.1]])
      for (const start of [Date.UTC(1969, 11, 31, 17), Date.UTC(2026, 11, 31, 17)])
        for (const minute of [0, 540, 1439])
          for (const offset of [-1, 0, 60_000, 60_001]) {
            const now = start + minute * 60_000 + offset;
            const settings = { daily, days, turnSecs: 60 };
            expect(nextDaily(settings, now)).toBe(referenceDaily(settings, now));
            for (const off of [
              ['1970-01-01', '2027-01-01'],
              ['1970-01-02', '1970-01-04', '2027-01-03', '2027-01-10'],
            ])
              expect(nextDaily(settings, now, off)).toBe(referenceDaily(settings, now, off));
          }
});
