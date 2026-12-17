import type { TableSummary } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { TableHeader } from '../src/games/kit/TableHeader';
import { TableContext, Watchers } from '../src/games/kit/Watchers';
import type { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';

/* "ดูอยู่": up to three faces of the people with the table open and no seat, "+N" for the rest, never me. */

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  me.value = { uid: 'me', name: 'ฉัน' } as never;
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  me.value = undefined;
});

const w = (n: number) => ({ uid: `u${n}`, name: `เพื่อน${n}` });
const summary = (watchers?: { uid: string; name: string }[]) =>
  ({ name: 'โต๊ะ', rules: {}, watchers }) as unknown as TableSummary;
const ctx = (talking: string[] = []) =>
  ({
    house: { roster: { value: [] } } as unknown as HouseSession,
    voice: { mic: { value: false }, toggleMic() {}, stateOf: (u: string) => (talking.includes(u) ? 'talk' : 'idle') },
  }) as never;
const show = (s: TableSummary, talking: string[] = []) =>
  act(() => render(h(TableContext.Provider, { value: ctx(talking), children: h(Watchers, { summary: s }) }), root));

it('draws nothing when nobody watches', async () => {
  await show(summary());
  expect(root.querySelector('.t-watch')).toBeNull();
  await show(summary([]));
  expect(root.querySelector('.t-watch')).toBeNull();
});

it('shows up to three faces and counts the rest', async () => {
  await show(summary([w(1), w(2), w(3)]));
  expect(root.querySelectorAll('.t-w')).toHaveLength(3);
  expect(root.querySelector('.t-more')).toBeNull();
  await show(summary([w(1), w(2), w(3), w(4), w(5)]));
  expect(root.querySelectorAll('.t-w')).toHaveLength(3);
  expect(root.querySelector('.t-more')?.textContent).toBe('+2');
  expect(root.querySelector('.t-watch')?.getAttribute('aria-label')).toContain('ดูอยู่ 5 คน');
});

it('never counts or shows me', async () => {
  await show(summary([{ uid: 'me', name: 'ฉัน' }, w(1)]));
  expect(root.querySelectorAll('.t-w')).toHaveLength(1);
  expect(root.querySelector('.t-watch')?.getAttribute('aria-label')).toContain('ดูอยู่ 1 คน');
  await show(summary([{ uid: 'me', name: 'ฉัน' }]));
  expect(root.querySelector('.t-watch')).toBeNull();
});

it('rings the face of whoever is talking', async () => {
  await show(summary([w(1), w(2)]), ['u2']);
  expect(root.querySelector('[data-uid="u1"]')?.classList.contains('talking')).toBe(false);
  expect(root.querySelector('[data-uid="u2"]')?.classList.contains('talking')).toBe(true);
});

it('sits in the top bar of every table, in the tools next to the rules button', async () => {
  const props = {
    title: 't',
    summary: summary([w(1)]),
    sub: 's',
    pending: false,
    offline: false,
    backLabel: 'b',
    onBack() {},
    openRules() {},
  };
  await act(() => render(h(TableContext.Provider, { value: ctx(), children: h(TableHeader, props) }), root));
  expect(root.querySelector('.t-tools .t-watch')).not.toBeNull();
});
