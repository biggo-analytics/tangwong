import { signal } from '@preact/signals';
import { DEFAULT_LOOK, INVITE_GAP_MS, INVITE_TTL_MS, type PeerInfo, type TableSummary } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invitePicker } from '../src/lib/game-invite';
import type { HouseSession } from '../src/lib/house';
import { me, toasts } from '../src/lib/store';
import { GameInviteLayer, seatsLeft } from '../src/ui/GameInvite';

const peer = (sid: number, name: string) =>
  ({ sid, uid: `u${sid}`, name, look: DEFAULT_LOOK, status: 'free', pair: 0, call: false }) as unknown as PeerInfo;
const people = [peer(2, 'แพรว'), peer(3, 'ต้น'), peer(4, 'มะลิ'), peer(5, 'ฟ้า')];
const table = (n: number): TableSummary =>
  ({
    table: 'xo-1',
    name: 'วงโอเอ็กซ์',
    seats: 4,
    players: Array.from({ length: n }, (_, i) => ({ uid: i ? `p${i}` : 'me', name: `p${i}` })),
  }) as unknown as TableSummary;

let root: HTMLElement;
let send: ReturnType<typeof vi.fn>;
let house: HouseSession & {
  tables: ReturnType<typeof signal<TableSummary[]>>;
  onGameInvite?: (from: number, table: string, op: 'ask' | 'yes' | 'no' | 'end') => void;
};
const onGo = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  document.body.append(root);
  me.value = { uid: 'me', name: 'ฉัน' } as never;
  send = vi.fn();
  house = {
    roster: signal([...people, { ...peer(1, 'ฉัน'), uid: 'me' }]),
    tables: signal([table(1)]),
    ents: new Map(people.map((x) => [x.sid, x])),
    send,
    notify: vi.fn(),
    onGameInvite: undefined,
    onInviteError: undefined,
  } as never;
  invitePicker.value = 'xo-1';
  show();
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  me.value = undefined;
  invitePicker.value = null;
  toasts.value = [];
  onGo.mockClear();
  vi.useRealTimers();
});

const show = () => act(() => render(<GameInviteLayer house={house} talkBusy={false} onGo={onGo} />, root));
const box = (name: string) => root.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
const click = (el: HTMLElement | undefined | null) => act(() => el?.click());
const btn = (text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text);
const asks = () => send.mock.calls.map((c) => c[0]).filter((m) => m.op === 'ask');

it('counts what is left: seats less the people seated and the people chosen', () => {
  expect(seatsLeft(table(1), 0)).toBe(3);
  expect(seatsLeft(table(1), 2)).toBe(1);
  expect(seatsLeft(table(4), 0)).toBe(0);
  expect(seatsLeft(table(3), 5)).toBe(0);
  expect(seatsLeft(undefined, 0)).toBe(0);
});

it('lets people be ticked up to the free seats, then locks the others and shows the seat bar', () => {
  expect(root.querySelector('.gi-seats')?.textContent).toBe('โต๊ะ 4 ที่ · เลือกได้อีก 3 คน');
  expect(btn('ชวน 0 คน')?.disabled).toBe(true);
  click(box('แพรว'));
  click(box('ต้น'));
  expect(root.querySelector('.gi-seats')?.textContent).toBe('โต๊ะ 4 ที่ · เลือกได้อีก 1 คน');
  expect(box('มะลิ').disabled).toBe(false);
  click(box('มะลิ'));
  expect(root.querySelector('.gi-seats')?.textContent).toBe('โต๊ะ 4 ที่ · เลือกได้อีก 0 คน');
  expect(box('ฟ้า').disabled).toBe(true);
  expect(box('แพรว').disabled).toBe(false);
  expect(btn('ชวน 3 คน')?.disabled).toBe(false);
  // un-ticking one frees the seat again
  click(box('ต้น'));
  expect(box('ฟ้า').disabled).toBe(false);
});

it('sends one ask per chosen person and shows a status for each', () => {
  click(box('แพรว'));
  click(box('ฟ้า'));
  click(btn('ชวน 2 คน'));
  expect(asks()).toEqual([
    { t: 'game.invite', to: 2, table: 'xo-1', op: 'ask' },
    { t: 'game.invite', to: 5, table: 'xo-1', op: 'ask' },
  ]);
  expect(invitePicker.value).toBeNull();
  expect(root.textContent).toContain('กำลังชวน 2 คน…');
  const chips = () => [...root.querySelectorAll('.gi-chip')].map((c) => c.textContent);
  expect(chips()).toEqual(['กำลังเรียก…', 'กำลังเรียก…']);
  act(() => house.onGameInvite?.(2, 'xo-1', 'yes'));
  expect(chips()).toEqual(['ตอบรับ', 'กำลังเรียก…']);
  expect(btn('ไปที่โต๊ะ')).toBeTruthy();
  // the last answer closes the window and says how it went
  act(() => house.onGameInvite?.(5, 'xo-1', 'no'));
  expect(root.querySelector('.gi-status')).toBeNull();
  expect(toasts.value.map((x) => x.text).join()).toContain('แพรว กำลังมาที่');
});

it('cancels only the ringing invitations and keeps the ones already accepted', () => {
  click(box('แพรว'));
  click(box('ต้น'));
  click(box('มะลิ'));
  click(btn('ชวน 3 คน'));
  act(() => house.onGameInvite?.(2, 'xo-1', 'yes'));
  send.mockClear();
  click(btn('ยกเลิกที่ยังไม่ตอบ'));
  expect(send.mock.calls.map((c) => c[0])).toEqual([
    { t: 'game.invite', to: 3, table: 'xo-1', op: 'end' },
    { t: 'game.invite', to: 4, table: 'xo-1', op: 'end' },
  ]);
  // everyone has answered or been cancelled, so the window is closed
  expect(root.querySelector('.gi-status')).toBeNull();
});

it('goes to the table and withdraws the rest when asked', () => {
  click(box('แพรว'));
  click(box('ต้น'));
  click(btn('ชวน 2 คน'));
  act(() => house.onGameInvite?.(2, 'xo-1', 'yes'));
  send.mockClear();
  click(btn('ไปที่โต๊ะ'));
  expect(send).toHaveBeenCalledWith({ t: 'game.invite', to: 3, table: 'xo-1', op: 'end' });
  expect(onGo).toHaveBeenCalledWith('xo-1');
});

it('cancels the invitations that are left when the table fills up', () => {
  click(box('แพรว'));
  click(box('ต้น'));
  click(btn('ชวน 2 คน'));
  send.mockClear();
  act(() => {
    house.tables.value = [table(4)];
  });
  expect(send.mock.calls.map((c) => c[0])).toEqual([
    { t: 'game.invite', to: 2, table: 'xo-1', op: 'end' },
    { t: 'game.invite', to: 3, table: 'xo-1', op: 'end' },
  ]);
  expect(root.querySelector('.gi-status')).toBeNull();
});

it('withdraws every unanswered invitation after INVITE_TTL_MS', () => {
  click(box('แพรว'));
  click(box('ต้น'));
  click(btn('ชวน 2 คน'));
  act(() => house.onGameInvite?.(3, 'xo-1', 'yes'));
  send.mockClear();
  act(() => {
    vi.advanceTimersByTime(INVITE_TTL_MS + 1);
  });
  expect(send.mock.calls.map((c) => c[0])).toEqual([{ t: 'game.invite', to: 2, table: 'xo-1', op: 'end' }]);
});

it('unlocks a person at the exact cooldown boundary with the picker still open', () => {
  click(box('แพรว'));
  click(btn('ชวน 1 คน'));
  act(() => house.onGameInvite?.(2, 'xo-1', 'no'));
  act(() => {
    invitePicker.value = 'xo-1';
  });
  const friend = box('แพรว');
  expect(friend.disabled).toBe(true);
  expect(box('ต้น').disabled).toBe(false);
  act(() => {
    vi.advanceTimersByTime(INVITE_GAP_MS - 1);
  });
  expect(friend.disabled).toBe(true);
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(box('แพรว')).toBe(friend);
  expect(friend.disabled).toBe(false);
  click(friend);
  click(btn('ชวน 1 คน'));
  expect(asks()).toHaveLength(2);
});

it('keeps separate cooldowns for invitations sent at different times', () => {
  click(box('แพรว'));
  click(btn('ชวน 1 คน'));
  act(() => house.onGameInvite?.(2, 'xo-1', 'no'));
  act(() => {
    vi.advanceTimersByTime(1000);
    invitePicker.value = 'xo-1';
  });
  click(box('ต้น'));
  click(btn('ชวน 1 คน'));
  act(() => house.onGameInvite?.(3, 'xo-1', 'no'));
  act(() => {
    invitePicker.value = 'xo-1';
    vi.advanceTimersByTime(INVITE_GAP_MS - 1000);
  });
  expect(box('แพรว').disabled).toBe(false);
  expect(box('ต้น').disabled).toBe(true);
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(box('ต้น').disabled).toBe(false);
});

it('clears a dismissed selection and recomputes seats when someone joins the table', () => {
  click(box('แพรว'));
  click(btn('ปิด'));
  act(() => {
    invitePicker.value = 'xo-1';
  });
  expect(box('แพรว').checked).toBe(false);
  click(box('แพรว'));
  click(box('ต้น'));
  const updated = table(3);
  updated.players[1] = { ...updated.players[1]!, uid: 'u2' };
  act(() => {
    house.tables.value = [updated];
  });
  expect(box('แพรว').disabled).toBe(true);
  expect(box('แพรว').checked).toBe(false);
  expect(box('ต้น').checked).toBe(true);
  click(btn('ชวน 1 คน'));
  expect(asks()).toEqual([{ t: 'game.invite', to: 3, table: 'xo-1', op: 'ask' }]);
});
