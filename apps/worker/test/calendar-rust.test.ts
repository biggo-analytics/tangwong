import type { CalRule } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import {
  calClash,
  calDates,
  calFree,
  calIcs,
  calMoments,
  DAY_MINS,
  dateOf,
  dayNr,
  type Moment,
  msOf,
  type Search,
  type Span,
  thaiMinutes,
} from '../src/calendar-rust';
import { workDays } from '../src/leave-rust';
import { bytes, wasm } from '../src/wasm';

/* The kernels have their own tests in rust/src/calendar. This is what the Worker hands over, and how it reads the answer. */

const WEEK = [1, 2, 3, 4, 5];
const plain = workDays(WEEK, []);

/** The days of a rule, and where one is shown on another day, both of them. */
const days = (first: string, rule: CalRule, work = plain, to = '2030-12-31', limit = 0) =>
  calDates(dayNr(first), rule, work, dayNr(first) - 31, dayNr(to), limit).map(([own, shown]) =>
    own === shown ? dateOf(own) : `${dateOf(own)} > ${dateOf(shown)}`,
  );

it('finds the answer also when the call made the memory grow', () => {
  // this stands first: nothing before it has asked for memory, and the list of the kernel needs some
  const before = wasm.memory.buffer;
  expect(calMoments(['card'], () => [msOf('2027-01-05', 60)], '2027-01-05', '2027-01-05')).toEqual([
    { row: 'card', at: { day: '2027-01-05', t1: 60, mins: 0 } },
  ]);
  expect(wasm.memory.buffer === before).toBe(false);
});

it('knows every unit of a rule', () => {
  const three = { every: 1, count: 3 };
  expect(days('2027-01-31', { unit: 'day', ...three })).toEqual(['2027-01-31', '2027-02-01', '2027-02-02']);
  expect(days('2027-01-04', { unit: 'week', every: 2, count: 3, days: [1, 3] })).toEqual([
    '2027-01-04',
    '2027-01-06',
    '2027-01-18',
  ]);
  // a month that is too short has it on its last day
  expect(days('2027-01-31', { unit: 'month', ...three })).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  // the second Tuesday
  expect(days('2027-01-12', { unit: 'nth', ...three })).toEqual(['2027-01-12', '2027-02-09', '2027-03-09']);
  expect(days('2027-01-04', { unit: 'year', ...three })).toEqual(['2027-01-04', '2028-01-04', '2029-01-04']);
  // without weekdays it is the one of the first day, and without an end the window ends it
  const mondays: CalRule = { unit: 'week', every: 1 };
  expect(days('2027-01-04', mondays, plain, '2027-01-24')).toEqual(['2027-01-04', '2027-01-11', '2027-01-18']);
  expect(days('2027-01-04', { ...mondays, until: '2027-01-17' })).toEqual(['2027-01-04', '2027-01-11']);
  expect(days('2027-01-04', mondays, plain, '2030-12-31', 2)).toHaveLength(2);
  expect(() => days('2027-01-04', { ...mondays, every: 0 })).toThrow(RangeError);
});

it('takes holidays along, and only where the rule cares', () => {
  const work = workDays(WEEK, ['2027-01-11']);
  const rule: CalRule = { unit: 'week', every: 1, until: '2027-01-18' };
  const of = (off: CalRule['off']) => days('2027-01-04', { ...rule, off }, work);
  expect(of('keep')).toEqual(['2027-01-04', '2027-01-11', '2027-01-18']);
  expect(of('skip')).toEqual(['2027-01-04', '2027-01-18']);
  expect(of('before')).toEqual(['2027-01-04', '2027-01-11 > 2027-01-08', '2027-01-18']);
  expect(of('after')).toEqual(['2027-01-04', '2027-01-11 > 2027-01-12', '2027-01-18']);
});

it('finds a clash among more times than fit into the buffer at once', () => {
  const mine = Array.from({ length: 1500 }, (_, i): Span => [i * 10, i * 10 + 5]);
  // each begins when one of mine ends
  const others = Array.from({ length: 9000 }, (_, i): Span => [i * 10 + 5, i * 10 + 10]);
  expect(calClash(mine, others)).toBeNull();
  others[8500] = [14_004, 14_006];
  expect(calClash(mine, others)).toEqual({ mine: 1400, other: 8500 });
  expect(calClash(mine, [])).toBeNull();
  expect(calClash([], others)).toBeNull();
});

it('searches fewer days rather than leave somebody out', () => {
  const search = { people: 1, mins: 60, open: 540, close: 600, days: [0, 1, 2, 3, 4], now: 0, limit: 12 };
  /** On every day so many short times in the night, which are in nobody's way. */
  const nights = (n: number) =>
    search.days.flatMap((day) =>
      Array.from({ length: n }, (_, i) => [0, day * DAY_MINS + (i % 60), day * DAY_MINS + (i % 60) + 1] as const),
    );
  const at = (rows: ReturnType<typeof nights>) =>
    calFree({ ...search, busy: rows }).map((slot) => slot.from / DAY_MINS);
  expect(at(nights(10)).map(Math.floor)).toEqual([0, 1, 2, 3, 4]);
  expect(at(nights(1200)).map(Math.floor)).toEqual([0, 1, 2, 3]);
  expect(at(nights(6000))).toEqual([]);
  // 5,461 triples fit into 64 KiB. Even the last row can rule out the only proposal.
  const last = Array.from({ length: 5460 }, () => [0, 0, 1] as const);
  const one = { ...search, days: [0], people: 2 };
  expect(calFree({ ...one, busy: last })).toEqual([{ from: 540, away: [] }]);
  expect(calFree({ ...one, busy: [...last, [1, 540, 600]] })).toEqual([{ from: 540, away: [1] }]);
  expect(calFree({ ...one, busy: [...last, [1, 540, 600], [0, 0, 1]] })).toEqual([]);
  // the one who is asked is busy, so nobody would be there
  expect(calFree({ ...search, busy: [[0, 0, 5 * DAY_MINS]] })).toEqual([]);
  // a search that makes no sense finds nothing
  expect(calFree({ ...search, mins: 0, busy: [] })).toEqual([]);
});

/** Reference: rank every time together, then enforce the per-day limit and overlaps. */
function freeByHand(s: Search) {
  const all: { from: number; away: number[] }[] = [];
  for (const day of s.days) {
    for (let at = s.open; at + s.mins <= s.close; at += 30) {
      const from = day * DAY_MINS + at;
      if (from < s.now) continue;
      const away = new Set<number>();
      for (const [who, start, end] of s.busy) if (start < from + s.mins && from < end) away.add(who);
      if (away.size < s.people) all.push({ from, away: [...away].sort((a, b) => a - b) });
    }
  }
  const chosen: typeof all = [];
  for (const slot of all.sort((a, b) => a.away.length - b.away.length || a.from - b.from)) {
    if (chosen.length === s.limit) break;
    const same = chosen.filter((other) => Math.floor(other.from / DAY_MINS) === Math.floor(slot.from / DAY_MINS));
    if (same.length < 3 && same.every((other) => Math.abs(other.from - slot.from) >= s.mins)) chosen.push(slot);
  }
  return chosen;
}

it('preserves the global order and the exact people away across day and mask boundaries', () => {
  const base = { open: 540, close: 1080, mins: 60, days: [0, 1, 2, 4, 27], now: 550, limit: 12 };
  for (const people of [1, 2, 7, 8, 9, 31, 32, 33, 49, 50, 51, 63, 64, 65, 128, 255, 256]) {
    const busy = Array.from({ length: 120 }, (_, i) => {
      const at = base.days[i % base.days.length]! * DAY_MINS + ((i * 313) % DAY_MINS);
      return [(i * 41) % people, at, at + 30 + ((i * 97) % DAY_MINS)] as const;
    });
    for (const [mins, limit] of [
      [5, 1],
      [45, 12],
      [120, 4],
      [540, 10],
    ] as const) {
      const search = { ...base, people, busy, mins, limit };
      expect(calFree(search), JSON.stringify({ people, mins, limit })).toEqual(freeByHand(search));
    }
  }
});

it('copies the masks before reusing scratch space and clears both input and output', () => {
  const away = [0, 7, 8, 31, 32, 49, 63, 64, 127, 128, 191, 192, 255];
  const search = { people: 256, mins: 60, open: 540, close: 600, days: [0], now: 0, limit: 12 };
  const busy = [...away, 49].reverse().map((who) => [who, 540, 600] as const);
  const first = calFree({ ...search, busy });
  expect(
    bytes()
      .subarray(0, busy.length * 12)
      .some(Boolean),
  ).toBe(false);
  expect(calFree({ ...search, busy: [] })).toEqual([{ from: 540, away: [] }]);
  expect(bytes().subarray(0, 36).some(Boolean)).toBe(false);
  expect(first).toEqual([{ from: 540, away }]);
  for (const people of [0, 1.5, 257]) expect(calFree({ ...search, busy, people })).toEqual([]);
});

type Span2 = readonly [start: number, end?: number];
/** The reference: where a moment is in Thai time, with the clock of the browser. */
function momentsByHand(rows: readonly Span2[], from: string, to: string, limit: number) {
  const day = (at: number) => new Date(at + 7 * 3_600_000).toISOString().slice(0, 10);
  const minute = (at: number) => Math.floor(at / 60_000) * 60_000;
  return rows
    .map(([start, end = start], row) => ({ row, a: minute(start), b: Math.max(minute(start), minute(end)) }))
    .map((r) => ({ ...r, first: day(r.a), last: day(Math.max(r.a, r.b - 60_000)) }))
    .filter((r) => r.first <= to && r.last >= from)
    .sort((x, y) => x.a - y.a || x.row - y.row)
    .slice(0, limit)
    .map(({ row, a, b, first, last }): { row: number; at: Moment } => {
      const days = dayNr(last) - dayNr(first) + 1;
      const whole = b - a >= 86_400_000;
      return {
        row,
        at: whole
          ? { day: first, ...(days > 1 && { days }) }
          : { day: first, t1: (a - msOf(first, 0)) / 60_000, mins: (b - a) / 60_000 },
      };
    });
}

it('puts moments on their days in Thai time', () => {
  // one in the morning in Bangkok is still the day before in UTC
  const due = Date.parse('2027-01-04T18:00:00Z');
  expect(calMoments(['card'], () => [due], '2027-01-05', '2027-01-05')).toEqual([
    { row: 'card', at: { day: '2027-01-05', t1: 60, mins: 0 } },
  ]);
  expect(msOf('2027-01-05', 60)).toBe(due);
  expect(dateOf(Math.floor(thaiMinutes(due) / DAY_MINS))).toBe('2027-01-05');
  // numbers that look random and are the same on every run
  let n = 31;
  const roll = (sides: number) => {
    n = (Math.imul(n, 1_103_515_245) + 12_345) >>> 0;
    return (n >>> 16) % sides;
  };
  const start = msOf('2027-01-01', 0);
  for (let i = 0; i < 400; i++) {
    const rows = Array.from({ length: roll(12) }, (): Span2 => {
      const at = start + roll(20 * 96) * 900_000 + roll(60_000);
      // nothing, hours, days, and an end before the beginning
      const length = [undefined, roll(40) * 900_000, roll(5) * 86_400_000, -roll(9) * 900_000][roll(4)];
      return length === undefined ? [at] : [at, at + length];
    });
    const from = dateOf(dayNr('2027-01-01') + roll(18));
    const to = dateOf(dayNr(from) + roll(8));
    const limit = 1 + roll(12);
    const places = rows.map((_, place) => place);
    expect(
      calMoments(places, (place) => rows[place]!, from, to, limit),
      JSON.stringify({ rows, from, to, limit }),
    ).toEqual(momentsByHand(rows, from, to, limit));
  }
  // what makes no sense is left out, and so is what is more than any room keeps
  expect(calMoments([Number.NaN, due], (at) => [at], '2027-01-01', '2027-01-31')).toHaveLength(1);
  const many = Array.from({ length: 5000 }, () => due);
  expect(calMoments(many, (at) => [at], '2027-01-01', '2027-01-31')).toHaveLength(4096);
  expect(calMoments([], () => [due], '2027-01-01', '2027-01-31')).toEqual([]);
});

it('writes the entries as other programs read them', () => {
  const file = calIcs('บ้านเรา', [
    {
      ...{ id: 'house.meet-1-2027-01-04', day: '2027-01-04', t1: 570, mins: 45, changed: 1_798_761_605_999 },
      ...{ title: 'ประชุมทีม', place: 'ห้องประชุม', about: 'วาระ', url: 'https://tangwong.test/h/a?cal=1' },
    },
    { id: 'house.day-2', day: '2027-01-01', days: 2, changed: 0, title: 'หยุดปีใหม่', free: true },
    { id: 'house.day-3', day: '2027-01-08', changed: 0, title: 'ปิดงบ' },
  ]);
  const lines = file.replaceAll('\r\n ', '').split('\r\n');
  for (const line of [
    'NAME:บ้านเรา',
    'UID:house.meet-1-2027-01-04@tangwong',
    'DTSTAMP:20270101T000005Z',
    'DTSTART:20270104T023000Z',
    'DTEND:20270104T031500Z',
    'SUMMARY:ประชุมทีม',
    'LOCATION:ห้องประชุม',
    'DESCRIPTION:วาระ',
    'URL:https://tangwong.test/h/a?cal=1',
    'DTSTART;VALUE=DATE:20270101',
    'DTEND;VALUE=DATE:20270103',
    'TRANSP:TRANSPARENT',
    'DTSTART;VALUE=DATE:20270108',
    'DTEND;VALUE=DATE:20270109',
  ])
    expect(lines).toContain(line);
  // what is not there is not written
  expect(lines.filter((line) => /^(LOCATION|DESCRIPTION|URL)/.test(line))).toHaveLength(3);
  expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(3);
});
