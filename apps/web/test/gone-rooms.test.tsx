import { EMPTY_LAYOUT, type GoneRoom, type Layout, MAX_DECOR } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { GoneRooms, goneRows, timeLeft, whyNotBack } from '../src/ui/GoneRooms';

/* The deleted rooms that the ลบ tool offers for a day (rooms.spec.ts drives the whole panel in a browser). */

// the reference rules: the compiled ones give the same answers (browser-wasm.test.ts)
vi.mock('../src/lib/browser-wasm', () => ({ worldWasm: () => undefined }));

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;
const room = (id: number, x: number, o: Partial<GoneRoom> = {}): GoneRoom => ({
  id,
  name: `ห้องที่ ${id}`,
  x,
  y: 1,
  w: 8,
  h: 8,
  floor: 0,
  wall: 0,
  pieces: 0,
  until: NOW + 24 * HOUR,
  ...o,
});
const land: Layout = { ...EMPTY_LAYOUT, land: [{ id: 1, x: 59, y: 0, w: 40, h: 16 }] };
const piece = (id: number, x: number, y: number) => ({ id, item: 'lamp-1', x: x * 16, y: y * 16, by: 'me', at: 1 });

let house: HouseSession;
const rows = () => goneRows(house).map((r) => [r.id, r.why]);
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  house = new HouseSession('abcdefghij', 'me');
  house.layout.value = land;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('which rooms can come back', () => {
  it('leaves out a room whose day is over and one that is back already', () => {
    house.roomsGone.value = [room(1, 60), room(2, 70, { until: NOW }), room(3, 80)];
    house.layout.value = { ...land, rooms: [room(3, 80)] };
    expect(rows()).toEqual([[1, undefined]]);
  });

  it('says what is in the way, as things are now, and puts those rooms last', () => {
    house.roomsGone.value = [room(1, 60), room(2, 70)];
    house.layout.value = { ...land, rooms: [room(9, 62)] };
    expect(rows()).toEqual([
      [2, undefined],
      [1, 'ที่เดิมมีห้องอื่นแล้ว'],
    ]);
    house.layout.value = land;
    house.homeDecor.value = [piece(1, 73, 5)];
    expect(rows()).toEqual([
      [1, undefined],
      [2, 'มีของวางอยู่ที่เดิม'],
    ]);
    // the land under both has been sold
    house.homeDecor.value = [];
    house.layout.value = EMPTY_LAYOUT;
    expect(rows().map((r) => r[1])).toEqual(['ที่ดินตรงนั้นถูกลบไปแล้ว', 'ที่ดินตรงนั้นถูกลบไปแล้ว']);
  });

  it('counts the furniture that comes with a room', () => {
    house.homeDecor.value = Array.from({ length: MAX_DECOR - 2 }, (_, i) => piece(i + 1, 0, 0));
    house.roomsGone.value = [room(1, 60, { pieces: 2 }), room(2, 70, { pieces: 3 })];
    expect(rows()).toEqual([
      [1, undefined],
      [2, `ของแต่งบ้านจะเกิน ${MAX_DECOR} ชิ้น`],
    ]);
  });

  it('has words for every answer of the house, one it does not know included', () => {
    expect(whyNotBack('expired')).toBe('เลยเวลากู้คืนแล้ว');
    expect(whyNotBack('missing')).toBe('ห้องนี้กู้คืนไปแล้ว');
    expect(whyNotBack('from a newer house')).toBe('กู้คืนห้องนี้ไม่ได้');
  });
});

it('tells the time that is left in hours, and in minutes near the end', () => {
  expect(timeLeft(24 * HOUR)).toBe('24 ชม.');
  expect(timeLeft(24 * HOUR - 40_000)).toBe('24 ชม.');
  expect(timeLeft(1.5 * HOUR)).toBe('2 ชม.');
  expect(timeLeft(1.5 * HOUR - 60_000)).toBe('89 นาที');
  expect(timeLeft(200)).toBe('1 นาที');
});

describe('the list', () => {
  const root = document.createElement('div');
  const onBack = vi.fn();
  const show = (rooms: GoneRoom[]) => {
    house.roomsGone.value = rooms;
    act(() => render(<GoneRooms house={house} onBack={onBack} />, root));
  };
  const button = (name: string) =>
    [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name);
  beforeEach(() => {
    onBack.mockReset();
    document.body.append(root);
  });
  afterEach(() => {
    act(() => render(null, root));
    root.remove();
  });

  it('is not there without a deleted room', () => {
    show([]);
    expect(root.innerHTML).toBe('');
  });

  it('names each room by its door plate, name or number, and brings the pressed one back', () => {
    house.layout.value = { ...land, rooms: [room(9, 82)] };
    show([
      room(1, 60, { priv: true, owner: 'u1', ownerName: 'แพรว', pieces: 12 }),
      room(2, 70, { priv: true }),
      room(3, 80, { name: '' }),
    ]);
    const text = [...root.querySelectorAll('li > span')].map((e) => e.textContent);
    expect(text).toEqual([
      'ห้องของแพรวของข้างใน 12 ชิ้น · กู้คืนได้อีก 24 ชม.',
      'ห้องที่ 2กู้คืนได้อีก 24 ชม.',
      'ห้อง 3กู้คืนได้อีก 24 ชม.ตอนนี้ยังไม่ได้ ที่เดิมมีห้องอื่นแล้ว',
    ]);
    expect(button('กู้คืน ห้อง 3')!.disabled).toBe(true);
    act(() => button('กู้คืน ห้องที่ 2')!.click());
    expect(onBack.mock.calls).toEqual([[2]]);
  });

  it('takes one request at a time, until the house has answered', () => {
    const both = [room(1, 60), room(2, 70)];
    show(both);
    act(() => button('กู้คืน ห้องที่ 1')!.click());
    expect(button('กู้คืน ห้องที่ 1')!.textContent).toBe('กำลังกู้คืน…');
    expect(button('กู้คืน ห้องที่ 2')!.textContent).toBe('กู้คืน');
    expect([...root.querySelectorAll('button')].every((b) => b.disabled)).toBe(true);
    // it said no: the same rooms, listed anew
    show([...both]);
    expect(button('กู้คืน ห้องที่ 1')!.textContent).toBe('กู้คืน');
    expect([...root.querySelectorAll('button')].some((b) => b.disabled)).toBe(false);
  });

  it('shows four rooms and the rest on request', () => {
    show([1, 2, 3, 4, 5, 6].map((id) => room(id, 60)));
    expect(root.querySelectorAll('li')).toHaveLength(4);
    act(() => button('ดูอีก 2 ห้อง')!.click());
    expect(root.querySelectorAll('li')).toHaveLength(6);
    act(() => button('ย่อรายการ')!.click());
    expect(root.querySelectorAll('li')).toHaveLength(4);
  });

  it('counts down while it stays open, and lets a room go when its day is over', () => {
    show([room(1, 60, { until: NOW + 61 * 60_000 }), room(2, 70, { until: NOW + 60_000 })]);
    expect(root.textContent).toContain('กู้คืนได้อีก 61 นาที');
    expect(root.querySelectorAll('li')).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(root.textContent).toContain('กู้คืนได้อีก 60 นาที');
    expect(root.querySelectorAll('li')).toHaveLength(1);
  });
});
