import { signal } from '@preact/signals';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, api } from '../src/lib/api';
import * as shrink from '../src/lib/shrink-image';
import { knownHouses, me, toasts } from '../src/lib/store';
import { Support } from '../src/modules/support';
import { GAME_ENTRIES } from '../src/ui/Games';
import { BreakModal, HelpModal } from '../src/ui/HouseHelp';
import { HouseTitle, ManageMenu } from '../src/ui/HouseTools';

const host = document.createElement('div');
const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!;
const click = (selector: string) =>
  act(async () => {
    button(selector).click();
    await Promise.resolve();
  });
beforeEach(() => {
  document.body.append(host);
});
afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  localStorage.clear();
  me.value = null;
  knownHouses.value = [];
  toasts.value = [];
  vi.restoreAllMocks();
});

it('keeps an unsent draft, rejects duplicate submits, then displays a receipt without attaching other data', async () => {
  const report = vi
    .spyOn(api, 'report')
    .mockRejectedValueOnce(new ApiError(503, 'feature_paused'))
    .mockResolvedValue({ id: 'receipt' });
  await act(() => render(<Support />, host));
  await click('button');
  const send = () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };
  const details = host.querySelector('textarea')!;
  expect(button('[type=submit]').disabled).toBe(true);
  await act(send);
  expect(report).not.toHaveBeenCalled();
  await act(() => {
    const category = host.querySelector('select')!;
    category.value = 'privacy';
    category.dispatchEvent(new Event('change', { bubbles: true }));
    details.value = '   request   ';
    details.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    send();
    send();
    await Promise.resolve();
  });
  expect(report).toHaveBeenCalledExactlyOnceWith('privacy', 'request');
  expect(host.querySelector('[role=alert]')?.textContent).toContain('ชั่วคราว');
  expect(details.value.trim()).toBe('request');
  await click('.m-head button');
  await click('button');
  expect(host.querySelector('select')!.value).toBe('privacy');
  await act(async () => {
    send();
    await Promise.resolve();
  });
  expect(host.querySelector('[role=status]')?.textContent).toContain('receipt');
  await click('.m-head button');
  await click('button');
  expect(host.querySelector('textarea')?.value).toBe('');
});

it('attaches up to three shrunk pictures, lets one go, and says when one could not be sent', async () => {
  const urls: string[] = [];
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => `blob:x${urls.push('u')}`, revokeObjectURL: vi.fn() }),
  );
  const shrunk = vi
    .spyOn(shrink, 'shrinkImage')
    .mockImplementation(async () => new Blob(['j'], { type: 'image/jpeg' }));
  vi.spyOn(api, 'report').mockResolvedValue({ id: 'r1' });
  const images = vi
    .spyOn(api, 'reportImage')
    .mockResolvedValueOnce({ data: {}, status: 201 } as never)
    .mockRejectedValueOnce(new ApiError(429, 'report_limit'));
  await act(() => render(<Support />, host));
  await click('button');
  const pickButton = () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'เลือกรูปจากเครื่อง');
  const choose = async (n: number) => {
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
    const files = Array.from({ length: n }, (_, i) => new File(['x'], `${i}.png`, { type: 'image/png' }));
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r));
    });
  };
  await act(() => {
    const category = host.querySelector('select')!;
    category.value = 'idea';
    category.dispatchEvent(new Event('change', { bubbles: true }));
    const details = host.querySelector('textarea')!;
    details.value = 'ขอปุ่มใหม่';
    details.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await choose(5);
  // five picked, three taken; the picker goes away when it is full
  expect(shrunk).toHaveBeenCalledTimes(3);
  expect(host.querySelectorAll('.support-shots li')).toHaveLength(3);
  expect(pickButton()).toBeUndefined();
  await click('.support-shots li button');
  expect(host.querySelectorAll('.support-shots li')).toHaveLength(2);
  expect(pickButton()).toBeDefined();
  // a file the browser cannot read is refused with a message and adds nothing
  shrunk.mockRejectedValueOnce(new Error('bad'));
  await choose(1);
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(host.querySelectorAll('.support-shots li')).toHaveLength(2);
  await act(async () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r));
  });
  expect(images).toHaveBeenCalledTimes(2);
  expect(host.querySelector('[role=status]')?.textContent).toContain('r1');
  expect(host.querySelector('[role=status]')?.textContent).toContain('1');
});

it('shows the installed games, restores the last valid help tab, and ignores an obsolete selection', async () => {
  localStorage.setItem('tw-help-tab', '"unknown"');
  const mount = () => act(() => render(<HelpModal onClose={vi.fn()} />, host));
  await mount();
  for (const label of ['เริ่มต้น', 'คุยกัน', 'บ้านและห้อง', 'เกม']) {
    await click(`[role=tab][aria-label="${label}"]`);
    expect(button('[role=tab][aria-selected=true]').getAttribute('aria-label')).toBe(label);
    expect(host.querySelector('[role=tabpanel]')).toBeTruthy();
  }
  expect([...host.querySelectorAll('.help-game b')].map((el) => el.textContent)).toEqual(
    GAME_ENTRIES.map((e) => e.name),
  );
  await act(() => render(null, host));
  await mount();
  expect(button('[role=tab][aria-selected=true]').getAttribute('aria-label')).toBe('เกม');
});

it('persists the chosen interval and separates taking a break from dismissing the prompt', async () => {
  const onBreak = vi.fn(),
    onClose = vi.fn();
  await act(() => render(<BreakModal onBreak={onBreak} onClose={onClose} />, host));
  await click('fieldset button:last-child');
  expect(localStorage.getItem('tw-break')).toBe('0');
  await click('.breakc-acts button');
  expect(onClose).toHaveBeenCalledOnce();
  expect(onBreak).not.toHaveBeenCalled();
  await click('.breakc-acts .primary');
  expect(onBreak).toHaveBeenCalledOnce();
});

it('only offers permitted actions, dismisses the tools menu and invokes the selected action once', async () => {
  const action = { label: 'first', icon: 'gear', hint: 'first action', run: vi.fn() };
  const other = { ...action, label: 'second', run: vi.fn() };
  await act(() => render(<ManageMenu acts={[false]} />, host));
  expect(host.textContent).toBe('');
  await act(() => render(<ManageMenu acts={[action, false]} />, host));
  await click('button');
  expect(action.run).toHaveBeenCalledOnce();
  await act(() => render(<ManageMenu acts={[action, other]} />, host));
  await click('button');
  await act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  expect(host.querySelector('[role=menu]')).toBeNull();
  await click('button');
  await act(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  });
  expect(host.querySelector('[role=menu]')).toBeNull();
  await click('button');
  await click('[role=menuitem]:last-child');
  expect(other.run).toHaveBeenCalledOnce();
  expect(host.querySelector('[role=menu]')).toBeNull();
});

it('allows only the owner to rename and preserves the last visit on retry', async () => {
  me.value = { uid: 'abc', name: 'Owner', look: DEFAULT_LOOK };
  const editing = signal(false);
  const id = '1234567890';
  const mount = (role: string) =>
    act(() => render(<HouseTitle id={id} role={role} name="old" editing={editing} />, host));
  await mount('member');
  expect(host.querySelector('button')).toBeNull();
  await mount('owner');
  await click('button');
  expect(button('[type=submit]').disabled).toBe(true);
  await act(() => {
    host.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(editing.value).toBe(false);
  await click('button');
  const field = host.querySelector('input')!;
  await act(() => {
    field.value = ' next ';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  knownHouses.value = [{ id, name: 'old', role: 'owner', at: 123 }];
  const rename = vi
    .spyOn(api, 'renameHouse')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ house: { id, name: 'next', owner: 'abc', created: 1 } });
  await click('[type=submit]');
  expect(editing.value).toBe(true);
  expect(knownHouses.value[0]?.name).toBe('old');
  await click('[type=submit]');
  expect(rename).toHaveBeenLastCalledWith(id, 'next');
  expect(knownHouses.value[0]).toEqual({ id, name: 'next', role: 'owner', at: 123 });
  expect(editing.value).toBe(false);
});

it('never stores a late rename or shows the result to a different account', async () => {
  const editing = signal(true);
  const role = 'owner';
  const id = '1234567890';
  me.value = { uid: 'abc', name: 'Owner', look: DEFAULT_LOOK };
  const rename = vi.spyOn(api, 'renameHouse').mockImplementation(async () => {
    me.value = { uid: 'second', name: 'Other', look: DEFAULT_LOOK };
    return { house: { id, name: 'private', owner: 'abc', created: 1 } };
  });
  await act(() => render(<HouseTitle id={id} role={role} name="old" editing={editing} />, host));
  await act(() => {
    const field = host.querySelector('input')!;
    field.value = 'private';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('[type=submit]');
  expect(rename).toHaveBeenCalledOnce();
  expect(knownHouses.value).toEqual([]);
  expect(localStorage.getItem('tw-houses-second')).toBeNull();
  expect(toasts.value).toEqual([]);
});
