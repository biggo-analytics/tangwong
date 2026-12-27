import { FCM_ENDPOINT, type PushInfo } from '@tangwong/protocol';
import { api } from './api';
import { PushError, type PushSupport, pushInfo, pushMuted } from './push';
import { isAndroidApp } from './standalone';

/*
 * Notifications in the Android app. A WebView has no PushManager, so the app hands the page its Firebase (FCM)
 * registration token over one narrow channel, `window.TangWongPush` (a WebView message listener the app attaches only
 * to this site's own pages, never to a frame from another origin). The page asks with "state" and the app answers with
 * one JSON message. The house keeps the token as one more push subscription (endpoint `fcm:<token>`), so settings,
 * mutes, the test button and forget-me all use the Web Push path in push.ts.
 *
 * Only the Android app loads this file (push.ts imports it on demand), so the web player does not carry it.
 */

export interface AndroidPushState {
  /** This build has Firebase set up. Without it the page shows no notification switch. */
  configured: boolean;
  /** The person allowed notifications in Android. */
  allowed: boolean;
  /** The registration token, or '' while Firebase has not given one yet. */
  token: string;
}

type Channel = { postMessage?: (message: string) => void; onmessage?: ((event: { data?: unknown }) => void) | null };

/** What each channel last answered. A new page (or a test) has a new channel, so nothing is shared by accident. */
const answers = new WeakMap<object, AndroidPushState>();

function parse(raw: unknown): AndroidPushState | null {
  try {
    const s = (typeof raw === 'string' ? JSON.parse(raw) : null) as Partial<AndroidPushState> | null;
    if (!s || typeof s.configured !== 'boolean' || typeof s.allowed !== 'boolean') return null;
    // a token that does not look like one is dropped here, whatever the app said (the house checks it again)
    const token = typeof s.token === 'string' && FCM_ENDPOINT.test(`fcm:${s.token}`) ? s.token : '';
    return { configured: s.configured, allowed: s.allowed, token };
  } catch {
    return null;
  }
}

/** The app's channel, listening and asked for its state again; null in a browser or in an older app. */
function channel(): Channel | null {
  if (!isAndroidApp()) return null;
  const c = (window as unknown as { TangWongPush?: Channel }).TangWongPush;
  if (!c || typeof c.postMessage !== 'function') return null;
  if (!c.onmessage) {
    c.onmessage = (event) => {
      const s = parse(event.data);
      if (s) answers.set(c, s);
    };
  }
  try {
    c.postMessage('state');
  } catch {
    return null;
  }
  return c;
}

/** What the app last said (it answers within a moment of being asked), or null when it has not answered. */
export function androidPush(): AndroidPushState | null {
  const c = channel();
  return c ? (answers.get(c) ?? null) : null;
}

/** Wait for the app's first answer. Null in a browser, in an older app, or if it never answers. */
export async function androidSettled(wait = 1500, step = 50): Promise<AndroidPushState | null> {
  for (let left = wait; ; left -= step) {
    const s = androidPush();
    if (s || left <= 0 || !isAndroidApp()) return s;
    await new Promise((r) => setTimeout(r, step));
  }
}

/** This device's token, waiting a few seconds for Firebase on the first launch. Null when there is none. */
export async function androidToken(wait = 6000, step = 300): Promise<string | null> {
  for (let left = wait; ; left -= step) {
    const s = androidPush();
    if (s && (!s.configured || !s.allowed)) return null;
    if (s?.token) return s.token;
    if (left <= 0) return null;
    await new Promise((r) => setTimeout(r, step));
  }
}

/**
 * Sign-out and erasure: ask the app to delete this device's token. The old token then stops working (FCM answers
 * UNREGISTERED, so every house drops it) and the app makes a fresh one for whoever signs in next, the way a browser
 * unsubscribes. Without it a signed-out device would keep getting the previous person's notifications.
 */
export function androidForget(): void {
  try {
    channel()?.postMessage?.('forget');
  } catch {
    // an older app has no channel; nothing to delete
  }
}

export const fcmEndpoint = (token: string): string => `fcm:${token}`;

/** Whether this device can be notified: Firebase is set up in this build, and Android allows notifications. */
export async function androidSupport(): Promise<PushSupport> {
  const a = await androidSettled();
  return a?.configured ? (a.allowed ? 'ok' : 'blocked') : 'none';
}

/** The app needs no server key, only that the app has Firebase and the house can send through FCM. */
export async function androidInfo(house: string): Promise<PushInfo> {
  try {
    const a = await androidSettled();
    const i = a?.configured ? await api.pushInfo(house) : null;
    return { on: i?.fcm === true, key: null };
  } catch {
    return { on: false, key: null };
  }
}

/** This device as the house knows it (its token as an `fcm:` endpoint), or null while it has no token. */
export async function androidDevice(): Promise<{ endpoint: string; json: { endpoint: string } } | null> {
  const token = await androidToken(0);
  return token ? { endpoint: fcmEndpoint(token), json: { endpoint: fcmEndpoint(token) } } : null;
}

/** Same convention as the browser: `muted` is sent only when it is not zero, so a refresh keeps the house's choices. */
const subscription = (token: string, muted: number) =>
  muted === 0 ? { endpoint: fcmEndpoint(token) } : { endpoint: fcmEndpoint(token), muted };

/** Turn it on in the house. The person already answered Android's permission question, so only the token is needed. */
export async function androidOn(house: string): Promise<void> {
  const a = androidPush();
  if (!a?.configured) throw new PushError('แอปนี้ยังไม่ได้เปิดระบบแจ้งเตือน');
  if (!a.allowed) throw new PushError('ยังไม่ได้อนุญาตให้แจ้งเตือน เปิดได้ในการตั้งค่าแอปของ Android');
  const [token, info] = await Promise.all([androidToken(), pushInfo(house)]);
  if (!info.on) throw new PushError('เว็บนี้ยังไม่ได้เปิดระบบแจ้งเตือน');
  if (!token) throw new PushError('เครื่องนี้ยังไม่พร้อมรับแจ้งเตือน ลองอีกครั้งในอีกสักครู่');
  await api.pushOn(house, subscription(token, pushMuted(house)));
}

/** Opening a house that has it on: hand the house the current token again. Answers whether it is on here. */
export async function androidRefresh(house: string): Promise<boolean> {
  const [token, info] = await Promise.all([androidToken(0), pushInfo(house)]);
  if (!token || !info.on) return false;
  await api.pushOn(house, subscription(token, pushMuted(house)));
  return true;
}
