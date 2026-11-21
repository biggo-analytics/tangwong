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
const prefersDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
export const mode = signal<Mode>(storeGet<Mode>('tw-mode', prefersDark ? 'night' : 'day'));
export function setMode(m: Mode) {
  mode.value = m;
  storeSet('tw-mode', m);
  document.documentElement.dataset.mode = m;
}
document.documentElement.dataset.mode = mode.value;

// ---- houses this browser has visited (the server checks membership on every request) ----
export interface KnownHouse {
  id: string;
  name: string;
  role: Role;
  at: number;
}
export const knownHouses = signal<KnownHouse[]>(storeGet<KnownHouse[]>('tw-houses', []));
export function rememberHouse(h: KnownHouse) {
  knownHouses.value = [h, ...knownHouses.value.filter((x) => x.id !== h.id)].slice(0, 20);
  storeSet('tw-houses', knownHouses.value);
}
export function forgetHouse(id: string) {
  knownHouses.value = knownHouses.value.filter((x) => x.id !== id);
  storeSet('tw-houses', knownHouses.value);
}

// ---- install prompt (Chrome PWA) ----
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
export const installPrompt = signal<InstallEvent | null>(null);
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt.value = e as InstallEvent;
});
addEventListener('appinstalled', () => {
  installPrompt.value = null;
});
export async function installApp() {
  const p = installPrompt.value;
  if (!p) return;
  await p.prompt();
  await p.userChoice.catch(() => undefined);
  installPrompt.value = null;
}
