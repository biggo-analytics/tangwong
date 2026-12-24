import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/shrink-image', async (original) => {
  const real = await original<typeof import('../src/lib/shrink-image')>();
  return { ...real, shrinkImage: async (f: Blob) => f };
});

import { me } from '../src/lib/store';
import { SupportDialog } from '../src/modules/support';

const root = document.createElement('div');
document.body.append(root);
beforeEach(() => {
  me.value = { uid: 'u1', name: 'ก' } as never;
  let n = 0;
  URL.createObjectURL = () => `blob:test/${++n}`;
  URL.revokeObjectURL = () => {};
  act(() => render(<SupportDialog open onClose={() => {}} />, root));
});
afterEach(() => act(() => render(null, root)));

const png = (n: number) => new File([`x${n}`], `p${n}.png`, { type: 'image/png' });
/** A paste event with the given clipboard files/items; returns the event so a test can read defaultPrevented. */
const paste = (target: Element, files: File[], text = '') => {
  const e = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'clipboardData', {
    value: {
      files,
      items: [
        ...files.map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f })),
        ...(text ? [{ kind: 'string', type: 'text/plain', getAsFile: () => null }] : []),
      ],
    },
  });
  act(() => void target.dispatchEvent(e));
  return e;
};
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const thumbs = () => document.querySelectorAll('.support-shots li').length;

it('a pasted picture is attached and the paste is taken over', async () => {
  const e = paste(document.querySelector('textarea') as Element, [png(1)]);
  await settle();
  expect(e.defaultPrevented).toBe(true);
  expect(thumbs()).toBe(1);
});

it('a text paste is left to the textarea', async () => {
  const e = paste(document.querySelector('textarea') as Element, [], 'hello');
  await settle();
  expect(e.defaultPrevented).toBe(false);
  expect(thumbs()).toBe(0);
});

it('stops at three pictures, says so, and then leaves further pastes alone', async () => {
  const area = document.querySelector('textarea') as Element;
  paste(area, [1, 2, 3, 4, 5].map(png));
  await settle();
  expect(thumbs()).toBe(3);
  expect(document.querySelector('.support-drop')?.textContent).toContain('แนบครบ 3 รูปแล้ว');
  expect([...document.querySelectorAll('.support-drop button')].some((b) => b.textContent === 'เลือกรูปจากเครื่อง')).toBe(
    false,
  );
  const again = paste(area, [png(9)]);
  await settle();
  expect(again.defaultPrevented).toBe(false);
  expect(thumbs()).toBe(3);
});
