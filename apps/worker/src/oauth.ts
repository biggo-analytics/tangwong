import * as v from 'valibot';
import { b64url, fromB64url, randomId, sign, verify } from './auth';

/**
 * Optional sign-in with Google or LINE (OpenID Connect, authorization code + PKCE).
 * A provider is enabled only when its client id and secret are configured.
 * We ask for `openid profile`, plus `email` from Google (shown only to the account owner in their list of linked
 * sign-ins); never a friends list. The provider's subject id is stored as an HMAC, never in clear, and only to find
 * the same TangWong account on another device.
 */
export type Provider = 'google' | 'line';
export const PROVIDERS = ['google', 'line'] as const;

interface Conf {
  authorize: string;
  token: string;
  issuers: string[];
  id: (env: Env) => string | undefined;
  secret: (env: Env) => string | undefined;
}

const CONF: Record<Provider, Conf> = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    id: (env) => env.GOOGLE_CLIENT_ID,
    secret: (env) => env.GOOGLE_CLIENT_SECRET,
  },
  line: {
    authorize: 'https://access.line.me/oauth2/v2.1/authorize',
    token: 'https://api.line.me/oauth2/v2.1/token',
    issuers: ['https://access.line.me'],
    id: (env) => env.LINE_LOGIN_CHANNEL_ID,
    secret: (env) => env.LINE_LOGIN_CHANNEL_SECRET,
  },
};

export const OAUTH_COOKIE = 'tw_oauth';
const FLOW_TTL_S = 600;
const URL_SAFE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
const enc = new TextEncoder();
const dec = new TextDecoder();

export const enabled = (env: Env, p: Provider) => !!(CONF[p].id(env) && CONF[p].secret(env));
export const providers = (env: Env): Record<Provider, boolean> => ({
  google: enabled(env, 'google'),
  line: enabled(env, 'line'),
});

/** Only same-site relative paths, never `//host` or `/\host`. */
export function safeNext(next: string | undefined): string {
  if (!next?.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || next.length > 200) return '/';
  return next;
}

const FlowSchema = v.object({
  p: v.picklist(PROVIDERS),
  s: v.string(),
  cv: v.string(),
  n: v.string(),
  next: v.string(),
  exp: v.number(),
});
type Flow = v.InferOutput<typeof FlowSchema>;

/** Build the provider's authorization URL and the signed, short-lived cookie that remembers this attempt. */
export async function begin(
  env: Env,
  p: Provider,
  redirectUri: string,
  next: string,
  now = Date.now(),
): Promise<{ url: string; cookie: string }> {
  const flow: Flow = {
    p,
    s: randomId(32, URL_SAFE.slice(0, 62)),
    cv: randomId(64, URL_SAFE),
    n: randomId(24, URL_SAFE.slice(0, 62)),
    next: safeNext(next),
    exp: Math.floor(now / 1000) + FLOW_TTL_S,
  };
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(flow.cv))));
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: CONF[p].id(env)!,
    redirect_uri: redirectUri,
    // Google also gives the email, shown only to the account owner in their list of linked sign-ins
    scope: p === 'google' ? 'openid profile email' : 'openid profile',
    state: flow.s,
    nonce: flow.n,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  const body = b64url(enc.encode(JSON.stringify(flow)));
  return { url: `${CONF[p].authorize}?${q}`, cookie: `${body}.${await sign(env.SESSION_SECRET, `oauth|${body}`)}` };
}

export async function readFlow(secret: string, token: string | undefined, now = Date.now()): Promise<Flow | null> {
  if (!token || token.length > 1024) return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined || !(await verify(secret, `oauth|${body}`, sig))) return null;
  try {
    const r = v.safeParse(FlowSchema, JSON.parse(dec.decode(fromB64url(body))));
    return r.success && r.output.exp * 1000 >= now ? r.output : null;
  } catch {
    return null;
  }
}

export function flowCookie(value: string, secure: boolean, maxAge = FLOW_TTL_S): string {
  return `${OAUTH_COOKIE}=${value}; Path=/api/auth; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

const ClaimsSchema = v.object({
  iss: v.string(),
  sub: v.pipe(v.string(), v.minLength(1), v.maxLength(255)),
  aud: v.union([v.string(), v.array(v.string())]),
  exp: v.number(),
  nonce: v.optional(v.string()),
  name: v.optional(v.string()),
  email: v.optional(v.pipe(v.string(), v.maxLength(254))),
});

export type FinishResult = { ok: true; sub: string; name: string; email?: string } | { ok: false; code: string };

/**
 * Exchange the code for tokens and check the ID token. The token arrives directly from the provider's
 * token endpoint over TLS, so issuer/audience/expiry/nonce checks are sufficient here
 * (OpenID Connect Core 1.0, section 3.1.3.7, item 6).
 */
export async function finish(
  env: Env,
  p: Provider,
  flow: Flow,
  code: string,
  state: string,
  redirectUri: string,
  now = Date.now(),
): Promise<FinishResult> {
  if (flow.p !== p || flow.s !== state) return { ok: false, code: 'bad_state' };
  const res = await fetch(CONF[p].token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: CONF[p].id(env)!,
      client_secret: CONF[p].secret(env)!,
      code_verifier: flow.cv,
    }),
  });
  if (!res.ok) return { ok: false, code: 'token_failed' };
  const tokens = (await res.json().catch(() => null)) as { id_token?: unknown } | null;
  if (typeof tokens?.id_token !== 'string') return { ok: false, code: 'no_id_token' };
  const part = tokens.id_token.split('.')[1];
  let claims: v.InferOutput<typeof ClaimsSchema>;
  try {
    const r = v.safeParse(ClaimsSchema, JSON.parse(dec.decode(fromB64url(part ?? ''))));
    if (!r.success) return { ok: false, code: 'bad_id_token' };
    claims = r.output;
  } catch {
    return { ok: false, code: 'bad_id_token' };
  }
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!CONF[p].issuers.includes(claims.iss)) return { ok: false, code: 'bad_issuer' };
  if (!aud.includes(CONF[p].id(env)!)) return { ok: false, code: 'bad_audience' };
  if (claims.exp * 1000 < now - 60_000) return { ok: false, code: 'expired' };
  if (claims.nonce !== flow.n) return { ok: false, code: 'bad_nonce' };
  return { ok: true, sub: claims.sub, name: claims.name ?? '', ...(claims.email ? { email: claims.email } : {}) };
}

/** Pseudonymous key for an identity: the raw provider id is never stored. */
export const identityKey = (secret: string, p: Provider, sub: string) => sign(secret, `identity|${p}|${sub}`);
