import { describe, expect, it } from 'vitest';
import {
  badgeProgress,
  HOUSE_BADGES,
  type HouseJournal,
  houseDay,
  houseDayStart,
  houseLevel,
  MAX_SPACE_MESSAGE_BYTES,
  parseMessage,
  recordJournal,
  SpaceClientSchema,
} from '../src';

describe('house journal', () => {
  it('uses Thai midnight and never rewards missing or duplicate days', () => {
    const midnight = Date.parse('2026-01-01T17:00:00Z');
    const day = houseDay(midnight);
    expect(houseDayStart(day)).toBe(midnight);
    expect(houseDay(midnight - 1)).toBe(day - 1);
    const first = recordJournal({}, 'active', day);
    expect(recordJournal(first, 'active', day)).toBe(first);
    expect(recordJournal(first, 'active', day - 1)).toBe(first);
    const note = recordJournal(first, 'notes', day);
    expect(note).toMatchObject({ active: { days: 1 }, notes: { days: 1 }, earned: { first: day } });
    expect(recordJournal(note, 'notes', day)).toBe(note);
    const later = recordJournal(note, 'music', day + 75);
    expect(later.active?.days).toBe(2);
    expect(later.earned).toEqual({ first: day });
    expect(first.notes).toBeUndefined();
  });

  it.each([
    [0, 1, 3],
    [2, 1, 3],
    [3, 2, 7],
    [7, 3, 21],
    [21, 4, 60],
    [60, 5, undefined],
    [700, 5, undefined],
  ])('shows the level and upcoming threshold after %i active days', (days, level, next) => {
    expect(houseLevel(days!).number).toBe(level);
    expect(houseLevel(days!).next?.days).toBe(next);
  });

  it('keeps milestones, not a history or anyone else’s identity', () => {
    let j: HouseJournal = {};
    for (const badge of HOUSE_BADGES) {
      expect(badgeProgress(j, badge, 42, 41)).toMatchObject({ count: 0, earned: undefined });
    }
    for (const action of ['kind', 'host'] as const) {
      j = recordJournal(j, action, 42);
      expect(recordJournal(j, action, 42)).toBe(j);
      expect(j.active).toBeUndefined();
    }
    j = recordJournal(j, 'thanks', 42);
    expect(recordJournal(j, 'thanks', 42)).toBe(j);
    expect(recordJournal(j, 'thanks', 43).active?.days).toBe(2);
    for (const day of [42, 44, 52, 60]) {
      for (const action of ['notes', 'music', 'games', 'kind'] as const) {
        j = recordJournal(j, action, day);
        expect(recordJournal(j, action, day)).toBe(j);
        if (day === 44) expect(badgeProgress(j, action, 42, day)).toEqual({ count: 2, goal: 3, earned: undefined });
      }
    }
    expect(j.active?.days).toBe(4);
    for (const badge of HOUSE_BADGES) {
      const result = badgeProgress(j, badge, 42, 142);
      expect(result.count).toBe(result.goal);
      expect(result.earned).toBe(badge === 'hundred' ? 142 : result.goal === 3 ? 52 : 42);
    }
    expect(badgeProgress(j, 'hundred', 42, 141)).toEqual({ count: 99, goal: 100, earned: undefined });
    expect(badgeProgress(j, 'hundred', 42, 242).earned).toBe(142);
  });

  it('allows only choosing a real badge, taking it off, or thanking a member by uid', () => {
    const valid = (fields: object) =>
      parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...fields }), MAX_SPACE_MESSAGE_BYTES).ok;
    for (const badge of [...HOUSE_BADGES, null]) expect(valid({ t: 'journal.pin', badge })).toBe(true);
    expect(valid({ t: 'journal.thank', to: 'friend' })).toBe(true);
    for (const msg of [
      { t: 'journal.pin', badge: 'owner' },
      { t: 'journal.pin' },
      { t: 'journal.pin', badge: null, uid: 'friend' },
      { t: 'journal.thank', to: '' },
      { t: 'journal.thank', to: 'a'.repeat(65) },
      { t: 'journal.thank', to: 'friend', from: 'forged' },
      { t: 'journal.thank', to: 'friend', day: 123 },
      { t: 'journal', active: { days: 999 } },
      { t: 'journal.thank', v: 2, to: 'friend' },
    ])
      expect(valid(msg)).toBe(false);
  });
});
