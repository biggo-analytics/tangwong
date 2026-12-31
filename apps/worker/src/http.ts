import { MAX_FILE_BYTES, TK_VIDEO_BYTES } from '@tangwong/protocol';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';
import * as v from 'valibot';
import { type Grant, readSession, SESSION_COOKIE, type Session, sign } from './auth';
import { directory } from './house-wipe';
import { MAIL_OFF } from './mail';
import { monitoring } from './metrics';
import type { Share } from './shares';

export type App = { Bindings: Env; Variables: { receivedAt: number; session: Session | null; grant: Grant | null } };

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 429 | 500 | 503, code: string) =>
  new HTTPException(status, { message: code });

export const TEAM_SHORTCUT = '/api/team/slack/shortcut';
const teamHook = (path: string) => path.startsWith('/api/team/hooks/') || path === TEAM_SHORTCUT;
export const LINE_HOOK = '/api/line/webhook';
const UPLOAD_PATH = /^\/api\/houses\/[a-z0-9]{10}\/(?:leave-)?files$/;
const TASK_UPLOAD_PATH = /^\/api\/houses\/[a-z0-9]{10}\/task-files$/;
const SPEECH_PATH = /^\/api\/houses\/[a-z0-9]{10}\/meeting-speech$/;
const REVIEW_PATH = /^\/api\/houses\/[a-z0-9]{10}\/standup-review$/;
/** A plan with every line rewritten is larger than the usual request. */
const PLAN_PATH = /^\/api\/houses\/[a-z0-9]{10}\/meet-plan$/;
const meetingBody = bodyLimit({ maxSize: 320000, onError: (c) => c.json({ error: 'body_too_large' }, 413) });
/** One shrunk picture for a report (PUT, image/jpeg): the only binary body besides files and speech. */
const REPORT_IMAGE_PATH = /^\/api\/reports\/[a-z0-9]{16}\/images$/;
const imageBody = bodyLimit({ maxSize: 600_000, onError: (c) => c.json({ error: 'image_too_large' }, 413) });
/** Closing a report may send its reply pictures with it: multipart, at most two JPEGs and the JSON (see report-admin). */
const REPORT_CLOSE_PATH = /^\/api\/(?:monitor|admin)\/reports\/[a-z0-9]{16}\/close$/;
const closeBody = bodyLimit({
  maxSize: 2 * 600_000 + 20_000,
  onError: (c) => c.json({ error: 'image_too_large' }, 413),
});
const FAKE_PUSH_PATH = /^\/api\/e2e\/push\/[A-Za-z0-9_-]{1,64}$/;
const isTaskUpload = (c: Context<App>) => c.req.method === 'POST' && TASK_UPLOAD_PATH.test(c.req.path);
export const isUpload = (c: Context<App>) =>
  isTaskUpload(c) || (c.req.method === 'POST' && UPLOAD_PATH.test(c.req.path));
export const isFakePush = (c: Context<App>) => c.env.E2E_FAKE_PUSH === '1' && FAKE_PUSH_PATH.test(c.req.path);

export const CLIENT_ERRORS = '/api/client-errors';
const diagnosticBody = bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: 'body_too_large' }, 413) });
const smallBody = bodyLimit({ maxSize: 8 * 1024, onError: (c) => c.json({ error: 'body_too_large' }, 413) });
const fileBody = bodyLimit({ maxSize: MAX_FILE_BYTES, onError: (c) => c.json({ error: 'file_too_large' }, 413) });
const taskFileBody = bodyLimit({ maxSize: TK_VIDEO_BYTES, onError: (c) => c.json({ error: 'file_too_large' }, 413) });
const hookBody = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: 'body_too_large' }, 413) });

const testHosts = new Set(['localhost', '127.0.0.1', '[::1]', 'tangwong.test']);

/** Refuse copied example secrets and accidental public use of the test server's private hooks. */
function configured(env: Env, url: string): boolean {
  const secret = env.SESSION_SECRET?.trim();
  if (!secret || secret.length < 32 || secret === 'replace-with-at-least-32-random-characters') return false;
  if (
    env.E2E_OLD_MAP ||
    env.E2E_FAKE_PUSH ||
    env.E2E_FAKE_YOUTUBE ||
    env.E2E_FAKE_TEAM ||
    env.E2E_FAKE_MAIL ||
    secret.startsWith('e2e-only-') ||
    secret.startsWith('test-secret-')
  ) {
    return testHosts.has(new URL(url).hostname);
  }
  return true;
}

function matchesOrigin(origin: string, url: string, extra: string): boolean {
  if (origin === new URL(url).origin) return true;
  // An origin is an exact scheme/host/port triple. Never interpret a missing origin, "null" or "*" as a grant.
  return !!extra && /^https?:\/\/[^/?#@\s]+$/.test(origin) && extra.split(',').some((s) => s.trim() === origin);
}

/** Separate revocation reads from the global identity directory. Only opaque markers survive erasure. */
async function sessionShard(env: Env, uid: string) {
  if (!env.ACCOUNTS) throw fail(500, 'server_misconfigured');
  const owner = await sign(env.SESSION_SECRET, `session-owner|${uid}`);
  const id = env.ACCOUNTS.idFromName(`sessions:${owner.slice(0, 2)}`);
  return { owner, shard: env.ACCOUNTS.get(id, { locationHint: 'apac' }) };
}

export async function revokeSessions(env: Env, uid: string, grant?: Grant) {
  const { owner, shard } = await sessionShard(env, uid);
  await shard.revoke(owner, grant);
}

export async function grantRevoked(env: Env, uid: string, grant: Grant) {
  if (grant.expires <= Date.now()) return true;
  const { owner, shard } = await sessionShard(env, uid);
  return shard.revoked(owner, grant);
}

const publicPaths = new Set(['/api/health', '/api/about', '/api/auth/providers', CLIENT_ERRORS, LINE_HOOK, MAIL_OFF]);

async function authenticate(c: Context<App>) {
  if (
    teamHook(c.req.path) ||
    publicPaths.has(c.req.path) ||
    c.req.path.startsWith('/api/admin/') ||
    c.req.path.startsWith('/api/monitor/')
  )
    return null;
  const credentials = await readSession(c.env.SESSION_SECRET, getCookie(c, SESSION_COOKIE));
  if (!credentials) return null;
  return (await grantRevoked(c.env, credentials.session.uid, credentials.grant)) ? null : credentials;
}

export function installHttp(app: Hono<App>) {
  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      if (err.status === 429 && err.message === 'rate_limited') c.header('Retry-After', '60');
      return c.json({ error: err.message }, err.status);
    }
    // Cloudflare marks temporary Durable Object failures. Do not replay a mutation or log its data.
    const busy = ('overloaded' in err && err.overloaded === true) || ('retryable' in err && err.retryable === true);
    const status = busy ? 503 : 500;
    console.error(JSON.stringify({ msg: 'api_error', method: c.req.method, route: routePath(c), status }));
    if (busy) c.header('Retry-After', '5');
    return c.json({ error: busy ? 'temporarily_unavailable' : 'internal' }, status);
  });

  app.use('/api/*', async (c, next) => {
    await next();
    if (c.res.status === 101) return;
    // Sample one in ten signed-in HTTP calls. Never count the observer or delay the response.
    if (
      monitoring(c.env) &&
      c.get('session') &&
      c.req.path !== '/api/quality' &&
      !c.req.header('Upgrade') &&
      Math.random() < 0.1
    ) {
      const ms = Math.max(0, Date.now() - c.get('receivedAt'));
      c.executionCtx.waitUntil(
        directory(c.env)
          .count(
            { http: 1, http5xx: Number(c.res.status >= 500), httpSlow: Number(ms > 1000), httpMs: ms },
            c.env.CF_VERSION_METADATA?.tag || c.env.CF_VERSION_METADATA?.id,
          )
          .catch(() => undefined),
      );
    }
    // A rejected upgrade may be an immutable Response from another Worker or a Durable Object.
    if (c.req.header('Upgrade')) {
      c.res = new Response(c.res.body, c.res);
      if (c.res.status === 503 && !c.res.headers.has('Retry-After')) c.res.headers.set('Retry-After', '5');
    }
    if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  app.use('/api/*', async (c, next) => {
    if (!configured(c.env, c.req.url)) throw fail(500, 'server_misconfigured');
    const origin = c.req.header('Origin');
    const write = c.req.method !== 'GET' && c.req.method !== 'HEAD';
    const upgrade = c.req.header('Upgrade')?.toLowerCase() === 'websocket';
    // CLI requests and signed webhooks can omit Origin. Browser sockets always send it.
    if (write || upgrade) {
      const accepted =
        origin !== undefined
          ? matchesOrigin(origin, c.req.url, c.env.ALLOWED_ORIGINS)
          : !upgrade && c.req.header('Sec-Fetch-Site') !== 'cross-site';
      if (!accepted) throw fail(403, 'bad_origin');
    }
    const upload = isUpload(c);
    const speech = c.req.method === 'POST' && SPEECH_PATH.test(c.req.path);
    const review = c.req.method === 'POST' && REVIEW_PATH.test(c.req.path);
    const plan = c.req.method === 'POST' && PLAN_PATH.test(c.req.path);
    const image = c.req.method === 'PUT' && REPORT_IMAGE_PATH.test(c.req.path);
    const closing = c.req.method === 'POST' && REPORT_CLOSE_PATH.test(c.req.path);
    if (write && !isFakePush(c)) {
      const type = c.req.header('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
      if (
        upload
          ? type !== 'application/octet-stream'
          : c.req.path === TEAM_SHORTCUT || c.req.path === MAIL_OFF
            ? // a mail program stops a topic with one of the two form types (RFC 8058)
              type !== 'application/x-www-form-urlencoded' &&
              !(c.req.path === MAIL_OFF && type === 'multipart/form-data')
            : image
              ? type !== 'image/jpeg'
              : type !== 'application/json' &&
                !(speech && type === 'application/octet-stream') &&
                !(closing && type === 'multipart/form-data')
      )
        throw fail(400, upload || image ? 'binary_required' : 'json_required');
    }
    c.set('receivedAt', Date.now());
    const credentials = await authenticate(c);
    c.set('session', credentials?.session ?? null);
    c.set('grant', credentials?.grant ?? null);
    // Reject unauthenticated or throttled uploads before even a chunked body is buffered.
    if (upload) {
      if (!credentials) throw fail(401, 'no_session');
      await limit(c, 'file');
    }
    if ((speech || review || plan) && !credentials) throw fail(401, 'no_session');
    if (review) await limit(c, 'standup-review');
    if (image) {
      if (!credentials) throw fail(401, 'no_session');
      await limit(c, 'support-image');
    }
    // Do not read a session, hit the identity directory or share the normal write budget.
    if (c.req.path === CLIENT_ERRORS) {
      await limit(c, 'client-errors');
      return diagnosticBody(c, next);
    }
    const checkSize =
      review || plan || (speech && c.req.header('Content-Type') === 'application/octet-stream')
        ? meetingBody
        : image
          ? imageBody
          : closing && c.req.header('Content-Type')?.toLowerCase().startsWith('multipart/form-data')
            ? closeBody
            : upload
              ? isTaskUpload(c)
                ? taskFileBody
                : fileBody
              : c.req.path === LINE_HOOK || teamHook(c.req.path)
                ? hookBody
                : smallBody;
    return checkSize(c, next);
  });
}

/** Only pass the identity and capabilities set by our handlers. Cookies, tokens and query strings stay at the edge. */
export function forward(c: Context<App>, identity: Record<string, string>): Request {
  return new Request(new URL(c.req.url).origin + c.req.path, { headers: { Upgrade: 'websocket', ...identity } });
}

export async function body<S extends v.GenericSchema>(c: Context<App>, schema: S): Promise<v.InferOutput<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw fail(400, 'bad_json');
  }
  const r = v.safeParse(schema, raw);
  if (!r.success) throw new HTTPException(400, { message: r.issues[0]?.message ?? 'invalid' });
  return r.output;
}

export function me(c: Context<App>): Session {
  const s = c.get('session');
  if (!s) throw fail(401, 'no_session');
  return s;
}

/**
 * The network an address counts as. An IPv4 address is one. An IPv6 address counts as its /64, the least a home or a
 * server is given: whoever holds one can use any of its 2^64 addresses, so a limit per address would limit nobody.
 */
export function network(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  if (!address.includes(':')) return address;
  const [head = '', tail] = address.toLowerCase().split('::');
  const groups = (part: string | undefined) => (part ? part.split(':') : []);
  const [left, right] = [groups(head), groups(tail)];
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const first = [...left, ...Array<string>(gap).fill('0'), ...right].slice(0, 4);
  return `${first.map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

async function consume(c: Context<App>, bucket: string, who: string) {
  if (!c.env.LIMITER) throw fail(500, 'server_misconfigured');
  const { success } = await c.env.LIMITER.limit({ key: `${bucket}:${who}` });
  if (!success) throw fail(429, 'rate_limited');
}
const networkOf = (c: Context<App>) => network(c.req.header('CF-Connecting-IP') ?? 'anon');

/** Per-user (or per-network) limit on write endpoints. Fail closed when a required binding is missing. */
export const limit = (c: Context<App>, bucket: string) => consume(c, bucket, c.get('session')?.uid ?? networkOf(c));

/** The same limit for everyone behind one network, signed in or not, where one place serves the whole site. */
export const limitNetwork = (c: Context<App>, bucket: string) => consume(c, bucket, networkOf(c));

/**
 * What stands in for the caller's network where a day's use is counted: a keyed hash, cut short. The address itself is
 * never kept. Empty on a local server, where every browser and test comes from the same address.
 */
export async function networkKey(c: Context<App>): Promise<string> {
  const address = c.req.header('CF-Connecting-IP');
  if (!address || address === '127.0.0.1' || address === '::1') return '';
  return (await sign(c.env.SESSION_SECRET, `network:${network(address)}`)).slice(0, 16);
}

/** Count `n` in today's shares of this person and their network (see shares.ts). False when it does not fit. */
export async function takeShare(c: Context<App>, share: Share, n = 1): Promise<boolean> {
  const uid = c.get('session')?.uid;
  const person = uid ? (await sign(c.env.SESSION_SECRET, `share:${uid}`)).slice(0, 16) : undefined;
  return directory(c.env).takeShare(share, { person, network: await networkKey(c) }, n);
}
