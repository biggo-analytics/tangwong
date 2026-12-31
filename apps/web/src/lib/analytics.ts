import { effect } from '@preact/signals';
import type { AnalyticsConfig } from '@tangwong/protocol';
import { type Route, route } from './store';

/**
 * Google Analytics 4 through gtag.js (ADR 0029). Off until the Worker hands over a Measurement ID with the session.
 * Every hit carries a cleaned page address (no house id, no invite token, no query) and a generic title, the user id is
 * the Worker's keyed hash of the member id, and Google signals and ad personalisation stay off. gtag.js loads once the
 * page is idle, so it never delays the first screen.
 */
type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

const VALID = /^G-[A-Z0-9]{4,20}$/;
/** One event per name and detail per minute and tab: enough to see use, never a stream. */
export const QUIET_MS = 60_000;
/** House messages that stand for using a feature, by the feature's name in the reports. */
export const FEATURE_EVENTS: Record<string, string> = {
  chat: 'chat',
  dm: 'dm',
  'ch.add': 'channel',
  say: 'say',
  note: 'note',
  'event.add': 'event',
  'event.rsvp': 'rsvp',
  journal: 'board',
  'decor.add': 'decor',
  'music.add': 'music',
  'mt.start': 'meeting',
  'mt.chat': 'meeting_chat',
  'mt.hand': 'hand',
  'desk.sit': 'desk',
  'room.own': 'room',
  knock: 'knock',
  'room.knock': 'knock',
  poke: 'poke',
  emote: 'emote',
  throw: 'throw',
  'wb.stroke': 'whiteboard',
  'grp.invite': 'group',
  'msg.rx': 'react',
  'msg.pin': 'pin',
  search: 'search',
  'dg.join': 'drawguess',
};

let tag: { id: string; gtag: Gtag; user: string | undefined; stop: () => void } | null = null;
/** The Measurement ID gtag.js was asked for: a page loads it once, whatever happens to the account. */
let loaded = '';
const sent = new Map<string, number>();
/** gtag.js looks for this name itself, before it sends a hit or writes a cookie. */
const off = (id: string) => `ga-disable-${id}`;

/** The address and title GA sees for a screen: the kind of page only. */
export function pageOf(r: Route) {
  const [path, title] =
    r.name === 'house'
      ? ['/h/:house', 'บ้าน']
      : r.name === 'privacy'
        ? ['/privacy', 'นโยบายความเป็นส่วนตัว']
        : r.name === 'updates'
          ? ['/updates', 'มีอะไรใหม่']
          : r.name === 'pricing'
            ? ['/pricing', 'แพ็กเกจและราคา']
            : ['/', 'หน้าแรก'];
  return { page_location: `${location.origin}${path}`, page_title: title };
}

/** Only another site's origin, never one of our own addresses. */
function referrer() {
  try {
    const from = new URL(document.referrer);
    return from.origin === location.origin ? '' : from.origin;
  } catch {
    return '';
  }
}

function load(id: string) {
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.append(script);
}

/**
 * Turn analytics on with the session's settings, or update the user id of a later session. Nothing happens without a
 * valid Measurement ID.
 */
export function startAnalytics(config: AnalyticsConfig | undefined, later: (run: () => void) => void = idle) {
  if (!config || !VALID.test(config.id)) return;
  if (tag) {
    if (config.id === tag.id && config.user !== tag.user) {
      tag.user = config.user;
      tag.gtag('set', { user_id: config.user ?? null });
    }
    return;
  }
  window.dataLayer = window.dataLayer ?? [];
  // gtag.js reads each call as an Arguments object, exactly as Google's own snippet pushes it.
  const gtag: Gtag = function gtag() {
    // biome-ignore lint/complexity/noArguments: gtag.js tells calls from plain data by the Arguments object
    window.dataLayer!.push(arguments);
  };
  window.gtag = gtag;
  // on again for the account made after an erasure in the same tab
  Reflect.deleteProperty(window, off(config.id));
  gtag('js', new Date());
  gtag('set', { ...pageOf(route.peek()), page_referrer: referrer() });
  gtag('config', config.id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    // host-only cookies, so erasing your data on this site can remove them (forgetAnalytics)
    cookie_domain: 'none',
    ...(config.user ? { user_id: config.user } : {}),
  });
  const stop = effect(() => {
    const page = pageOf(route.value);
    gtag('set', page);
    gtag('event', 'page_view', page);
  });
  tag = { id: config.id, gtag, user: config.user, stop };
  if (loaded === config.id) return;
  loaded = config.id;
  later(() => load(config.id));
}

function idle(run: () => void) {
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 2000);
}

/** Send one event, at most once a minute for the same name and details. */
export function trackEvent(name: string, params: Record<string, string> = {}) {
  if (!tag) return;
  const key = `${name}:${Object.values(params).join(':')}`;
  const now = Date.now();
  if (now - (sent.get(key) ?? -Infinity) < QUIET_MS) return;
  sent.set(key, now);
  tag.gtag('event', name, params);
}

/** A house message the person sent, counted when it stands for a feature. */
export function trackMessage(t: string) {
  const feature = FEATURE_EVENTS[t];
  if (feature) trackEvent('feature_use', { feature });
}

/**
 * After the person erased their data: no more hits (the page goes on to the start screen, which would have been one
 * more under the old id), and Google Analytics' cookies leave this site.
 */
export function forgetAnalytics() {
  if (tag) {
    tag.stop();
    tag.gtag('set', { user_id: null });
    Reflect.set(window, off(tag.id), true);
    tag = null;
    sent.clear();
  }
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0]!.trim();
    if (name === '_ga' || name.startsWith('_ga_'))
      // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing from Firefox and older Safari
      document.cookie = `${name}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

/** For tests: forget the running tag. */
export function resetAnalytics() {
  tag?.stop();
  if (loaded) Reflect.deleteProperty(window, off(loaded));
  tag = null;
  loaded = '';
  sent.clear();
  delete window.gtag;
  delete window.dataLayer;
}
