import { describe, expect, it } from 'vitest';
import { fromLocalInput, schedPresets, schedWhen, toLocalInput } from '../src/lib/sched';

describe('send-later times', () => {
  it('offers tomorrow 09:00 and the next Monday 09:00', () => {
    const wed = new Date(2026, 11, 23, 15, 30); // Wednesday
    const [t, mon] = schedPresets(wed);
    expect(new Date(t!.at)).toEqual(new Date(2026, 11, 24, 9, 0));
    expect(new Date(mon!.at)).toEqual(new Date(2026, 11, 28, 9, 0));
    expect(new Date(mon!.at).getDay()).toBe(1);
  });

  it('on a Monday the next Monday is a week away, on a Sunday it is tomorrow', () => {
    const mon = schedPresets(new Date(2026, 11, 21, 8, 0))[1]!;
    expect(new Date(mon.at)).toEqual(new Date(2026, 11, 28, 9, 0));
    const sun = schedPresets(new Date(2026, 11, 27, 22, 0));
    expect(new Date(sun[1]!.at)).toEqual(new Date(2026, 11, 28, 9, 0));
    expect(new Date(sun[0]!.at)).toEqual(new Date(2026, 11, 28, 9, 0));
  });

  it('names a time as today, tomorrow or a dated weekday', () => {
    const now = new Date(2026, 11, 23, 10, 0);
    expect(schedWhen(new Date(2026, 11, 23, 14, 0).getTime(), now)).toBe('วันนี้ 14:00');
    expect(schedWhen(new Date(2026, 11, 24, 9, 5).getTime(), now)).toBe('พรุ่งนี้ 09:05');
    expect(schedWhen(new Date(2026, 11, 28, 9, 0).getTime(), now)).toBe('จันทร์ 28 ธ.ค. 09:00');
  });

  it('round-trips the date-time box value and refuses junk', () => {
    const at = new Date(2026, 0, 5, 7, 8).getTime();
    expect(toLocalInput(at)).toBe('2026-01-05T07:08');
    expect(fromLocalInput('2026-01-05T07:08')).toBe(at);
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('tomorrow')).toBeNull();
  });
});
