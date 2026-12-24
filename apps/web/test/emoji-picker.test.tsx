import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { EmojiPicker, recentKey } from '../src/ui/ChatActions';
import emojis from '../src/ui/emoji-catalog.json';
import { emojiCatalog } from '../src/ui/emoji-data';

const host = document.createElement('div');
const pick = vi.fn();
const mount = () => act(() => render(<EmojiPicker uid="me" x={0} y={0} onPick={pick} onClose={vi.fn()} />, host));
const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click());

afterEach(() => {
  act(() => render(null, host));
  emojiCatalog.value = undefined;
  localStorage.removeItem(recentKey('me'));
  vi.unstubAllGlobals();
  pick.mockClear();
});

it('keeps quick reactions and recents during a failed load, then retries the existing search', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(Response.json([{ id: 'empty' }]))
    .mockResolvedValueOnce(Response.json(emojis));
  vi.stubGlobal('fetch', fetcher);
  localStorage.setItem(recentKey('me'), JSON.stringify(['🥭']));
  await mount();
  await expect.poll(() => host.textContent).toContain('ลองอีกครั้ง');
  click('[aria-label="ใช้ล่าสุด"]');
  click('.egrid [aria-label="🥭"]');
  click('.eqk [aria-label="👍"]');
  expect(pick.mock.calls).toEqual([['🥭'], ['👍']]);
  const input = host.querySelector<HTMLInputElement>('[aria-label="ค้นหาอีโมจิ"]')!;
  act(() => {
    input.value = 'มะม่วง';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  click('.escroll .btn');
  await expect.poll(() => emojiCatalog.peek()).toBeNull();
  await expect.poll(() => host.textContent).toContain('ลองอีกครั้ง');
  click('.escroll .btn');
  await expect.poll(() => host.querySelector('.egrid')?.textContent).toBe('🥭');
  expect(input.value).toBe('มะม่วง');
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it('shares a pending request and reuses the complete catalog when the picker reopens', async () => {
  let release!: (response: Response) => void;
  const request = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const fetcher = vi.fn(() => request);
  vi.stubGlobal('fetch', fetcher);
  await mount();
  expect(host.querySelector('[role=status]')?.textContent).toContain('กำลังโหลด');
  act(() => render(null, host));
  await mount();
  release(Response.json(emojis));
  await expect.poll(() => host.querySelectorAll('[role=tab]').length).toBe(emojis.length);
  click('[aria-label="อาหาร"]');
  expect(host.querySelector('.ecat')?.textContent).toBe('อาหาร');
  expect(host.querySelectorAll('.egrid button')).toHaveLength(51);
  act(() => render(null, host));
  await mount();
  expect(host.querySelector('.ecat')?.textContent).toBe('ไทย ๆ');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
