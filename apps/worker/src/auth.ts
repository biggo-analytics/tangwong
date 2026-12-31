import { type Look, LookSchema, NameSchema, SIGN_IN_PROVIDERS, type SignInProvider } from '@tangwong/protocol';
import * as v from 'valibot';

// Signed, HttpOnly session cookies and expiring invite tokens. HMAC-SHA256 with a secret that only the Worker holds.

export const SESSION_COOKIE = 'tw_session';
export const SESSION_TTL_S = 60 * 60 * 24 * 365;
export const INVITE_TTL_DAYS_MAX = 30;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const keys = new Map<string, Promise<CryptoKey>>();
function hmacKey(secret: string): Promise<CryptoKey> {
  let k = keys.get(secret);
  if (!k) {
    k = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
      'verify',
    ]);
    keys.set(secret, k);
  }
  return k;
}

export async function sign(secret: string, data: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(data))));
}

/** Who sent a problem report, as the directory knows them: a keyed code, never the account. */
export const reportSender = (secret: string, uid: string) => sign(secret, `support:${uid}`);

export async function verify(secret: string, data: string, sig: string): Promise<boolean> {
  try {
    return await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(sig), enc.encode(data));
  } catch {
    return false;
  }
}

/** Random id from a URL-safe alphabet, without modulo bias. */
export function randomId(len: number, alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'): string {
  const out: string[] = [];
  const limit = 256 - (256 % alphabet.length);
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < limit && out.length < len) out.push(alphabet[b % alphabet.length]!);
    }
  }
  return out.join('');
}

export const newUid = () => `u${randomId(20, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789')}`;
export const UID_RE = /^u[A-Za-z0-9]{20}$/;

const SessionSchema = v.object({
  v: v.literal(1),
  u: v.pipe(v.string(), v.regex(UID_RE)),
  n: NameSchema,
  l: LookSchema,
  /** Signed in with this provider (absent for guests). */
  p: v.optional(v.picklist(SIGN_IN_PROVIDERS)),
  sid: v.optional(v.string()),
  issued: v.optional(v.number()),
  exp: v.number(),
});

export interface Session {
  uid: string;
  name: string;
  look: Look;
  provider?: SignInProvider | undefined;
}

/** A profile refresh must neither rotate a login's id nor extend its lifetime. Times in milliseconds. */
export interface Grant {
  sid: string;
  issued: number;
  expires: number;
}

export async function issueSession(
  secret: string,
  s: Session,
  now = Date.now(),
  grant?: Grant | null,
): Promise<string> {
  const body = b64url(
    enc.encode(
      JSON.stringify({
        v: 1,
        u: s.uid,
        n: s.name,
        l: s.look,
        p: s.provider,
        sid: grant?.sid ?? randomId(26),
        issued: grant?.issued ?? now,
        exp: grant ? grant.expires / 1000 : Math.floor(now / 1000) + SESSION_TTL_S,
      }),
    ),
  );
  return `${body}.${await sign(secret, `session|${body}`)}`;
}

export async function readSession(
  secret: string,
  token: string | undefined,
  now = Date.now(),
): Promise<{ session: Session; grant: Grant } | null> {
  if (!token || token.length > 2048) return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return null;
  if (!(await verify(secret, `session|${body}`, sig))) return null;
  try {
    const parsed = v.safeParse(SessionSchema, JSON.parse(dec.decode(fromB64url(body))));
    if (!parsed.success || parsed.output.exp * 1000 <= now) return null;
    const { u, n, l, p, exp, sid, issued } = parsed.output;
    return {
      session: { uid: u, name: n, look: l, provider: p },
      grant: {
        // Old v1 cookies had no login id. Derive one from the authenticated body, independent of signature encoding.
        sid: sid ?? (await sign(secret, `legacy-session|${body}`)),
        issued: issued ?? (exp - SESSION_TTL_S) * 1000,
        expires: exp * 1000,
      },
    };
  } catch {
    return null;
  }
}

/** Marks the login a socket was opened with: when it was issued, and part of its random id. */
export const loginMark = (grant: Grant) => `${grant.issued.toString(36)}.${grant.sid.slice(0, 12)}`;

/**
 * Does this sign-out end that login? One login goes by its mark; every device goes by the moment of signing out, so a login
 * made right after it stays (as with the cookies themselves). A socket from before logins were marked counts as old.
 */
export const endsLogin = (out: string | number, login: string | undefined) =>
  typeof out === 'string' ? login === out : !login || Number.parseInt(login, 36) <= out;

export function sessionCookie(token: string, secure: boolean, grant?: Grant | null): string {
  const ttl = grant ? Math.max(0, Math.floor((grant.expires - Date.now()) / 1000)) : SESSION_TTL_S;
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${ttl}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function clearCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/** What an invite signs. The first batch of links has no number, so links made before batches existed still work. */
const inviteText = (house: string, exp: string, batch: number) =>
  `invite|${house}|${exp}${batch > 1 ? `|${batch}` : ''}`;

/**
 * Invite token for one house: `<expiry seconds>.<signature>`, or `<expiry seconds>.<batch>.<signature>` from the second batch
 * on. The house starts a new batch when it kicks somebody, which ends every link made before.
 */
export async function issueInvite(
  secret: string,
  house: string,
  days: number,
  batch = 1,
  now = Date.now(),
): Promise<string> {
  const exp = Math.floor(now / 1000) + Math.round(Math.min(INVITE_TTL_DAYS_MAX, Math.max(1, days)) * 86_400);
  return `${exp}.${batch > 1 ? `${batch}.` : ''}${await sign(secret, inviteText(house, String(exp), batch))}`;
}

/** The batch of a genuine invite that has not expired, or 0. Only the house knows whether that batch still counts. */
export async function checkInvite(secret: string, house: string, token: string, now = Date.now()): Promise<number> {
  const m = /^(\d{9,11})\.(?:([1-9]\d{0,8})\.)?([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m || Number(m[1]) * 1000 <= now) return 0;
  const batch = Number(m[2] ?? 1);
  return (await verify(secret, inviteText(house, m[1]!, batch), m[3]!)) ? batch : 0;
}

/** The calendar day in Thailand (UTC+7), used for daily salary and the nightly summary. */
export const bangkokDay = (now = Date.now()) => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
