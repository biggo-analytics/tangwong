import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HeardChat } from '../src/lib/tab-notice';

const native = vi.hoisted(() => ({ value: false }));
vi.mock('../src/lib/push', () => ({ pushAsked: () => true, pushMuted: () => 0 }));
vi.mock('../src/lib/standalone', () => ({ isNativeApp: () => native.value }));

import { closeTabNotice, showTabNotice } from '../src/lib/tab-notice';

const house = { id: 'abc', name: 'บ้านเรา' };
const dm: HeardChat = { kind: 'dm', uid: 'u1', name: 'ก้อง', text: 'ว่างไหม' };

describe('showTabNotice', () => {
  const showNotification = vi.fn();
  let ready: Promise<unknown>;

  beforeEach(() => {
    native.value = false;
    showNotification.mockReset().mockResolvedValue(undefined);
    ready = Promise.resolve({ showNotification });
    vi.stubGlobal('Notification', { permission: 'granted' });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        get ready() {
          return ready;
        },
      },
    });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('shows the notice through the service worker with the address to open', async () => {
    showTabNotice(house, dm, false);
    await ready;
    await Promise.resolve();
    expect(showNotification).toHaveBeenCalledWith('บ้านเรา', {
      body: 'ก้อง ส่งข้อความส่วนตัว: ว่างไหม',
      tag: 'abc:d:u1',
      // a later message of the same conversation replaces this one and still alerts (without it the browser swaps it silently)
      renotify: true,
      lang: 'th',
      icon: '/icons/icon-192.png',
      data: { url: '/h/abc' },
    });
  });

  it('rings again for a waiting call, keeps it on a desktop, and takes it away once answered', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    showTabNotice(house, { kind: 'call', what: 'talk', uid: 'u1', name: 'ก้อง' }, false);
    await ready;
    await Promise.resolve();
    expect(showNotification).toHaveBeenCalledWith(
      'ก้อง · โทรหาคุณ',
      expect.objectContaining({ tag: 'abc:c:u1', renotify: true, requireInteraction: true }),
    );
    const close = vi.fn();
    const getNotifications = vi.fn().mockResolvedValue([{ close }]);
    ready = Promise.resolve({ showNotification, getNotifications });
    closeTabNotice('abc:c:u1');
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
    expect(getNotifications).toHaveBeenCalledWith({ tag: 'abc:c:u1' });
  });

  it('shows nothing in the native app, without Notification, or when the page is focused or quiet', async () => {
    native.value = true;
    showTabNotice(house, dm, false);
    native.value = false;
    vi.stubGlobal('Notification', undefined);
    showTabNotice(house, dm, false);
    vi.stubGlobal('Notification', { permission: 'granted' });
    showTabNotice(house, dm, true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    showTabNotice(house, dm, false);
    await ready;
    await Promise.resolve();
    expect(showNotification).not.toHaveBeenCalled();
  });

  it('never throws when the service worker cannot show it', async () => {
    showNotification.mockRejectedValue(new Error('no'));
    expect(() => showTabNotice(house, dm, false)).not.toThrow();
    await ready;
    await new Promise((r) => setTimeout(r, 0));
    expect(showNotification).toHaveBeenCalled();
  });
});
