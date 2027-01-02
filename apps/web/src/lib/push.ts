import { signal } from '@preact/signals';
import { PUSH_MASK_MAX, type PushInfo } from '@tangwong/protocol';
import { api } from './api';
import { isAndroidApp, isNativeApp, isStandalone } from './standalone';
import { storeGet, storeSet } from './util';

/*
 * Web Push in the page (ADR 0019). A browser has one push subscription for the whole site; each house it is turned
 * on for keeps a copy (the house sends while its person is away). The houses this browser turned it on for are kept
 * here (`tw-push`), so turning it off in the last one also ends the subscription, and opening a house refreshes it.
 */

const KEY = 'tw-push';
const LOCAL = `${KEY}-local`;

/** The Android app's code is loaded only in the app, so the web player does not carry it. */
const android = () => import('./android-push');
/** What the Android app said about notifications (known once pushInfo has asked it). */
let androidSupport: PushSupport = 'none';

/** Why this browser cannot be notified, or 'ok'. */
export type PushSupport = 'ok' | 'ios' | 'none' | 'blocked';

/** iPhone and iPad (iPadOS calls itself a Mac with a touch screen). */
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function pushSupport(): PushSupport {
  // the Android app notifies through Firebase (FCM), which the app tells the page about; other native apps cannot
  if (isNativeApp()) return androidSupport;
  // iOS and iPadOS 16.4+ give Web Push only to a site added to the home screen and opened from there
  if (isIos() && !isStandalone()) return 'ios';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'none';
  return Notification.permission === 'denied' ? 'blocked' : 'ok';
}

/** The houses this browser asked to be notified by. */
export function pushHouses(key = KEY): string[] {
  const saved = storeGet<unknown>(key, []);
  return Array.isArray(saved) ? saved.filter((h): h is string => typeof h === 'string') : [];
}
export const pushAsked = (house: string) => pushHouses().includes(house);
// Refresh can finish while the settings panel is open.
const localRevision = signal(0);
export function pushLocalOnly(house: string) {
  void localRevision.value;
  return pushHouses(LOCAL).includes(house);
}
function setLocalOnly(house: string, on: boolean) {
  const list = pushHouses(LOCAL);
  if (list.includes(house) === on) return;
  storeSet(LOCAL, on ? [...list, house] : list.filter((h) => h !== house));
  localRevision.value++;
}
function setAsked(house: string, on: boolean) {
  const rest = pushHouses().filter((h) => h !== house);
  storeSet(KEY, on ? [...rest, house] : rest);
}

/** Whether the house sends pushes, and its key; asked once per house while the page is open. */
const infos = new Map<string, Promise<PushInfo>>();
export function pushInfo(house: string): Promise<PushInfo> {
  // The Apple client cannot use Web Push. Omit the browser switch and its network lookup.
  if (isNativeApp()) {
    if (!isAndroidApp()) return Promise.resolve({ on: false, key: null });
    // the Android app needs no server key, only that the app has Firebase and the house can send through FCM
    return android().then(async (m) => {
      androidSupport = await m.androidSupport();
      return m.androidInfo(house);
    });
  }
  let got = infos.get(house);
  if (!got) {
    got = api.pushInfo(house).catch(() => {
      infos.delete(house);
      return { on: false, key: null };
    });
    infos.set(house, got);
  }
  return got;
}

export function b64urlBytes(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Made with this server key (a subscription made with an old key can never be sent to again). */
export function sameKey(sub: PushSubscription, key: string): boolean {
  const had = sub.options?.applicationServerKey;
  if (!had) return true;
  const a = new Uint8Array(had);
  const b = b64urlBytes(key);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** The service worker, or null when there is none (the dev server registers none). */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 6000);
    });
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export class PushError extends Error {}
const CANNOT = 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ ลองเปิดตั้งวงในหน้าต่างปกติหรือเบราว์เซอร์อื่น';

/** Brave turns off Google's push service, which its Web Push goes through, until its user switches it on. */
export const isBrave = () => typeof (navigator as { brave?: unknown }).brave === 'object';
export const BRAVE_HOW =
  'ไปที่การตั้งค่า Brave > ความเป็นส่วนตัวและความปลอดภัย แล้วเปิด “Use Google services for push messaging” จากนั้นรีสตาร์ท Brave';
const cannot = () =>
  new PushError(isBrave() ? `Brave ปิดบริการแจ้งเตือนไว้ ${BRAVE_HOW} (แจ้งเตือนตอนเปิดหน้านี้ไว้ยังใช้ได้)` : CANNOT);

/** This browser's subscription; with `key`, one made with that key (made now if needed). */
async function subscription(key?: string): Promise<PushSubscription | null> {
  const reg = await registration();
  if (!reg?.pushManager) throw cannot();
  let sub = await reg.pushManager.getSubscription();
  if (!key) return sub;
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  if (sub) return sub;
  try {
    return await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlBytes(key) });
  } catch {
    // no push service (Brave until it is switched on, some browsers, private windows) or the permission went away
    throw cannot();
  }
}

/** Keep the same choices if the browser renews its endpoint. */
export function pushMuted(house: string) {
  const value = storeGet<number>(`${KEY}-muted-${house}`, 0);
  return Number.isInteger(value) && value >= 0 && value <= PUSH_MASK_MAX ? value : 0;
}

function register(house: string, sub: PushSubscription, muted = pushMuted(house)) {
  const data = sub.toJSON();
  const settings = { ...data, muted };
  return api.pushOn(house, muted === 0 ? data : settings);
}

// Finish a background registration before changing its preferences or removing it.
const refreshing = new Map<string, Promise<boolean>>();

/** This device as the house knows it: a browser subscription, or the Android app's FCM token. */
async function device(
  house: string,
): Promise<{ endpoint: string; json: { endpoint: string }; sub?: PushSubscription } | null> {
  await refreshing.get(house)?.catch(() => undefined);
  if (isAndroidApp()) {
    const token = await (await android()).androidDevice();
    if (token) return token;
  } else {
    try {
      const sub = await subscription();
      return sub ? { endpoint: sub.endpoint, json: sub.toJSON() as { endpoint: string }, sub } : null;
    } catch {
      // A failed lookup cannot confirm that an existing device is gone. Only tab-only notices need no device.
      if (pushLocalOnly(house)) return null;
    }
  }
  throw new PushError('ยังตรวจสอบการแจ้งเตือนไม่ได้ ลองอีกครั้งในอีกสักครู่');
}

/** Save only after the house confirms. Explicit zero clears all previous mutes. */
export async function setPushMuted(house: string, muted: number) {
  const sub = await device(house);
  if (!pushAsked(house)) throw new PushError(CANNOT);
  if (!sub) {
    // only where it is known that this house has no device (turned on here with no push service, as in Brave): the
    // page's own notices read the choice. Anywhere else (a slow service worker, the Android app) the house may still
    // push, so say it was not saved and let the switch roll back.
    if (!pushLocalOnly(house)) throw new PushError(CANNOT);
    storeSet(`${KEY}-muted-${house}`, muted);
    return;
  }
  const settings = { ...sub.json, muted };
  await api.pushOn(house, settings);
  setLocalOnly(house, false);
  storeSet(`${KEY}-muted-${house}`, muted);
}

/** Turn it on for this house. Call it straight from the tap: Safari asks for permission only during one. */
export async function turnOnPush(house: string): Promise<void> {
  if (isAndroidApp()) {
    await (await android()).androidOn(house);
    setAsked(house, true);
    return;
  }
  const asked = Notification.requestPermission();
  const [permission, info] = await Promise.all([asked, pushInfo(house)]);
  if (permission === 'denied') throw new PushError('เบราว์เซอร์บล็อกการแจ้งเตือน อนุญาตได้ในการตั้งค่าเว็บไซต์');
  if (permission !== 'granted') throw new PushError('ยังไม่ได้อนุญาตให้แจ้งเตือน');
  if (!info.on || !info.key) throw new PushError('เว็บนี้ยังไม่ได้เปิดระบบแจ้งเตือน');
  let sub: PushSubscription | null;
  try {
    sub = await subscription(info.key);
  } catch (e) {
    // allowed, but no push service to reach this device while the page is closed: notices while it is open still work
    if (!pushAsked(house)) {
      setAsked(house, true);
      setLocalOnly(house, true);
    }
    throw e;
  }
  await register(house, sub!);
  setLocalOnly(house, false);
  setAsked(house, true);
}

/** Turn it off for this house; the subscription itself ends when no house uses it any more. */
export async function turnOffPush(house: string): Promise<void> {
  const d = await device(house);
  if (d) await api.pushOff(house, d.endpoint);
  setAsked(house, false);
  setLocalOnly(house, false);
  if (d?.sub && pushHouses().length === 0) await d.sub.unsubscribe().catch(() => false);
}

/** "ส่งทดสอบ": the house sends a notification to this browser now. */
export async function testPush(house: string): Promise<void> {
  if (pushAsked(house) && pushLocalOnly(house)) await turnOnPush(house);
  const sub = await device(house);
  if (!sub) throw new PushError(CANNOT);
  await api.pushTest(house, sub.endpoint);
}

/**
 * Opening a house that this browser turned it on for: hand the house the current subscription again. Browsers renew
 * subscriptions now and then, and a new server key needs a new one. Answers whether it is on here.
 */
export function refreshPush(house: string): Promise<boolean> {
  const pending = refreshing.get(house);
  if (pending) return pending;
  const job = renew(house).finally(() => refreshing.delete(house));
  refreshing.set(house, job);
  return job;
}

async function renew(house: string): Promise<boolean> {
  if (isAndroidApp()) return pushAsked(house) && (await android()).androidRefresh(house);
  if (!pushAsked(house) || pushSupport() !== 'ok') return false;
  if (Notification.permission !== 'granted') return false;
  const info = await pushInfo(house);
  if (!info.on || !info.key) return false;
  const sub = await subscription(info.key);
  if (!pushAsked(house)) return false;
  await register(house, sub!);
  setLocalOnly(house, false);
  return true;
}

/** Erasing everything: this browser stops being a push subscriber at all (the houses have dropped it already). */
export async function endPush(): Promise<void> {
  // Sign-out must not depend on loading a chunk (it may be offline): tell the app to drop its token right here.
  if (isAndroidApp())
    return (window as unknown as { TangWongPush?: { postMessage?(m: string): void } }).TangWongPush?.postMessage?.(
      'forget',
    );
  const sub = await subscription().catch(() => null);
  await sub?.unsubscribe().catch(() => false);
}
