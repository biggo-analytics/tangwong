import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { Modal } from '../src/ui/common';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('falls back to Thai on invalid settings and remembers the explicit choice', async () => {
  localStorage.setItem('tw-language', '"fr"');
  vi.resetModules();
  const { t, setLanguage } = await import('../src/lib/i18n');
  expect(t('ไทย', 'English')).toBe('ไทย');
  setLanguage('en');
  expect(t('ไทย', 'English')).toBe('English');
  vi.resetModules();
  expect((await import('../src/lib/i18n')).language.value).toBe('en');
});

it('tracks system scheme changes only while subscribed and using system mode', async () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media);
  localStorage.setItem('tw-mode', '"broken"');
  vi.resetModules();
  const { watchTheme, mode, theme, setMode } = await import('../src/lib/store');
  expect(theme.value).toBe('system');
  const stop = watchTheme();
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  expect(mode.value).toBe('night');
  setMode('day');
  media.dispatchEvent(new Event('change'));
  expect(mode.value).toBe('day');
  setMode('system');
  expect(mode.value).toBe('night');
  stop();
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  expect(mode.value).toBe('night');
});

it.each([
  { userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 TangWongApple/1' },
  { userAgent: 'Mozilla/5.0 (Macintosh) tangwongapple/1.0' },
  { userAgent: 'Mozilla/5.0 (iPhone)', standalone: true },
])('hides installation in an app window even if an install event arrives ($userAgent)', async (navigator) => {
  vi.stubGlobal('navigator', navigator);
  vi.resetModules();
  const { installApp, installPrompt, installed } = await import('../src/lib/store');
  expect(installed.value).toBe(true);
  dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
  expect(installPrompt.value).toBeNull();
  expect(installed.value).toBe(true);
  expect(await installApp()).toBe(false);
});

it('consumes a native install offer once and keeps a newer offer if the first prompt fails', async () => {
  vi.resetModules();
  const { installApp, installPrompt, installed } = await import('../src/lib/store');
  const next = Object.assign(new Event('beforeinstallprompt'), {
    prompt: async () => {},
    userChoice: Promise.resolve({ outcome: 'accepted' }),
  });
  const prompt = vi.fn(async () => {
    await Promise.resolve();
    dispatchEvent(next);
    throw new Error('expired');
  });
  dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt }));
  expect(await Promise.all([installApp(), installApp()])).toEqual([false, false]);
  expect(prompt).toHaveBeenCalledOnce();
  expect(installPrompt.value).toBe(next);
  expect(await installApp()).toBe(true);
  expect(installed.value).toBe(true);
  expect(installPrompt.value).toBeNull();
});

it('Escape closes only the top dialog and restores the opener when dismissed', async () => {
  const opener = document.createElement('button');
  const host = document.createElement('div');
  document.body.append(opener, host);
  opener.focus();
  const closeA = vi.fn();
  const closeB = vi.fn();
  const dialog = (onClose: () => void, title: string) =>
    h(Modal, { open: true, onClose, title, icon: 'gear', children: title, key: title });
  try {
    await act(() => render([dialog(closeA, 'First')], host));
    const back = document.activeElement;
    await act(() => render([dialog(closeA, 'First'), dialog(closeB, 'Second')], host));
    dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closeB).toHaveBeenCalledOnce();
    expect(closeA).not.toHaveBeenCalled();
    await act(() => render([dialog(closeA, 'First')], host));
    expect(document.activeElement).toBe(back);
    dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closeA).toHaveBeenCalledOnce();
    await act(() => render(null, host));
    expect(document.activeElement).toBe(opener);
  } finally {
    await act(() => render(null, host));
    host.remove();
    opener.remove();
  }
});
