import {
  applyStumps,
  CLAIM_AFTER_MS,
  createStumps,
  STUMPS_REVEAL_MS,
  type StumpsAction,
  seededRng,
  viewStumps,
} from '@tangwong/games';
import type { TableSummary } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import type { HouseSession } from '../src/games/kit';
import { StumpsTable } from '../src/games/stumps/Table';
import { FakeWebSocket } from './fake-ws';

const root = document.createElement('div');
afterEach(async () => {
  await act(() => render(null, root));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeWebSocket.instances = [];
});

async function openTable(summary?: TableSummary) {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeWebSocket);
  const props = {
    houseId: 'abcdefghij',
    table: 'stp-1',
    house: { roster: { value: [] } } as unknown as HouseSession,
    summary,
    onClose: vi.fn(),
    onChips: vi.fn(),
    openRules: vi.fn(),
  };
  await act(() => render(h(StumpsTable, props), root));
  const ws = FakeWebSocket.instances.at(-1)!;
  ws.open();
  ws.receive({ v: 1, t: 'welcome', you: 'p0' });
  let state = createStumps({ seconds: 0 });
  const rng = seededRng(1);
  const play = (a: StumpsAction) => {
    const r = applyStumps(state, a, { rng, now: Date.now() });
    if (!r.ok) throw new Error(r.code);
    state = r.state;
  };
  const show = () => act(() => ws.receive({ v: 1, t: 'state', view: viewStumps(state, 'p0') }));
  for (const seat of [0, 1, 2]) play({ t: 'sit', seat, id: `p${seat}`, name: `ผู้เล่น${seat}`, chips: 0, bot: null });
  const start = async () => {
    play({ t: 'start', id: 'p0' });
    await show();
  };
  await start();
  const turn = () => {
    for (const id of ['p0', 'p1', 'p2']) play({ t: 'pick', id, k: 'stump', n: 0 });
  };
  return { ws, start, turn, show, over: () => state.phase === 'over' };
}

it.each([2100, 4000])('reveals cards and history after a rematch started %i ms after the last pick', async (pause) => {
  const table = await openTable();
  for (let i = 0; i < 60 && !table.over(); i++) table.turn();
  expect(table.over()).toBe(true);
  await table.show();
  expect(root.querySelectorAll('[data-card]')).toHaveLength(3);
  await act(() => {
    vi.advanceTimersByTime(pause);
  });
  await table.start();
  table.turn();
  await table.show();
  expect(root.querySelectorAll('[data-card]')).toHaveLength(3);
  await act(() => {
    vi.advanceTimersByTime(STUMPS_REVEAL_MS);
  });
  expect(root.querySelector('[data-hist]')?.textContent).toContain('ผลรอบที่ 1');
});

it('offers the clock when any opponent has been away long enough and sends only the host claim', async () => {
  const players = [
    { name: 'ก', uid: 'p1', bot: false, awayAt: Date.now() - 1000 },
    { name: 'ข', uid: 'p2', bot: false, awayAt: Date.now() - CLAIM_AFTER_MS - 1000 },
  ];
  const { ws } = await openTable({ players } as TableSummary);
  const button = Array.from(root.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('จับเวลารอบละ 15 วินาที'),
  );
  expect(button).toBeDefined();
  button!.click();
  expect(JSON.parse(String(ws.sent.at(-1)))).toEqual({ v: 1, t: 'claimWin' });
});

it('shows my faded card the moment I tap, while the last round is still being revealed', async () => {
  const table = await openTable();
  table.turn();
  await table.show();
  expect(root.querySelectorAll('[data-card]')).toHaveLength(3);
  const ghost = () => root.querySelector<HTMLElement>('.stp-card.ghost');
  expect(ghost()).toBeNull();
  const stump = Array.from(root.querySelectorAll('button')).find((b) =>
    b.getAttribute('aria-label')?.startsWith('ตอ 2'),
  )!;
  await act(() => stump.click());
  // no answer from the table yet
  expect(ghost()).not.toBeNull();
  expect(stump.getAttribute('aria-pressed')).toBe('true');
  expect(JSON.parse(String(table.ws.sent.at(-1)))).toEqual({ v: 1, t: 'pick', k: 'stump', n: 1 });
  // drawn above the revealed cards
  const cards = Array.from(root.querySelectorAll('[data-card]'));
  expect(cards.at(-1)).toBe(ghost());
  // a tap the table never takes is not left on screen
  await act(() => {
    vi.advanceTimersByTime(3000);
  });
  expect(ghost()).toBeNull();
  expect(stump.getAttribute('aria-pressed')).toBe('false');
});
