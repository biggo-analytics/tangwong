import { SIGN_IN_PROVIDERS, type SignInProvider } from '@tangwong/protocol';
import * as v from 'valibot';
import { b64url, fromB64url, randomId, sign, verify } from './auth';
import { providerJson } from './upstream';

/**
 * Optional sign-in with LINE, Google, Facebook, Discord, Microsoft or GitHub (authorization code flow; ADR 0011 and
 * ADR 0021). A provider is enabled only when its client id and secret are configured.
 *
 * - LINE, Google and Microsoft speak OpenID Connect: the ID token from the token endpoint names the person.
 * - Facebook, Discord and GitHub are plain OAuth 2.0: the access token is used once, to read the person's id and
 *   display name from the provider's API, and is then dropped. It is never stored.
 *
 * We ask for the least each provider allows: an id and a display name. Google also gives the email, shown only to
 * the account owner in their list of linked sign-ins. Nothing asks for friends lists or posting rights. The
 * provider's id is stored as an HMAC, never in clear, and only to find the same TangWong account on another device.
 */
export type Provider = SignInProvider;
export const PROVIDERS = SIGN_IN_PROVIDERS;

/** Who signed in, as the provider says. */
export interface Identity {
  sub: string;
  name: string;
  email?: string;
}

type Claims = v.InferOutput<typeof ClaimsSchema>;

interface Conf {
  authorize: string;
  token: string;
  /** Space-separated scopes; empty = the provider's default (GitHub: public profile, read-only). */
  scope: string;
  /** Send a PKCE challenge (RFC 7636). Only for providers that document it. */
  pkce: boolean;
  /** Facebook takes the code exchange as a GET with query parameters. */
  tokenByGet?: boolean;
  /** Extra authorization parameters. */
  params?: Record<string, string>;
  /** OpenID Connect: whether the ID token's issuer is this provider. */
  issuer?: (claims: Claims) => boolean;
  /** Plain OAuth 2.0: read the person from the provider's API with the access token. */
  profile?: (accessToken: string, env: Env) => Promise<Identity | null>;
  id: (env: Env) => string | undefined;
  secret: (env: Env) => string | undefined;
}

const SubSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(255));
const NameField = v.optional(v.nullable(v.string()));

/** GET a JSON profile; null on any failure. */
async function getJson<T extends v.GenericSchema>(
  schema: T,
  url: string,
  headers: Record<string, string>,
): Promise<v.InferOutput<T> | null> {
  const res = await providerJson(url, { headers: { Accept: 'application/json', ...headers } });
  if (!res.ok) return null;
  const r = v.safeParse(schema, res.data);
  return r.success ? r.output : null;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Facebook's `appsecret_proof`: HMAC-SHA256 of the access token keyed with the app secret, in hex. */
export async function appSecretProof(appSecret: string, accessToken: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(accessToken)));
}

const MS_TENANT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const CONF: Record<Provider, Conf> = {
  line: {
    authorize: 'https://access.line.me/oauth2/v2.1/authorize',
    token: 'https://api.line.me/oauth2/v2.1/token',
    scope: 'openid profile',
    pkce: true,
    issuer: (c) => c.iss === 'https://access.line.me',
    id: (env) => env.LINE_LOGIN_CHANNEL_ID,
    secret: (env) => env.LINE_LOGIN_CHANNEL_SECRET,
  },
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    // Google also gives the email, shown only to the account owner in their list of linked sign-ins
    scope: 'openid profile email',
    pkce: true,
    issuer: (c) => c.iss === 'https://accounts.google.com' || c.iss === 'accounts.google.com',
    id: (env) => env.GOOGLE_CLIENT_ID,
    secret: (env) => env.GOOGLE_CLIENT_SECRET,
  },
  // Personal Microsoft accounts and work or school accounts ("common"). The issuer names the person's tenant.
  microsoft: {
    authorize: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'openid profile',
    pkce: true,
    issuer: (c) =>
      typeof c.tid === 'string' && MS_TENANT.test(c.tid) && c.iss === `https://login.microsoftonline.com/${c.tid}/v2.0`,
    id: (env) => env.MICROSOFT_CLIENT_ID,
    secret: (env) => env.MICROSOFT_CLIENT_SECRET,
  },
  // Unversioned Graph API URLs use the app's default version, so they do not expire with a pinned version.
  facebook: {
    authorize: 'https://www.facebook.com/dialog/oauth',
    token: 'https://graph.facebook.com/oauth/access_token',
    scope: 'public_profile',
    pkce: false,
    tokenByGet: true,
    profile: async (token, env) => {
      const proof = await appSecretProof(env.FACEBOOK_APP_SECRET!, token);
      const q = new URLSearchParams({ fields: 'id,name', access_token: token, appsecret_proof: proof });
      const me = await getJson(v.object({ id: SubSchema, name: NameField }), `https://graph.facebook.com/me?${q}`, {});
      return me && { sub: me.id, name: me.name ?? '' };
    },
    id: (env) => env.FACEBOOK_APP_ID,
    secret: (env) => env.FACEBOOK_APP_SECRET,
  },
  discord: {
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    scope: 'identify',
    pkce: false,
    // skip the consent screen when the person has already allowed this app
    params: { prompt: 'none' },
    profile: async (token) => {
      const me = await getJson(
        v.object({ id: SubSchema, username: NameField, global_name: NameField }),
        'https://discord.com/api/users/@me',
        { Authorization: `Bearer ${token}` },
      );
      return me && { sub: me.id, name: me.global_name || me.username || '' };
    },
    id: (env) => env.DISCORD_CLIENT_ID,
    secret: (env) => env.DISCORD_CLIENT_SECRET,
  },
  // No scope: read-only access to public information, which is all we need (id, login, name).
  github: {
    authorize: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    scope: '',
    pkce: true,
    profile: async (token) => {
      const me = await getJson(
        v.object({ id: v.pipe(v.number(), v.integer(), v.minValue(1)), login: NameField, name: NameField }),
        'https://api.github.com/user',
        {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'TangWong',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      );
      return me && { sub: String(me.id), name: me.name || me.login || '' };
    },
    id: (env) => env.GITHUB_CLIENT_ID,
    secret: (env) => env.GITHUB_CLIENT_SECRET,
  },
};

export const OAUTH_COOKIE = 'tw_oauth';
const FLOW_TTL_S = 600;
const URL_SAFE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
const enc = new TextEncoder();
const dec = new TextDecoder();

export const enabled = (env: Env, p: Provider) => !!(CONF[p].id(env) && CONF[p].secret(env));
export const providers = (env: Env): Record<Provider, boolean> =>
  Object.fromEntries(PROVIDERS.map((p) => [p, enabled(env, p)])) as Record<Provider, boolean>;

/** Only same-site relative paths, never `//host` or `/\host`. */
export function safeNext(next: string | undefined): string {
  if (!next?.startsWith('/') || next.startsWith('//') || /[\\\p{Cc}]/u.test(next)) return '/';
  // The consent page carries a URL-encoded redirect, PKCE challenge and provider state through sign-in.
  if (next.length > (next.startsWith('/connect?') ? 2200 : 200)) return '/';
  return next;
}

const FlowSchema = v.object({
  p: v.picklist(PROVIDERS),
  s: v.string(),
  cv: v.string(),
  n: v.string(),
  next: v.string(),
  sid: v.optional(v.string()),
  apple: v.optional(v.string()),
  calendar: v.optional(
    v.object({
      house: v.string(),
      booking: v.number(),
      availability: v.optional(v.object({ zone: v.string(), revision: v.number() })),
    }),
  ),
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
  sid?: string,
  apple?: string,
  calendar?: Flow['calendar'],
): Promise<{ url: string; cookie: string }> {
  const conf = CONF[p];
  const flow: Flow = {
    p,
    s: randomId(32, URL_SAFE.slice(0, 62)),
    cv: randomId(64, URL_SAFE),
    n: randomId(24, URL_SAFE.slice(0, 62)),
    next: safeNext(next),
    sid,
    apple,
    calendar,
    exp: Math.floor(now / 1000) + FLOW_TTL_S,
  };
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: conf.id(env)!,
    redirect_uri: redirectUri,
    state: flow.s,
  });
  if (calendar) {
    q.set(
      'scope',
      calendar.availability
        ? 'https://www.googleapis.com/auth/calendar.freebusy'
        : 'https://www.googleapis.com/auth/calendar.events.owned',
    );
    q.set('prompt', 'select_account consent');
  } else if (conf.scope) q.set('scope', conf.scope);
  for (const [k, val] of Object.entries(conf.params ?? {})) q.set(k, val);
  if (conf.issuer) q.set('nonce', flow.n);
  if (conf.pkce) {
    q.set('code_challenge', b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(flow.cv)))));
    q.set('code_challenge_method', 'S256');
  }
  const body = b64url(enc.encode(JSON.stringify(flow)));
  return { url: `${conf.authorize}?${q}`, cookie: `${body}.${await sign(env.SESSION_SECRET, `oauth|${body}`)}` };
}

export async function readFlow(secret: string, token: string | undefined, now = Date.now()): Promise<Flow | null> {
  if (!token || token.length > 3900) return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined || !(await verify(secret, `oauth|${body}`, sig))) return null;
  try {
    const r = v.safeParse(FlowSchema, JSON.parse(dec.decode(fromB64url(body))));
    return r.success && r.output.exp * 1000 > now ? r.output : null;
  } catch {
    return null;
  }
}

export function flowCookie(value: string, secure: boolean, maxAge = FLOW_TTL_S): string {
  return `${OAUTH_COOKIE}=${value}; Path=/api/auth; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

const ClaimsSchema = v.object({
  iss: v.string(),
  sub: SubSchema,
  aud: v.union([v.string(), v.array(v.string())]),
  exp: v.number(),
  nonce: v.optional(v.string()),
  name: v.optional(v.string()),
  email: v.optional(v.pipe(v.string(), v.maxLength(254))),
  /** Microsoft: the tenant the person belongs to (part of the issuer). */
  tid: v.optional(v.string()),
});

const TokensSchema = v.object({
  id_token: v.optional(v.string()),
  access_token: v.optional(v.string()),
});

export type FinishResult = ({ ok: true } & Identity) | { ok: false; code: string };

/** Exchange the code for tokens at the provider's token endpoint. */
export async function exchange(env: Env, p: Provider, flow: Flow, code: string, redirectUri: string) {
  const conf = CONF[p];
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: conf.id(env)!,
    client_secret: conf.secret(env)!,
  });
  if (conf.pkce) params.set('code_verifier', flow.cv);
  const res = conf.tokenByGet
    ? await providerJson(`${conf.token}?${params}`, { headers: { Accept: 'application/json' } })
    : await providerJson(conf.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: params,
      });
  if (!res.ok) return null;
  const r = v.safeParse(TokensSchema, res.data);
  return r.success ? r.output : null;
}

/**
 * Exchange the code for tokens and find out who signed in.
 *
 * OpenID Connect: the ID token arrives directly from the provider's token endpoint over TLS, so issuer, audience,
 * expiry and nonce checks are sufficient here (OpenID Connect Core 1.0, section 3.1.3.7, item 6).
 * Plain OAuth 2.0: the access token arrives the same way and is used for one call to the provider's API.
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
  const conf = CONF[p];
  const tokens = await exchange(env, p, flow, code, redirectUri).catch(() => null);
  if (!tokens) return { ok: false, code: 'token_failed' };

  if (conf.profile) {
    if (!tokens.access_token) return { ok: false, code: 'no_access_token' };
    const who = await conf.profile(tokens.access_token, env).catch(() => null);
    return who ? { ok: true, ...who } : { ok: false, code: 'profile_failed' };
  }

  if (!tokens.id_token) return { ok: false, code: 'no_id_token' };
  const part = tokens.id_token.split('.')[1];
  let claims: Claims;
  try {
    const r = v.safeParse(ClaimsSchema, JSON.parse(dec.decode(fromB64url(part ?? ''))));
    if (!r.success) return { ok: false, code: 'bad_id_token' };
    claims = r.output;
  } catch {
    return { ok: false, code: 'bad_id_token' };
  }
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!conf.issuer?.(claims)) return { ok: false, code: 'bad_issuer' };
  if (!aud.includes(conf.id(env)!)) return { ok: false, code: 'bad_audience' };
  if (claims.exp * 1000 < now - 60_000) return { ok: false, code: 'expired' };
  if (claims.nonce !== flow.n) return { ok: false, code: 'bad_nonce' };
  return { ok: true, sub: claims.sub, name: claims.name ?? '', ...(claims.email ? { email: claims.email } : {}) };
}

/** Pseudonymous key for an identity: the raw provider id is never stored. */
export const identityKey = (secret: string, p: Provider, sub: string) => sign(secret, `identity|${p}|${sub}`);
