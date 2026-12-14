import { gameById } from '@tangwong/games';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { parse } from 'valibot';
import { afterEach, expect, it, vi } from 'vitest';
import { INSTALLED } from '../src/games';
import { MoveRows } from '../src/games/board/MoveRows';

const root = document.createElement('div');
afterEach(async () => {
  await act(() => render(null, root));
});

// A new screen joins this contract automatically, including options supplied by a shared form.
for (const { module: game, screen } of INSTALLED) {
  it(`${game.id} can display the server defaults and send each segmented rule choice back to the server`, async () => {
    const r = game.rules.defaults;
    const set = vi.fn();
    await act(() => render(h(screen.rules.Form, { r, set }), root));
    expect(root.textContent?.trim()).toBeTruthy();
    expect(screen.rules.summary(r)).toBeTruthy();
    const groups = root.querySelectorAll('.rseg');
    for (const group of groups) {
      expect(group.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
      for (const button of group.querySelectorAll('button')) {
        set.mockClear();
        button.click();
        expect(set).toHaveBeenCalledTimes(1);
        const patch = set.mock.calls[0]![0];
        const rules = parse(gameById(game.id)!.rules.schema, { ...r, ...patch });
        expect(rules).toMatchObject(patch);
        if (button.getAttribute('aria-pressed') === 'true') expect(rules).toEqual(r);
      }
    }
  });
}

it('pairs moves by turn and highlights only the most recent move, including after a new game', async () => {
  const draw = (moves: string[]) => act(() => render(h(MoveRows, { moves }), root));
  await draw(['e4', 'e5', 'Nf3']);
  expect(root.querySelectorAll('li')).toHaveLength(2);
  expect(root.querySelectorAll('li:last-child i')).toHaveLength(1);
  expect(root.querySelector('.cur')?.textContent).toBe('Nf3');
  await draw(['e4', 'e5', 'Nf3', 'Nc6']);
  expect(root.querySelectorAll('.cur')).toHaveLength(1);
  expect(root.querySelector('.cur')?.textContent).toBe('Nc6');
  await draw([]);
  expect(root.querySelectorAll('li')).toHaveLength(0);
});
