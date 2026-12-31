import { SIGN_IN_NAMES } from '@tangwong/protocol';
import type { Context } from 'hono';
import { html } from 'hono/html';
import * as v from 'valibot';
import { accounts } from './access';
import { b64url, fromB64url, sign } from './auth';
import { type App, body, fail, limit, limitNetwork } from './http';
import { begin, enabled, flowCookie, PROVIDERS, type Provider, safeNext } from './oauth';

/**
 * WKWebView and ASWebAuthenticationSession have separate cookie jars. The browser
 * proves the provider identity. Only the initiating app can link it or get a cookie.
 */
type RequestTicket = { provider: Provider; next: string; binding: string };
export type Login = { provider: Provider; next: string; key: string; label?: string; email?: string };
type Ctx = Context<App>;
const TOKEN = /^[a-zA-Z0-9_-]{43}$/;
const nonce = v.pipe(v.string(), v.regex(TOKEN));
// A 12-byte AES-GCM IV encoded as base64url is always 16 characters.
const IV_LENGTH = 16;
const startSchema = v.object({ provider: v.picklist(PROVIDERS), challenge: nonce, next: v.optional(v.string(), '/') });
const finishSchema = v.object({ code: nonce, verifier: nonce });
const enc = new TextEncoder();
const dec = new TextDecoder();

function appOrigin(c: Ctx) {
  const url = new URL(c.req.url);
  if (url.protocol !== 'https:' || (c.req.method === 'POST' && c.req.header('Origin') !== url.origin))
    throw fail(403, 'bad_origin');
  return url.origin;
}

function destination(origin: string, next: string) {
  const local = safeNext(next);
  if (!/^\/(?:h\/[a-z0-9]{10}\/?)?(?:\?[^#]*)?$/.test(local)) return '/';
  const url = new URL(local, origin);
  url.searchParams.delete('login');
  return safeNext(url.pathname + url.search);
}

// Never put the app's session id in the browser flow cookie or a URL.
const binding = (c: Ctx, challenge: string) =>
  sign(
    c.env.SESSION_SECRET,
    `apple-binding|${appOrigin(c)}|${c.get('session')?.uid ?? ''}|${c.get('grant')?.sid ?? ''}|${challenge}`,
  );
const ticketKey = (c: Ctx, proof: string, code: string) =>
  sign(c.env.SESSION_SECRET, `apple-ticket|${appOrigin(c)}|${proof}|${code}`);

// Encrypt short-lived data (including the invite path or an email) with the random
// 256-bit ticket. Storage holds neither the ticket nor readable personal data.
async function issue(c: Ctx, proof: string, data: RequestTicket | Login) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const code = b64url(bytes);
  const id = await ticketKey(c, proof, code);
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(id) },
    key,
    enc.encode(JSON.stringify(data)),
  );
  if (!(await accounts(c).saveAppleTicket(id, b64url(iv) + b64url(new Uint8Array(ciphertext)))))
    throw fail(503, 'temporarily_unavailable');
  return code;
}

async function consume<T extends RequestTicket | Login>(c: Ctx, proof: string, code: string): Promise<T> {
  const id = await ticketKey(c, proof, code);
  const sealed = await accounts(c).takeAppleTicket(id);
  if (!sealed) throw fail(403, 'expired');
  const key = await crypto.subtle.importKey('raw', fromB64url(code), 'AES-GCM', false, ['decrypt']);
  const data = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64url(sealed.slice(0, IV_LENGTH)), additionalData: enc.encode(id) },
    key,
    fromB64url(sealed.slice(IV_LENGTH)),
  );
  return JSON.parse(dec.decode(data)) as T;
}

export async function startApple(c: Ctx) {
  const origin = appOrigin(c);
  // Everyone's sign-ins wait in one small table: accounts of one's own must not buy more of it.
  await limitNetwork(c, 'apple-start');
  const { provider, challenge, next } = await body(c, startSchema);
  if (!enabled(c.env, provider)) throw fail(404, 'no_provider');
  const ticket = await issue(c, 'start', {
    provider,
    next: destination(origin, next),
    binding: await binding(c, challenge),
  });
  return c.json({ path: `/api/apple/authorize?ticket=${ticket}` });
}

// No script and nothing from outside: the provider's name comes from our own list, and the template escapes the address.
const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/**
 * The page between the app and the provider. Any app on the device can open this address and claim the app's return
 * scheme, and a provider that already knows the person answers without asking them. So a person has to see who is
 * asking and press the link before their identity goes to an app (RFC 8252, section 8.6).
 */
const askPage = (name: string, url: string) => html`<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#4A4FE0">
<title>เข้าสู่ระบบแอปตั้งวง</title>
<style>
:root{--bg:#F3F2EE;--card:#fff;--ink:#252A47;--ink2:#646A85;--accent:#4A4FE0;--on:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#12131C;--card:#1C1E2C;--ink:#ECEDF6;--ink2:#A2A6BE;--accent:#8F93FF;--on:#12131C}}
body{margin:0;min-height:100vh;box-sizing:border-box;display:grid;place-items:center;background:var(--bg);color:var(--ink);font-family:"Anuphan","Noto Sans Thai",system-ui,sans-serif;padding:16px}
main{max-width:360px;text-align:center;background:var(--card);border-radius:20px;padding:28px 24px;box-shadow:0 10px 30px rgba(0,0,0,.12)}
h1{font-size:22px;margin:0 0 8px}
p{color:var(--ink2);margin:0 0 18px;line-height:1.5}
a{display:inline-block;font-weight:600;padding:12px 20px;border-radius:12px;background:var(--accent);color:var(--on);text-decoration:none}
p.no{font-size:14px;margin:18px 0 0}
</style>
</head>
<body>
<main>
  <h1>เข้าสู่ระบบแอปตั้งวง</h1>
  <p>แอปตั้งวงในเครื่องนี้ขอเข้าสู่ระบบด้วยบัญชี ${name} ของคุณ</p>
  <a href="${url}">ไปต่อกับ ${name}</a>
  <p class="no">ถ้าคุณไม่ได้กดเข้าสู่ระบบในแอปตั้งวง ให้ปิดหน้านี้</p>
</main>
</body>
</html>`;

export async function authorizeApple(c: Ctx) {
  const origin = appOrigin(c);
  await limit(c, 'auth');
  const ticket = c.req.query('ticket');
  if (!ticket || !TOKEN.test(ticket)) throw fail(400, 'invalid');
  const { provider, next, binding } = await consume<RequestTicket>(c, 'start', ticket);
  if (!enabled(c.env, provider)) throw fail(404, 'no_provider');
  // The ordinary provider callback still validates its own browser sid, state,
  // nonce and provider PKCE. That browser may be signed in as someone else.
  const { url, cookie } = await begin(
    c.env,
    provider,
    `${origin}/api/auth/${provider}/callback`,
    next,
    Date.now(),
    c.get('grant')?.sid,
    binding,
  );
  c.header('Set-Cookie', flowCookie(cookie, true));
  c.header('Content-Security-Policy', PAGE_CSP);
  c.header('X-Frame-Options', 'DENY');
  return c.html(askPage(SIGN_IN_NAMES[provider], url));
}

const RETURN = 'dev.biggo-analytics.tangwong://auth';
export const appleError = (error: string) => `${RETURN}?error=${error}`;
export async function appleCallback(c: Ctx, proof: string, login: Login) {
  return `${RETURN}?code=${await issue(c, proof, login)}`;
}

export async function redeemApple(c: Ctx) {
  appOrigin(c);
  await limit(c, 'apple-finish');
  const { code, verifier } = await body(c, finishSchema);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
  return consume<Login>(c, await binding(c, challenge), code);
}
