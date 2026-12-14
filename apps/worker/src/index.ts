import { GAMES, gameOfTable, isTableId } from '@tangwong/games';
import {
  type BankView,
  FILE_ID,
  FileNameSchema,
  FileTypeSchema,
  HOUSE_THEMES,
  HouseNameSchema,
  type HouseView,
  INLINE_IMAGE_TYPES,
  LEGACY_ROLES,
  type LeagueRow,
  LOAN_KEY,
  LOAN_MAX,
  LOAN_MAX_DAYS,
  type LoanEvent,
  type LoanView,
  MAX_FILE_BYTES,
  type Me,
  NameSchema,
  type Perm,
  ProfileSchema,
  PushEndpointSchema,
  type PushInfo,
  PushSubscriptionSchema,
  ROLE_ID,
  RoleIdSchema,
  RoleInputSchema,
  TAB_ID_RE,
  TableNameSchema,
  VIDEO_ID,
} from '@tangwong/protocol';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import * as v from 'valibot';
import {
  bangkokDay,
  checkInvite,
  clearCookie,
  issueInvite,
  issueSession,
  newUid,
  randomId,
  readSession,
  SESSION_COOKIE,
  type Session,
  sessionCookie,
  sign,
  UID_RE,
} from './auth';
import { directory, forgetAtTables, tableStub } from './house-wipe';
import { iceServers } from './ice';
import { LINK_TEXT, type LineEvent, lineBotEnabled, lineReply, verifyLineSignature } from './line';
import {
  begin,
  enabled,
  finish,
  flowCookie,
  identityKey,
  OAUTH_COOKIE,
  PROVIDERS,
  type Provider,
  providers,
  readFlow,
  safeNext,
} from './oauth';
import { vapid } from './push';
import { DOWN, lookupVideo, searchEnabled, searchVideos } from './youtube';

export { AccountDO } from './account-do';
export { BankDO } from './bank-do';
export { DirectoryDO } from './directory-do';
export { DummyDO } from './dummy-do';
export { FileDO } from './file-do';
export { SpaceDO } from './space-do';
export { TableDO } from './table-do';

export const HOUSE_ID = /^[a-z0-9]{10}$/;
/** A table id that some installed game owns (pok-1 … pok-4, dum-1, xo-2 …). */
export const isTable = (table: string) => isTableId(table);
const HINT = { locationHint: 'apac' } as const;

type App = { Bindings: Env; Variables: { session: Session | null } };
const app = new Hono<App>();

// ---------- cross-cutting: errors, headers, origin, session ----------
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(JSON.stringify({ msg: 'unhandled', path: c.req.path, error: String(err) }));
  return c.json({ error: 'internal' }, 500);
});

const fail = (status: 400 | 401 | 403 | 404 | 409 | 429 | 500, code: string) =>
  new HTTPException(status, { message: code });

function allowedOrigins(c: Context<App>): Set<string> {
  const own = new URL(c.req.url).origin;
  const extra = (c.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([own, ...extra]);
}

/** File uploads are the only non-JSON write: a raw `application/octet-stream` body (also CSRF-safe). */
const UPLOAD_PATH = /^\/api\/houses\/[a-z0-9]{10}\/files$/;
const LINE_HOOK = '/api/line/webhook';
const isUpload = (c: Context<App>) => c.req.method === 'POST' && UPLOAD_PATH.test(c.req.path);
/** e2e only (E2E_FAKE_PUSH): the fake push service takes the encrypted body a house sends, as a push service would. */
const FAKE_PUSH_PATH = /^\/api\/e2e\/push\/[A-Za-z0-9_-]{1,64}$/;
const isFakePush = (c: Context<App>) => !!c.env.E2E_FAKE_PUSH && FAKE_PUSH_PATH.test(c.req.path);

app.use('/api/*', async (c, next) => {
  const secret = c.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw fail(500, 'server_misconfigured');
  // CSRF / cross-site WebSocket hijacking: browsers always send Origin on these; it must be ours.
  const origin = c.req.header('Origin');
  const stateChanging = c.req.method !== 'GET' && c.req.method !== 'HEAD';
  const upgrade = c.req.header('Upgrade') === 'websocket';
  if ((stateChanging || upgrade) && origin && !allowedOrigins(c).has(origin)) throw fail(403, 'bad_origin');
  if (stateChanging && !upgrade && !isFakePush(c)) {
    const type = c.req.header('Content-Type') ?? '';
    if (isUpload(c) ? type !== 'application/octet-stream' : !type.startsWith('application/json'))
      throw fail(400, isUpload(c) ? 'binary_required' : 'json_required');
  }
  c.set('session', await readSession(secret, getCookie(c, SESSION_COOKIE)));
  await next();
  if (c.res.status !== 101) {
    if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
});

const smallBody = bodyLimit({ maxSize: 8 * 1024, onError: (c) => c.json({ error: 'body_too_large' }, 413) });
const fileBody = bodyLimit({ maxSize: MAX_FILE_BYTES, onError: (c) => c.json({ error: 'file_too_large' }, 413) });
const hookBody = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: 'body_too_large' }, 413) });
app.use('/api/*', (c, next) =>
  isUpload(c) ? fileBody(c, next) : c.req.path === LINE_HOOK ? hookBody(c, next) : smallBody(c, next),
);

async function body<S extends v.GenericSchema>(c: Context<App>, schema: S): Promise<v.InferOutput<S>> {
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

function me(c: Context<App>): Session {
  const s = c.get('session');
  if (!s) throw fail(401, 'no_session');
  return s;
}

/** Per-user (or per-IP) limit on write endpoints. Uses the Workers rate-limit binding when configured. */
async function limit(c: Context<App>, bucket: string) {
  if (!c.env.LIMITER) return;
  const who = c.get('session')?.uid ?? c.req.header('CF-Connecting-IP') ?? 'anon';
  const { success } = await c.env.LIMITER.limit({ key: `${bucket}:${who}` });
  if (!success) throw fail(429, 'rate_limited');
}

const secureCookie = (c: Context<App>) => new URL(c.req.url).protocol === 'https:';
const space = (c: Context<App>, id: string) => c.env.SPACE.get(c.env.SPACE.idFromName(id), HINT);
const bank = (c: Context<App>, id: string) => c.env.BANK.get(c.env.BANK.idFromName(id), HINT);
const accounts = (c: Context<App>) => c.env.ACCOUNTS.get(c.env.ACCOUNTS.idFromName('accounts'), HINT);
const files = (c: Context<App>, id: string) => c.env.FILES.get(c.env.FILES.idFromName(id), HINT);

function houseId(c: Context<App>): string {
  const id = c.req.param('id') ?? '';
  if (!HOUSE_ID.test(id)) throw fail(404, 'no_house');
  return id;
}

async function member(c: Context<App>) {
  const s = me(c);
  const id = houseId(c);
  const r = await space(c, id).member(s.uid);
  if (!r.exists) throw fail(404, 'no_house');
  if (!r.member) throw fail(403, r.banned ? 'banned' : 'not_member');
  return { s, id, role: r.member.role };
}

/** Forward a WebSocket upgrade to a Durable Object with identity headers that only the Worker can set. */
function forward(c: Context<App>, extra: Record<string, string>): Request {
  const headers = new Headers(c.req.raw.headers);
  for (const k of [...headers.keys()]) if (k.startsWith('x-tw-')) headers.delete(k);
  for (const [k, val] of Object.entries(extra)) headers.set(k, val);
  return new Request(c.req.raw, { headers });
}

// ---------- routes ----------
/**
 * Liveness plus which Worker version answers. CI deploys with `--tag <git sha>` and its smoke test waits until
 * the tag here matches the commit it just shipped (scripts/smoke.mjs).
 */
app.get('/api/health', (c) => {
  const v = c.env.CF_VERSION_METADATA;
  return c.json({ ok: true, app: c.env.APP_NAME, version: { id: v?.id ?? '', tag: v?.tag ?? '' } });
});

/** What the privacy page needs: the service name and how to reach whoever runs this deployment. */
app.get('/api/about', (c) =>
  c.json({
    app: c.env.APP_NAME,
    contact: c.env.PRIVACY_CONTACT?.trim() || null,
  }),
);

const meOf = (s: Session): Me => ({ uid: s.uid, name: s.name, look: s.look, provider: s.provider });

/**
 * The session with the saved profile of a signed-in account applied (one AccountDO read). The cookie keeps its own
 * copy of name and look per device, so it goes stale when another device changes them. A failed read keeps the cookie.
 */
async function current(c: Context<App>, s: Session): Promise<Session> {
  if (!s.provider) return s;
  try {
    const prof = await accounts(c).getProfile(s.uid);
    if (!prof) return s;
    return { ...s, name: prof.name, look: prof.look };
  } catch {
    return s;
  }
}

app.get('/api/me', async (c) => {
  const s = c.get('session');
  if (!s) return c.json({ me: null });
  const fresh = await current(c, s);
  if (fresh.name !== s.name || JSON.stringify(fresh.look) !== JSON.stringify(s.look))
    c.header('Set-Cookie', sessionCookie(await issueSession(c.env.SESSION_SECRET, fresh), secureCookie(c)));
  return c.json({ me: meOf(fresh) });
});

/** Create a guest profile, or update the name and look of the current one (the uid never changes). */
app.post('/api/me', async (c) => {
  await limit(c, 'me');
  const p = await body(c, ProfileSchema);
  const current = c.get('session');
  const session: Session = { uid: current?.uid ?? newUid(), name: p.name, look: p.look, provider: current?.provider };
  if (session.provider) await accounts(c).saveProfile(session.uid, session.name, session.look);
  c.header('Set-Cookie', sessionCookie(await issueSession(c.env.SESSION_SECRET, session), secureCookie(c)));
  return c.json({ me: meOf(session) });
});

// ---------- optional sign-in (LINE, Google, Facebook, Discord, Microsoft, GitHub; ADR 0011, ADR 0021) ----------
app.get('/api/auth/providers', (c) => c.json(providers(c.env)));

function provider(c: Context<App>): Provider {
  const p = c.req.param('provider') as Provider;
  if (!PROVIDERS.includes(p) || !enabled(c.env, p)) throw fail(404, 'no_provider');
  return p;
}
const callbackUrl = (c: Context<App>, p: Provider) => `${new URL(c.req.url).origin}/api/auth/${p}/callback`;

app.get('/api/auth/:provider/start', async (c) => {
  const p = provider(c);
  await limit(c, 'auth');
  const { url, cookie } = await begin(c.env, p, callbackUrl(c, p), c.req.query('next') ?? '/');
  c.header('Set-Cookie', flowCookie(cookie, secureCookie(c)));
  return c.redirect(url, 302);
});

app.get('/api/auth/:provider/callback', async (c) => {
  const p = provider(c);
  const back = (code: string) => {
    c.header('Set-Cookie', flowCookie('', secureCookie(c), 0));
    return c.redirect(`/?login=${code}`, 302);
  };
  const flow = await readFlow(c.env.SESSION_SECRET, getCookie(c, OAUTH_COOKIE));
  if (!flow) return back('expired');
  if (c.req.query('error')) return back('cancelled');
  const code = c.req.query('code');
  const state = c.req.query('state');
  if (!code || !state || code.length > 2048 || state.length > 256) return back('failed');
  const r = await finish(c.env, p, flow, code, state, callbackUrl(c, p));
  if (!r.ok) {
    console.error(JSON.stringify({ msg: 'sign-in failed', provider: p, code: r.code }));
    return back('failed');
  }
  const current = c.get('session');
  const name = v.safeParse(NameSchema, r.name.slice(0, 24));
  const account = await accounts(c).resolve({
    key: await identityKey(c.env.SESSION_SECRET, p, r.sub),
    provider: p,
    label: name.success ? name.output : undefined,
    email: r.email,
    current: current ? { uid: current.uid, name: current.name, look: current.look } : null,
    fresh: { uid: newUid(), name: name.success ? name.output : 'เพื่อนใหม่' },
  });
  const session: Session = { uid: account.uid, name: account.name, look: account.look, provider: p };
  c.header('Set-Cookie', flowCookie('', secureCookie(c), 0));
  c.header('Set-Cookie', sessionCookie(await issueSession(c.env.SESSION_SECRET, session), secureCookie(c)), {
    append: true,
  });
  // tell the page how it went (linked to this device, back to an existing account, or a new one)
  const next = safeNext(flow.next);
  return c.redirect(`${next}${next.includes('?') ? '&' : '?'}login=${account.how}`, 302);
});

/** The sign-ins (LINE, Google, …) linked to this account. */
app.get('/api/me/links', async (c) => {
  const s = c.get('session');
  if (!s) return c.json({ error: 'unauthorized' }, 401);
  return c.json({ links: await accounts(c).links(s.uid) });
});

/** Unlink one sign-in. With none left the account works on this device only, like a guest. */
app.post('/api/me/links/:id/delete', async (c) => {
  const s = c.get('session');
  if (!s) return c.json({ error: 'unauthorized' }, 401);
  await limit(c, 'me');
  const id = c.req.param('id');
  if (!/^[A-Za-z0-9_-]{16}$/.test(id)) return c.json({ error: 'no_link' }, 404);
  const left = await accounts(c).unlink(s.uid, id);
  if (left < 0) return c.json({ error: 'no_link' }, 404);
  if (left === 0) {
    const session: Session = { uid: s.uid, name: s.name, look: s.look };
    c.header('Set-Cookie', sessionCookie(await issueSession(c.env.SESSION_SECRET, session), secureCookie(c)));
  }
  return c.json({ ok: true, left });
});

app.post('/api/logout', (c) => {
  c.header('Set-Cookie', clearCookie(secureCookie(c)));
  return c.json({ ok: true });
});

/** Right to erasure for the account itself: linked sign-ins and the saved profile go, then sign out. */
app.post('/api/me/delete', async (c) => {
  const s = c.get('session');
  if (!s) throw fail(401, 'no_session');
  await limit(c, 'me');
  await accounts(c).forget(s.uid);
  c.header('Set-Cookie', clearCookie(secureCookie(c)));
  return c.json({ ok: true });
});

app.post('/api/houses', async (c) => {
  const s = me(c);
  await limit(c, 'house');
  const { name, map: asked } = await body(c, v.object({ name: HouseNameSchema, map: v.optional(v.literal('v1')) }));
  // the e2e pages ask by a header (a rewritten request body is ignored by WebKit), the worker tests by the body
  const map = asked ?? (c.req.header('x-e2e-map') === 'v1' ? ('v1' as const) : undefined);
  const id = randomId(10);
  // `map: 'v1'` (an old-style house) is a test seam: it counts only on the e2e server
  const view = await space(c, id).create({
    id,
    name,
    owner: { uid: s.uid, name: s.name, look: s.look },
    ...(map && c.env.E2E_OLD_MAP ? { map } : {}),
  });
  if (!view) throw fail(409, 'id_taken');
  await bank(c, id).open(s.uid);
  return c.json({ house: view satisfies HouseView }, 201);
});

app.get('/api/houses/:id', async (c) => {
  const { s, id } = await member(c);
  const view = await space(c, id).view(s.uid, { name: s.name, look: s.look });
  if (!view) throw fail(404, 'no_house');
  return c.json({ house: view });
});

/** The owner renames the house (same name rules as when it is created). */
app.patch('/api/houses/:id', async (c) => {
  const { s, id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'not_allowed');
  await limit(c, 'house');
  const { name } = await body(c, v.object({ name: HouseNameSchema }));
  const r = await space(c, id).rename(s.uid, name);
  if (!r.ok) throw fail(403, r.code);
  return c.json({ house: r.house });
});

app.patch('/api/houses/:id/theme', async (c) => {
  const { s, id } = await ownerOnly(c);
  await limit(c, 'house');
  const { theme } = await body(c, v.strictObject({ theme: v.picklist(HOUSE_THEMES) }));
  const result = await space(c, id).setTheme(s.uid, theme);
  if (!result.ok) throw fail(403, 'owner_only');
  return c.json(result);
});

app.post('/api/houses/:id/join', async (c) => {
  const s = me(c);
  const id = houseId(c);
  await limit(c, 'join');
  const { invite } = await body(c, v.object({ invite: v.pipe(v.string(), v.maxLength(80)) }));
  const stub = space(c, id);
  const r = await stub.member(s.uid);
  if (!r.exists) throw fail(404, 'no_house');
  if (r.banned) throw fail(403, 'banned');
  if (!r.member && !(await checkInvite(c.env.SESSION_SECRET, id, invite))) throw fail(403, 'bad_invite');
  const view = await stub.join({ uid: s.uid, name: s.name, look: s.look });
  if (!view) throw fail(403, 'cannot_join');
  await bank(c, id).open(s.uid);
  return c.json({ house: view });
});

app.post('/api/houses/:id/invite', async (c) => {
  const { id } = await member(c);
  await limit(c, 'invite');
  const { days } = await body(c, v.object({ days: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(30)), 7) }));
  const invite = await issueInvite(c.env.SESSION_SECRET, id, days);
  return c.json({ invite, url: `${new URL(c.req.url).origin}/h/${id}?invite=${invite}` });
});

app.post('/api/houses/:id/leave', async (c) => {
  const { s, id, role } = await member(c);
  if (role === 'owner') throw fail(409, 'owner_cannot_leave');
  await space(c, id).remove(s.uid, s.uid, false);
  return c.json({ ok: true });
});

/** Leave and erase: the caller's chat, notes, events, replies, files and league rows in this house. */
app.post('/api/houses/:id/forget-me', async (c) => {
  const { s, id, role } = await member(c);
  if (role === 'owner') throw fail(409, 'owner_cannot_leave');
  await limit(c, 'house');
  const r = await space(c, id).forget(s.uid);
  if (!r.ok) throw fail(409, r.code);
  const removed = await files(c, id).removeBy(s.uid);
  await Promise.all([space(c, id).filesRemoved(removed), bank(c, id).forget(s.uid), forgetAtTables(c.env, id, s.uid)]);
  return c.json({ ok: true, files: removed.length });
});

app.post('/api/houses/:id/members/:uid/kick', async (c) => {
  const { s, id } = await member(c);
  const target = c.req.param('uid');
  if (!UID_RE.test(target)) throw fail(404, 'no_member');
  const r = await space(c, id).remove(s.uid, target, true);
  if (!r.ok) throw fail(403, r.code);
  return c.json({ ok: true });
});

const ROLE_ERRORS: Record<string, 400 | 403 | 404 | 409> = {
  owner_only: 403,
  not_allowed: 403,
  no_member: 404,
  no_role: 404,
  name_taken: 409,
  too_many_roles: 409,
};
const roleFail = (code: string) => fail(ROLE_ERRORS[code] ?? 409, code);

/** Make a role (owner only). */
app.post('/api/houses/:id/roles', async (c) => {
  const { s, id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  await limit(c, 'house');
  const b = await body(c, RoleInputSchema);
  const r = await space(c, id).createRole(s.uid, b);
  if (!r.ok) throw roleFail(r.code);
  return c.json({ role: r.role }, 201);
});

/** Change a role's name, colour and permissions (owner only). */
app.post('/api/houses/:id/roles/:rid', async (c) => {
  const { s, id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  const rid = roleId(c);
  await limit(c, 'house');
  const b = await body(c, RoleInputSchema);
  const r = await space(c, id).updateRole(s.uid, rid, b);
  if (!r.ok) throw roleFail(r.code);
  return c.json({ role: r.role });
});

app.post('/api/houses/:id/roles/:rid/delete', async (c) => {
  const { s, id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  const rid = roleId(c);
  await limit(c, 'house');
  const r = await space(c, id).deleteRole(s.uid, rid);
  if (!r.ok) throw roleFail(r.code);
  return c.json({ ok: true });
});

function roleId(c: Context<App>): string {
  const rid = c.req.param('rid') ?? '';
  if (!ROLE_ID.test(rid)) throw fail(404, 'no_role');
  return rid;
}

/** Give a role to a member or take it off: the owner, or a holder of `assign` for roles within their own permissions. */
app.post('/api/houses/:id/members/:uid/roles', async (c) => {
  const { s, id } = await member(c);
  const target = c.req.param('uid');
  if (!UID_RE.test(target)) throw fail(404, 'no_member');
  await limit(c, 'house');
  const b = await body(c, v.object({ role: RoleIdSchema, on: v.boolean() }));
  const r = await space(c, id).setMemberRole(s.uid, target, b.role, b.on);
  if (!r.ok) throw roleFail(r.code);
  return c.json({ ok: true });
});

app.post('/api/houses/:id/members/:uid/role', async (c) => {
  const { s, id } = await member(c);
  const target = c.req.param('uid');
  if (!UID_RE.test(target)) throw fail(404, 'no_member');
  const { role } = await body(c, v.object({ role: v.picklist(LEGACY_ROLES) }));
  const r = await space(c, id).setRole(s.uid, target, role);
  if (!r.ok) throw fail(403, r.code);
  return c.json({ ok: true });
});

app.post('/api/houses/:id/transfer', async (c) => {
  const { s, id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  const { to } = await body(c, v.object({ to: v.pipe(v.string(), v.regex(UID_RE)) }));
  const r = await space(c, id).transfer(s.uid, to);
  if (!r.ok) throw fail(r.code === 'no_member' ? 404 : 403, r.code);
  return c.json({ ok: true });
});

/** Delete a house for good: members, chat, board, schedule, tables, chips and files. Owner only, name must match. */
app.post('/api/houses/:id/delete', async (c) => {
  const { s, id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  await limit(c, 'house');
  const { name } = await body(c, v.object({ name: v.pipe(v.string(), v.maxLength(80)) }));
  // the SpaceDO erases its tables, chips and files too, and drops the house from the directory
  const r = await space(c, id).destroy(s.uid, name);
  if (!r.ok) throw fail(r.code === 'name_mismatch' ? 400 : 403, r.code);
  return c.json({ ok: true });
});

/** STUN, plus short-lived TURN credentials when the account has a TURN key. Members only. */
app.get('/api/houses/:id/ice', async (c) => {
  await member(c);
  return c.json({ iceServers: await iceServers(c.env) });
});

app.get('/api/houses/:id/ws', async (c) => {
  if (c.req.header('Upgrade') !== 'websocket') throw fail(400, 'expected_websocket');
  const { s, id } = await member(c);
  // a signed-in account's saved profile is the truth: another device may have changed it since this cookie was made
  const who = await current(c, s);
  // the tab id is optional (old clients send none); a malformed one counts as none
  const tab = c.req.query('tab') ?? '';
  return space(c, id).fetch(
    forward(c, {
      'x-tw-uid': who.uid,
      'x-tw-name': encodeURIComponent(who.name),
      'x-tw-look': JSON.stringify(who.look),
      'x-tw-origin': new URL(c.req.url).origin,
      ...(TAB_ID_RE.test(tab) ? { 'x-tw-tab': tab } : {}),
      // the client understands binary pen frames (an old client sends nothing, an old server ignores the query)
      ...(c.req.query('bin') === '1' ? { 'x-tw-bin': '1' } : {}),
      ...(c.req.query('batch') === '1' ? { 'x-tw-batch': '1' } : {}),
    }),
  );
});

// ---------- เพลงในบ้าน: what the queue panel asks YouTube through us (the queue itself lives in the house) ----------
/** A song's title and channel from a video id. */
app.get('/api/houses/:id/music/lookup', async (c) => {
  await member(c);
  await limit(c, 'music');
  const vid = c.req.query('v') ?? '';
  if (!VIDEO_ID.test(vid)) throw fail(400, 'bad_video');
  const info = await lookupVideo(c.env, vid);
  if (info === DOWN) throw new HTTPException(502, { message: 'music_lookup_failed' });
  if (!info) throw fail(404, 'music_unavailable');
  return c.json({ video: info });
});

/**
 * A search costs 101 of the key's 10,000 daily quota units, which the whole site shares: the directory object counts
 * them per day for the site, each person and each IP address (see DirectoryDO.musicSearch). The same words are
 * answered from memory for a while (per Worker instance) and such an answer costs nothing.
 */
const SEARCH_CACHE_MS = 10 * 60_000;
const searchCache = new Map<string, { at: number; results: unknown }>();

/** Search by words. Without `q` it only says whether search is on (it needs a YOUTUBE_API_KEY). */
app.get('/api/houses/:id/music/search', async (c) => {
  await member(c);
  const on = searchEnabled(c.env);
  const q = (c.req.query('q') ?? '')
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, 100);
  if (!on || !q) return c.json({ on, results: [] });
  await limit(c, 'music-search');
  const now = Date.now();
  const key = q.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && now - cached.at < SEARCH_CACHE_MS) return c.json({ on, results: cached.results });
  // the address is only counted, never kept: a keyed hash, cut short, stands in for it
  const addr = c.req.header('CF-Connecting-IP');
  const ip = addr ? (await sign(c.env.SESSION_SECRET, `music-ip:${addr}`)).slice(0, 16) : '';
  if (!(await directory(c.env).musicSearch(me(c).uid, ip))) throw fail(429, 'music_quota');
  const results = await searchVideos(c.env, q);
  if (results === DOWN) throw new HTTPException(502, { message: 'music_search_failed' });
  if (searchCache.size > 200) searchCache.clear();
  searchCache.set(key, { at: now, results });
  return c.json({ on, results });
});

/** A table id from the path that the house actually runs. */
async function tableName(c: Context<App>, id: string): Promise<string> {
  const table = c.req.param('table') ?? '';
  if (!isTable(table) || !(await space(c, id).hasTable(table))) throw fail(404, 'no_table');
  return table;
}

// ---------- table settings (the tables permission) ----------
const TABLE_ERRORS: Record<string, 400 | 403 | 404 | 409> = {
  not_allowed: 403,
  no_house: 404,
  no_table: 404,
  bad_rules: 400,
  bet_order: 400,
  bet_over_buyin: 400,
};
const tableFail = (code: string) => fail(TABLE_ERRORS[code] ?? 409, code);
/** Rules arrive as a flat object; each table checks them against its own game's schema. */
const RulesPatchSchema = v.pipe(
  v.record(
    v.pipe(v.string(), v.maxLength(40)),
    v.union([v.number(), v.boolean(), v.pipe(v.string(), v.maxLength(20))]),
  ),
  v.check((r) => Object.keys(r).length <= 40, 'bad_rules'),
);

app.post('/api/houses/:id/tables', async (c) => {
  const { s, id } = await needs(c, 'tables');
  await limit(c, 'tables');
  const b = await body(
    c,
    v.object({
      game: v.picklist(GAMES.map((g) => g.id)),
      name: v.optional(TableNameSchema),
      rules: v.optional(RulesPatchSchema),
    }),
  );
  const r = await space(c, id).addTable(s.uid, b.game, b.name, b.rules);
  if (!r.ok) throw tableFail(r.code);
  return c.json({ table: r.table }, 201);
});

app.post('/api/houses/:id/tables/:table', async (c) => {
  const { s, id } = await needs(c, 'tables');
  await limit(c, 'tables');
  const table = c.req.param('table');
  if (!isTable(table)) throw fail(404, 'no_table');
  const b = await body(c, v.object({ name: v.optional(TableNameSchema), rules: v.optional(RulesPatchSchema) }));
  const r = await space(c, id).editTable(s.uid, table, b);
  if (!r.ok) throw tableFail(r.code);
  return c.json({ table: r.table, pending: r.pending });
});

app.post('/api/houses/:id/tables/:table/delete', async (c) => {
  const { s, id } = await needs(c, 'tables');
  await limit(c, 'tables');
  const table = c.req.param('table');
  if (!isTable(table)) throw fail(404, 'no_table');
  const r = await space(c, id).removeTable(s.uid, table);
  if (!r.ok) throw tableFail(r.code);
  return c.json({ ok: true });
});

app.get('/api/houses/:id/tables/:table/ws', async (c) => {
  if (c.req.header('Upgrade') !== 'websocket') throw fail(400, 'expected_websocket');
  const { s, id } = await member(c);
  const table = await tableName(c, id);
  return tableStub(c.env, id, table).fetch(
    forward(c, {
      'x-tw-uid': s.uid,
      'x-tw-name': encodeURIComponent(s.name),
      'x-tw-space': id,
      'x-tw-table': table,
      ...(c.req.query('bin') === '1' ? { 'x-tw-bin': '1' } : {}),
    }),
  );
});

app.get('/api/houses/:id/tables/:table/rounds', async (c) => {
  const { id } = await member(c);
  const table = await tableName(c, id);
  // only games that keep a round history (Pok Deng) have replays
  if (!gameOfTable(table)?.finished) throw fail(404, 'no_history');
  const n = Number(c.req.query('limit') ?? 20);
  return c.json({
    rounds: await tableStub(c.env, id, table).rounds(Number.isInteger(n) && n > 0 ? Math.min(n, 50) : 20),
  });
});

app.get('/api/houses/:id/bank', async (c) => {
  const { s, id } = await member(c);
  const b = bank(c, id);
  const [balance, salaryToday, history] = await Promise.all([
    b.balance(s.uid),
    b.hasSalary(s.uid, bangkokDay()),
    b.history(s.uid, 30),
  ]);
  return c.json({ balance, salaryToday, history } satisfies BankView);
});

app.post('/api/houses/:id/bank/salary', async (c) => {
  const { s, id } = await member(c);
  const r = await bank(c, id).salary({ account: s.uid, day: bangkokDay() });
  if (!r.ok) throw fail(409, r.code);
  return c.json({ ok: true, balance: r.balances[s.uid] ?? (await bank(c, id).balance(s.uid)) });
});

app.post('/api/houses/:id/bank/transfer', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'transfer');
  const p = await body(
    c,
    v.object({
      to: v.pipe(v.string(), v.regex(UID_RE)),
      amount: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(1_000_000)),
      key: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{8,64}$/)),
      memo: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80))),
    }),
  );
  const target = await space(c, id).member(p.to);
  if (!target.member) throw fail(404, 'no_member');
  const r = await bank(c, id).transfer({
    from: s.uid,
    to: p.to,
    amount: p.amount,
    key: `tr:${s.uid}:${p.key}`,
    memo: p.memo,
  });
  if (!r.ok) throw fail(409, r.code);
  return c.json({ ok: true, balance: r.balances[s.uid] });
});

// ---------- chip loans between members (ADR 0020) ----------
const LOAN_ERRORS: Record<string, 400 | 403 | 404 | 409 | 429> = {
  no_loan: 404,
  not_allowed: 403,
  bad_accounts: 400,
  bad_amount: 400,
  bad_days: 400,
  nudge_wait: 429,
};
function loanFail(c: Context<App>, r: { code: string; wait?: number }) {
  const status = LOAN_ERRORS[r.code] ?? 409;
  return c.json(r.wait === undefined ? { error: r.code } : { error: r.code, wait: r.wait }, status);
}

/** The loan in the path, which the caller must be part of. */
async function loanOf(c: Context<App>, id: string, uid: string): Promise<LoanView> {
  const raw = c.req.param('loan') ?? '';
  if (!LOAN_KEY.test(raw)) throw fail(404, 'no_loan');
  const loan = await bank(c, id).loan(raw);
  if (!loan || (loan.lender !== uid && loan.borrower !== uid)) throw fail(404, 'no_loan');
  return loan;
}

/** Tell the other person of a loan, on whatever screens they have open in the house. Never fails the request. */
async function tellLoan(c: Context<App>, id: string, to: string, ev: LoanEvent, loan: LoanView, amount: number) {
  const s = me(c);
  try {
    await space(c, id).loanNotice(to, {
      ev,
      id: loan.id,
      uid: s.uid,
      name: s.name,
      amount,
      left: loan.amount - loan.repaid,
    });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'loan notice failed', error: String(err) }));
  }
}

app.get('/api/houses/:id/loans', async (c) => {
  const { s, id } = await member(c);
  const now = Date.now();
  return c.json({ loans: await bank(c, id).loans(s.uid, now), now });
});

/** Offer chips to another member. Nothing moves until they accept. `key` makes a retry return the same offer. */
app.post('/api/houses/:id/loans', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const p = await body(
    c,
    v.object({
      to: v.pipe(v.string(), v.regex(UID_RE, 'no_member')),
      amount: v.pipe(
        v.number(),
        v.integer('bad_amount'),
        v.minValue(1, 'bad_amount'),
        v.maxValue(LOAN_MAX, 'bad_amount'),
      ),
      days: v.pipe(v.number(), v.integer('bad_days'), v.minValue(1, 'bad_days'), v.maxValue(LOAN_MAX_DAYS, 'bad_days')),
      key: v.pipe(v.string(), v.regex(LOAN_KEY, 'bad_key')),
    }),
  );
  if (p.to === s.uid) throw fail(400, 'bad_accounts');
  if (!(await space(c, id).member(p.to)).member) throw fail(404, 'no_member');
  const r = await bank(c, id).offerLoan({ lender: s.uid, borrower: p.to, amount: p.amount, days: p.days, key: p.key });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, p.to, 'offer', r.loan, r.loan.amount);
  return c.json({ loan: r.loan }, 201);
});

/** The borrower accepts: the chips move now. The lender must still be a member of the house. */
app.post('/api/houses/:id/loans/:loan/accept', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  if (loan.borrower !== s.uid) throw fail(403, 'not_allowed');
  if (loan.state === 'offer' && !(await space(c, id).member(loan.lender)).member) throw fail(409, 'lender_left');
  const r = await bank(c, id).acceptLoan({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, loan.lender, 'accept', r.loan, r.loan.amount);
  return c.json({ loan: r.loan, balance: r.balances?.[s.uid] ?? (await bank(c, id).balance(s.uid)) });
});

/** An offer goes away: the lender takes it back, or the borrower says no. */
app.post('/api/houses/:id/loans/:loan/cancel', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const r = await bank(c, id).closeOffer({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  const lender = loan.lender === s.uid;
  if (r.changed)
    await tellLoan(c, id, lender ? loan.borrower : loan.lender, lender ? 'cancel' : 'decline', r.loan, r.loan.amount);
  return c.json({ loan: r.loan });
});

/** The borrower pays back part or all of what is left. `key` makes a retry pay once. */
app.post('/api/houses/:id/loans/:loan/repay', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const p = await body(
    c,
    v.object({
      amount: v.pipe(
        v.number(),
        v.integer('bad_amount'),
        v.minValue(1, 'bad_amount'),
        v.maxValue(LOAN_MAX, 'bad_amount'),
      ),
      key: v.pipe(v.string(), v.regex(LOAN_KEY, 'bad_key')),
    }),
  );
  const r = await bank(c, id).repay({ id: loan.id, by: s.uid, amount: p.amount, key: p.key });
  if (!r.ok) return loanFail(c, r);
  // a retry of a repayment already made says nothing new to the lender
  if (r.changed) await tellLoan(c, id, loan.lender, 'repay', r.loan, p.amount);
  return c.json({ loan: r.loan, balance: r.balances?.[s.uid] ?? (await bank(c, id).balance(s.uid)) });
});

/** The lender reminds the borrower ("ทวง"), with a fixed polite text, at most once a day per loan. */
app.post('/api/houses/:id/loans/:loan/nudge', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const r = await bank(c, id).nudgeLoan({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, loan.borrower, 'nudge', r.loan, r.loan.amount - r.loan.repaid);
  return c.json({ loan: r.loan });
});

/** The lender lets the rest go. No chips move. */
app.post('/api/houses/:id/loans/:loan/forgive', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'loan');
  const loan = await loanOf(c, id, s.uid);
  const r = await bank(c, id).forgiveLoan({ id: loan.id, by: s.uid });
  if (!r.ok) return loanFail(c, r);
  if (r.changed) await tellLoan(c, id, loan.borrower, 'forgive', r.loan, r.loan.amount - r.loan.repaid);
  return c.json({ loan: r.loan });
});

app.get('/api/houses/:id/league', async (c) => {
  const { id } = await member(c);
  const [members, rows] = await Promise.all([space(c, id).members(), bank(c, id).board(bangkokDay())]);
  const byUid = new Map(rows.map((r) => [r.uid, r]));
  const league: LeagueRow[] = members.map((m) => {
    const r = byUid.get(m.uid);
    return {
      uid: m.uid,
      name: m.name,
      look: m.look,
      balance: r?.balance ?? 0,
      rounds: r?.rounds ?? 0,
      wins: r?.wins ?? 0,
      net: r?.net ?? 0,
      best: r?.best ?? 0,
      bestLabel: r?.bestLabel ?? null,
      today: r?.today ?? { rounds: 0, wins: 0, net: 0 },
    };
  });
  league.sort((a, b) => b.balance - a.balance);
  return c.json({ league });
});

app.get('/api/houses/:id/audit', async (c) => {
  const { id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  return c.json(await bank(c, id).audit());
});

// ---------- LINE group reminders ----------
app.get('/api/houses/:id/line', async (c) => {
  const { id } = await member(c);
  const info = await space(c, id).lineInfo();
  return c.json({ enabled: lineBotEnabled(c.env), linked: info.linked });
});

/** A member who holds this permission (the owner holds them all). */
async function needs(c: Context<App>, perm: Perm) {
  const m = await member(c);
  if (!(await space(c, m.id).allowed(m.s.uid, perm))) throw fail(403, 'not_allowed');
  return m;
}

/** What only the owner does and no permission covers (house theme and LINE group link). */
async function ownerOnly(c: Context<App>) {
  const m = await member(c);
  if (m.role !== 'owner') throw fail(403, 'owner_only');
  return m;
}

app.post('/api/houses/:id/line/link', async (c) => {
  const { id } = await ownerOnly(c);
  if (!lineBotEnabled(c.env)) throw fail(409, 'line_disabled');
  await limit(c, 'line');
  return c.json({ code: await accounts(c).newLineCode(id), expiresInMin: 30 });
});

app.post('/api/houses/:id/line/unlink', async (c) => {
  const { id } = await ownerOnly(c);
  await space(c, id).setLineGroup(null);
  return c.json({ ok: true });
});

/** LINE calls this for messages in groups where the bot is a member. Always answer 200 quickly. */
app.post(LINE_HOOK, async (c) => {
  if (!lineBotEnabled(c.env)) throw fail(404, 'not_found');
  const raw = await c.req.text();
  if (!(await verifyLineSignature(c.env.LINE_BOT_CHANNEL_SECRET!, raw, c.req.header('x-line-signature'))))
    throw fail(401, 'bad_signature');
  let events: LineEvent[] = [];
  try {
    events = ((JSON.parse(raw) as { events?: LineEvent[] }).events ?? []).slice(0, 20);
  } catch {
    throw fail(400, 'bad_json');
  }
  for (const e of events) {
    const group = e.source?.groupId ?? e.source?.roomId;
    const m = e.type === 'message' && e.message?.type === 'text' ? LINK_TEXT.exec(e.message.text ?? '') : null;
    if (!m || !group || !e.replyToken) continue;
    const house = await accounts(c).useLineCode(m[1]!.toUpperCase());
    if (!house) {
      c.executionCtx.waitUntil(lineReply(c.env, e.replyToken, 'รหัสนี้ใช้ไม่ได้หรือหมดอายุแล้ว ขอรหัสใหม่จากหน้าบ้านในตั้งวง'));
      continue;
    }
    const name = await space(c, house).setLineGroup(group);
    c.executionCtx.waitUntil(
      lineReply(c.env, e.replyToken, `ผูกกลุ่มนี้กับบ้าน "${name}" แล้ว จะแจ้งเมื่อมีนัดวงใหม่ และเตือนก่อนเริ่ม 30 นาที`),
    );
  }
  return c.json({ ok: true });
});

// ---------- Web Push: notify a member's browsers while they are away (ADR 0019) ----------
/** Whether this server sends pushes, and the public key a browser subscribes with. Off until VAPID_PRIVATE_KEY is set. */
app.get('/api/houses/:id/push', async (c) => {
  await member(c);
  const keys = await vapid(c.env);
  return c.json({ on: keys !== null, key: keys?.pub ?? null } satisfies PushInfo);
});

/** This browser (PushSubscription.toJSON()) wants this house's notifications. Calling it again refreshes the keys. */
app.post('/api/houses/:id/push', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'push');
  if (!(await vapid(c.env))) throw fail(409, 'push_off');
  const sub = await body(c, PushSubscriptionSchema);
  const r = await space(c, id).pushSubscribe(
    s.uid,
    { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    new URL(c.req.url).origin,
  );
  if (!r.ok) throw fail(r.code === 'push_service' ? 400 : r.code === 'no_member' ? 403 : 409, r.code);
  return c.json({ ok: true });
});

/** Stop notifying this browser (works with push off too, so nothing is left behind). */
app.post('/api/houses/:id/push/delete', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'push');
  const { endpoint } = await body(c, PushEndpointSchema);
  await space(c, id).pushUnsubscribe(s.uid, endpoint);
  return c.json({ ok: true });
});

/** Send a test notification to this browser now. */
app.post('/api/houses/:id/push/test', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'push');
  const { endpoint } = await body(c, PushEndpointSchema);
  const r = await space(c, id).pushTest(s.uid, endpoint);
  if (!r.ok) {
    if (r.code === 'push_failed') return c.json({ error: r.code, status: r.status ?? 0 }, 502);
    throw fail(r.code === 'no_push' ? 404 : 409, r.code);
  }
  return c.json({ ok: true });
});

/**
 * e2e only: a fake push service on the site itself. A house's push comes back in through this Worker like any request,
 * is kept per "browser" (box) in the Worker's memory (the one wrangler dev process), and the test reads it back. A box
 * whose name starts with "gone" answers 410, like a push service whose subscription has expired.
 */
const fakePushes = new Map<string, { headers: Record<string, string>; body: string; at: number }[]>();
app.post('/api/e2e/push/:box', async (c) => {
  if (!isFakePush(c)) throw fail(404, 'not_found');
  const box = c.req.param('box');
  const headers: Record<string, string> = {};
  for (const k of ['authorization', 'content-encoding', 'content-type', 'ttl', 'urgency', 'topic'])
    headers[k] = c.req.header(k) ?? '';
  const raw = new Uint8Array(await c.req.arrayBuffer());
  let bin = '';
  for (const b of raw) bin += String.fromCharCode(b);
  const list = fakePushes.get(box) ?? [];
  list.push({ headers, body: btoa(bin), at: Date.now() });
  fakePushes.set(box, list.slice(-20));
  return c.body(null, box.startsWith('gone') ? 410 : 201);
});
// e2e only (E2E_OLD_MAP): make a house what a map v2 house was before the under-house shrank, and run the migration again
app.post('/api/e2e/under/:id/:op', async (c) => {
  if (!c.env.E2E_OLD_MAP) throw fail(404, 'not_found');
  const stub = space(c, c.req.param('id'));
  if (c.req.param('op') === 'old') await stub.e2eOldUnder();
  else if (c.req.param('op') === 'run') await stub.e2eRunUnder();
  else throw fail(404, 'not_found');
  return c.body(null, 204);
});
app.get('/api/e2e/push/:box', (c) => {
  if (!isFakePush(c)) throw fail(404, 'not_found');
  return c.json({ pushes: fakePushes.get(c.req.param('box')) ?? [] });
});

// ---------- shared files (แชร์ไฟล์) ----------
app.post('/api/houses/:id/files', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'file');
  const name = v.safeParse(FileNameSchema, c.req.query('name') ?? '');
  if (!name.success) throw fail(400, 'bad_name');
  const type = v.safeParse(FileTypeSchema, c.req.query('type') || 'application/octet-stream');
  const house = space(c, id);
  // optional: attach it to a room or a thread instead of the whole-house chat; only a room the sender sees
  const chq = Number(c.req.query('ch'));
  const ch = Number.isSafeInteger(chq) && chq > 0 ? chq : 0;
  const parent = Number(c.req.query('parent'));
  if (ch) {
    const rooms = await house.roomsOf(s.uid);
    if (rooms !== null && !rooms.includes(ch)) throw fail(403, 'not_allowed');
  }
  const data = await c.req.arrayBuffer();
  const store = files(c, id);
  const r = await store.put({
    uid: s.uid,
    by: s.name,
    name: name.output,
    type: type.success ? type.output : 'application/octet-stream',
    data,
    ch,
  });
  if ('error' in r) {
    if (r.error === 'quota_full') throw fail(409, 'quota_full');
    throw r.error === 'too_large' ? new HTTPException(413, { message: 'file_too_large' }) : fail(400, 'empty_file');
  }
  const shared = await house.shareFile(r.file, {
    ...(ch ? { ch } : {}),
    ...(Number.isSafeInteger(parent) && parent > 0 ? { parent } : {}),
  });
  if (!shared) {
    // the room went away (or let the sender go) while the file was on its way: it is not kept anywhere else
    await store.remove(r.file.id, s.uid, true, null);
    throw fail(403, 'not_allowed');
  }
  return c.json({ file: r.file }, 201);
});

app.get('/api/houses/:id/files', async (c) => {
  const { s, id } = await member(c);
  return c.json(await files(c, id).list(100, await space(c, id).roomsOf(s.uid)));
});

function fileId(c: Context<App>): string {
  const fid = c.req.param('fid') ?? '';
  if (!FILE_ID.test(fid)) throw fail(404, 'no_file');
  return fid;
}

app.get('/api/houses/:id/files/:fid', async (c) => {
  const { s, id } = await member(c);
  const fid = fileId(c);
  // a file posted in a room only reaches the people who may see that room
  const r = await files(c, id).get(fid, await space(c, id).roomsOf(s.uid));
  if (!r) throw fail(404, 'no_file');
  // Only raster images render in the page; anything else (HTML, SVG, PDF, scripts) is a download.
  const inline = INLINE_IMAGE_TYPES.includes(r.file.type) && c.req.query('dl') === undefined;
  const filename = encodeURIComponent(r.file.name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16)}`);
  return new Response(r.data, {
    headers: {
      'Content-Type': inline ? r.file.type : 'application/octet-stream',
      'Content-Length': String(r.file.size),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'private, max-age=604800, immutable',
    },
  });
});

app.post('/api/houses/:id/files/:fid/delete', async (c) => {
  const { s, id } = await member(c);
  const fid = fileId(c);
  const r = await files(c, id).remove(
    fid,
    s.uid,
    await space(c, id).allowed(s.uid, 'board'),
    await space(c, id).roomsOf(s.uid),
  );
  if (!r.ok) throw fail(r.code === 'no_file' ? 404 : 403, r.code);
  await space(c, id).filesRemoved([fid]);
  return c.json({ ok: true });
});

// ---------- operator tools (only when the ADMIN_TOKEN secret is set) ----------
const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

async function admin(c: Context<App>) {
  const token = c.env.ADMIN_TOKEN;
  if (!token || token.length < 32) throw fail(404, 'not_found');
  const got = /^Bearer (.+)$/.exec(c.req.header('Authorization') ?? '')?.[1] ?? '';
  // compare fixed-length digests in constant time
  if (!crypto.subtle.timingSafeEqual(await digest(got), await digest(token))) throw fail(401, 'bad_admin_token');
  await limit(c, 'admin');
}
const houseParam = (c: Context<App>) => {
  const id = c.req.param('id') ?? '';
  if (!HOUSE_ID.test(id)) throw fail(404, 'no_house');
  return id;
};
const uidParam = (c: Context<App>) => {
  const uid = c.req.param('uid') ?? '';
  if (!UID_RE.test(uid)) throw fail(404, 'no_member');
  return uid;
};

/** Every house the directory knows, least recently active first. */
app.get('/api/admin/houses', async (c) => {
  await admin(c);
  return c.json({ houses: await directory(c.env).list(500) });
});

/** A summary of one house (no chat, no member names). Works for houses missing from the directory too. */
app.get('/api/admin/houses/:id', async (c) => {
  await admin(c);
  const info = await space(c, houseParam(c)).adminInfo();
  if (!info) throw fail(404, 'no_house');
  return c.json({ house: info });
});

/** Erase a house now, with its tables, chips and files. */
app.post('/api/admin/houses/:id/delete', async (c) => {
  await admin(c);
  const id = houseParam(c);
  if (!(await space(c, id).adminErase())) throw fail(404, 'no_house');
  return c.json({ ok: true });
});

/** Erasure request for one person in one house, also for someone who was removed (PDPA section 33). */
app.post('/api/admin/houses/:id/members/:uid/forget', async (c) => {
  await admin(c);
  const id = houseParam(c);
  const uid = uidParam(c);
  const r = await space(c, id).adminForget(uid);
  if (!r.ok) throw fail(r.code === 'no_house' ? 404 : 409, r.code);
  const removed = await files(c, id).removeBy(uid);
  await Promise.all([space(c, id).filesRemoved(removed), bank(c, id).forget(uid), forgetAtTables(c.env, id, uid)]);
  return c.json({ ok: true, files: removed.length });
});

/** Erase an account's linked sign-ins and saved profile. */
app.post('/api/admin/accounts/:uid/forget', async (c) => {
  await admin(c);
  await accounts(c).forget(uidParam(c));
  return c.json({ ok: true });
});

app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

export default app;
