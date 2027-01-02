import { isFcmEndpoint, PUSH_MUTE, type PushPayload } from '@tangwong/protocol';
import { b64url, fromB64url } from './auth';
import { providerStatus } from './upstream';

/*
 * Web Push from the Worker (ADR 0019), with WebCrypto only:
 * - the message is encrypted for the browser per RFC 8291 (ECDH P-256 + HKDF + AES-128-GCM, "aes128gcm" of RFC 8188),
 *   so the push service (Google, Mozilla, Apple, Microsoft) carries it without being able to read it;
 * - the request is signed with the server's key per RFC 8292 (VAPID: an ES256 JWT), the key the browser subscribed with.
 * The key is the secret VAPID_PRIVATE_KEY: a P-256 private key, PKCS #8 DER in base64url (`pnpm vapid` makes one).
 * The public key is worked out from it, so the two can never disagree. Without the secret, push is off.
 */

const enc = new TextEncoder();

/** Keys are internal, e.g. d:sender or t:thread. Tests always go through. */
export function pushCategory(key: string): number {
  switch (key.split(':', 1)[0]) {
    case 'd':
    case 'g':
      return PUSH_MUTE.direct;
    case 'm':
    case 't':
      return PUSH_MUTE.activity;
    case 'r':
      return PUSH_MUTE.rooms;
    case 'n':
      return PUSH_MUTE.notes;
    case 'ev':
    case 'cal':
      return PUSH_MUTE.events;
    case 'daily':
      return PUSH_MUTE.daily;
    case 'loan':
      return PUSH_MUTE.loans;
    case 'c':
      return PUSH_MUTE.calls;
    case 'i':
      return PUSH_MUTE.invites;
    case 'tk':
      return PUSH_MUTE.tasks;
    default:
      return 0;
  }
}

/** Tags on queued messages also include the house id. */
export const pushBit = (payload: PushPayload) => pushCategory(payload.tag.slice(payload.tag.indexOf(':') + 1));

/** A call or invitation is stale after this long: a device that comes back later should not ring. */
export const PUSH_TTL_CALL_S = 600;
/** Calls to someone away (ADR 0045): how long one is kept, how often it rings their devices again, and the limits. */
export const CALL_KEEP_MS = 7 * 86_400_000;
export const CALL_AGAIN_MS = 60_000;
export const CALL_PER_HOUR = 5;
export const CALL_WAITING_MAX = 3;

/** Batching: at most one push per person per conversation (sender or thread) in this window. See batchMessage. */
export const PUSH_GAP_MS = 3 * 60_000;
/** Pushes one house sends in one go (an alarm or a message). A free-plan Worker may make 50 requests per invocation. */
export const PUSH_PER_RUN = 40;
/** Longest message preview in a notification. */
export const PREVIEW_MAX = 80;

/**
 * Push services this house sends to (https only). Every endpoint a browser gives points at one of them: Chrome,
 * Edge on Android, Opera and Samsung Internet use Google (FCM), Firefox Mozilla, Safari Apple, Edge on Windows
 * Microsoft (WNS). Anything else is refused, so a member cannot make the house send requests to any address.
 */
export const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];

/** Whether the house may send to `endpoint`. In e2e (E2E_FAKE_PUSH) a fake push service on the site itself is allowed. */
export function pushEndpointOk(endpoint: string, env: Env, origin?: string | null): boolean {
  // an Android app device: a Firebase token, sent to through FCM and never fetched as an address
  if (isFcmEndpoint(endpoint)) return true;
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (env.E2E_FAKE_PUSH && origin && u.origin === origin && u.pathname.startsWith('/api/e2e/push/')) return true;
  if (u.protocol !== 'https:' || u.port) return false;
  // Chrome also issues FCM subscriptions on this specific host. Allow just its push route,
  // never the rest of google.com or arbitrary paths on the same host.
  if (u.hostname === 'jmt17.google.com')
    return !u.search && !u.hash && /^\/fcm\/send\/[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)?$/.test(u.pathname);
  return PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
}

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', concat(ikm), 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: concat(salt), info: concat(info) },
    key,
    bytes * 8,
  );
  return new Uint8Array(bits);
}

/** ECDH parameters. The Workers types name the peer key `$public`; the runtime (and the standard) read `public`. */
export const ecdhWith = (peer: CryptoKey) =>
  ({ name: 'ECDH', public: peer }) as unknown as SubtleCryptoDeriveKeyAlgorithm;

/** The record size announced in the header. A push message is one record, well under it. */
const RECORD_SIZE = 4096;
/** Push services accept 4096 bytes of body: header (86) + tag (16) + the padding delimiter (1) leave this much. */
export const MAX_PLAINTEXT = 4096 - 86 - 16 - 1;

/**
 * Encrypt `plain` for one browser (RFC 8291 section 3.4, content coding aes128gcm). `p256dh` and `auth` are the
 * subscription's keys. Tests pass a fixed `salt` and server key pair to compare with the RFC's example.
 */
export async function encryptPayload(
  plain: Uint8Array,
  p256dh: string,
  auth: string,
  fixed?: { salt: Uint8Array; keys: CryptoKeyPair },
): Promise<Uint8Array<ArrayBuffer>> {
  if (plain.length > MAX_PLAINTEXT) throw new Error('push payload too large');
  const uaPublic = fromB64url(p256dh);
  const authSecret = fromB64url(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw new Error('bad subscription keys');
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const local =
    fixed?.keys ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', local.publicKey)) as ArrayBuffer);
  const ua = await crypto.subtle.importKey('raw', concat(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits(ecdhWith(ua), local.privateKey, 256));
  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0x00 || ua_public || as_public, 32)
  const ikm = await hkdf(authSecret, ecdh, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', concat(cek), 'AES-GCM', false, ['encrypt']);
  // one record, the last one: the plaintext, then the delimiter 0x02 and no padding
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: concat(nonce) },
    key,
    concat(plain, Uint8Array.of(2)),
  );
  // header: salt (16) | record size (4, big-endian) | key id length (1) | key id = the server's public key (65)
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  return concat(header, asPublic, new Uint8Array(sealed));
}

export interface Vapid {
  /** The private key, for signing. */
  key: CryptoKey;
  /** Base64url of the uncompressed public key (65 bytes): what browsers subscribe with. */
  pub: string;
}

const vapidKeys = new Map<string, Promise<Vapid | null>>();

/** The server's VAPID key pair from the VAPID_PRIVATE_KEY secret, or null when it is unset or unreadable (push off). */
export function vapid(env: Env): Promise<Vapid | null> {
  const secret = env.VAPID_PRIVATE_KEY?.trim();
  if (!secret) return Promise.resolve(null);
  let got = vapidKeys.get(secret);
  if (!got) {
    got = readVapid(secret);
    vapidKeys.set(secret, got);
  }
  return got;
}

async function readVapid(secret: string): Promise<Vapid | null> {
  try {
    const der = fromB64url(secret.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''));
    const alg = { name: 'ECDSA', namedCurve: 'P-256' };
    const full = await crypto.subtle.importKey('pkcs8', concat(der), alg, true, ['sign']);
    const jwk = (await crypto.subtle.exportKey('jwk', full)) as JsonWebKey;
    if (!jwk.x || !jwk.y || !jwk.d) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, alg, false, ['sign']);
    return { key, pub: b64url(concat(Uint8Array.of(4), fromB64url(jwk.x), fromB64url(jwk.y))) };
  } catch {
    console.error(JSON.stringify({ msg: 'VAPID_PRIVATE_KEY is not a P-256 key (PKCS #8, base64url): push is off' }));
    return null;
  }
}

/** Whether any kind of push is configured: a VAPID key (browsers) or an FCM secret (Android app). Cheap, no parsing. */
export const pushConfigured = (env: Env) => !!(env.VAPID_PRIVATE_KEY || env.FCM_SERVICE_ACCOUNT);

/** Whether this server can send pushes (a VAPID key is set and readable). */
export const pushOn = async (env: Env) => (await vapid(env)) !== null;

/** How long a signed VAPID token lasts (RFC 8292 allows at most 24 hours); one is reused while it has an hour left. */
const JWT_TTL_S = 12 * 3600;
const jwts = new Map<string, { jwt: string; exp: number }>();

/** `Authorization: vapid t=<JWT>, k=<public key>` for one push service (RFC 8292 section 3). */
export async function vapidAuthorization(keys: Vapid, endpoint: string, subject: string, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const cacheKey = `${keys.pub}|${aud}|${subject}`;
  const hit = jwts.get(cacheKey);
  if (hit && hit.exp - now / 1000 > 3600) return `vapid t=${hit.jwt}, k=${keys.pub}`;
  const exp = Math.floor(now / 1000) + JWT_TTL_S;
  const part = (o: object) => b64url(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud, exp, sub: subject })}`;
  // WebCrypto's ECDSA signature is r || s (64 bytes), which is what a JWS ES256 signature is
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.key, enc.encode(unsigned));
  const jwt = `${unsigned}.${b64url(new Uint8Array(sig))}`;
  if (jwts.size > 100) jwts.clear();
  jwts.set(cacheKey, { jwt, exp });
  return `vapid t=${jwt}, k=${keys.pub}`;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** `Topic` (RFC 8030 section 5.4): a push service keeps only the newest undelivered message per topic. */
async function topicOf(tag: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(tag)));
  return b64url(h).slice(0, 32);
}

/**
 * Send one notification. Answers the push service's HTTP status (201 = accepted; 404 and 410 = the subscription is
 * gone and should be deleted), or 0 when the request did not get through.
 * `subject` is the VAPID contact: the site's address, which push services use to reach whoever runs it.
 */
export async function sendPush(
  keys: Vapid,
  to: PushTarget,
  payload: PushPayload,
  o: { ttl: number; subject: string },
): Promise<number> {
  try {
    const body = await encryptPayload(enc.encode(JSON.stringify(payload)), to.p256dh, to.auth);
    return await providerStatus(to.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuthorization(keys, to.endpoint, o.subject),
        TTL: String(Math.max(0, Math.round(o.ttl))),
        Urgency: 'high',
        Topic: await topicOf(payload.tag),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
      },
      body,
    });
  } catch {
    // A fetch error can include the full subscription URL.
    console.error(JSON.stringify({ msg: 'push failed', host: hostOf(to.endpoint) }));
    return 0;
  }
}

/** Only the host of an endpoint is ever logged: the full address lets anyone with the keys reach that browser. */
export function hostOf(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return '';
  }
}

/** A push service answer that means the subscription will never work again. */
export const pushGone = (status: number) => status === 404 || status === 410;

// ---------- batching (pure, unit-tested) ----------

/** One person's state for one conversation key (a sender's private messages, or a thread). */
export type BatchRow = {
  /** When the last push for this key went out. */
  last: number;
  /** Messages since then that have not been pushed. */
  pending: number;
  /** Messages under this key since the person was last in the house (what the notification counts). */
  total: number;
};

/**
 * A new message for someone who is away: push it now when nothing was pushed for this key in the last
 * {@link PUSH_GAP_MS}, otherwise only count it. The counted ones go out together when the window ends
 * ({@link batchDue}), as one notification that replaces the earlier one (same tag).
 */
export function batchMessage(
  row: BatchRow | undefined,
  now: number,
  gap = PUSH_GAP_MS,
): { send: boolean; row: BatchRow } {
  const total = (row?.total ?? 0) + 1;
  if (!row || now - row.last >= gap) return { send: true, row: { last: now, pending: 0, total } };
  return { send: false, row: { last: row.last, pending: row.pending + 1, total } };
}

/** Counted messages wait until the window since the last push has passed. */
export const batchDue = (row: BatchRow, now: number, gap = PUSH_GAP_MS) => row.pending > 0 && now - row.last >= gap;

/** When the house should wake to send counted messages, or null when nothing waits. */
export function batchWake(rows: readonly BatchRow[], gap = PUSH_GAP_MS): number | null {
  let at: number | null = null;
  for (const r of rows) if (r.pending > 0 && (at === null || r.last + gap < at)) at = r.last + gap;
  return at;
}

/** The notification text for the newest message, with how many there are when more than one. */
export const batchText = (line: string, total: number) => (total > 1 ? `${line}\n(ข้อความใหม่ ${total} ข้อความ)` : line);

/** A short, single-line preview of a chat message. `names` turns `<@uid>` mentions into @name. */
export function previewOf(text: string, names: (uid: string) => string | undefined): string {
  const flat = text
    .replace(
      /<@([A-Za-z0-9_]{1,64})>/g,
      (_m, uid: string) => `@${uid === 'all' ? 'ทุกคน' : uid === 'here' ? 'ออนไลน์' : (names(uid) ?? 'สมาชิก')}`,
    )
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...flat];
  return chars.length > PREVIEW_MAX ? `${chars.slice(0, PREVIEW_MAX - 1).join('')}…` : flat;
}
