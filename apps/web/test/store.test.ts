import { DEFAULT_LOOK } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  forgetHouse,
  installApp,
  installPrompt,
  knownHouses,
  me,
  mode,
  navigate,
  rememberHouse,
  route,
  setMode,
  toast,
  toasts,
} from '../src/lib/store';

afterEach(() => {
  vi.useRealTimers();
  history.replaceState(null, '', '/');
});

describe('routes', () => {
  it('reads a house link with its invite, the privacy page, and anything else as home', () => {
    navigate('/h/abcdefghij?invite=XYZ');
    expect(route.value).toEqual({ name: 'house', id: 'abcdefghij', invite: 'XYZ' });
    expect(location.pathname).toBe('/h/abcdefghij');
    navigate('/h/abcdefghij/');
    expect(route.value).toEqual({ name: 'house', id: 'abcdefghij', invite: null });
    navigate('/privacy/');
    expect(route.value).toEqual({ name: 'privacy' });
    // not a house id: ten lower-case letters or digits
    for (const p of ['/h/ABCDEFGHIJ', '/h/abc', '/h/abcdefghijk', '/elsewhere', '/privacyx']) {
      navigate(p);
      expect(route.value, p).toEqual({ name: 'home' });
    }
  });

  it('pushes a history entry, or replaces the current one', () => {
    const before = history.length;
    navigate('/privacy');
    expect(history.length).toBe(before + 1);
    navigate('/h/abcdefghij', true);
    expect(history.length).toBe(before + 1);
    expect(route.value.name).toBe('house');
  });

  it('follows the back button', () => {
    navigate('/privacy');
    history.replaceState(null, '', '/h/zzzzzzzzzz');
    dispatchEvent(new PopStateEvent('popstate'));
    expect(route.value).toEqual({ name: 'house', id: 'zzzzzzzzzz', invite: null });
  });
});

describe('toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toasts.value = [];
  });

  it('shows at most four at a time and takes each away after its own time', () => {
    for (const t of ['หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า']) toast(t, 1000);
    expect(toasts.value.map((t) => t.text)).toEqual(['สอง', 'สาม', 'สี่', 'ห้า']);
    toast('ยาว', 10_000);
    vi.advanceTimersByTime(1000);
    expect(toasts.value.map((t) => t.text)).toEqual(['ยาว']);
    vi.advanceTimersByTime(1799);
    expect(toasts.value).toHaveLength(1);
    // the default is 2.8 s
    toast('สั้น');
    vi.advanceTimersByTime(2799);
    expect(toasts.value.map((t) => t.text)).toEqual(['ยาว', 'สั้น']);
    vi.advanceTimersByTime(1);
    expect(toasts.value.map((t) => t.text)).toEqual(['ยาว']);
    vi.advanceTimersByTime(4401);
    expect(toasts.value).toEqual([]);
  });

  it('shows the same words once while they are on screen, and keeps them on for the latest call', () => {
    toasts.value = [];
    toast('บล็อก', 1000);
    toast('บล็อก', 1000);
    toast('บล็อก', 1000);
    toast('บล็อก', 1000);
    expect(toasts.value.map((t) => t.text)).toEqual(['บล็อก']);
    vi.advanceTimersByTime(600);
    toast('บล็อก', 1000);
    vi.advanceTimersByTime(600);
    // the first timer would have ended it by now
    expect(toasts.value).toHaveLength(1);
    vi.advanceTimersByTime(400);
    expect(toasts.value).toEqual([]);
  });
});

describe('day and night', () => {
  it('switches the mode, remembers it and marks the page', () => {
    setMode('night');
    expect(mode.value).toBe('night');
    expect(document.documentElement.dataset.mode).toBe('night');
    expect(localStorage.getItem('tw-mode')).toBe('"night"');
    setMode('day');
    expect(document.documentElement.dataset.mode).toBe('day');
  });

  it('starts from the stored mode, else from the system preference', async () => {
    localStorage.setItem('tw-mode', '"night"');
    vi.resetModules();
    const a = await import('../src/lib/store');
    expect(a.mode.value).toBe('night');
    expect(document.documentElement.dataset.mode).toBe('night');

    localStorage.removeItem('tw-mode');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-color-scheme: dark)' }));
    vi.resetModules();
    expect((await import('../src/lib/store')).mode.value).toBe('night');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.resetModules();
    expect((await import('../src/lib/store')).mode.value).toBe('day');
    vi.unstubAllGlobals();
  });
});

describe('houses this browser knows', () => {
  const user = { uid: 'test', name: 'User', look: DEFAULT_LOOK };
  beforeEach(() => {
    me.value = user;
  });
  afterEach(() => {
    me.value = null;
    localStorage.clear();
  });
  const h = (id: string, at = 1) => ({ id, name: `บ้าน ${id}`, role: 'member' as const, at });

  it('puts the latest visit first, once, keeps twenty and stores them', () => {
    rememberHouse(h('a'));
    rememberHouse(h('b'));
    rememberHouse(h('a', 2));
    expect(knownHouses.value.map((x) => [x.id, x.at])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
    for (let i = 0; i < 25; i++) rememberHouse(h(`x${i}`));
    expect(knownHouses.value).toHaveLength(20);
    expect(knownHouses.value[0]!.id).toBe('x24');
    expect(knownHouses.value.some((x) => x.id === 'a')).toBe(false);
    expect(JSON.parse(localStorage.getItem('tw-houses-test')!)).toEqual(knownHouses.value);
  });

  it('forgets a house', () => {
    rememberHouse(h('a'));
    rememberHouse(h('b'));
    forgetHouse('a');
    expect(knownHouses.value.map((x) => x.id)).toEqual(['b']);
    expect(JSON.parse(localStorage.getItem('tw-houses-test')!).map((x: { id: string }) => x.id)).toEqual(['b']);
  });

  it('only loads well-formed, scoped entries once the session is known', async () => {
    const house = h('abcde12345');
    localStorage.setItem('tw-houses-test', JSON.stringify([null, h('q'), house]));
    vi.resetModules();
    const fresh = await import('../src/lib/store');
    expect(fresh.knownHouses.value).toEqual([]);
    fresh.me.value = user;
    expect(fresh.knownHouses.value).toEqual([house]);
  });
});

describe('installing the app', () => {
  const offer = (outcome: Promise<{ outcome: string }>) => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    const prompt = vi.fn(async () => undefined);
    Object.assign(e, { prompt, userChoice: outcome });
    dispatchEvent(e);
    return { e, prompt };
  };

  it('keeps the browser prompt for the install button instead of letting the browser show it', async () => {
    await installApp();
    const { e, prompt } = offer(Promise.resolve({ outcome: 'accepted' }));
    expect(e.defaultPrevented).toBe(true);
    expect(installPrompt.value).toBe(e);
    await installApp();
    expect(prompt).toHaveBeenCalledOnce();
    expect(installPrompt.value).toBeNull();
  });

  it('clears the prompt when the choice fails or the app got installed another way', async () => {
    offer(Promise.reject(new Error('dismissed')));
    await installApp();
    expect(installPrompt.value).toBeNull();
    offer(Promise.resolve({ outcome: 'dismissed' }));
    expect(installPrompt.value).not.toBeNull();
    dispatchEvent(new Event('appinstalled'));
    expect(installPrompt.value).toBeNull();
  });
});
