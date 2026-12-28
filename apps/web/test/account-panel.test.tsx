import { DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const host = document.createElement('div');
const profile = { uid: 'one', name: 'Pat', look: DEFAULT_LOOK };
const google = { id: 'g1', label: null, provider: 'google' as const, at: 1, email: 'work@example.org' };
const oldGoogle = { id: 'g2', label: 'Old', provider: 'google' as const, at: 2, email: null };
const line = { id: 'l1', label: null, provider: 'line' as const, at: 3, email: null };

const flush = () => act(() => new Promise<void>((ok) => setTimeout(ok, 0)));
const names = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((e) => e.textContent);

/** A fresh copy of the modules, because the offered sign-ins are fetched once per page load. */
async function setup(providers: Record<string, boolean>, links: unknown, onEdit = vi.fn()) {
  vi.resetModules();
  const { api } = await import('../src/lib/api');
  const { me } = await import('../src/lib/store');
  const { language } = await import('../src/lib/i18n');
  const { AccountPanel } = await import('../src/ui/AccountPanel');
  language.value = 'en';
  me.value = profile;
  vi.spyOn(api, 'providers').mockResolvedValue(providers);
  const list = vi.spyOn(api, 'links');
  if (links instanceof Error) list.mockRejectedValueOnce(links).mockResolvedValue([google]);
  else list.mockResolvedValue(links as never);
  await act(() => render(<AccountPanel name="Pat" portrait={<i class="por" />} onEdit={onEdit} />, host));
  await flush();
  return { api, onEdit };
}

beforeEach(() => document.body.append(host));
afterEach(async () => {
  await act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
});

it('has only the profile row when no sign-in is offered and none is linked', async () => {
  const { onEdit } = await setup({}, []);
  expect(host.querySelector('.nsgrp')).toBeNull();
  expect(host.textContent).not.toContain('We request your display name');
  await act(() => host.querySelector<HTMLButtonElement>('.nshero')!.click());
  expect(onEdit).toHaveBeenCalled();
});

it('offers the providers to link when nothing is linked yet, without the Google email hint for LINE alone', async () => {
  await setup({ line: true }, []);
  expect(host.textContent).toContain('This account works on this device.');
  expect(names(host, 'a.nsrow b')).toEqual(['Link with LINE']);
  expect(host.querySelector<HTMLAnchorElement>('a.nsrow')?.getAttribute('href')).toBe('/api/auth/line/start?next=%2F');
  expect(host.textContent).not.toContain('Change your email');
  expect(host.textContent).not.toContain('Security');
});

it('lists the linked sign-ins, asks twice before unlinking one of several and reminds how to change the email', async () => {
  const { api } = await setup({ google: true, line: true }, [google, oldGoogle, line]);
  const unlink = vi.spyOn(api, 'unlink').mockResolvedValue({ ok: true, left: 2 });
  vi.spyOn(api, 'me').mockResolvedValue(profile);
  expect(names(host, '.nsrow .bp-t b')).toContain('Account 1');
  expect(host.textContent).toContain('Google · work@example.org · Linked');
  expect(host.textContent).toContain('Sign in again to see your email address.');
  expect(names(host, 'a.nsrow b')).toEqual(['Also link with LINE', 'Also link with Google']);
  expect(host.textContent).toContain('Change your email');
  const first = host.querySelectorAll<HTMLButtonElement>('.nsrow .btn.sm')[0]!;
  await act(() => first.click());
  const confirm = host.querySelector<HTMLButtonElement>('.btn.stop')!;
  expect(confirm.textContent).toBe('Confirm unlink');
  expect(unlink).not.toHaveBeenCalled();
  await act(() => confirm.click());
  await flush();
  expect(unlink).toHaveBeenCalledWith('g1');
});

it('retries a failed load and signs out every device only after a second press', async () => {
  const { api } = await setup({ google: true }, new Error('offline'));
  expect(host.textContent).toContain('Could not load linked accounts. Try again.');
  await act(() => host.querySelector<HTMLButtonElement>('button.nsrow')!.click());
  await flush();
  expect(host.textContent).toContain('work@example.org');
  const out = vi.spyOn(api, 'logoutAll').mockRejectedValue(new Error('offline'));
  const press = host.querySelector<HTMLButtonElement>('[aria-label="Sign out all devices"]')!;
  await act(() => press.click());
  expect(out).not.toHaveBeenCalled();
  expect(press.textContent).toBe('Confirm');
  await act(() => press.click());
  await flush();
  expect(out).toHaveBeenCalledTimes(1);
});

it('says it is loading while the linked sign-ins arrive', async () => {
  vi.resetModules();
  const { api } = await import('../src/lib/api');
  const { me } = await import('../src/lib/store');
  const { language } = await import('../src/lib/i18n');
  const { AccountPanel } = await import('../src/ui/AccountPanel');
  language.value = 'en';
  me.value = profile;
  vi.spyOn(api, 'providers').mockResolvedValue({ google: true });
  vi.spyOn(api, 'links').mockReturnValue(new Promise(() => {}));
  await act(() => render(<AccountPanel name="Pat" portrait={null} onEdit={() => {}} />, host));
  await flush();
  expect(host.querySelector('[role=status]')?.textContent).toBe('Loading…');
});
