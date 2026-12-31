import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  forgetAnalytics,
  pageOf,
  QUIET_MS,
  resetAnalytics,
  startAnalytics,
  trackEvent,
  trackMessage,
} from '../src/lib/analytics';
import { navigate, route } from '../src/lib/store';

/** The calls pushed to the data layer, as plain arrays (gtag.js receives Arguments objects). */
const calls = () => (window.dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>));
const events = () => calls().filter((c) => c[0] === 'event');
const scripts = () => document.head.querySelectorAll('script[src^="https://www.googletagmanager.com/"]');

beforeEach(() => {
  vi.useFakeTimers();
  navigate('/', true);
});
afterEach(() => {
  resetAnalytics();
  for (const s of scripts()) s.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('does nothing without a valid Measurement ID', () => {
  startAnalytics(undefined);
  startAnalytics({ id: 'UA-1-1' });
  trackEvent('house_enter');
  trackMessage('chat');
  expect(window.dataLayer).toBeUndefined();
  expect(window.gtag).toBeUndefined();
});

it('configures GA without ad features, a page address without ids, and loads gtag.js once when idle', () => {
  vi.stubGlobal('requestIdleCallback', undefined);
  // @ts-expect-error: a browser without requestIdleCallback
  delete window.requestIdleCallback;
  navigate('/h/abcd123456?invite=secret-token', true);
  startAnalytics({ id: 'G-TEST1234', user: 'hashed-user-id-000000' });
  const [first, second, third, config, page] = calls();
  expect(first?.[0]).toBe('js');
  expect(Object.prototype.toString.call(window.dataLayer![0])).toBe('[object Arguments]');
  expect(second).toEqual([
    'set',
    { page_location: `${location.origin}/h/:house`, page_title: 'บ้าน', page_referrer: '' },
  ]);
  expect(third).toEqual([
    'config',
    'G-TEST1234',
    {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_domain: 'none',
      user_id: 'hashed-user-id-000000',
    },
  ]);
  expect(config).toEqual(['set', { page_location: `${location.origin}/h/:house`, page_title: 'บ้าน' }]);
  expect(page).toEqual(['event', 'page_view', { page_location: `${location.origin}/h/:house`, page_title: 'บ้าน' }]);
  expect(JSON.stringify(calls())).not.toMatch(/abcd123456|secret-token/);
  expect(scripts()).toHaveLength(0);
  vi.advanceTimersByTime(2000);
  expect(scripts()).toHaveLength(1);
  expect(scripts()[0]!.getAttribute('src')).toBe('https://www.googletagmanager.com/gtag/js?id=G-TEST1234');
  // a second session answer only updates the user id; it never loads the script again
  startAnalytics({ id: 'G-TEST1234', user: 'hashed-user-id-000000' });
  startAnalytics({ id: 'G-TEST1234' });
  startAnalytics({ id: 'G-OTHER999', user: 'x' });
  vi.advanceTimersByTime(5000);
  expect(scripts()).toHaveLength(1);
  expect(calls().filter((c) => c[0] === 'set' && 'user_id' in (c[1] as object))).toEqual([['set', { user_id: null }]]);
});

it('sends a page view per screen and at most one event per name and detail a minute', () => {
  const idle = vi.fn((run: () => void) => run());
  startAnalytics({ id: 'G-TEST1234' }, idle);
  expect(idle).toHaveBeenCalledOnce();
  navigate('/privacy');
  route.value = { name: 'home' };
  expect(events().map((e) => (e[2] as { page_title: string }).page_title)).toEqual([
    'หน้าแรก',
    'นโยบายความเป็นส่วนตัว',
    'หน้าแรก',
  ]);
  trackMessage('chat');
  trackMessage('chat');
  trackMessage('move');
  trackMessage('mt.start');
  trackMessage('event.add');
  trackMessage('event.rsvp');
  trackEvent('media_on', { kind: 'mic' });
  trackEvent('media_on', { kind: 'camera' });
  trackEvent('media_on', { kind: 'mic' });
  vi.advanceTimersByTime(QUIET_MS);
  trackMessage('chat');
  expect(events().slice(3)).toEqual([
    ['event', 'feature_use', { feature: 'chat' }],
    ['event', 'feature_use', { feature: 'meeting' }],
    ['event', 'feature_use', { feature: 'event' }],
    ['event', 'feature_use', { feature: 'rsvp' }],
    ['event', 'media_on', { kind: 'mic' }],
    ['event', 'media_on', { kind: 'camera' }],
    ['event', 'feature_use', { feature: 'chat' }],
  ]);
});

it('keeps the referrer to another site only, as its origin', () => {
  vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://search.example/q?term=private');
  startAnalytics({ id: 'G-TEST1234' }, () => {});
  expect(calls()[1]?.[1]).toMatchObject({ page_referrer: 'https://search.example' });
  resetAnalytics();
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${location.origin}/h/abcd123456`);
  startAnalytics({ id: 'G-TEST1234' }, () => {});
  expect(calls()[1]?.[1]).toMatchObject({ page_referrer: '' });
  expect(pageOf({ name: 'pricing' })).toEqual({
    page_location: `${location.origin}/pricing`,
    page_title: 'แพ็กเกจและราคา',
  });
  expect(pageOf({ name: 'updates' })).toEqual({ page_location: `${location.origin}/updates`, page_title: 'มีอะไรใหม่' });
  expect(pageOf({ name: 'privacy' }).page_title).toBe('นโยบายความเป็นส่วนตัว');
});

it('uses the idle callback when the browser has one', () => {
  const ric = vi.fn((run: () => void) => {
    run();
    return 1;
  });
  vi.stubGlobal('requestIdleCallback', ric);
  startAnalytics({ id: 'G-TEST1234' });
  expect(ric).toHaveBeenCalledWith(expect.any(Function), { timeout: 5000 });
  expect(scripts()).toHaveLength(1);
});

it('stops at once when the person erases their data, and starts anew for the next account of the tab', () => {
  const user = 'hashed-user-id-000000';
  startAnalytics({ id: 'G-TEST1234', user }, (run) => run());
  navigate('/privacy');
  forgetAnalytics();
  const before = calls().length;
  expect(calls().at(-1)).toEqual(['set', { user_id: null }]);
  expect(Reflect.get(window, 'ga-disable-G-TEST1234')).toBe(true);
  // the start screen after it, and whatever the page still does
  navigate('/');
  trackEvent('sign_out');
  trackMessage('chat');
  expect(calls()).toHaveLength(before);
  forgetAnalytics();
  expect(calls()).toHaveLength(before);

  startAnalytics({ id: 'G-TEST1234', user: 'hashed-user-id-111111' }, (run) => run());
  expect(Reflect.has(window, 'ga-disable-G-TEST1234')).toBe(false);
  expect(
    calls()
      .filter((c) => c[0] === 'config')
      .at(-1)?.[2],
  ).toMatchObject({ user_id: 'hashed-user-id-111111' });
  navigate('/privacy');
  expect(events().at(-1)?.[2]).toMatchObject({ page_title: 'นโยบายความเป็นส่วนตัว' });
  expect(scripts()).toHaveLength(1);
});

it('removes only its own cookies when the person erases their data', () => {
  const cookie = (value: string) => {
    // biome-ignore lint/suspicious/noDocumentCookie: the cookies gtag.js writes, set the same way
    document.cookie = value;
  };
  cookie('_ga=GA1.1.1.1; path=/');
  cookie('_ga_TEST1234=GS1.1; path=/');
  cookie('keep=1; path=/');
  forgetAnalytics();
  expect(document.cookie).toBe('keep=1');
  cookie('keep=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/');
});
