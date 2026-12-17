import type { SpyView } from '@tangwong/games';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SpyTable } from '../src/games/spy/Table';
import { FakeWebSocket } from './fake-ws';

/* The list of possible places: tap a name to cross it out, tap the picture button to look at the place with a role. */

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
const view = (over: Partial<SpyView> = {}): SpyView => ({
  phase: 'play',
  round: 1,
  rules: { locations: 20, minutes: 8 },
  next: null,
  you: 0,
  seats: [seat(0, 'ก'), seat(1, 'ข'), seat(2, 'ค'), null, null, null, null, null],
  deadline: Date.now() + 40_000,
  left: null,
  set: ['hospital', 'school', 'bank'],
  card: { spy: false, location: 'bank', role: 3 },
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
const q = <T extends Element>(sel: string) => root.querySelector<T>(sel);
const click = (el: Element | null) => act(() => (el as HTMLElement).click());

it('opens a place with its six roles, the first role selected whatever the real card says', async () => {
  await show(view());
  expect(q('[data-peek]')).toBeNull();
  await click(q('[data-peek-btn="hospital"]'));
  const sheet = q('[data-peek="hospital"]')!;
  expect(sheet).not.toBeNull();
  const roles = [...sheet.querySelectorAll('.spy-peek-role')];
  expect(roles).toHaveLength(6);
  expect(roles.map((r) => r.getAttribute('aria-pressed'))).toEqual([
    'true',
    'false',
    'false',
    'false',
    'false',
    'false',
  ]);
  await click(roles[3]!);
  expect(q('[data-peek="hospital"] .spy-peek-role[aria-pressed="true"]')?.textContent).toBe('เภสัชกร');
});

it('does not cross the place out when the picture button is tapped, and the name still does', async () => {
  await show(view());
  await click(q('[data-peek-btn="school"]'));
  expect(q('[data-loc="school"]')?.getAttribute('aria-pressed')).toBe('false');
  await click(q('[data-loc="school"]'));
  expect(q('[data-loc="school"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(q('[data-peek="school"]')).not.toBeNull();
});

it('closes with the close button or by tapping the picture button again, and a new place restarts at the first role', async () => {
  await show(view());
  await click(q('[data-peek-btn="hospital"]'));
  await click(q('.spy-peek-role:nth-child(3)'));
  await click(q('.spy-peek-x'));
  expect(q('[data-peek]')).toBeNull();
  await click(q('[data-peek-btn="bank"]'));
  expect(q('[data-peek="bank"] .spy-peek-role[aria-pressed="true"]')?.textContent).toBe('พนักงานแคชเชียร์');
  await click(q('[data-peek-btn="bank"]'));
  expect(q('[data-peek]')).toBeNull();
});

it('draws the same for the spy, shows no place of its own, and keeps choosing in guess mode', async () => {
  await show(view({ card: { spy: true } }));
  await click(q('[data-peek-btn="bank"]'));
  expect(q('[data-peek="bank"]')).not.toBeNull();
  const btns = [...root.querySelectorAll('button')].filter((b) => b.textContent?.includes('เดาสถานที่'));
  await click(btns[0] ?? null);
  await click(q('[data-loc="school"]'));
  expect(q('[data-loc="school"]')?.getAttribute('aria-pressed')).toBe('true');
});
