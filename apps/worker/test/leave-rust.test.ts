import {
  LV_DAY_MINS,
  LV_PARTS,
  type LvSpan,
  lvClash,
  lvDayNumber,
  lvFiling,
  lvMinutes,
  lvReturn,
} from '@tangwong/protocol';
import { expect, it } from 'vitest';
import {
  type AwayTime,
  type ClockSpan,
  leaveAway,
  leaveBarrier,
  leaveCarry,
  leaveClash,
  leaveMinutes,
  leaveRemind,
  leaveReturn,
  leaveStep,
  workDays,
} from '../src/leave-rust';
import { scratchView } from '../src/wasm';

/* The Worker counts in Rust, the form previews in TypeScript: both have to say the same for every request. */

/** Numbers that look random and are the same on every run. */
function dice(seed: number) {
  let n = seed;
  return (sides: number) => {
    n = (Math.imul(n, 1_103_515_245) + 12_345) >>> 0;
    return (n >>> 16) % sides;
  };
}
const date = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
const START = lvDayNumber('2027-01-01')!;
const slot = (n: number) => `${String(n >> 1).padStart(2, '0')}:${n % 2 ? '30' : '00'}`;

function span(roll: (sides: number) => number, spread = 40): LvSpan {
  const from = START + roll(spread);
  const part = LV_PARTS[roll(4)]!;
  if (part === 'hours') {
    const t1 = roll(47);
    return { from: date(from), to: date(from), part, t1: slot(t1), t2: slot(t1 + 1 + roll(47 - t1)) };
  }
  return { from: date(from), to: date(from + roll(12)), part };
}

it('counts the same working minutes as the form', () => {
  const roll = dice(7);
  for (let i = 0; i < 3000; i++) {
    const week = [0, 1, 2, 3, 4, 5, 6].filter(() => roll(3) > 0);
    const holidays = [...new Set(Array.from({ length: roll(12) }, () => date(START + roll(60))))].sort();
    const s = span(roll);
    const every = roll(5) === 0;
    const days = workDays(week, holidays);
    expect(leaveMinutes(s, days, every), JSON.stringify({ s, week, holidays, every })).toBe(
      lvMinutes(s, new Set(holidays), { week, every }),
    );
  }
  // what makes no sense, and the longest request there may be
  const usual = workDays(undefined, []);
  const odd: LvSpan[] = [
    { from: '2027-01-05', to: '2027-01-04', part: 'full' },
    { from: '2027-01-04', to: '2028-06-04', part: 'full' },
    { from: '2027-01-04', to: '2027-01-05', part: 'hours', t1: '09:00', t2: '10:00' },
    { from: '2027-01-04', to: '2027-01-04', part: 'hours', t1: '10:00', t2: '09:00' },
  ];
  for (const s of odd) {
    expect(leaveMinutes(s, usual)).toBeUndefined();
    expect(lvMinutes(s)).toBeUndefined();
  }
  const year: LvSpan = { from: '2027-01-01', to: '2027-12-31', part: 'full' };
  expect(leaveMinutes(year, usual)).toBe(lvMinutes(year));
});

it('finds the same clash as the form', () => {
  const roll = dice(11);
  for (let i = 0; i < 1500; i++) {
    const one = span(roll, 12);
    const others = Array.from({ length: roll(6) }, () => span(roll, 12));
    expect(leaveClash(one, others), JSON.stringify({ one, others })).toBe(others.findIndex((o) => lvClash(one, o)));
  }
  // two thousand requests fit in the shared memory
  const many = Array.from({ length: 2000 }, () => span(roll, 5));
  expect(leaveClash({ from: '2030-01-01', to: '2030-01-01', part: 'full' }, many)).toBe(-1);
  expect(scratchView().byteLength).toBe(65_536);
});

it('has the same rules for the first day as the form', () => {
  const roll = dice(3);
  for (let i = 0; i < 3000; i++) {
    const today = date(START + roll(400));
    const from = date(START - 60 + roll(900));
    const [ahead, back] = [roll(20), roll(40)];
    const said = lvFiling(ahead, from, today, back);
    expect(
      leaveBarrier(from, today, { ahead, back, longest: 0 }, 480),
      JSON.stringify({ today, from, ahead, back }),
    ).toBe(said === 'ok' ? null : said);
  }
  const rules = { ahead: 0, back: 0, longest: 2 };
  expect(leaveBarrier('2027-01-04', '2027-01-04', rules, 2 * LV_DAY_MINS)).toBeNull();
  expect(leaveBarrier('2027-01-04', '2027-01-04', rules, 2 * LV_DAY_MINS + 30)).toBe('long');
});

it('hands on no more days than there are, and no more than the house lets', () => {
  expect(leaveCarry(6, 0, 4 * LV_DAY_MINS, 5)).toBe(2 * LV_DAY_MINS);
  expect(leaveCarry(6, 3, 0, 5)).toBe(5 * LV_DAY_MINS);
  expect(leaveCarry(6, -6, 480, 5)).toBe(0);
});

it('reminds at nine on a working morning, and knows the first day back', () => {
  // Friday 8 January 2027, three in the afternoon in Bangkok; Monday is a holiday
  const asked = Date.parse('2027-01-08T08:00:00Z');
  const days = workDays([1, 2, 3, 4, 5], ['2027-01-11']);
  const at = (n: number, first = '2027-06-01') => {
    const ms = leaveRemind(asked, n, first, days);
    return ms === null ? null : new Date(ms).toISOString();
  };
  expect(at(1)).toBe('2027-01-12T02:00:00.000Z');
  expect(at(3)).toBe('2027-01-14T02:00:00.000Z');
  // sooner when the leave begins before that
  expect(at(5, '2027-01-14')).toBe('2027-01-13T02:00:00.000Z');
  expect(at(0)).toBeNull();
  expect(leaveRemind(asked, 1, '2027-06-01', workDays([], []))).toBeNull();
  expect(leaveReturn('2027-01-08', days)).toBe('2027-01-12');
  expect(leaveReturn('2027-01-08', workDays([], []))).toBeNull();
  // the form says the same day
  const roll = dice(41);
  for (let i = 0; i < 1000; i++) {
    const week = [0, 1, 2, 3, 4, 5, 6].filter(() => roll(2) > 0);
    const holidays = [...new Set(Array.from({ length: roll(20) }, () => date(START + roll(60))))].sort();
    const last = date(START + roll(60));
    expect(leaveReturn(last, workDays(week, holidays)), JSON.stringify({ last, week, holidays })).toBe(
      lvReturn(last, new Set(holidays), week) ?? null,
    );
  }
});

type Away = { who: number; span: LvSpan | ClockSpan };
const mins = (time = '00:00') => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
/** The reference: who is away on the working days from `first` on, minute by minute. */
function awayByHand(rows: Away[], first: number, days: number, week: number[], holidays: string[]): AwayTime[] {
  const out: AwayTime[] = [];
  const people = [...new Set(rows.map((r) => r.who))].sort((a, b) => a - b);
  for (let d = first; d < first + days; d++) {
    const day = date(d);
    if (!week.includes(new Date(`${day}T00:00:00Z`).getUTCDay()) || holidays.includes(day)) continue;
    for (const who of people) {
      const away = new Uint8Array(1441);
      for (const { who: one, span: s } of rows) {
        if (one !== who || day < s.from || day > s.to) continue;
        // a first day that begins after lunch, a last one that ends before it, and whole days between them
        const [from, to] =
          'part' in s
            ? s.part === 'hours'
              ? [mins(s.t1), mins(s.t2)]
              : [s.part === 'pm' && day === s.from ? 780 : 0, s.part === 'am' && day === s.to ? 720 : 1440]
            : [day === s.from ? s.start : 0, day === s.to ? s.end : 1440];
        away.fill(1, from, Math.max(from!, to!));
      }
      const times: AwayTime[] = [];
      for (let m = 0; m < 1440; m++) {
        if (!away[m] || (m && away[m - 1])) continue;
        const to = away.indexOf(0, m);
        const last = times.at(-1);
        // nobody works between noon and one
        if (last && last.to >= 720 && m <= 780) last.to = to;
        else times.push({ day, who, from: m, to });
      }
      out.push(...times);
    }
  }
  return out;
}

it('knows who is away on which day, and when', () => {
  const roll = dice(23);
  for (let i = 0; i < 400; i++) {
    const week = [0, 1, 2, 3, 4, 5, 6].filter(() => roll(4) > 0);
    const holidays = [...new Set(Array.from({ length: roll(5) }, () => date(START + roll(20))))].sort();
    const rows = Array.from({ length: roll(9) }, (): Away => {
      const who = roll(4);
      if (roll(4)) return { who, span: span(roll, 14) };
      // a team room keeps two moments, so its leave begins and ends by the clock
      const from = START + roll(14);
      return { who, span: { from: date(from), to: date(from + roll(3)), start: roll(48) * 30, end: roll(49) * 30 } };
    });
    const [first, days] = [START + roll(10), 1 + roll(10)];
    expect(
      leaveAway(rows, date(first), days, workDays(week, holidays)),
      JSON.stringify({ rows, week, holidays }),
    ).toEqual(awayByHand(rows, first, days, week, holidays));
  }
  const usual = workDays(undefined, []);
  // two hours before lunch and the afternoon are not one time, a morning and the afternoon are the whole day
  const monday = '2027-01-04';
  const day = { from: monday, to: monday };
  const one = (...spans: LvSpan[]) =>
    leaveAway(
      spans.map((s) => ({ who: 0, span: s })),
      monday,
      1,
      usual,
    ).map((t) => [t.from, t.to]);
  expect(one({ ...day, part: 'hours', t1: '10:00', t2: '11:00' }, { ...day, part: 'pm' })).toEqual([
    [600, 660],
    [780, 1440],
  ]);
  expect(one({ ...day, part: 'am' }, { ...day, part: 'pm' })).toEqual([[0, 1440]]);
  expect(leaveAway([], monday, 1, usual)).toEqual([]);
  expect(() => leaveAway([{ who: 0, span: { ...day, part: 'full' } }], monday, 32, usual)).toThrow(RangeError);
});

it('asks more than once for a house with more leave than fits', () => {
  const roll = dice(5);
  const week = [1, 2, 3, 4, 5];
  const rows = Array.from({ length: 900 }, (): Away => ({ who: roll(300), span: span(roll, 30) }));
  const asked = leaveAway(rows, date(START), 31, workDays(week, []));
  expect(asked).toEqual(awayByHand(rows, START, 31, week, []));
  expect(asked.length).toBeGreaterThan(1500);
});

it('goes only where a request can go', () => {
  const at = (state: Parameters<typeof leaveStep>[0]['state'], step = 0, begun = false) => ({
    state,
    step,
    steps: 2,
    begun,
  });
  expect(leaveStep(at('wait'), 'yes')).toEqual({ state: 'wait', step: 1 });
  expect(leaveStep(at('wait', 1), 'yes')).toEqual({ state: 'ok', step: 1 });
  expect(leaveStep(at('wait', 1), 'back')).toEqual({ state: 'back', step: 1 });
  expect(leaveStep(at('back', 1), 'resend')).toEqual({ state: 'wait', step: 0 });
  expect(leaveStep(at('wait', 1), 'resend')).toBeNull();
  expect(leaveStep(at('ok', 1), 'withdraw')).toEqual({ state: 'cancelled', step: 1 });
  expect(leaveStep(at('ok', 1, true), 'withdraw')).toEqual({ state: 'undo', step: 1 });
  expect(leaveStep(at('undo', 1, true), 'no')).toEqual({ state: 'ok', step: 1 });
  for (const state of ['no', 'cancelled'] as const)
    for (const event of ['yes', 'no', 'back', 'resend', 'withdraw'] as const)
      expect(leaveStep(at(state), event)).toBeNull();
});
