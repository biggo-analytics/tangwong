import type { SpyView } from '@tangwong/games';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SpyTable } from '../src/games/spy/Table';
import { FakeWebSocket } from './fake-ws';

/* The screen while a caught spy still has the last guess: the table keeps the round in `play` and sets `caught`. */

let root: HTMLElement;
beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })),
  );
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  vi.unstubAllGlobals();
});

const seat = (i: number, name: string) => ({ id: `u${i}`, name, bot: null, score: 0 });
const view = (you: number, over: Partial<SpyView> = {}): SpyView => ({
  phase: 'play',
  round: 1,
  rules: { locations: 20, minutes: 8 },
  next: null,
  you,
  seats: [seat(0, 'ก'), seat(1, 'ข'), seat(2, 'ค'), null, null, null, null, null],
  deadline: Date.now() + 40_000,
  left: null,
  set: ['hospital', 'school', 'bank'],
  card: you === 1 ? { spy: true } : { spy: false, location: 'hospital', role: 0 },
  vote: null,
  tried: [],
  caught: null,
  result: null,
  ...over,
});

async function show(v: SpyView) {
  const props = {
    houseId: 'abcdefghij',
    table: 'spy-1',
    onClose: vi.fn(),
    onChips: vi.fn(),
    openRules: vi.fn(),
    house: { roster: { value: [] } },
  } as unknown as Parameters<typeof SpyTable>[0];
  await act(() => render(h(SpyTable, props), root));
  const ws = FakeWebSocket.instances.at(-1)!;
  ws.open();
  await act(() => {
    ws.receive({ v: 1, t: 'welcome', you: `u${v.you}` });
    ws.receive({ v: 1, t: 'state', view: v });
  });
  return ws;
}
const accuse = () => [...root.querySelectorAll('button')].filter((b) => b.textContent?.includes('กล่าวหา'));

it('while nobody is caught the screen is as before: an accuse button and no caught card', async () => {
  await show(view(0));
  expect(root.querySelector('[data-kind="caught"]')).toBeNull();
  // the footer is drawn twice (in the column and above the chat), CSS shows one
  expect(accuse().length).toBeGreaterThan(0);
});

it('everyone else sees who was caught with the clock, what happens next, and no accuse button', async () => {
  await show(view(0, { caught: 1 }));
  const card = root.querySelector('[data-kind="caught"]')!;
  expect(card.textContent).toContain('จับได้แล้ว! ข คือสายลับ');
  expect(card.textContent).toMatch(/0:\d\d/);
  expect(card.textContent).toContain('ทายถูก สายลับชนะ · ทายผิดหรือหมดเวลา ทุกคนชนะ');
  expect(accuse()).toHaveLength(0);
  // the place is still secret to the others' screen as a card, never revealed in the card
  expect(card.textContent).not.toContain('โรงพยาบาล');
});

it('the caught spy sees the card too, and the guess list opens by itself and sends the guess', async () => {
  const ws = await show(view(1, { caught: 1 }));
  expect(root.querySelector('[data-kind="caught"]')!.textContent).toContain('จับได้แล้ว! คุณ คือสายลับ');
  expect(accuse()).toHaveLength(0);
  // guess mode: places are chosen, not crossed out
  const school = root.querySelector<HTMLButtonElement>('[data-loc="school"]')!;
  expect(school.getAttribute('aria-pressed')).toBe('false');
  await act(() => school.click());
  expect(school.getAttribute('aria-pressed')).toBe('true');
  const confirm = [...root.querySelectorAll('button')].find((b) => b.textContent === 'ยืนยันเดา')!;
  await act(() => confirm.click());
  expect(ws.sent.map((s) => JSON.parse(String(s)))).toContainEqual({ v: 1, t: 'guess', location: 'school' });
});

it('a person who only watches sees the caught card as well', async () => {
  await show(view(0, { you: null, card: null, caught: 1 }));
  expect(root.querySelector('[data-kind="caught"]')!.textContent).toContain('จับได้แล้ว! ข คือสายลับ');
});
