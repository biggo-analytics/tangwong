import { DEFAULT_LOOK, type Me } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { me, navigate, route } from '../src/lib/store';
import { App } from '../src/ui/App';

const person: Me = { uid: 'user1', name: 'ต้น', look: DEFAULT_LOOK };
let root: HTMLElement;

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  navigate('/', true);
  me.value = undefined;
  vi.spyOn(api, 'providers').mockResolvedValue({});
  vi.spyOn(api, 'about').mockResolvedValue({ app: 'ตั้งวง', contact: null });
  vi.spyOn(api, 'links').mockResolvedValue([]);
  vi.spyOn(api, 'myHouses').mockResolvedValue({ uid: person.uid, houses: [], next: null });
});

afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  vi.restoreAllMocks();
  me.value = undefined;
  navigate('/', true);
});

function pendingSession() {
  let resolve!: (user: Me) => void;
  const loading = new Promise<Me>((done) => {
    resolve = done;
  });
  const finish = () =>
    act(async () => {
      resolve(person);
      await loading;
    });
  return { loading, finish };
}

async function start() {
  await act(() => render(h(App, null), root));
  await act(() => Promise.resolve());
}

async function retry() {
  const button = root.querySelector<HTMLButtonElement>('.notice-card button')!;
  expect(button.textContent).toBe('ลองอีกครั้ง');
  await act(() => button.click());
  await act(() => Promise.resolve());
}

it('offers a nickname instead of sign-in when no external providers are configured', async () => {
  vi.spyOn(api, 'me').mockResolvedValue(null);
  await start();
  const action = root.querySelector<HTMLButtonElement>('header button')!;
  expect(action.textContent).toBe('เริ่มต้น');
  await act(() => action.click());
  expect(document.activeElement).toBe(root.querySelector('[autocomplete=nickname]'));
});

it('keeps the invite on a failed session check and offers onboarding only after the server confirms no session', async () => {
  navigate('/h/abcdefghij?invite=abc', true);
  const check = vi.spyOn(api, 'me').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(null);
  await start();
  expect(me.value).toBeUndefined();
  expect(root.querySelector('[role="alert"]')).not.toBeNull();
  expect(root.querySelector('.onboard')).toBeNull();
  expect(root.querySelector('a[href="/privacy"]')).not.toBeNull();
  await retry();
  expect(check).toHaveBeenCalledTimes(2);
  expect(me.value).toBeNull();
  expect(root.querySelector('.onboard')?.textContent).toContain('มีคนชวนคุณเข้าบ้าน');
  expect(route.value).toEqual({ name: 'house', id: 'abcdefghij', invite: 'abc' });
});

it('retries in place and restores the active account without showing onboarding', async () => {
  const { loading, finish } = pendingSession();
  vi.spyOn(api, 'me').mockRejectedValueOnce(new Error('timeout')).mockReturnValueOnce(loading);
  await start();
  await retry();
  expect(root.querySelector('main [role="status"]')?.textContent).toContain('กำลังโหลด');
  expect(root.querySelector('button')).toBeNull();
  await finish();
  expect(me.value).toEqual(person);
  expect(root.querySelector('.home')?.textContent).toContain(person.name);
  expect(root.querySelector('.onboard')).toBeNull();
});

it('keeps privacy accessible even if the session check fails', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  vi.spyOn(api, 'me').mockRejectedValue(new Error('offline'));
  await start();
  await act(() => root.querySelector<HTMLAnchorElement>('a[href="/privacy"]')!.click());
  expect(root.querySelector('main.privacy h1')?.textContent).toBe('นโยบายความเป็นส่วนตัว');
  await act(() => navigate('/'));
  expect(root.querySelector('[role="alert"]')).not.toBeNull();
});

it('ignores a late response after an explicit sign-out', async () => {
  const { loading, finish } = pendingSession();
  vi.spyOn(api, 'me').mockReturnValue(loading);
  await start();
  await act(() => {
    me.value = null;
  });
  await finish();
  expect(me.value).toBeNull();
  expect(root.querySelector('.onboard')).not.toBeNull();
});

it('aborts on unmount and ignores a late response even if the transport did not cancel', async () => {
  const { loading, finish } = pendingSession();
  const check = vi.spyOn(api, 'me').mockReturnValue(loading);
  await start();
  const signal = check.mock.calls[0]![0]!;
  expect(signal.aborted).toBe(false);
  await act(() => render(null, root));
  expect(signal.aborted).toBe(true);
  await finish();
  expect(me.value).toBeUndefined();
});

it('explains a member-only event instead of creating an unrelated profile, but still accepts a real invitation', async () => {
  vi.spyOn(api, 'me').mockResolvedValue(null);
  navigate('/h/abcdefghij?event=123', true);
  await start();
  expect(root.textContent).toContain('เปิดนัดของสมาชิกบ้าน');
  expect(root.querySelector('[autocomplete=nickname]')).toBeNull();
  expect(location.search).toBe('?event=123');
  await act(() => navigate('/h/abcdefghij?invite=test&event=123', true));
  expect(root.querySelector('[autocomplete=nickname]')).not.toBeNull();
  expect(location.search).toContain('event=123');
});
