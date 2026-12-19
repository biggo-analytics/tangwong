import { describe, expect, it } from 'vitest';
import { activeFestival, FESTIVAL_IDS, type FestivalMode, festivalWindow } from '../src/festival';

const at = (date: string) => Date.parse(`${date}T00:00:00+07:00`);
const created = at('2025-07-15');
const auto = (date: string) => activeFestival('auto', at(date), created);

describe('shared festival calendar', () => {
  it('keeps manual choices open until changed and ignores unknown modes', () => {
    const now = at('2026-12-25');
    expect(activeFestival('off', now, created)).toBeNull();
    expect(activeFestival('future' as FestivalMode, now, created)).toBeNull();
    expect(new Set(FESTIVAL_IDS).size).toBe(16);
    for (const id of FESTIVAL_IDS)
      expect(activeFestival(id, now, created)).toEqual({
        id,
        key: `${id === 'newyear' ? 2027 : 2026}-${id}`,
        phase: 'during',
      });
  });

  it('uses Thai midnight for all three phases including the last millisecond of the event', () => {
    const start = at('2027-04-11');
    const end = at('2027-04-17');
    const event = { id: 'songkran', key: '2027-songkran' };
    expect(festivalWindow('songkran', 2027, created)).toEqual({ start, end });
    expect(auto('2027-04-07')).toBeNull();
    expect(auto('2027-04-08')).toEqual({ ...event, phase: 'before' });
    expect(activeFestival('auto', start - 1, created)).toEqual({ ...event, phase: 'before' });
    expect(activeFestival('auto', start, created)).toEqual({ ...event, phase: 'during' });
    expect(activeFestival('auto', end - 1, created)).toEqual({ ...event, phase: 'during' });
    // On the 17th, the Earth Day parcel is already due and outranks Songkran cleanup.
    expect(activeFestival('auto', end, created)).toEqual({ id: 'garden', key: '2027-garden', phase: 'before' });
    expect(auto('2027-04-25')).toEqual({ id: 'garden', key: '2027-garden', phase: 'after' });
    expect(auto('2027-04-26')).toBeNull();
  });

  it('keeps one New Year souvenir even when December and January visitors contribute separately', () => {
    const event = { id: 'newyear', key: '2027-newyear' };
    expect(festivalWindow('newyear', 2027, created)).toEqual({ start: at('2026-12-29'), end: at('2027-01-03') });
    expect(auto('2026-12-26')).toEqual({ id: 'xmas', key: '2026-xmas', phase: 'during' });
    expect(auto('2026-12-27')).toEqual({ ...event, phase: 'before' });
    for (const date of ['2026-12-29', '2026-12-31', '2027-01-01', '2027-01-02'])
      expect(auto(date)).toEqual({ ...event, phase: 'during' });
    expect(auto('2027-01-03')).toEqual({ ...event, phase: 'after' });
    expect(auto('2027-01-04')).toBeNull();
  });

  it('observes anniversaries only after the creation year and gives them priority on their own day', () => {
    const birthday = at('2024-02-29');
    expect(festivalWindow('birthday', 2024, birthday)).toBeNull();
    expect(festivalWindow('birthday', 2027, birthday)).toEqual({ start: at('2027-02-28'), end: at('2027-03-01') });
    expect(festivalWindow('birthday', 2028, birthday)).toEqual({ start: at('2028-02-29'), end: at('2028-03-01') });
    const christmas = at('2025-12-25');
    expect(activeFestival('auto', at('2026-12-24'), christmas)?.id).toBe('xmas');
    expect(activeFestival('auto', at('2026-12-25'), christmas)?.id).toBe('birthday');
    expect(activeFestival('auto', at('2026-12-26'), christmas)?.id).toBe('xmas');
    expect(activeFestival('auto', at('2026-12-17'), at('2025-12-20'))?.id).toBe('xmas');
  });

  it('uses only the reviewed lunar dates and allows manual selection in later years', () => {
    for (const [year, lunar, moon, loy] of [
      [2026, '02-17', '09-25', '11-24'],
      [2027, '02-06', '09-15', '11-13'],
      [2028, '01-26', '10-03', '11-01'],
    ] as const) {
      for (const [id, day] of Object.entries({ lunar, moon, loy }))
        expect(auto(`${year}-${day}`)).toEqual({ id, phase: 'during', key: `${year}-${id}` });
    }
    expect(festivalWindow('lunar', 2100, created)).toBeNull();
    expect(auto('2100-01-26')).toBeNull();
    expect(activeFestival('lunar', at('2100-01-26'), created)?.id).toBe('lunar');
  });

  it('makes every event available in the calendar and assigns game night to the first Saturday of September', () => {
    for (const id of FESTIVAL_IDS) {
      const dates = festivalWindow(id, 2027, created)!;
      expect(activeFestival('auto', dates.start, created)).toEqual({ id, phase: 'during', key: `2027-${id}` });
      expect(activeFestival('auto', dates.end - 1, created)?.id).toBe(id);
    }
    expect(auto('2026-09-05')?.id).toBe('games');
    expect(festivalWindow('games', 2029, created)?.start).toBe(at('2029-09-01'));
  });
});
