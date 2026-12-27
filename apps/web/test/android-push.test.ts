import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { androidPush, androidToken } from '../src/lib/android-push';
import { api } from '../src/lib/api';
import {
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

function app(state: State | string | null, ua = 'Mozilla/5.0 (Linux; Android 14) TangWongAndroid/1') {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua });
  const bridge =
    state === null ? undefined : { state: () => (typeof state === 'string' ? state : JSON.stringify(state)) };
  (window as unknown as { TangWongPush?: unknown }).TangWongPush = bridge;
}
const ready: State = { configured: true, allowed: true, token: TOKEN };

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete (navigator as unknown as Record<string, unknown>).userAgent;
  delete (window as unknown as Record<string, unknown>).TangWongPush;
});

describe('the Android bridge', () => {
  it('is read only inside the Android app, and only a well-formed answer counts', () => {
    app(ready, 'Mozilla/5.0 (Linux; Android 14) Chrome/120');
    expect(androidPush()).toBeNull();
    app(ready);
    expect(androidPush()).toEqual(ready);
    app(null);
    expect(androidPush()).toBeNull();
    app('not json');
    expect(androidPush()).toBeNull();
    app('{"configured":"yes","allowed":true,"token":"x"}');
    expect(androidPush()).toBeNull();
    // a token that does not look like one is dropped, not passed to the house
    app({ ...ready, token: 'short token!' });
    expect(androidPush()?.token).toBe('');
  });

  it('waits for the first token, and gives up when there is none or the person refused', async () => {
    vi.useFakeTimers();
    app({ ...ready, token: '' });
    const waiting = androidToken(1000, 100);
    await vi.advanceTimersByTimeAsync(300);
    app(ready);
    await vi.advanceTimersByTimeAsync(100);
    expect(await waiting).toBe(TOKEN);
    app({ ...ready, token: '' });
    const none = androidToken(500, 100);
    await vi.advanceTimersByTimeAsync(700);
    expect(await none).toBeNull();
    app({ ...ready, allowed: false });
    expect(await androidToken(0)).toBeNull();
  });
});

describe('push in the Android app', () => {
  it('says ok when Firebase is set up and notifications are allowed, blocked when refused, none without Firebase', () => {
    app(ready);
    expect(pushSupport()).toBe('ok');
    app({ ...ready, allowed: false });
    expect(pushSupport()).toBe('blocked');
    app({ ...ready, configured: false });
    expect(pushSupport()).toBe('none');
    app(null);
    expect(pushSupport()).toBe('none');
  });

  it('asks the house whether it can send through FCM, and only then', async () => {
    const info = vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    app(ready);
    expect(await pushInfo('h1')).toEqual({ on: true, key: null });
    info.mockResolvedValue({ on: true, key: 'k' });
    expect(await pushInfo('h2')).toEqual({ on: false, key: null });
    app({ ...ready, configured: false });
    const before = info.mock.calls.length;
    expect(await pushInfo('h3')).toEqual({ on: false, key: null });
    expect(info.mock.calls.length).toBe(before);
  });

  it('turns on with the token as an fcm endpoint, keeps the choices, tests and turns off', async () => {
    vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    const on = vi.spyOn(api, 'pushOn').mockResolvedValue(undefined as never);
    const off = vi.spyOn(api, 'pushOff').mockResolvedValue(undefined as never);
    const test = vi.spyOn(api, 'pushTest').mockResolvedValue(undefined as never);
    app(ready);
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

  it('says why when it cannot turn on', async () => {
    vi.spyOn(api, 'pushInfo').mockResolvedValue({ on: false, key: null, fcm: true });
    const on = vi.spyOn(api, 'pushOn').mockResolvedValue(undefined as never);
    app({ ...ready, allowed: false });
    await expect(turnOnPush('h1')).rejects.toThrow('ยังไม่ได้อนุญาต');
    app({ ...ready, configured: false });
    await expect(turnOnPush('h1')).rejects.toThrow('ยังไม่ได้เปิดระบบ');
    vi.useFakeTimers();
    app({ ...ready, token: '' });
    const none = turnOnPush('h1').catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(7000);
    expect(await none).toContain('ยังไม่พร้อม');
    expect(on).not.toHaveBeenCalled();
  });
});
