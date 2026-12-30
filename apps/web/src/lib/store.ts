import { signal } from '@preact/signals';
import type { Me } from '@tangwong/protocol';
import { snapKey } from './away';
import { type KnownHouse, validHouse } from './house-summary';
import { joinNoticesKey, noticesKey } from './notices';
import { isNativeApp, isStandalone } from './standalone';
import { storeGet, storeSet } from './util';

/** undefined while loading the session. */
export const me = signal<Me | null | undefined>(undefined);

export type Route =
  | { name: 'home' }
  | { name: 'privacy' }
  | { name: 'updates' }
  | { name: 'pricing' }
  | { name: 'connect' }
  | { name: 'house'; id: string; invite: string | null };
function parseRoute(): Route {
  const m = /^\/h\/([a-z0-9]{10})\/?$/.exec(location.pathname);
  if (m) return { name: 'house', id: m[1]!, invite: new URLSearchParams(location.search).get('invite') };
  if (/^\/updates\/?$/.test(location.pathname)) return { name: 'updates' };
  if (/^\/privacy\/?$/.test(location.pathname)) return { name: 'privacy' };
  if (/^\/pricing\/?$/.test(location.pathname)) return { name: 'pricing' };
  if (/^\/connect\/?$/.test(location.pathname)) return { name: 'connect' };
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
/** The chat room open in the chat panel (0 = the whole house), for features that post a card "here". */
export const chatRoom = signal(0);
let toastId = 0;
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>();
export function toast(text: string, ms = 2800) {
  // the same words already on screen (a button tapped again and again) stay one toast, kept for the latest call
  const same = toasts.value.find((t) => t.text === text);
  const id = same?.id ?? ++toastId;
  clearTimeout(toastTimers.get(id));
  if (!same) toasts.value = [...toasts.value.slice(-3), { id, text }];
  toastTimers.set(
    id,
    setTimeout(() => {
      toastTimers.delete(id);
      toasts.value = toasts.value.filter((t) => t.id !== id);
    }, ms),
  );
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

// ---- account-scoped cache for the Home screen while the directory is loading or offline ----
export type { KnownHouse };
export const knownHouses = signal<KnownHouse[]>([]);
export function clearLegacyHouses() {
  try {
    localStorage.removeItem('tw-houses');
  } catch {
    // Storage may be disabled. Browser-wide names are never rendered.
  }
}
let housesKey = '';
me.subscribe((user) => {
  const key = user ? `tw-houses-${user.uid}` : '';
  if (key === housesKey) return;
  // A migration may still be waiting for the network when another tab signs out.
  if (housesKey) clearLegacyHouses();
  housesKey = key;
  const saved = key && storeGet<KnownHouse[]>(key, []);
  knownHouses.value = Array.isArray(saved) ? saved.slice(0, 20).filter(validHouse) : [];
});

export function cacheHouses(houses: KnownHouse[]) {
  knownHouses.value = houses.slice(0, 20);
  if (housesKey) storeSet(housesKey, knownHouses.value);
}
export function rememberHouse(h: KnownHouse) {
  cacheHouses([h, ...knownHouses.value.filter((x) => x.id !== h.id)]);
}
export function forgetHouse(id: string) {
  const uid = me.peek()?.uid;
  if (uid) {
    try {
      localStorage.removeItem(`tw-visit-${uid}-${id}`);
      localStorage.removeItem(noticesKey(id, uid));
      localStorage.removeItem(joinNoticesKey(id, uid));
      localStorage.removeItem(snapKey(uid, id));
    } catch {
      // Storage may be disabled.
    }
  }
  cacheHouses(knownHouses.value.filter((x) => x.id !== id));
}

// ---- install prompt (Chrome PWA) ----
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
export const installPrompt = signal<InstallEvent | null>(null);
export const installed = signal(isNativeApp() || isStandalone());
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  if (isNativeApp() || isStandalone()) return;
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
