import type { CalRule } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { calClash, calDates, calFree, calIcs, DAY_MINS, dateOf, dayNr, type Span } from '../src/calendar-rust';
import { workDays } from '../src/leave-rust';

/* The kernels have their own tests in rust/src/calendar. This is what the Worker hands over, and how it reads the answer. */

const WEEK = [1, 2, 3, 4, 5];
const plain = workDays(WEEK, []);

/** The days of a rule, and where one is shown on another day, both of them. */
const days = (first: string, rule: CalRule, work = plain, to = '2030-12-31', limit = 0) =>
  calDates(dayNr(first), rule, work, dayNr(first) - 31, dayNr(to), limit).map(([own, shown]) =>
    own === shown ? dateOf(own) : `${dateOf(own)} > ${dateOf(shown)}`,
  );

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
  // the one who is asked is busy, so nobody would be there
  expect(calFree({ ...search, busy: [[0, 0, 5 * DAY_MINS]] })).toEqual([]);
  // a search that makes no sense finds nothing
  expect(calFree({ ...search, mins: 0, busy: [] })).toEqual([]);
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
