import { render } from 'preact';
import { useRef } from 'preact/hooks';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { useOutsideClose } from '../src/ui/common';

const host = document.createElement('div');
document.body.append(host);
const onClose = vi.fn();

function Pop({ active }: { active: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(active, onClose, box);
  return (
    <div>
      <div ref={box} id="in">
        menu
      </div>
      <button type="button" id="out">
        elsewhere
      </button>
    </div>
  );
}
const press = (sel: string) =>
  document.querySelector(sel)!.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
const mount = async (active: boolean) => {
  act(() => render(<Pop active={active} />, host));
  await new Promise((r) => setTimeout(r, 5));
};

afterEach(() => {
  act(() => render(null, host));
  onClose.mockClear();
});

it('closes on a press outside the popup, not inside it', async () => {
  await mount(true);
  press('#in');
  expect(onClose).not.toHaveBeenCalled();
  press('#out');
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('does nothing while the popup is closed', async () => {
  await mount(false);
  press('#out');
  expect(onClose).not.toHaveBeenCalled();
});
