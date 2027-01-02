import { signal } from '@preact/signals';
import type { CalOffDay, Member } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession, NOTHING_OFF } from '../src/lib/house';
import { OffMark } from '../src/ui/common';
import { awayNow, OffLine, offNow, watchOff } from '../src/ui/OffDays';
import type { World } from '../src/world/engine';

// What is off now, said at the rooms and beside the people (ADR 0058). 4 January 2027 is a Monday.

const MINUTE = 60_000;
/** A moment in Thailand. */
const at = (day: string, minute = 0, ms = 0) => Date.parse(day) + (minute - 420) * MINUTE + ms;
const names: Record<string, string> = { mod: 'มด', ton: 'ต้น' };
const nameOf = (uid: string) => names[uid] ?? 'สมาชิก';
const days: CalOffDay[] = [
  { day: '2027-01-04', away: [{ uid: 'ton' }, { uid: 'mod', at: [[600, 720]] }] },
  { day: '2027-01-05', off: 'วันหยุดของบ้าน', away: [{ uid: 'mod', at: [[0, 720]] }] },
];

describe('leave at a moment', () => {
  it('says the hours that are still to come or running, and until when that is so', () => {
    expect(awayNow(undefined, 900)).toEqual(['ลาวันนี้', 1440]);
    expect(awayNow([[0, 720]], 600)).toEqual(['ลาถึง 12:00', 720]);
    expect(awayNow([[780, 1440]], 600)).toEqual(['ลาตั้งแต่ 13:00', 1440]);
    expect(awayNow([[600, 720]], 540)).toEqual(['ลา 10:00–12:00', 720]);
    // over: at the minute it ends the person is back
    expect(awayNow([[600, 720]], 719)?.[0]).toBe('ลา 10:00–12:00');
    expect(awayNow([[600, 720]], 720)).toBeUndefined();
    // the second of two
    const twice: [number, number][] = [
      [540, 600],
      [900, 960],
    ];
    expect(awayNow(twice, 560)).toEqual(['ลา 09:00–10:00', 600]);
    expect(awayNow(twice, 620)).toEqual(['ลา 15:00–16:00', 960]);
  });

  it('names a few people, then only who is still away, and the holiday before all of them', () => {
    const now = (day: string, minute: number, ms = 0) => offNow(days, at(day, minute, ms), nameOf);
    const morning = now('2027-01-04', 540);
    expect([...morning.off.who]).toEqual([
      ['ton', 'ลาวันนี้'],
      ['mod', 'ลา 10:00–12:00'],
    ]);
    expect(morning.off.tag).toBe('ลา 2 คน');
    expect(morning.off.line).toEqual(['วันนี้ลา 2 คน', 'ต้น, มด (10:00–12:00)']);
    // it is looked at again when the first of them is back, whatever the seconds say
    expect(morning.wait).toBe(180 * MINUTE);
    expect(now('2027-01-04', 540, 30_500).wait).toBe(180 * MINUTE - 30_500);
    const noon = now('2027-01-04', 720);
    expect(noon.off.line).toEqual(['วันนี้ลา 1 คน', 'ต้น']);
    expect(noon.wait).toBe(720 * MINUTE);
    const closed = now('2027-01-05', 60);
    expect(closed.off).toMatchObject({ tag: 'วันหยุด', line: ['วันนี้วันหยุด', 'วันหยุดของบ้าน'] });
    expect(closed.off.who.get('mod')).toBe('ลาถึง 12:00');
    // the day before, just before midnight: nothing, and the next look is at midnight
    expect(now('2027-01-03', 1439, 59_000)).toEqual({ off: NOTHING_OFF, wait: 1000 });
  });
});

describe('the signs in an open house', () => {
  const host = document.createElement('div');
  const members = signal([{ uid: 'mod', name: 'มด' } as Member]);
  let house: HouseSession;
  let world: Pick<World, 'drawOff'>;
  let stop: (() => void) | undefined;
  beforeEach(() => {
    vi.useFakeTimers({ now: at('2027-01-04', 690) });
    document.body.append(host);
    house = new HouseSession('home', 'me');
    world = {};
  });
  afterEach(() => {
    stop?.();
    act(() => render(null, host));
    house.close();
    host.remove();
    vi.useRealTimers();
  });
  const watch = () => {
    stop = watchOff(house, members, world);
  };

  it('follow the clock: back from leave, a holiday at midnight, and nothing after it', () => {
    house.offDays.value = days;
    watch();
    expect(house.off.value.line?.[1]).toBe('สมาชิก, มด (10:00–12:00)');
    expect(house.named('ห้องของมด', 'mod')).toBe('ห้องของมด · ลา 10:00–12:00');
    expect(house.named('ห้องว่าง', undefined)).toBe('ห้องว่าง');
    // a member who comes in later has a name from then on
    members.value = [...members.value, { uid: 'ton', name: 'ต้น' } as Member];
    expect(house.off.value.line?.[1]).toBe('ต้น, มด (10:00–12:00)');
    vi.advanceTimersByTime(31 * MINUTE);
    expect(house.off.value.tag).toBe('ลา 1 คน');
    expect(house.named('ห้องของมด', 'mod')).toBe('ห้องของมด');
    vi.advanceTimersByTime(12 * 60 * MINUTE);
    expect(house.off.value.tag).toBe('วันหยุด');
    vi.advanceTimersByTime(24 * 60 * MINUTE);
    expect(house.off.value).toBe(NOTHING_OFF);
    expect(world.drawOff).toBeUndefined();
  });

  it('are right at once when the computer wakes up, and gone when the house is left', () => {
    house.offDays.value = days;
    watch();
    // it slept over noon, so no timer went off
    vi.setSystemTime(at('2027-01-04', 800));
    expect(house.off.value.tag).toBe('ลา 2 คน');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(house.off.value.tag).toBe('ลา 1 คน');
    stop?.();
    expect(house.off.value).toBe(NOTHING_OFF);
    expect(world.drawOff).toBeUndefined();
    house.offDays.value = [];
    house.offDays.value = days;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(house.off.value).toBe(NOTHING_OFF);
  });

  it('draw what is off beside the name of a meeting room, as wide as its words', () => {
    house.offDays.value = days;
    watch();
    const g = {
      measureText: () => ({ width: 40 }),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      fillText: vi.fn(),
    };
    const wide = world.drawOff!(g as unknown as CanvasRenderingContext2D, 100, 50, 2);
    expect(wide).toBe(72);
    expect(g.roundRect).toHaveBeenCalledWith(100, 50, 72, 40, 14);
    expect(g.fillText).toHaveBeenCalledWith('ลา 2 คน', 116, 70.5);
  });

  it('stand beside a person and over the lists, and the line leads to the calendar', () => {
    const open = vi.fn();
    const draw = () =>
      act(() =>
        render(
          <>
            <OffLine house={house} onOpen={open} />
            <OffMark house={house} uid="mod" />
            <OffMark house={house} uid={undefined} />
          </>,
          host,
        ),
      );
    draw();
    expect(host.textContent).toBe('');
    house.offDays.value = days;
    act(watch);
    draw();
    expect(host.querySelector('.offl')!.textContent).toBe('วันนี้ลา 2 คนต้น, มด (10:00–12:00)');
    expect([...host.querySelectorAll('.offm')].map((e) => e.textContent)).toEqual(['ลา 10:00–12:00']);
    act(() => host.querySelector<HTMLElement>('.offl')!.click());
    expect(open).toHaveBeenCalledOnce();
  });
});
