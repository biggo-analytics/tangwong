import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { language } from '../src/lib/i18n';
import { seededLz } from '../src/lib/look-lz';
import { me } from '../src/lib/store';
import { NewLook } from '../src/ui/NewLook';

const host = document.createElement('div');
const classic = { uid: 'old-timer', name: 'Pat', look: DEFAULT_LOOK };
// the part pictures never load here: fail at once
class NoPicture {
  onerror: (() => void) | null = null;
  set src(_: string) {
    queueMicrotask(() => this.onerror?.());
  }
}
const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === name);
const click = (name: string) =>
  act(async () => {
    expect(button(name), name).toBeDefined();
    button(name)!.click();
    await new Promise((ok) => setTimeout(ok, 0));
  });
const mount = () => act(() => render(<NewLook />, host));

beforeEach(() => {
  vi.stubGlobal('Image', NoPicture);
  localStorage.clear();
  language.value = 'th';
  document.body.append(host);
  me.value = classic;
});
afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  me.value = undefined;
});

it('shows the character everyone else already sees, to someone on the classic figure', async () => {
  await mount();
  expect(host.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('ตัวละครแบบใหม่ของคุณ');
  expect(button('ใช้ตัวนี้')).toBeDefined();
  expect(button('สุ่มใหม่')).toBeDefined();
  expect(button('แต่งเอง')).toBeDefined();
});

it('does not show to someone who already has a layered look', async () => {
  me.value = { ...classic, look: { ...DEFAULT_LOOK, lz: seededLz('x') } };
  await mount();
  expect(host.querySelector('[role=dialog]')).toBeNull();
});

it('saves the character shown, with the nearest classic fields', async () => {
  const save = vi.spyOn(api, 'saveMe').mockImplementation(async (name, look) => ({ ...classic, name, look }));
  await mount();
  await click('ใช้ตัวนี้');
  expect(save).toHaveBeenCalledWith(
    'Pat',
    expect.objectContaining({ lz: seededLz('old-timer'), pattern: 'none', skin: expect.any(Number) }),
  );
  expect(host.querySelector('[role=dialog]')).toBeNull();
  expect(me.value?.look.lz).toEqual(seededLz('old-timer'));
});

it('rerolls to another character, and saves that one', async () => {
  const save = vi.spyOn(api, 'saveMe').mockImplementation(async (name, look) => ({ ...classic, name, look }));
  await mount();
  await click('สุ่มใหม่');
  await click('ใช้ตัวนี้');
  const saved = save.mock.calls[0]![1];
  expect(saved.lz).toEqual(seededLz('old-timer', 1));
  expect(saved.lz).not.toEqual(seededLz('old-timer'));
});

it('closing it keeps the seeded character, saves nothing and does not come back', async () => {
  const save = vi.spyOn(api, 'saveMe');
  await mount();
  await act(() => {
    expect(document.activeElement).toBe(host.querySelector('[role=dialog]'));
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(host.querySelector('[role=dialog]')).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(localStorage.getItem('tw-lz-seen')).toBe('1');
  await act(() => render(null, host));
  await mount();
  expect(host.querySelector('[role=dialog]')).toBeNull();
});

it('opens the profile editor from the dialog, starting from the seeded character', async () => {
  await mount();
  await click('แต่งเอง');
  expect(host.querySelector('[autocomplete=nickname]')).not.toBeNull();
  expect(button('Classic')).toBeUndefined();
  expect(host.querySelector('[role=tablist]')).not.toBeNull();
});

it('saves nothing when the account changes while the pictures are read', async () => {
  const save = vi.spyOn(api, 'saveMe');
  await mount();
  await act(async () => {
    button('ใช้ตัวนี้')!.click();
    me.value = null;
    await new Promise((ok) => setTimeout(ok, 0));
  });
  expect(save).not.toHaveBeenCalled();
});

it('keeps the rerolled character when opening and saving the editor', async () => {
  const save = vi.spyOn(api, 'saveMe').mockImplementation(async (name, look) => ({ ...classic, name, look }));
  await mount();
  await click('สุ่มใหม่');
  await click('แต่งเอง');
  await click('บันทึก');
  expect(save).toHaveBeenCalledWith('Pat', expect.objectContaining({ lz: seededLz('old-timer', 1) }));
});

it('can dismiss the dialog on a touch screen without changing the saved character', async () => {
  const save = vi.spyOn(api, 'saveMe');
  await mount();
  await click('ปิด');
  expect(host.querySelector('[role=dialog]')).toBeNull();
  expect(save).not.toHaveBeenCalled();
});
