import { FCM_ENDPOINT, PUSH_MASK_MAX, type PushPayload } from '@tangwong/protocol';
import * as v from 'valibot';
import { b64url, sign } from './auth';
import { providerJson } from './upstream';

/*
 * Notifications for the Android app through Firebase Cloud Messaging, HTTP v1 API (ADR 0019). WebCrypto only, no
 * library and never the legacy server key:
 * - the secret FCM_SERVICE_ACCOUNT is a Google service account key (the JSON file, as one string);
 * - a short-lived OAuth token is made by signing an RS256 JWT with the account's private key and exchanging it at
 *   Google's token endpoint (the address is fixed here; the one inside the key file is ignored);
 * - a message goes to one device token. It carries data only, so the app builds the notification itself on its own
 *   channel. Google sees the house name, a generic line, the tag and the path, never a message preview.
 * Without the secret, or with an unreadable one, FCM is off and web push works as before.
 */

const enc = new TextEncoder();

/** An Android app device as the page sends it: its token as `fcm:<token>`, and its mute choices. Worker only. */
export const FcmSubscriptionSchema = v.object({
  muted: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(PUSH_MASK_MAX))),
  endpoint: v.pipe(v.string(), v.regex(FCM_ENDPOINT, 'bad_endpoint')),
});
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
/** The OAuth token is reused until it has this long left. */
const EARLY_S = 300;
/** What a system notification says. The house sends the real text only to people inside the house. */
export const FCM_BODY = 'มีการแจ้งเตือนใหม่';

export interface ServiceAccount {
  project: string;
  email: string;
  key: CryptoKey;
}

const accounts = new Map<string, Promise<ServiceAccount | null>>();
const tokens = new Map<string, { token: string; exp: number }>();

/** The service account from the FCM_SERVICE_ACCOUNT secret, or null when it is unset or unreadable (FCM off). */
export function serviceAccount(env: Env): Promise<ServiceAccount | null> {
  const secret = env.FCM_SERVICE_ACCOUNT?.trim();
  if (!secret) return Promise.resolve(null);
  let got = accounts.get(secret);
  if (!got) {
    got = readAccount(secret);
    accounts.set(secret, got);
  }
  return got;
}

async function readAccount(secret: string): Promise<ServiceAccount | null> {
  try {
    const j = JSON.parse(secret) as { project_id?: unknown; client_email?: unknown; private_key?: unknown };
    const { project_id: project, client_email: email, private_key: pem } = j;
    if (typeof project !== 'string' || !/^[a-z][a-z0-9-]{4,29}$/.test(project)) return null;
    if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(email) || typeof pem !== 'string') return null;
    const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
    const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    return { project, email, key };
  } catch {
    console.error(JSON.stringify({ msg: 'FCM_SERVICE_ACCOUNT is not a service account key: FCM is off' }));
    return null;
  }
}

/** Whether this server can send to Android app devices. */
export const fcmOn = async (env: Env) => (await serviceAccount(env)) !== null;

/** The signed assertion Google exchanges for an OAuth token (RFC 7523). Exported for tests. */
export async function assertion(acc: ServiceAccount, now = Date.now()): Promise<string> {
  const iat = Math.floor(now / 1000);
  const part = (o: object) => b64url(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: acc.email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', acc.key, enc.encode(unsigned));
  return `${unsigned}.${b64url(new Uint8Array(sig))}`;
}

async function accessToken(acc: ServiceAccount, now: number): Promise<string | null> {
  const hit = tokens.get(acc.email);
  if (hit && hit.exp - now / 1000 > EARLY_S) return hit.token;
  const res = await providerJson(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: await assertion(acc, now),
    }),
  });
  const d = res.data as { access_token?: unknown; expires_in?: unknown } | null;
  if (!res.ok || typeof d?.access_token !== 'string') return null;
  const ttl = typeof d.expires_in === 'number' && d.expires_in > 0 ? d.expires_in : 3600;
  if (tokens.size > 20) tokens.clear();
  tokens.set(acc.email, { token: d.access_token, exp: Math.floor(now / 1000) + ttl });
  return d.access_token;
}

/** The registration token inside a stored `fcm:<token>` endpoint. */
export const fcmToken = (endpoint: string) => endpoint.slice(4);

/**
 * The data an Android device receives: what the notification shows, never message content. Google carries it, so it
 * holds no sender or conversation id either: the tag is an opaque keyed hash (still one per conversation, so a newer
 * notification replaces the older), and the path keeps its room number only for a notification that may show text.
 * Any query besides `ch` and `note` is left out as well: the released apps know those two, and take a path with
 * another one for a stranger's and open their first page instead of the house.
 */
export async function fcmData(env: Env, payload: PushPayload): Promise<Record<string, string>> {
  const open = !payload.private && payload.tag.endsWith(':test');
  const tag = (await sign(env.SESSION_SECRET, `fcm-tag:${payload.tag}`)).slice(0, 22);
  return {
    // never a person's name: a call or invitation carries a title without one
    title: payload.safeTitle ?? payload.title,
    ...(payload.live && { live: '1' }),
    ...(payload.wait && { call: '1' }),
    ...(payload.done && { done: '1' }),
    body: open ? payload.body : FCM_BODY,
    tag,
    url: payload.private || !/\?(?:ch|note)=\d+$/.test(payload.url) ? payload.url.split('?', 1)[0]! : payload.url,
  };
}

/**
 * Send one notification to one device. Answers an HTTP-like status: 200 accepted; 410 when FCM says the token is
 * UNREGISTERED (delete it; no other answer is 404 or 410); 0 when nothing got through. Only the status is ever logged.
 */
export async function sendFcm(
  env: Env,
  endpoint: string,
  payload: PushPayload,
  o: { ttl: number },
  now = Date.now(),
): Promise<number> {
  try {
    const acc = await serviceAccount(env);
    if (!acc) return 0;
    const bearer = await accessToken(acc, now);
    if (!bearer) return 0;
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${acc.project}/messages:send`, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(5_000),
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token: fcmToken(endpoint),
          data: await fcmData(env, payload),
          android: { priority: 'HIGH', ttl: `${Math.max(0, Math.round(o.ttl))}s` },
        },
      }),
    });
    if (res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return 200;
    }
    if (res.status === 401) tokens.delete(acc.email);
    // An error body is small JSON. Only a token FCM itself calls UNREGISTERED is reported as gone (410): a plain 404
    // can also mean a wrong project, and the caller deletes a device on 404, so that is reported as 502 instead.
    const text = (await res.text().catch(() => '')).slice(0, 4096);
    if (/"errorCode"\s*:\s*"UNREGISTERED"/.test(text)) return 410;
    return res.status === 404 || res.status === 410 ? 502 : res.status;
  } catch {
    console.error(JSON.stringify({ msg: 'fcm failed' }));
    return 0;
  }
}
