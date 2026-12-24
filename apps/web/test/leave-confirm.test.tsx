import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { route } from '../src/lib/store';
import { LeaveConfirm } from '../src/ui/LeaveConfirm';

const host = document.createElement('div');
document.body.append(host);
afterEach(() => act(() => render(null, host)));
const buttons = () => [...host.querySelectorAll('button')];
const named = (name: string) => buttons().find((b) => b.textContent === name) as HTMLButtonElement;

it('asks first, defaults to staying, and only leaves when confirmed', async () => {
  const close = vi.fn();
  route.value = { name: 'house', id: 'h1' } as never;
  const now = () => (route.value as { name: string }).name;
  await act(() => render(<LeaveConfirm onClose={close} />, host));
  const dialog = host.querySelector('[role="dialog"]');
  expect(dialog?.getAttribute('aria-label')).toBe('ออกจากบ้านนี้?');
  expect(host.textContent).toContain('ไมค์ กล้อง และการแชร์จอจะปิด');
  expect(named('อยู่ต่อ').hasAttribute('data-initial-focus')).toBe(true);
  expect(document.activeElement).toBe(named('อยู่ต่อ'));

  await act(() => named('อยู่ต่อ').click());
  expect(close).toHaveBeenCalledTimes(1);
  expect(now()).toBe('house');

  // Escape is the same as staying
  await act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect(close).toHaveBeenCalledTimes(2);
  expect(now()).toBe('house');

  await act(() => named('ออกจากบ้าน').click());
  expect(now()).toBe('home');
});
