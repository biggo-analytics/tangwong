import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { secondsLeft, useRulesNotice, useTableConnection } from '../src/games/kit/hooks';
import { useCountdown } from '../src/lib/countdown';
import { toasts } from '../src/lib/store';
import type { GameConnection } from '../src/lib/table';
import { FakeWebSocket } from './fake-ws';

/*
 * The hooks every game screen uses: the table connection (errors, the table closing, taking a seat), the ticking
 * clock for turn timers, and the toasts when the owner changes the rules.
 */

let root: HTMLElement;
const texts = () => toasts.value.map((t) => t.text);

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
  toasts.value = [];
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type View = { you?: number | null; seats?: (string | null)[] };
type Props = Parameters<typeof useTableConnection<View, { t: string; seat?: number }>>[0];

/** Render a screen that only holds the connection; returns it and the props it was given. */
async function screen(over: Partial<Props> = {}, setup?: (c: GameConnection<View, { t: string }>) => void) {
  const props: Props = { houseId: 'abcdefghij', table: 'pok-1', onClose: vi.fn(), onChips: vi.fn(), ...over };
  let conn: GameConnection<View, { t: string; seat?: number }> | null = null;
  function Screen() {
    conn = useTableConnection<View, { t: string; seat?: number }>(props, setup);
    return null;
  }
  await act(() => render(h(Screen, null), root));
  const ws = FakeWebSocket.instances.at(-1)!;
  ws.open();
  const sent = () => ws.sent.map((s) => JSON.parse(String(s)));
  return { conn: conn!, ws, props, sent };
}

describe('useTableConnection', () => {
  it('connects to the table, lets the screen add handlers, and turns errors into toasts', async () => {
    const setup = vi.fn();
    const { conn, ws } = await screen({}, setup);
    expect(ws.url).toMatch(/\/api\/houses\/abcdefghij\/tables\/pok-1\/ws\?bin=1$/);
    expect(setup).toHaveBeenCalledWith(conn);
    ws.receive({ v: 1, t: 'error', code: 'seat_taken', message: 'x' });
    expect(texts()).toEqual(['มีคนนั่งที่นี่แล้ว']);
  });

  it('when the house closes a chips table: says the chips went back, refreshes the wallet and leaves', async () => {
    const { ws, props } = await screen();
    ws.receive({ v: 1, t: 'closed' });
    expect(texts()).toEqual(['วงนี้ถูกปิดแล้ว ชิปที่นั่งอยู่คืนเข้ากระเป๋าแล้ว']);
    expect(props.onChips).toHaveBeenCalledOnce();
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it('a closed table of a points game only says it closed', async () => {
    const { ws } = await screen({ table: 'xo-1' });
    ws.receive({ v: 1, t: 'deleted' });
    expect(texts()).toEqual(['วงนี้ถูกปิดแล้ว']);
  });

  it('takes the chair it came in by once the table has said who sits where, or the first free one', async () => {
    const a = await screen({ autoSit: 1 });
    a.ws.receive({ v: 1, t: 'state', view: { you: null } });
    expect(a.sent()).toEqual([]);
    a.ws.receive({ v: 1, t: 'state', view: { you: null, seats: [null, null] } });
    a.ws.receive({ v: 1, t: 'state', view: { you: null, seats: [null, null] } });
    expect(a.sent()).toEqual([{ v: 1, t: 'sit', seat: 1 }]);

    const b = await screen({ autoSit: 1 });
    b.ws.receive({ v: 1, t: 'state', view: { you: null, seats: [null, 'ux', null] } });
    expect(b.sent()).toEqual([{ v: 1, t: 'sit', seat: 0 }]);
  });

  it('does not sit when already seated, when the table is full, when watching, or when not asked to', async () => {
    const seated = await screen({ autoSit: 0 });
    seated.ws.receive({ v: 1, t: 'state', view: { you: 1, seats: [null, 'me'] } });
    const full = await screen({ autoSit: 0 });
    full.ws.receive({ v: 1, t: 'state', view: { you: null, seats: ['a', 'b'] } });
    const watching = await screen({ autoSit: 0, spectate: true });
    watching.ws.receive({ v: 1, t: 'state', view: { you: null, seats: [null, null] } });
    const plain = await screen();
    plain.ws.receive({ v: 1, t: 'state', view: { you: null, seats: [null, null] } });
    for (const s of [seated, full, watching, plain]) expect(s.sent()).toEqual([]);
  });

  it('closes the connection when the screen goes away', async () => {
    const { ws } = await screen();
    await act(() => render(null, root));
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
    vi.advanceTimersByTime(30_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});

describe('turn timers', () => {
  it('counts whole seconds left, never below zero, and nothing without a deadline', () => {
    expect(secondsLeft(null, 0)).toBeNull();
    expect(secondsLeft(undefined, 0)).toBeNull();
    expect(secondsLeft(0, 5)).toBeNull();
    expect(secondsLeft(10_000, 0)).toBe(10);
    expect(secondsLeft(10_000, 9_001)).toBe(1);
    expect(secondsLeft(10_000, 10_000)).toBe(0);
    expect(secondsLeft(10_000, 12_000)).toBe(0);
  });

  it('wakes only at second boundaries and stops when time runs out', async () => {
    vi.setSystemTime(1000);
    const seen: (number | null)[] = [];
    function Clock() {
      seen.push(secondsLeft(2450, useCountdown(2450)));
      return null;
    }
    await act(() => render(h(Clock, null), root));
    const advance = (ms: number) =>
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    await advance(449);
    expect(seen).toEqual([2]);
    await advance(1);
    await advance(1000);
    await advance(5000);
    expect(seen).toEqual([2, 1, 0]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sleeps between turns, reschedules on a new deadline and cancels on unmount', async () => {
    vi.setSystemTime(1000);
    const seen: (number | null)[] = [];
    function Clock({ end }: { end: number | null }) {
      seen.push(secondsLeft(end, useCountdown(end)));
      return null;
    }
    const show = (end: number | null) => act(() => render(h(Clock, { end }), root));
    await show(null);
    expect(vi.getTimerCount()).toBe(0);
    await show(1100);
    await show(3500);
    await act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(seen).toEqual([null, 1, 3]);
    await show(null);
    expect(vi.getTimerCount()).toBe(0);
    await show(7000);
    expect(vi.getTimerCount()).toBe(1);
    await act(() => render(null, root));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('rules notices', () => {
  type R = { min: number; max: number };
  const lines = (r: R): [string, string][] => [
    ['ลงต่ำสุด', `${r.min}`],
    ['ลงสูงสุด', `${r.max}`],
  ];
  function Table({ rules, next }: { rules: R | undefined; next: R | null }) {
    useRulesNotice(rules, next, lines);
    return null;
  }
  /** The same table screen rendered again with these rules (a new rules object each time, as from the server). */
  const table = (rules: R | undefined, next: R | null) => act(() => render(h(Table, { rules, next }), root));

  it('says nothing for the rules the table started with, then names what changed when they change', async () => {
    await table(undefined, null);
    await table({ min: 10, max: 500 }, null);
    expect(texts()).toEqual([]);
    await table({ min: 10, max: 500 }, null);
    expect(texts()).toEqual([]);
    await table({ min: 20, max: 500 }, null);
    expect(texts()).toEqual(['กติกาวงเปลี่ยนแล้ว: ลงต่ำสุด 20']);
  });

  it('warns once about a change that starts with the next round', async () => {
    await table({ min: 10, max: 500 }, null);
    await table({ min: 10, max: 500 }, { min: 10, max: 900 });
    await table({ min: 10, max: 500 }, { min: 10, max: 900 });
    expect(texts()).toEqual(['ตาหน้ากติกาจะเปลี่ยน: ลงสูงสุด 900']);
  });
});
