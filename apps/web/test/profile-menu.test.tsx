import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { language } from '../src/lib/i18n';
import { me } from '../src/lib/store';
import { ProfileMenu, signInLine } from '../src/ui/ProfileMenu';

const host = document.createElement('div');
const profile = { uid: 'one', name: 'Pat', look: DEFAULT_LOOK };
const g1 = { id: 'g1', label: null, provider: 'google' as const, at: 1, email: 'first@example.com' };
const g2 = { id: 'g2', label: null, provider: 'google' as const, at: 2, email: 'second@example.com' };
const line = { id: 'l1', label: null, provider: 'line' as const, at: 3, email: null };
const go = { profile: vi.fn(), account: vi.fn(), out: vi.fn() };

const flush = () => act(() => new Promise<void>((ok) => setTimeout(ok, 0)));
const trigger = () => host.querySelector<HTMLButtonElement>('button[aria-haspopup=menu]')!;
const rows = () => [...host.querySelectorAll<HTMLElement>('[role=menuitem]')];
const mount = () =>
  act(() =>
    render(
      <ProfileMenu
        name="Pat"
        portrait={<i class="por" />}
        onProfile={go.profile}
        onAccount={go.account}
        onSignOut={go.out}
      />,
      host,
    ),
  );
const open = async () => {
  await act(() => trigger().click());
  await flush();
};

beforeEach(() => {
  document.body.append(host);
  me.value = profile;
  language.value = 'en';
  vi.spyOn(api, 'links').mockResolvedValue([]);
  for (const f of Object.values(go)) f.mockClear();
});
afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
  me.value = undefined;
  language.value = 'th';
});

it('says nothing about the sign-in until the menu is opened, then shows the first e-mail and the other accounts', async () => {
  vi.mocked(api.links).mockResolvedValue([g1, g2, line]);
  await mount();
  expect(api.links).not.toHaveBeenCalled();
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  await open();
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('.acm-head')?.textContent).toContain('first@example.com · 2 more');
  expect(rows().map((r) => r.querySelector('b')?.textContent)).toEqual(['Profile', 'My account', 'Sign out']);
  expect(document.activeElement).toBe(rows()[0]);
});

it('names the provider when no e-mail is linked, and nothing at all without a link', async () => {
  expect(signInLine(null)).toBe('');
  language.value = 'en';
  expect(signInLine([line])).toBe('Signed in with LINE');
  expect(signInLine([g1])).toBe('first@example.com');
  vi.mocked(api.links).mockResolvedValue([]);
  await mount();
  await open();
  expect(host.querySelector('.acm-head small')).toBeNull();
});

it('runs the chosen row and closes the menu', async () => {
  await mount();
  await open();
  await act(() => rows()[1]!.click());
  expect(go.account).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[role=menu]')).toBeNull();
  await open();
  await act(() => rows()[0]!.click());
  expect(go.profile).toHaveBeenCalledTimes(1);
  await open();
  await act(() => rows()[2]!.click());
  expect(go.out).toHaveBeenCalledTimes(1);
});

it('moves with the arrow keys, wraps around, and closes with Escape giving the focus back', async () => {
  await mount();
  await open();
  const key = (k: string) =>
    act(() => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    });
  await key('ArrowDown');
  expect(document.activeElement).toBe(rows()[1]);
  await key('End');
  expect(document.activeElement).toBe(rows()[2]);
  await key('ArrowDown');
  expect(document.activeElement).toBe(rows()[0]);
  await key('ArrowUp');
  expect(document.activeElement).toBe(rows()[2]);
  await key('Home');
  expect(document.activeElement).toBe(rows()[0]);
  await key('Escape');
  expect(host.querySelector('[role=menu]')).toBeNull();
  expect(document.activeElement).toBe(trigger());
});

it('closes on a press outside and when tabbing out', async () => {
  await mount();
  await open();
  await act(() => {
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  });
  expect(host.querySelector('[role=menu]')).toBeNull();
  await open();
  await act(() => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  });
  expect(host.querySelector('[role=menu]')).toBeNull();
});

it('forgets the linked accounts of the previous person', async () => {
  vi.mocked(api.links).mockResolvedValueOnce([g1]).mockResolvedValue([line]);
  await mount();
  await open();
  expect(host.querySelector('.acm-head small')?.textContent).toBe('first@example.com');
  await act(() => {
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  });
  me.value = { ...profile, uid: 'two' };
  await flush();
  await open();
  expect(host.querySelector('.acm-head small')?.textContent).toBe('Signed in with LINE');
});
