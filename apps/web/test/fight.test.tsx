import { signal } from '@preact/signals';
import { DEFAULT_LOOK, freshFight, type PeerInfo, type SpaceServerMsg } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { dndUntil } from '../src/lib/dnd';
import { HouseSession } from '../src/lib/house';
import { toasts } from '../src/lib/store';
import { FightButton, FightSwitch, fightNote } from '../src/ui/Fight';
import { FightSettings } from '../src/ui/FightSettings';
import type { World } from '../src/world/engine';
import { flashing, JOLT_MS, joltAlong, joltOffset, powerNow } from '../src/world/fight';
import { FakeWebSocket } from './fake-ws';

const root = document.createElement('div');
const view = (hp: number, down = 0) => ({ hp, hurt: hp < 100 ? 1 : 0, down, safe: 0 });
const peer = (sid: number, name: string, extra: Partial<PeerInfo> = {}): PeerInfo => ({
  sid,
  uid: `u${sid}`,
  name,
  look: DEFAULT_LOOK,
  role: 'member',
  x: 100,
  y: 100,
  dir: 'down',
  zone: 'yard',
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: false,
  lock: false,
  call: false,
  label: '',
  ring: 112,
  pair: 0,
  pose: '',
  carry: '',
  ...extra,
});

function open() {
  const h = new HouseSession('abcdefghij', 'me');
  h.connect();
  const ws = FakeWebSocket.instances.at(-1)!;
  ws.open();
  ws.receive({
    v: 1,
    t: 'welcome',
    sid: 1,
    house: { id: 'abcdefghij', name: 'บ้าน', owner: 'me', created: 0 },
    role: 'member',
    peers: [peer(2, 'แพรว', { fighter: view(40) }), peer(3, 'บอย')],
    fighter: view(100),
    chat: [],
    notes: [],
    events: [],
    strokes: [],
    tables: [],
    dg: {
      phase: 'idle',
      round: 0,
      rounds: 0,
      host: null,
      drawer: null,
      len: 0,
      hint: '',
      endsAt: 0,
      word: null,
      players: [],
      last: null,
    },
    dgStrokes: [],
  } as unknown as SpaceServerMsg);
  return { h, ws };
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
  document.body.append(root);
  toasts.value = [];
  dndUntil.value = 0;
  localStorage.clear();
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps everyone’s power from the house, on this device’s clock, and says who fell', () => {
  const { h, ws } = open();
  const hits: [number, number][] = [];
  h.onFightHit = (from, to) => hits.push([from, to]);
  expect(h.fightMe.value?.hp).toBe(100);
  expect(h.peer(2)?.fight?.hp).toBe(40);
  expect(h.peer(3)?.fight).toBeUndefined();
  ws.receive({ v: 1, t: 'fight.peer', sid: 3, fighter: view(100) });
  expect(h.peer(3)?.fight?.hp).toBe(100);
  ws.receive({ v: 1, t: 'fight.peer', sid: 3 });
  expect(h.peer(3)?.fight).toBeUndefined();
  ws.receive({ v: 1, t: 'fight.hit', from: 1, to: 2, fighter: view(35) });
  expect(h.peer(2)?.fight?.hp).toBe(35);
  expect(toasts.value).toHaveLength(0);
  ws.receive({ v: 1, t: 'fight.hit', from: 1, to: 2, fighter: view(0, 4000) });
  expect(h.peer(2)?.fight?.downUntil).toBe(Date.now() + 4000);
  ws.receive({ v: 1, t: 'fight.hit', from: 2, to: 1, fighter: view(0, 4000) });
  expect(h.fightMe.value?.hp).toBe(0);
  expect(toasts.value.map((x) => x.text)).toEqual(['คุณทำแพรวล้ม', 'แพรวทำคุณล้ม']);
  expect(hits).toEqual([
    [1, 2],
    [1, 2],
    [2, 1],
  ]);
  ws.receive({ v: 1, t: 'fight.hit', from: 3, to: 9, fighter: view(95) });
  ws.receive({ v: 1, t: 'fight.peer', sid: 1 });
  expect(h.fightMe.value).toBeNull();
});

it('the status row turns my own switch, and goes when the house turns fighting off', () => {
  const { h } = open();
  h.fightMe.value = null;
  const send = vi.spyOn(h, 'send').mockImplementation(() => {});
  act(() => render(<FightSwitch house={h} />, root));
  const sw = () => root.querySelector<HTMLButtonElement>('[role="switch"]');
  expect(sw()?.getAttribute('aria-checked')).toBe('false');
  expect(root.textContent).toContain('ยกเว้นห้องประชุมและห้องทำงาน');
  act(() => sw()!.click());
  expect(send).toHaveBeenLastCalledWith({ t: 'fight.set', on: true });
  act(() => {
    h.fightMe.value = freshFight();
  });
  act(() => sw()!.click());
  expect(send).toHaveBeenLastCalledWith({ t: 'fight.set', on: false });
  act(() => {
    h.house.value = { ...h.house.value!, fight: { off: true } };
  });
  expect(sw()).toBeNull();
});

it('says where fighting is allowed', () => {
  expect(fightNote({ meet: true, work: true }, false)).toBe('ตีและโดนตีได้ทั้งบ้าน');
  expect(fightNote({ meet: true }, false)).toBe('ตีและโดนตีได้ ยกเว้นห้องทำงาน');
  expect(fightNote({ work: true }, false)).toBe('ตีและโดนตีได้ ยกเว้นห้องประชุม');
  expect(fightNote(undefined, true)).toBe('พักไว้จนกว่าจะปิดห้ามรบกวน');
});

it('shows the hit button only when a hit is possible, and counts down while I am on the ground', () => {
  const world = { canHit: signal(false), fightDown: signal(0), hit: vi.fn(), held: 'hand' };
  act(() => render(<FightButton world={world as unknown as World} />, root));
  expect(root.querySelector('button')).toBeNull();
  act(() => {
    world.canHit.value = true;
  });
  const button = () => root.querySelector('button')!;
  expect(button().textContent).toContain('ต่อย');
  act(() => {
    button().dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    button().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  });
  expect(world.hit).toHaveBeenCalledTimes(1);
  // the keyboard presses it as a click with no pointer
  act(() => {
    button().click();
  });
  expect(world.hit).toHaveBeenCalledTimes(2);
  act(() => {
    world.fightDown.value = 3;
  });
  expect(button().disabled).toBe(true);
  expect(button().textContent).toBe('3กำลังลุก');
});

it('lets the owner set the house and each kind of room, and dims the rooms while the house is off', async () => {
  const set = vi.spyOn(api, 'setHouseFight').mockResolvedValue({ ok: true });
  act(() => render(<FightSettings rules={undefined} houseId="h" online />, root));
  const rows = () => [...root.querySelectorAll<HTMLButtonElement>('[role="switch"]')];
  expect(rows().map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
  for (const [i, change] of [{ on: false }, { meet: true }, { work: true }].entries()) {
    await act(async () => rows()[i]!.click());
    expect(set).toHaveBeenLastCalledWith('h', change);
  }
  act(() => render(<FightSettings rules={{ off: true }} houseId="h" online />, root));
  expect(rows().map((r) => r.disabled)).toEqual([false, true, true]);
  set.mockRejectedValueOnce(new Error('no'));
  await act(async () => rows()[0]!.click());
  expect(toasts.value).toHaveLength(1);
});

it('draws a short bounce away for the one hit and a lunge for the one hitting', () => {
  const hurt = joltAlong({ x: 0, y: 0 }, { x: 10, y: 0 }, 1000, true);
  expect(joltOffset(hurt, 1000 + JOLT_MS / 2)).toEqual({ x: 5, y: 0 });
  expect(joltOffset(hurt, 1000 + JOLT_MS)).toEqual({ x: 0, y: 0 });
  expect(joltOffset(undefined, 0)).toEqual({ x: 0, y: 0 });
  expect(flashing(hurt, 1100)).toBe(true);
  const lunge = joltAlong({ x: 5, y: 5 }, { x: 5, y: 5 }, 1000, false);
  expect(joltOffset(lunge, 1000 + JOLT_MS / 2)).toEqual({ x: 0, y: 4 });
  expect(flashing(lunge, 1100)).toBe(false);
  expect(powerNow({ hp: 50, hurtAt: 0, downUntil: 0, safeUntil: 0 }, 20_000)).toBe(100);
});
