import { signal } from '@preact/signals';
import type { Me, Role } from '@tangwong/protocol';
import { storeGet, storeSet } from './util';

/** undefined while loading the session. */
export const me = signal<Me | null | undefined>(undefined);

export type Route = { name: 'home' } | { name: 'privacy' } | { name: 'house'; id: string; invite: string | null };
function parseRoute(): Route {
  const m = /^\/h\/([a-z0-9]{10})\/?$/.exec(location.pathname);
  if (m) return { name: 'house', id: m[1]!, invite: new URLSearchParams(location.search).get('invite') };
  if (/^\/privacy\/?$/.test(location.pathname)) return { name: 'privacy' };
  return { name: 'home' };
}
export const route = signal<Route>(parseRoute());
export function navigate(path: string, replace = false) {
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  route.value = parseRoute();
}
addEventListener('popstate', () => {
  route.value = parseRoute();
});

// ---- toasts ----
export interface Toast {
  id: number;
  text: string;
}
export const toasts = signal<Toast[]>([]);
let toastId = 0;
export function toast(text: string, ms = 2800) {
  const id = ++toastId;
  toasts.value = [...toasts.value.slice(-3), { id, text }];
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }, ms);
}

// ---- day / night ----
export type Mode = 'day' | 'night';
export type Theme = Mode | 'system';
const scheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
const saved = storeGet<unknown>('tw-mode', null);
export const theme = signal<Theme>(saved === 'night' || saved === 'day' ? saved : 'system');
function resolvedMode(): Mode {
  const choice = theme.peek();
  if (choice !== 'system') return choice;
  return scheme?.matches ? 'night' : 'day';
}
export const mode = signal<Mode>(resolvedMode());
function applyTheme() {
  mode.value = resolvedMode();
  document.documentElement.dataset.mode = mode.peek();
}
applyTheme();

export function watchTheme() {
  const changed = () => {
    if (theme.peek() === 'system') applyTheme();
  };
  changed();
  scheme?.addEventListener?.('change', changed);
  return () => scheme?.removeEventListener?.('change', changed);
}

export function setMode(m: Theme) {
  theme.value = m;
  storeSet('tw-mode', m);
  applyTheme();
}

// ---- houses this browser has visited (the server checks membership on every request) ----
export interface KnownHouse {
  id: string;
  name: string;
  role: Role;
  at: number;
}
export const knownHouses = signal<KnownHouse[]>(storeGet<KnownHouse[]>('tw-houses', []));
// Migrate the original browser-wide list once. Only show the active account's recent houses.
let housesKey = 'tw-houses';
me.subscribe((user) => {
  if (user === undefined) return;
  if (!user) {
    housesKey = 'tw-houses';
    knownHouses.value = [];
    return;
  }
  const key = `tw-houses-${user.uid}`;
  if (key === housesKey) return;
  housesKey = key;
  const legacy = storeGet<KnownHouse[]>('tw-houses', []);
  const saved = storeGet<KnownHouse[]>(key, legacy);
  knownHouses.value = Array.isArray(saved) ? saved.slice(0, 20) : [];
  if (legacy?.length) {
    storeSet(key, knownHouses.peek());
    storeSet('tw-houses', []);
  }
});
export function rememberHouse(h: KnownHouse) {
  knownHouses.value = [h, ...knownHouses.value.filter((x) => x.id !== h.id)].slice(0, 20);
  storeSet(housesKey, knownHouses.value);
}
export function forgetHouse(id: string) {
  knownHouses.value = knownHouses.value.filter((x) => x.id !== id);
  storeSet(housesKey, knownHouses.value);
}

// ---- install prompt (Chrome PWA) ----
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
export const installPrompt = signal<InstallEvent | null>(null);
export const installed = signal(
  (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true,
);
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installed.value = false;
  installPrompt.value = e as InstallEvent;
});
addEventListener('appinstalled', () => {
  installed.value = true;
  installPrompt.value = null;
});
export async function installApp() {
  const p = installPrompt.peek();
  if (!p) return false;
  // A prompt can be consumed once. A replacement event may arrive while it is pending.
  installPrompt.value = null;
  try {
    await p.prompt();
    if ((await p.userChoice).outcome === 'accepted' && !installPrompt.peek()) installed.value = true;
    return true;
  } catch {
    return false;
  }
}
