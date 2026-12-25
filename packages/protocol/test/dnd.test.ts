import { describe, expect, it } from 'vitest';
import { DND_FOREVER, DND_MAX_MS, dndActive, dndClamp, dndEnd, dndMinutesLeft } from '../src/dnd';

const now = new Date(2026, 11, 25, 22, 30).getTime();

describe('do not disturb', () => {
  it('is in force only until its end time', () => {
    expect(dndActive(now + 1, now)).toBe(now + 1);
    expect(dndActive(now, now)).toBe(0);
    expect(dndActive(0, now)).toBe(0);
    expect(dndActive(undefined, now)).toBe(0);
    expect(dndActive(DND_FOREVER, now)).toBe(DND_FOREVER);
  });

  it('keeps what a client asks for within bounds', () => {
    expect(dndClamp(0, now)).toBe(0);
    expect(dndClamp(now - 5, now)).toBe(0);
    expect(dndClamp(Number.NaN, now)).toBe(0);
    expect(dndClamp(now + 60_000, now)).toBe(now + 60_000);
    expect(dndClamp(now + 30 * 86_400_000, now)).toBe(now + DND_MAX_MS);
    expect(dndClamp(DND_FOREVER, now)).toBe(DND_FOREVER);
    expect(dndClamp(DND_FOREVER + 5, now)).toBe(DND_FOREVER);
  });

  it('turns the menu choices into end times', () => {
    expect(dndEnd('30m', now)).toBe(now + 1_800_000);
    expect(dndEnd('1h', now)).toBe(now + 3_600_000);
    expect(dndEnd('forever', now)).toBe(DND_FOREVER);
    const morning = new Date(dndEnd('morning', now));
    expect([
      morning.getFullYear(),
      morning.getMonth(),
      morning.getDate(),
      morning.getHours(),
      morning.getMinutes(),
    ]).toEqual([2026, 11, 26, 8, 0]);
    // after midnight it is this morning's 08:00; after 08:00 it is tomorrow's
    const late = new Date(2026, 11, 26, 0, 30).getTime();
    expect(new Date(dndEnd('morning', late)).getDate()).toBe(26);
    expect(new Date(dndEnd('morning', new Date(2026, 11, 26, 9, 0).getTime())).getDate()).toBe(27);
    expect(dndEnd('morning', now)).toBeLessThanOrEqual(now + DND_MAX_MS);
  });

  it('counts the minutes left, at least one', () => {
    expect(dndMinutesLeft(now + 52 * 60_000 - 1, now)).toBe(52);
    expect(dndMinutesLeft(now + 1, now)).toBe(1);
  });
});
