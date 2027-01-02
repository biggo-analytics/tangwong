import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { androidPush, androidToken } from '../src/lib/android-push';
import { api } from '../src/lib/api';
import {
  endPush,
  pushAsked,
  pushInfo,
  pushMuted,
  pushSupport,
  refreshPush,
  setPushMuted,
  testPush,
  turnOffPush,
  turnOnPush,
} from '../src/lib/push';

/* Notifications in the Android app (ADR 0019): the app's bridge gives the page its FCM token; the house keeps it as `fcm:<token>`. */

const TOKEN = `${'a'.repeat(22)}:APA91b${'x'.repeat(120)}`;
const ENDPOINT = `fcm:${TOKEN}`;
type State = { configured: boolean; allowed: boolean; token: string };

const sent: string[] = [];
/** The app's side: a channel that answers "state" with the current state, as the app's message listener does. */
async function app(state: State | string | null, ua = 'Mozilla/5.0 (Linux; Android 14) TangWongAndroid/1') {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua });
  const channel =
    state === null
      ? undefined
      : {
          onmessage: null as ((e: { data?: unknown }) => void) | null,
          postMessage(message: string) {
            sent.push(message);
            if (message === 'state')
              queueMicrotask(() =>
                channel?.onmessage?.({ data: typeof state === 'string' ? state : JSON.stringify(state) }),
              );
          },
        };
  (window as unknown as { TangWongPush?: unknown }).TangWongPush = channel;
  // the answer comes in a microtask; read it so the next sync call sees it (no timers, so fake timers still work)
  await Promise.resolve();
  await Promise.resolve();
  androidPush();
}
const ready: State = { configured: true, allowed: true, token: TOKEN };

beforeEach(() => {
  localStorage.clear();
  sent.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete (navigator as unknown as Record<string, unknown>).userAgent;
  delete (window as unknown as Record<string, unknown>).TangWongPush;
});

describe('the Android bridge', () => {
  it('is read only inside the Android app, and only a well-formed answer counts', async () => {
    await app(ready, 'Mozilla/5.0 (Linux; Android 14) Chrome/120');
    expect(androidPush()).toBeNull();
    await app(ready);
    expect(androidPush()).toEqual(ready);
    await app(null);
    expect(androidPush()).toBeNull();
    await app('not json');
    expect(androidPush()).toBeNull();
    await app('{"configured":"yes","allowed":true,"token":"x"}');
    expect(androidPush()).toBeNull();
    // a token that does not look like one is dropped, not passed to the house
    await app({ ...ready, token: 'short token!' });
    expect(androidPush()?.token).toBe('');
  });

  it('waits for the first token, and gives up when there is none or the person refused', async () => {
    vi.useFakeTimers();
    await app({ ...ready, token: '' });
    const waiting = androidToken(1000, 100);
    await vi.advanceTimersByTimeAsync(300);
    await app(ready);
    await vi.advanceTimersByTimeAsync(100);
    expect(await waiting).toBe(TOKEN);
    await app({ ...ready, token: '' });
    const none = androidToken(500, 100);
    await vi.advanceTimersByTimeAsync(700);
    expect(await none).toBeNull();
    await app({ ...ready, allowed: false });
    expect(await androidToken(0)).toBeNull();
  });
});

describe('push in the Android app', () => {
  it('says ok when Firebase is set up and notifications are allowed, blocked when refused, none without Firebase', async () => {
    vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    const support = async () => {
      await pushInfo('h1');
      return pushSupport();
    };
    await app(ready);
    expect(await support()).toBe('ok');
    await app({ ...ready, allowed: false });
    expect(await support()).toBe('blocked');
    await app({ ...ready, configured: false });
    expect(await support()).toBe('none');
    await app(null);
    expect(await support()).toBe('none');
  });

  it('asks the house whether it can send through FCM, and only then', async () => {
    const info = vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    await app(ready);
    expect(await pushInfo('h1')).toEqual({ on: true, key: null });
    info.mockResolvedValue({ on: true, key: 'k' });
    expect(await pushInfo('h2')).toEqual({ on: false, key: null });
    await app({ ...ready, configured: false });
    const before = info.mock.calls.length;
    expect(await pushInfo('h3')).toEqual({ on: false, key: null });
    expect(info.mock.calls.length).toBe(before);
  });

  it('turns on with the token as an fcm endpoint, keeps the choices, tests and turns off', async () => {
    vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    const on = vi.spyOn(api, 'pushOn').mockResolvedValue(undefined as never);
    const off = vi.spyOn(api, 'pushOff').mockResolvedValue(undefined as never);
    const test = vi.spyOn(api, 'pushTest').mockResolvedValue(undefined as never);
    await app(ready);
    await turnOnPush('h1');
    expect(on).toHaveBeenLastCalledWith('h1', { endpoint: ENDPOINT });
    expect(pushAsked('h1')).toBe(true);
    await setPushMuted('h1', 4);
    expect(on).toHaveBeenLastCalledWith('h1', { endpoint: ENDPOINT, muted: 4 });
    expect(pushMuted('h1')).toBe(4);
    expect(await refreshPush('h1')).toBe(true);
    expect(on).toHaveBeenLastCalledWith('h1', { endpoint: ENDPOINT, muted: 4 });
    await testPush('h1');
    expect(test).toHaveBeenCalledWith('h1', ENDPOINT);
    await turnOffPush('h1');
    expect(off).toHaveBeenCalledWith('h1', ENDPOINT);
    expect(pushAsked('h1')).toBe(false);
    expect(await refreshPush('h1')).toBe(false);
  });

  it('keeps the house enabled until the app has its token to unsubscribe', async () => {
    vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    vi.spyOn(api, 'pushOn').mockResolvedValue({});
    const off = vi.spyOn(api, 'pushOff').mockResolvedValue({});
    await app(ready);
    await turnOnPush('h1');
    await app({ ...ready, token: '' });
    await expect(turnOffPush('h1')).rejects.toThrow('ยังตรวจสอบการแจ้งเตือนไม่ได้');
    expect(pushAsked('h1')).toBe(true);
    expect(off).not.toHaveBeenCalled();
    await app(ready);
    await turnOffPush('h1');
    expect(off).toHaveBeenCalledWith('h1', ENDPOINT);
  });

  it('says why when it cannot turn on', async () => {
    vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    const on = vi.spyOn(api, 'pushOn').mockResolvedValue(undefined as never);
    await app({ ...ready, allowed: false });
    await expect(turnOnPush('h1')).rejects.toThrow('ยังไม่ได้อนุญาต');
    await app({ ...ready, configured: false });
    await expect(turnOnPush('h1')).rejects.toThrow('ยังไม่ได้เปิดระบบ');
    vi.useFakeTimers();
    await app({ ...ready, token: '' });
    const none = turnOnPush('h1').catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(7000);
    expect(await none).toContain('ยังไม่พร้อม');
    expect(on).not.toHaveBeenCalled();
  });
});

describe('signing out of the Android app', () => {
  it('asks the app to delete its token, so the old one stops working', async () => {
    await app(ready);
    await endPush();
    expect(sent).toContain('forget');
  });

  it('does nothing outside the app or in an older app', async () => {
    await app(ready, 'Mozilla/5.0 (Linux; Android 14) Chrome/120');
    await endPush();
    await app(null);
    await expect(endPush()).resolves.toBeUndefined();
    expect(sent).not.toContain('forget');
  });
});
