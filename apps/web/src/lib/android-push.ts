import { FCM_ENDPOINT } from '@tangwong/protocol';
import { isAndroidApp } from './standalone';

/*
 * Notifications in the Android app. A WebView has no PushManager, so the app hands the page its Firebase (FCM)
 * registration token through one small bridge, `TangWongPush.state()`, that the app exposes to this site's own pages
 * only. The house keeps the token as one more push subscription (endpoint `fcm:<token>`), so settings, mutes, the
 * test button and forget-me all use the Web Push path.
 */

export interface AndroidPushState {
  /** This build has Firebase set up. Without it the page shows no notification switch. */
  configured: boolean;
  /** The person allowed notifications in Android. */
  allowed: boolean;
  /** The registration token, or '' while Firebase has not given one yet. */
  token: string;
}

type Bridge = { state?: () => unknown };

/** The app's answer, or null in a browser, in an older app, or when the answer is not what is expected. */
export function androidPush(): AndroidPushState | null {
  if (!isAndroidApp()) return null;
  try {
    const raw = (window as unknown as { TangWongPush?: Bridge }).TangWongPush?.state?.();
    const s = (typeof raw === 'string' ? JSON.parse(raw) : null) as Partial<AndroidPushState> | null;
    if (!s || typeof s.configured !== 'boolean' || typeof s.allowed !== 'boolean') return null;
    const token = typeof s.token === 'string' && FCM_ENDPOINT.test(`fcm:${s.token}`) ? s.token : '';
    return { configured: s.configured, allowed: s.allowed, token };
  } catch {
    return null;
  }
}

export const fcmEndpoint = (token: string) => `fcm:${token}`;

/** This device's token, waiting a few seconds for Firebase on the first launch. Null when there is none. */
export async function androidToken(wait = 6000, step = 300): Promise<string | null> {
  for (let left = wait; ; left -= step) {
    const s = androidPush();
    if (!s?.configured || !s.allowed) return null;
    if (s.token) return s.token;
    if (left <= 0) return null;
    await new Promise((r) => setTimeout(r, step));
  }
}
