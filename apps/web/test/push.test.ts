import { PUSH_MASK_MAX, PUSH_MUTE } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import {
  b64urlBytes,
  endPush,
  PushError,
  pushAsked,
  pushHouses,
  pushInfo,
  pushLocalOnly,
  pushMuted,
  pushSupport,
  refreshPush,
  sameKey,
  setPushMuted,
  testPush,
  turnOffPush,
  turnOnPush,
} from '../src/lib/push';
import { PushSwitch } from '../src/ui/Push';

/*
 * Web Push in the page (ADR 0019), against a stand-in browser: a service worker registration with a push manager,
 * the Notification permission, and the house API (spied, so nothing goes out).
 */

/** Base64url of the bytes 1..65 (a P-256 point is 65 bytes). */
const bytesKey = (seed: number) => Uint8Array.from({ length: 65 }, (_, i) => (i + seed) % 256);
const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const KEY = b64url(bytesKey(1));
const OTHER = b64url(bytesKey(7));

class FakeSub {
  unsubscribed = false;
  constructor(
    readonly endpoint: string,
    key: string | null,
  ) {
    this.options = { applicationServerKey: key ? b64urlBytes(key).buffer : null };
  }
  options: { applicationServerKey: ArrayBuffer | null };
  async unsubscribe() {
    this.unsubscribed = true;
    return true;
  }
  toJSON() {
    return { endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } };
  }
}

function browser(opts: { sub?: FakeSub | null; permission?: NotificationPermission; pushManager?: boolean } = {}) {
  let current = opts.sub ?? null;
  const subscribe = vi.fn(async (o: { applicationServerKey: Uint8Array }) => {
    current = new FakeSub('https://push.example/new', b64url(o.applicationServerKey));
    return current;
  });
  const pushManager = { getSubscription: async () => current, subscribe };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve(opts.pushManager === false ? {} : { pushManager }) },
  });
  vi.stubGlobal('PushManager', class {});
  const requestPermission = vi.fn(async () => opts.permission ?? 'granted');
  vi.stubGlobal('Notification', { permission: opts.permission ?? 'granted', requestPermission });
  return { subscribe, requestPermission, current: () => current };
}

function spyApi(info: { on: boolean; key: string | null } = { on: true, key: KEY }) {
  return {
    info: vi.spyOn(api, 'pushInfo').mockResolvedValue(info),
    on: vi.spyOn(api, 'pushOn').mockResolvedValue({}),
    off: vi.spyOn(api, 'pushOff').mockResolvedValue({}),
    test: vi.spyOn(api, 'pushTest').mockResolvedValue({}),
  };
}

let houseN = 0;
/** pushInfo is asked once per house while the page is open: a fresh id per test keeps them apart. */
const freshHouse = () => `h${String(++houseN).padStart(9, '0')}`;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  for (const k of ['serviceWorker', 'userAgent', 'platform', 'maxTouchPoints', 'standalone'])
    delete (navigator as unknown as Record<string, unknown>)[k];
});

describe('push support', () => {
  const as = (props: Record<string, unknown>) => {
    for (const [k, value] of Object.entries(props)) Object.defineProperty(navigator, k, { configurable: true, value });
  };

  it('says none without a service worker, push manager or notifications, blocked when denied, else ok', () => {
    expect(pushSupport()).toBe('none');
    browser();
    expect(pushSupport()).toBe('ok');
    vi.stubGlobal('Notification', { permission: 'denied' });
    expect(pushSupport()).toBe('blocked');
  });

  it('skips browser push setup and the home-screen hint inside the Apple app', async () => {
    const { requestPermission } = browser();
    const api = spyApi();
    as({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 TangWongApple/1' });
    expect(pushSupport()).toBe('none');
    expect(await pushInfo(freshHouse())).toEqual({ on: false, key: null });
    expect(api.info).not.toHaveBeenCalled();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('on iPhone and iPad needs the site opened from the home screen', () => {
    browser();
    as({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
    expect(pushSupport()).toBe('ios');
    as({ standalone: true });
    expect(pushSupport()).toBe('ok');
    // iPadOS calls itself a Mac with a touch screen
    as({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 });
    delete (navigator as unknown as Record<string, unknown>).standalone;
    expect(pushSupport()).toBe('ios');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(display-mode: standalone)' }));
    expect(pushSupport()).toBe('ok');
    // a real Mac has no touch screen
    vi.unstubAllGlobals();
    browser();
    as({ maxTouchPoints: 0 });
    expect(pushSupport()).toBe('ok');
  });
});

describe('push keys', () => {
  it('decodes base64url with and without padding', () => {
    expect([...b64urlBytes('AQID')]).toEqual([1, 2, 3]);
    expect([...b64urlBytes('-_8')]).toEqual([0xfb, 0xff]);
    expect([...b64urlBytes('AQ')]).toEqual([1]);
    expect(b64urlBytes(KEY)).toEqual(bytesKey(1));
  });

  it('knows whether a subscription was made with the server key', () => {
    const sub = (key: string | null) => new FakeSub('https://push.example/x', key) as unknown as PushSubscription;
    expect(sameKey(sub(KEY), KEY)).toBe(true);
    expect(sameKey(sub(OTHER), KEY)).toBe(false);
    expect(sameKey(sub(b64url(bytesKey(1).slice(0, 64))), KEY)).toBe(false);
    // the browser does not say: take it as the same
    expect(sameKey(sub(null), KEY)).toBe(true);
  });
});

describe('push info', () => {
  it('asks the house once, and again after a failure (which counts as off)', async () => {
    const h = freshHouse();
    const info = vi.spyOn(api, 'pushInfo').mockRejectedValueOnce(new Error('offline'));
    expect(await pushInfo(h)).toEqual({ on: false, key: null });
    info.mockResolvedValue({ on: true, key: KEY });
    expect(await pushInfo(h)).toEqual({ on: true, key: KEY });
    expect(await pushInfo(h)).toEqual({ on: true, key: KEY });
    expect(info).toHaveBeenCalledTimes(2);
  });
});

describe('turning push on and off', () => {
  it('subscribes with the server key, hands the subscription to the house and remembers the house', async () => {
    const h = freshHouse();
    const b = browser();
    const a = spyApi();
    await turnOnPush(h);
    expect(b.requestPermission).toHaveBeenCalledOnce();
    expect(b.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: b64urlBytes(KEY) });
    expect(a.on).toHaveBeenCalledWith(h, { endpoint: 'https://push.example/new', keys: { p256dh: 'p', auth: 'a' } });
    expect(pushHouses()).toEqual([h]);
    expect(pushAsked(h)).toBe(true);
    // turning it on again does not list the house twice
    await turnOnPush(h);
    expect(pushHouses()).toEqual([h]);
    expect(b.subscribe).toHaveBeenCalledOnce();
  });

  it('replaces a subscription made with an old server key', async () => {
    const old = new FakeSub('https://push.example/old', OTHER);
    const b = browser({ sub: old });
    spyApi();
    await turnOnPush(freshHouse());
    expect(old.unsubscribed).toBe(true);
    expect(b.subscribe).toHaveBeenCalledOnce();
    expect(b.current()?.endpoint).toBe('https://push.example/new');
  });

  it('explains why it cannot be turned on', async () => {
    browser({ permission: 'denied' });
    spyApi();
    await expect(turnOnPush(freshHouse())).rejects.toThrow('เบราว์เซอร์บล็อกการแจ้งเตือน');
    browser({ permission: 'default' });
    await expect(turnOnPush(freshHouse())).rejects.toThrow('ยังไม่ได้อนุญาตให้แจ้งเตือน');
    browser();
    vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null });
    await expect(turnOnPush(freshHouse())).rejects.toThrow('เว็บนี้ยังไม่ได้เปิดระบบแจ้งเตือน');
    expect(pushHouses()).toEqual([]);
  });

  it('says this browser cannot be notified when there is no push manager or subscribing fails', async () => {
    browser({ pushManager: false });
    const a = spyApi();
    const err = await turnOnPush(freshHouse()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PushError);
    expect((err as Error).message).toMatch(/^เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้/);
    const b = browser();
    b.subscribe.mockRejectedValueOnce(new DOMException('no push service', 'AbortError'));
    await expect(turnOnPush(freshHouse())).rejects.toBeInstanceOf(PushError);
    expect(a.on).not.toHaveBeenCalled();
    // allowed, so the page's own notices stay on, but the house has no device to push to
    expect(pushHouses()).toHaveLength(2);
  });

  it('turning off tells the house, and ends the subscription only when no house uses it', async () => {
    const [h1, h2] = [freshHouse(), freshHouse()];
    const sub = new FakeSub('https://push.example/s', KEY);
    browser({ sub });
    const a = spyApi();
    localStorage.setItem('tw-push', JSON.stringify([h1, h2]));
    await turnOffPush(h1);
    expect(a.off).toHaveBeenCalledWith(h1, 'https://push.example/s');
    expect(pushHouses()).toEqual([h2]);
    expect(sub.unsubscribed).toBe(false);
    await turnOffPush(h2);
    expect(pushHouses()).toEqual([]);
    expect(sub.unsubscribed).toBe(true);
  });

  it('turning off with no subscription only forgets the house', async () => {
    const h = freshHouse();
    browser();
    const a = spyApi();
    localStorage.setItem('tw-push', JSON.stringify([h]));
    await turnOffPush(h);
    expect(a.off).not.toHaveBeenCalled();
    expect(pushAsked(h)).toBe(false);
  });

  it('keeps a subscribed house on when the worker times out or the browser cannot read its subscription', async () => {
    const house = freshHouse();
    const a = spyApi();
    const b = browser();
    await turnOnPush(house);
    const worker = navigator.serviceWorker;
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: new Promise(() => undefined) },
    });
    vi.useFakeTimers();
    const off = expect(turnOffPush(house)).rejects.toBeInstanceOf(PushError);
    await vi.advanceTimersByTimeAsync(6100);
    await off;
    expect(pushAsked(house)).toBe(true);
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: worker });
    const manager = (await worker.ready).pushManager;
    vi.spyOn(manager, 'getSubscription').mockRejectedValueOnce(new DOMException('busy'));
    await expect(turnOffPush(house)).rejects.toBeInstanceOf(PushError);
    expect(pushAsked(house)).toBe(true);
    expect(a.off).not.toHaveBeenCalled();
    expect(b.current()?.unsubscribed).toBe(false);
    await turnOffPush(house);
    expect(a.off).toHaveBeenCalledWith(house, b.current()?.endpoint);
    expect(pushAsked(house)).toBe(false);
  });

  it('a test push goes to this browser, and fails without a subscription', async () => {
    const h = freshHouse();
    browser();
    const a = spyApi();
    await expect(testPush(h)).rejects.toBeInstanceOf(PushError);
    browser({ sub: new FakeSub('https://push.example/t', KEY) });
    await testPush(h);
    expect(a.test).toHaveBeenCalledWith(h, 'https://push.example/t');
  });

  it('erasing everything ends the subscription', async () => {
    const sub = new FakeSub('https://push.example/e', KEY);
    browser({ sub });
    await endPush();
    expect(sub.unsubscribed).toBe(true);
    // no service worker at all: nothing to do
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    await expect(endPush()).resolves.toBeUndefined();
  });
});

describe('refreshing push when a house opens', () => {
  it('hands the house the current subscription again only where it was turned on and allowed', async () => {
    const h = freshHouse();
    const b = browser({ sub: new FakeSub('https://push.example/r', KEY) });
    const a = spyApi();
    expect(await refreshPush(h)).toBe(false);
    localStorage.setItem('tw-push', JSON.stringify([h]));
    expect(await refreshPush(h)).toBe(true);
    expect(a.on).toHaveBeenCalledWith(h, expect.objectContaining({ endpoint: 'https://push.example/r' }));
    expect(b.subscribe).not.toHaveBeenCalled();

    vi.stubGlobal('Notification', { permission: 'default' });
    expect(await refreshPush(h)).toBe(false);
    expect(a.on).toHaveBeenCalledOnce();
  });

  it('is off when the house has push turned off', async () => {
    const h = freshHouse();
    browser();
    const a = spyApi({ on: false, key: null });
    localStorage.setItem('tw-push', JSON.stringify([h]));
    expect(await refreshPush(h)).toBe(false);
    expect(a.on).not.toHaveBeenCalled();
  });

  it('shares one pending renewal per house, releases its timer and retries after failure', async () => {
    vi.useFakeTimers();
    const house = freshHouse();
    browser();
    const a = spyApi();
    await turnOnPush(house);
    expect(vi.getTimerCount()).toBe(0);
    a.on.mockRejectedValueOnce(new Error('offline'));
    const first = refreshPush(house);
    expect(refreshPush(house)).toBe(first);
    await expect(first).rejects.toThrow('offline');
    expect(a.on).toHaveBeenCalledTimes(2);
    expect(await refreshPush(house)).toBe(true);
    expect(a.on).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits for a pending registration before removing it so a slow refresh cannot turn it on again', async () => {
    vi.useFakeTimers();
    const house = freshHouse();
    browser();
    const a = spyApi();
    await turnOnPush(house);
    let finish!: () => void;
    a.on.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return {};
    });
    const renewal = refreshPush(house);
    await vi.advanceTimersByTimeAsync(0);
    expect(a.on).toHaveBeenCalledTimes(2);
    const off = turnOffPush(house);
    await vi.advanceTimersByTimeAsync(0);
    expect(a.off).not.toHaveBeenCalled();
    finish();
    await Promise.all([renewal, off]);
    expect(a.off).toHaveBeenCalledOnce();
    expect(pushAsked(house)).toBe(false);
  });

  it('changes the open settings from tab-only to background delivery only after the house confirms refresh', async () => {
    const house = freshHouse();
    const a = spyApi();
    const b = browser();
    b.subscribe.mockRejectedValueOnce(new DOMException('offline'));
    await expect(turnOnPush(house)).rejects.toBeInstanceOf(PushError);
    const root = document.body.appendChild(document.createElement('div'));
    try {
      act(() => render(h(PushSwitch, { house }), root));
      await vi.waitFor(() => expect(root.textContent).toContain('แจ้งเตือนเฉพาะเมื่อเปิดบ้านนี้อยู่'));
      a.on.mockRejectedValueOnce(new Error('offline'));
      await expect(refreshPush(house)).rejects.toThrow('offline');
      expect(pushLocalOnly(house)).toBe(true);
      expect(await refreshPush(house)).toBe(true);
      expect(pushLocalOnly(house)).toBe(false);
      await vi.waitFor(() => expect(root.textContent).toContain('เด้งขึ้นแม้ไม่ได้เปิดบ้าน'));
      expect(root.querySelector('.nstest')?.textContent).toBe('ส่งทดสอบ');
    } finally {
      act(() => render(null, root));
      root.remove();
    }
  });

  it('gives up waiting for a service worker that never gets ready (the dev server registers none)', async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: new Promise(() => {}) } });
    const a = spyApi();
    const h = freshHouse();
    const done = testPush(h).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5999);
    let settled = false;
    void done.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await done).toBeInstanceOf(PushError);
    expect(a.test).not.toHaveBeenCalled();
  });
});

describe('notification preferences', () => {
  it('keeps choices per house on renewal and clears all mutes explicitly', async () => {
    const h = freshHouse();
    const a = spyApi();
    browser();
    await turnOnPush(h);
    await setPushMuted(h, 9);
    expect(pushMuted(h)).toBe(9);
    expect(pushMuted(freshHouse())).toBe(0);
    await refreshPush(h);
    expect(a.on).toHaveBeenLastCalledWith(h, expect.objectContaining({ muted: 9 }));
    await setPushMuted(h, 0);
    expect(a.on).toHaveBeenLastCalledWith(h, expect.objectContaining({ muted: 0 }));
    expect(pushMuted(h)).toBe(0);
  });

  it('does not report settings as saved if the house did not accept them', async () => {
    const h = freshHouse();
    const a = spyApi();
    browser();
    await expect(setPushMuted(h, 9)).rejects.toBeInstanceOf(PushError);
    await turnOnPush(h);
    a.on.mockRejectedValueOnce(new Error('offline'));
    await expect(setPushMuted(h, 9)).rejects.toThrow('offline');
    expect(pushMuted(h)).toBe(0);
    localStorage.setItem('tw-push', 'false');
    localStorage.setItem(`tw-push-muted-${h}`, String(PUSH_MASK_MAX + 1));
    expect(pushMuted(h)).toBe(0);
    expect(pushAsked(h)).toBe(false);
  });
});

it('shows every choice always, usable only after opt-in, and rolls the checkbox back if saving fails', async () => {
  const house = freshHouse();
  const a = spyApi();
  browser();
  const root = document.body.appendChild(document.createElement('div'));
  try {
    act(() => render(h(PushSwitch, { house }), root));
    const inputs = () => root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    await vi.waitFor(() => expect(inputs()).toHaveLength(12));
    // before opt-in the choices are there but switched off for use, with the reason
    expect([...inputs()].slice(1).every((i) => i.disabled)).toBe(true);
    expect(root.textContent).toContain('เปิดแจ้งเตือนบนเครื่องนี้ก่อน');
    act(() => inputs()[0]!.click());
    await vi.waitFor(() => expect(inputs()[1]?.disabled).toBe(false));
    expect(inputs()).toHaveLength(12);
    act(() => inputs()[3]!.click());
    await vi.waitFor(() => expect(pushMuted(house)).toBe(1));
    expect(inputs()[3]!.checked).toBe(false);
    a.on.mockRejectedValueOnce(new Error('offline'));
    act(() => inputs()[4]!.click());
    await vi.waitFor(() => {
      expect(a.on).toHaveBeenCalledTimes(3);
      expect(inputs()[4]!.disabled).toBe(false);
    });
    expect(inputs()[4]!.checked).toBe(true);
    expect(pushMuted(house)).toBe(1);
    // room messages: on for someone who turned push on, and the switch keeps the "rooms" bit (and the hide-text bit)
    expect(root.textContent).toContain('ข้อความในห้องแชท');
    expect(inputs()[5]!.checked).toBe(true);
    act(() => inputs()[5]!.click());
    await vi.waitFor(() => expect(pushMuted(house)).toBe(1 | PUSH_MUTE.rooms));
    expect(inputs()[5]!.checked).toBe(false);
    expect(root.textContent).toContain('แสดงข้อความในแจ้งเตือน');
    act(() => inputs()[11]!.click());
    await vi.waitFor(() => expect(pushMuted(house)).toBe(1 | PUSH_MUTE.rooms | PUSH_MUTE.preview));
    act(() => inputs()[0]!.click());
    await vi.waitFor(() => expect(pushAsked(house)).toBe(false));
    expect(inputs()).toHaveLength(12);
    expect(inputs()[1]!.disabled).toBe(true);
  } finally {
    act(() => render(null, root));
    root.remove();
  }
});

it('shows every group, disabled with the reason, in a browser that blocks notifications', async () => {
  const house = freshHouse();
  spyApi();
  browser({ permission: 'denied' });
  const root = document.body.appendChild(document.createElement('div'));
  try {
    act(() => render(h(PushSwitch, { house }), root));
    await vi.waitFor(() => expect(root.textContent).toContain('เบราว์เซอร์บล็อกการแจ้งเตือน'));
    for (const t of ['ข้อความถึงฉัน', 'ห้องแชทและบอร์ด', 'นัดและกิจกรรม', 'ข้อความส่วนตัว', 'นัดวง'])
      expect(root.textContent).toContain(t);
    const rows = [...root.querySelectorAll<HTMLInputElement>('.nsrow input')];
    expect(rows.length).toBe(11);
    expect(rows.every((i) => i.disabled)).toBe(true);
    expect(root.textContent).toContain('ใช้ได้หลังเครื่องนี้รับแจ้งเตือนได้');
  } finally {
    act(() => render(null, root));
    root.remove();
  }
});

describe('Brave', () => {
  afterEach(() => Reflect.deleteProperty(navigator, 'brave'));
  const asBrave = () =>
    Object.defineProperty(navigator, 'brave', { configurable: true, value: { isBrave: async () => true } });

  it('tells a Brave user to switch on Google push messaging, in words, when subscribing fails', async () => {
    asBrave();
    const b = browser();
    spyApi();
    b.subscribe.mockRejectedValueOnce(new DOMException('push service error', 'AbortError'));
    const err = await turnOnPush(freshHouse()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PushError);
    expect((err as Error).message).toContain('Brave');
    expect((err as Error).message).toContain('Use Google services for push messaging');
    expect((err as Error).message).not.toContain('brave://');
  });

  it('keeps notices in the tab working when permission is granted but there is no push service', async () => {
    const house = freshHouse();
    const b = browser();
    spyApi();
    b.subscribe.mockRejectedValueOnce(new DOMException('push service error', 'AbortError'));
    await expect(turnOnPush(house)).rejects.toBeInstanceOf(PushError);
    // the page notices read this: it must stay on
    expect(pushAsked(house)).toBe(true);
    // choices are kept on this device even though the house cannot be told
    await setPushMuted(house, 4);
    expect(pushMuted(house)).toBe(4);
    await turnOffPush(house);
    expect(pushAsked(house)).toBe(false);
    expect(pushLocalOnly(house)).toBe(false);
  });

  it('labels tab-only notices and lets the test button retry with the same preferences', async () => {
    const house = freshHouse();
    const b = browser();
    const a = spyApi();
    b.subscribe.mockRejectedValueOnce(new DOMException('offline')).mockRejectedValueOnce(new DOMException('offline'));
    const root = document.body.appendChild(document.createElement('div'));
    try {
      act(() => render(h(PushSwitch, { house }), root));
      const toggle = () => root.querySelector<HTMLInputElement>('.nshero input')!;
      const retry = () => root.querySelector<HTMLButtonElement>('.nstest')!;
      await vi.waitFor(() => expect(toggle()?.disabled).toBe(false));
      act(() => toggle().click());
      await vi.waitFor(() => expect(root.textContent).toContain('แจ้งเตือนเฉพาะเมื่อเปิดบ้านนี้อยู่'));
      expect(toggle().checked).toBe(true);
      expect(root.textContent).not.toContain('เด้งขึ้นแม้ไม่ได้เปิดบ้าน');
      expect(retry().textContent).toBe('ลองเปิดและส่งทดสอบ');
      await setPushMuted(house, PUSH_MUTE.preview);
      act(() => retry().click());
      await vi.waitFor(() => {
        expect(b.subscribe).toHaveBeenCalledTimes(2);
        expect(retry().disabled).toBe(false);
      });
      expect(a.test).not.toHaveBeenCalled();
      expect(pushLocalOnly(house)).toBe(true);
      act(() => retry().click());
      await vi.waitFor(() => expect(a.test).toHaveBeenCalledWith(house, b.current()?.endpoint));
      expect(a.on).toHaveBeenCalledWith(house, expect.objectContaining({ muted: PUSH_MUTE.preview }));
      expect(retry().textContent).toBe('ส่งทดสอบ');
      expect(root.textContent).toContain('เด้งขึ้นแม้ไม่ได้เปิดบ้าน');
    } finally {
      act(() => render(null, root));
      root.remove();
    }
  });

  it('does not pretend to save a choice when the device is only missing for now (the house may still push)', async () => {
    const house = freshHouse();
    spyApi();
    browser();
    await turnOnPush(house);
    // the service worker did not answer in time: no device is seen, but the house has one
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: new Promise(() => undefined) },
    });
    vi.useFakeTimers();
    const saving = setPushMuted(house, 4).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(6100);
    expect(await saving).toBeInstanceOf(PushError);
    vi.useRealTimers();
    expect(pushMuted(house)).toBe(0);
  });

  it('says it once in the switch, as a note, before anything is tried', async () => {
    asBrave();
    const house = freshHouse();
    spyApi();
    browser();
    const root = document.body.appendChild(document.createElement('div'));
    try {
      act(() => render(h(PushSwitch, { house }), root));
      await vi.waitFor(() => expect(root.textContent).toContain('Use Google services for push messaging'));
      expect(root.textContent).not.toContain('brave://');
    } finally {
      act(() => render(null, root));
      root.remove();
    }
  });
});
