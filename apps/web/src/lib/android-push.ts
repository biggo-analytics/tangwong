import { FCM_ENDPOINT } from '@tangwong/protocol';
import { isAndroidApp } from './standalone';

/*
 * Notifications in the Android app. A WebView has no PushManager, so the app hands the page its Firebase (FCM)
 * registration token over one narrow channel, `window.TangWongPush` (a WebView message listener the app attaches only
 * to this site's own pages, never to a frame from another origin). The page asks with "state" and the app answers with
 * one JSON message. The house keeps the token as one more push subscription (endpoint `fcm:<token>`), so settings,
 * mutes, the test button and forget-me all use the Web Push path.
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

/**
 * Sign-out and erasure: ask the app to delete this device's token. The old token then stops working (FCM answers
 * UNREGISTERED, so every house drops it) and the app makes a fresh one for whoever signs in next, the way a browser
 * unsubscribes. Without it a signed-out device would keep getting the previous person's notifications.
 */
export function androidForget() {
  try {
    const c = channel();
    c?.postMessage?.('forget');
  } catch {
    // an older app has no channel; nothing to delete
  }
}

export const fcmEndpoint = (token: string) => `fcm:${token}`;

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
