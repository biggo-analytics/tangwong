import { expect, it } from 'vitest';
import { dayKey, dayLabel, untilMidnight } from '../src/lib/day-label';

const at = (s: string) => new Date(s).getTime();
const now = at('2026-12-23T10:30:00');

it('today and yesterday carry no date', () => {
  expect(dayLabel(at('2026-12-23T00:00:00'), now)).toBe('วันนี้');
  expect(dayLabel(at('2026-12-23T23:59:59'), now)).toBe('วันนี้');
  expect(dayLabel(at('2026-12-22T21:40:00'), now)).toBe('เมื่อวาน');
});

it('other days of the year: weekday, day and short month', () => {
  expect(dayLabel(at('2026-12-21T09:00:00'), now)).toBe('จันทร์ 21 ธ.ค.');
  expect(dayLabel(at('2026-12-17T09:00:00'), now)).toBe('พฤหัส 17 ธ.ค.');
  expect(dayLabel(at('2026-03-01T09:00:00'), now)).toBe('อาทิตย์ 1 มี.ค.');
});

it('another year adds the Buddhist Era year', () => {
  expect(dayLabel(at('2025-12-18T09:00:00'), now)).toBe('พฤหัส 18 ธ.ค. 2568');
  expect(dayLabel(at('2027-01-05T09:00:00'), now)).toBe('อังคาร 5 ม.ค. 2570');
});

it('yesterday works across a month and a year boundary', () => {
  expect(dayLabel(at('2026-12-31T20:00:00'), at('2027-01-01T00:00:05'))).toBe('เมื่อวาน');
  expect(dayLabel(at('2026-02-28T20:00:00'), at('2026-03-01T08:00:00'))).toBe('เมื่อวาน');
  expect(dayLabel(at('2026-12-30T20:00:00'), at('2027-01-01T00:00:05'))).toBe('พุธ 30 ธ.ค. 2569');
});

it("the midnight boundary is the person's own clock", () => {
  const late = at('2026-12-22T23:59:59');
  const early = at('2026-12-23T00:00:00');
  expect(dayKey(late)).not.toBe(dayKey(early));
  expect(dayKey(early)).toBe(20261223);
  expect(dayLabel(late, at('2026-12-23T00:00:00'))).toBe('เมื่อวาน');
  expect(dayLabel(late, late)).toBe('วันนี้');
});

it('counts the time left to midnight', () => {
  expect(untilMidnight(at('2026-12-23T23:59:00'))).toBe(60_000);
  expect(untilMidnight(at('2026-12-23T00:00:00'))).toBe(86_400_000);
});
