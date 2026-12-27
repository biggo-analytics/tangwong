import { PUSH_MASK_MAX, type PushInfo } from '@tangwong/protocol';
import { androidForget, androidPush, androidSettled, androidToken, fcmEndpoint } from './android-push';
import { api } from './api';
import { isAndroidApp, isNativeApp, isStandalone } from './standalone';
import { storeGet, storeSet } from './util';

/*
 * Web Push in the page (ADR 0019). A browser has one push subscription for the whole site; each house it is turned
 * on for keeps a copy (the house sends while its person is away). The houses this browser turned it on for are kept
 * here (`tw-push`), so turning it off in the last one also ends the subscription, and opening a house refreshes it.
 */

const KEY = 'tw-push';

/** Why this browser cannot be notified, or 'ok'. */
export type PushSupport = 'ok' | 'ios' | 'none' | 'blocked';

/** iPhone and iPad (iPadOS calls itself a Mac with a touch screen). */
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function pushSupport(): PushSupport {
  // the Android app notifies through Firebase (FCM), which the app tells the page about; other native apps cannot
  if (isNativeApp()) {
    const a = androidPush();
    return a?.configured ? (a.allowed ? 'ok' : 'blocked') : 'none';
  }
  // iOS and iPadOS 16.4+ give Web Push only to a site added to the home screen and opened from there
  if (isIos() && !isStandalone()) return 'ios';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'none';
  return Notification.permission === 'denied' ? 'blocked' : 'ok';
}

/** The houses this browser asked to be notified by. */
export function pushHouses(): string[] {
  const saved = storeGet<unknown>(KEY, []);
  return Array.isArray(saved) ? saved.filter((h): h is string => typeof h === 'string') : [];
}
export const pushAsked = (house: string) => pushHouses().includes(house);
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
    return androidSettled()
      .then((a) => (a?.configured ? api.pushInfo(house) : null))
      .then((i) => ({ on: i?.fcm === true, key: null }))
      .catch(() => ({ on: false, key: null }));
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
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
  ]);
}

export class PushError extends Error {}
const CANNOT = 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ ลองเปิดตั้งวงในหน้าต่างปกติหรือเบราว์เซอร์อื่น';

/** This browser's subscription; with `key`, one made with that key (made now if needed). */
async function subscription(key?: string): Promise<PushSubscription | null> {
  const reg = await registration();
  if (!reg?.pushManager) {
    if (key) throw new PushError(CANNOT);
    return null;
  }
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
    // no push service (some browsers, private windows) or the permission went away
    throw new PushError(CANNOT);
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

/** This device as the house knows it: a browser subscription, or the Android app's FCM token. */
async function device(): Promise<{ endpoint: string; json: { endpoint: string } } | null> {
  if (isAndroidApp()) {
    const token = await androidToken(0);
    return token ? { endpoint: fcmEndpoint(token), json: { endpoint: fcmEndpoint(token) } } : null;
  }
  const sub = await subscription();
  return sub ? { endpoint: sub.endpoint, json: sub.toJSON() as { endpoint: string } } : null;
}

/** Save only after the house confirms. Explicit zero clears all previous mutes. */
export async function setPushMuted(house: string, muted: number) {
  const sub = await device();
  if (!sub || !pushAsked(house)) throw new PushError(CANNOT);
  const settings = { ...sub.json, muted };
  await api.pushOn(house, settings);
  storeSet(`${KEY}-muted-${house}`, muted);
}

/** Turn it on for this house. Call it straight from the tap: Safari asks for permission only during one. */
export async function turnOnPush(house: string): Promise<void> {
  if (isAndroidApp()) return turnOnAndroid(house);
  const asked = Notification.requestPermission();
  const [permission, info] = await Promise.all([asked, pushInfo(house)]);
  if (permission === 'denied') throw new PushError('เบราว์เซอร์บล็อกการแจ้งเตือน อนุญาตได้ในการตั้งค่าเว็บไซต์');
  if (permission !== 'granted') throw new PushError('ยังไม่ได้อนุญาตให้แจ้งเตือน');
  if (!info.on || !info.key) throw new PushError('เว็บนี้ยังไม่ได้เปิดระบบแจ้งเตือน');
  const sub = await subscription(info.key);
  await register(house, sub!);
  setAsked(house, true);
}

/** The Android app: the person already answered the Android permission question, so only the token is needed. */
async function turnOnAndroid(house: string): Promise<void> {
  const a = androidPush();
  if (!a?.configured) throw new PushError('แอปนี้ยังไม่ได้เปิดระบบแจ้งเตือน');
  if (!a.allowed) throw new PushError('ยังไม่ได้อนุญาตให้แจ้งเตือน เปิดได้ในการตั้งค่าแอปของ Android');
  const [token, info] = await Promise.all([androidToken(), pushInfo(house)]);
  if (!info.on) throw new PushError('เว็บนี้ยังไม่ได้เปิดระบบแจ้งเตือน');
  if (!token) throw new PushError('เครื่องนี้ยังไม่พร้อมรับแจ้งเตือน ลองอีกครั้งในอีกสักครู่');
  const muted = pushMuted(house);
  await api.pushOn(house, muted === 0 ? { endpoint: fcmEndpoint(token) } : { endpoint: fcmEndpoint(token), muted });
  setAsked(house, true);
}

/** Turn it off for this house; the subscription itself ends when no house uses it any more. */
export async function turnOffPush(house: string): Promise<void> {
  if (isAndroidApp()) {
    const d = await device();
    if (d) await api.pushOff(house, d.endpoint);
    setAsked(house, false);
    return;
  }
  const sub = await subscription().catch(() => null);
  if (sub) await api.pushOff(house, sub.endpoint);
  setAsked(house, false);
  if (sub && pushHouses().length === 0) await sub.unsubscribe().catch(() => false);
}

/** "ส่งทดสอบ": the house sends a notification to this browser now. */
export async function testPush(house: string): Promise<void> {
  const sub = await device();
  if (!sub) throw new PushError(CANNOT);
  await api.pushTest(house, sub.endpoint);
}

/**
 * Opening a house that this browser turned it on for: hand the house the current subscription again. Browsers renew
 * subscriptions now and then, and a new server key needs a new one. Answers whether it is on here.
 */
export async function refreshPush(house: string): Promise<boolean> {
  if (isAndroidApp()) {
    if (!pushAsked(house) || pushSupport() !== 'ok') return false;
    const [token, info] = await Promise.all([androidToken(0), pushInfo(house)]);
    if (!token || !info.on) return false;
    await api.pushOn(house, { endpoint: fcmEndpoint(token), muted: pushMuted(house) });
    return true;
  }
  if (!pushAsked(house) || pushSupport() !== 'ok' || Notification.permission !== 'granted') return false;
  const info = await pushInfo(house);
  if (!info.on || !info.key) return false;
  const sub = await subscription(info.key);
  await register(house, sub!);
  return true;
}

/** Erasing everything: this browser stops being a push subscriber at all (the houses have dropped it already). */
export async function endPush(): Promise<void> {
  if (isAndroidApp()) return androidForget();
  const sub = await subscription().catch(() => null);
  await sub?.unsubscribe().catch(() => false);
}
