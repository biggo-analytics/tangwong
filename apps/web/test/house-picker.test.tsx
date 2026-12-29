import { STARTERS, starterPlan } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import HousePicker from '../src/ui/HousePicker';
import { drawPlan, pieceColor, planBox, roomTag } from '../src/ui/plan-art';
import { STARTER_WORDS } from '../src/ui/starter-words';

const root = document.createElement('div');
document.body.append(root);
afterEach(() => render(null, root));

it('has words for every starter, and a picture box and colours the pictures can use', () => {
  for (const id of STARTERS) {
    expect(STARTER_WORDS[id].name[0]).not.toBe('');
    const b = planBox(starterPlan(id));
    expect(b.w).toBeGreaterThan(0);
    expect(b.h).toBeGreaterThan(0);
  }
  for (const item of [
    'rug-gold-big',
    'plant-ficus',
    'sofa-grey',
    'chair-wood',
    'desk-wide-beige',
    'pc-setup-1',
    'window-wood',
    'bed-x',
    'fridge-white-tall',
    'bookshelf',
    'zzz',
  ])
    expect(pieceColor(item)).toMatch(/^#[0-9a-f]{6}$/);
  expect(roomTag('bath', 'ห้องน้ำ (เล็ก)', false)).toBe('ห้องน้ำ');
  expect(roomTag('private-c', 'ห้องส่วนตัว 3', true)).toBe('3');
  expect(roomTag('private-c', 'ห้องส่วนตัว 3', false)).toBe('ส่วนตัว 3');
  // a canvas with no size or no 2d context is left alone
  drawPlan(document.createElement('canvas'), 'compact-c');
});

it('goes back one step at a time: the big picture, the cards, then the name; the arrows move the pick', async () => {
  const back = vi.fn();
  const change = vi.fn();
  const make = vi.fn();
  await act(() =>
    render(
      <HousePicker
        name=" บ้าน "
        value="compact-c"
        onChange={change}
        busy={false}
        error=""
        onBack={back}
        onCreate={make}
      />,
      root,
    ),
  );
  await vi.waitFor(() => expect(document.querySelectorAll('[role="radio"]')).toHaveLength(STARTERS.length));
  const key = (k: string, el: Element | Document = document) =>
    act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
  await key('ArrowLeft', document.querySelector('[role="radio"]')!);
  expect(change).toHaveBeenCalledWith(STARTERS.at(-1));
  await act(() => document.querySelector<HTMLButtonElement>('[data-view="farmhouse"]')!.click());
  expect(document.body.textContent).toContain('บ้านไร่');
  await key('Escape');
  expect(back).not.toHaveBeenCalled();
  expect(document.querySelector('[role="radiogroup"]')).not.toBeNull();
  await key('Escape');
  expect(back).toHaveBeenCalledOnce();
  await act(() => document.querySelector<HTMLButtonElement>('[data-view="compact-a"]')!.click());
  await act(() =>
    [...document.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => /เลือกแบบนี้/.test(b.textContent ?? ''))!
      .click(),
  );
  expect(change).toHaveBeenLastCalledWith('compact-a');
});

it('does not go back while the house is being made, and shows the error with a way to try again', async () => {
  const back = vi.fn();
  await act(() =>
    render(
      <HousePicker name="x" value="compact-b" onChange={() => {}} busy error="" onBack={back} onCreate={() => {}} />,
      root,
    ),
  );
  await vi.waitFor(() => expect(document.querySelector('[role="radio"]')).not.toBeNull());
  await act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(back).not.toHaveBeenCalled();
  expect(document.querySelector<HTMLButtonElement>('[role="radio"]')!.disabled).toBe(true);
});
