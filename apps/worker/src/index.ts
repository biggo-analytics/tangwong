import { GAMES, gameOfTable, isTableId } from '@tangwong/games';
import {
  CoOwnerSchema,
  DEVICE_ID_RE,
  HOUSE_THEMES,
  HouseNameSchema,
  type HouseView,
  LEGACY_ROLES,
  type Me,
  NameSchema,
  PLAYLIST_ID,
  ProfileSchema,
  PushEndpointSchema,
  type PushInfo,
  PushSubscriptionSchema,
  ROLE_ID,
  RoleIdSchema,
  RoleInputSchema,
  StandupReviewSchema,
  StarterSchema,
  TAB_ID_RE,
  TableNameSchema,
  VIDEO_ID,
} from '@tangwong/protocol';
import { FESTIVAL_IDS } from '@tangwong/protocol/festival';
import { MeetPlanSchema } from '@tangwong/protocol/meet-plan';
import { type Context, Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import * as v from 'valibot';
import { accounts, houseId, member, ownerOnly, space } from './access';
import { analyticsOf } from './analytics';
import { appleCallback, appleError, authorizeApple, type Login, redeemApple, startApple } from './apple-auth';
import {
  checkInvite,
  clearCookie,
  issueInvite,
  issueSession,
  loginMark,
  newUid,
  randomId,
  type Session,
  sessionCookie,
  UID_RE,
} from './auth';
import { bankRoutes } from './bank-routes';
import { calendarFinish, calendarStart } from './calendar';
import { calendarRoutes } from './calendar-routes';
import { clientError } from './client-errors';
import { eraseHouseData, eraseMembership, eraseNextHouse } from './erase-houses';
import { FcmSubscriptionSchema, fcmOn } from './fcm';
import { fileRoutes } from './file-routes';
import { ClubActionSchema, TableAccessSchema } from './game-club';
import { directory, mailOffice, tableStub } from './house-wipe';
import {
  type App,
  body,
  CLIENT_ERRORS,
  fail,
  forward,
  grantRevoked,
  installHttp,
  isFakePush,
  LINE_HOOK,
  limit,
  me,
  networkKey,
  revokeSessions,
  takeShare,
} from './http';
import { iceServers } from './ice';
import { leaveFileRoutes } from './leave-file-routes';
import { allowLineLink, lineBotEnabled, lineLink, lineReply, verifyLineSignature } from './line';
import { mailRoutes, tellAccount } from './mail-routes';
import { mcpRoutes } from './mcp';
import { meetingSpeech } from './meeting-speech';
import { monitor } from './monitor';
import { clearHouses, closeScreens, myHouseRoutes, openMembership, rememberHouses } from './my-houses';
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
import { forgetReports, operations } from './operations';
import { vapid } from './push';
import { subscriptionRoutes } from './subscription-routes';
import { taskFileRoutes } from './task-file-routes';
import { exportRoute } from './task-io';
import { teamRoutes } from './team-routes';
import { DOWN, lookupVideo, playlistVideos, searchEnabled, searchVideos } from './youtube';

export { HOUSE_ID } from './access';
export { AccountDO } from './account-do';
export { BankDO } from './bank-do';
export { DirectoryDO } from './directory-do';
export { DummyDO } from './dummy-do';
export { FileDO } from './file-do';
export { SpaceDO } from './space-do';
export { TableDO } from './table-do';
/** A table id that some installed game owns (pok-1 … pok-4, dum-1, xo-2 …). */
export const isTable = (table: string) => isTableId(table);
const app = new Hono<App>();
installHttp(app);
app.post(CLIENT_ERRORS, clientError);
teamRoutes(app);
mcpRoutes(app);

const secureCookie = (c: Context<App>) => new URL(c.req.url).protocol === 'https:';
// ---------- routes ----------
/**
 * Liveness plus which Worker version answers. CI deploys with `--tag <git sha>` and its smoke test waits until
 * the tag here matches the commit it just shipped (scripts/smoke.mjs).
 */
app.get('/api/health', (c) => {
  const v = c.env.CF_VERSION_METADATA;
  return c.json({ ok: true, app: c.env.APP_NAME, version: { id: v?.id ?? '', tag: v?.tag ?? '' } });
});

/** The server's clock, which a screen measures its own against (the New Year countdown). */
app.get('/api/time', (c) => c.json({ now: Date.now() }));

/**
 * For the hourly production monitor: 0, or 1 and 2 once stored files pass 2.8 and 3.6 GB (ADR 0041). A level only, so
 * nothing about any house is public; a failed monitor run is what tells the operator.
 */
app.get('/api/health/files', async (c) => {
  await limit(c, 'health');
  return c.json({ level: (await directory(c.env).fileSpace()).level });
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

async function refreshCookie(c: Context<App>, session: Session) {
  const grant = c.get('grant');
  const token = await issueSession(c.env.SESSION_SECRET, session, Date.now(), grant);
  c.header('Set-Cookie', sessionCookie(token, secureCookie(c), grant));
}

app.get('/api/me', async (c) => {
  const s = c.get('session');
  if (!s) return c.json({ me: null, ...(await analyticsOf(c.env, undefined)) });
  const fresh = await current(c, s);
  if (fresh.name !== s.name || JSON.stringify(fresh.look) !== JSON.stringify(s.look)) await refreshCookie(c, fresh);
  return c.json({ me: meOf(fresh), ...(await analyticsOf(c.env, fresh.uid)) });
});

/** Create a guest profile, or update the name and look of the current one (the uid never changes). */
app.post('/api/me', async (c) => {
  await limit(c, 'me');
  const p = await body(c, ProfileSchema);
  const current = c.get('session');
  const session: Session = { uid: current?.uid ?? newUid(), name: p.name, look: p.look, provider: current?.provider };
  if (session.provider) await accounts(c).saveProfile(session.uid, session.name, session.look);
  await refreshCookie(c, session);
  return c.json({ me: meOf(session), ...(await analyticsOf(c.env, session.uid)) });
});

// ---------- optional sign-in (LINE, Google, Facebook, Discord, Microsoft, GitHub; ADR 0011, ADR 0021) ----------
app.get('/api/auth/providers', (c) => c.json(providers(c.env)));

function provider(c: Context<App>): Provider {
  const p = c.req.param('provider') as Provider;
  if (!PROVIDERS.includes(p) || !enabled(c.env, p)) throw fail(404, 'no_provider');
  return p;
}
const callbackUrl = (c: Context<App>, p: Provider) => `${new URL(c.req.url).origin}/api/auth/${p}/callback`;

app.post('/api/apple/start', startApple);
app.get('/api/apple/authorize', authorizeApple);
app.post('/api/apple/finish', async (c) => {
  const login = await redeemApple(c);
  return c.json({ next: await signIn(c, login) });
});

app.post('/api/houses/:id/calendar', calendarStart);

app.get('/api/auth/:provider/start', async (c) => {
  // A sign-in replaces this browser's session, so only this site (or the person, by typing the address) starts one.
  if (c.req.header('Sec-Fetch-Site') === 'cross-site') return c.redirect('/', 302);
  const p = provider(c);
  await limit(c, 'auth');
  const { url, cookie } = await begin(
    c.env,
    p,
    callbackUrl(c, p),
    c.req.query('next') ?? '/',
    Date.now(),
    c.get('grant')?.sid,
  );
  c.header('Set-Cookie', flowCookie(cookie, secureCookie(c)));
  return c.redirect(url, 302);
});

app.get('/api/auth/:provider/callback', async (c) => {
  const p = provider(c);
  const flow = await readFlow(c.env.SESSION_SECRET, getCookie(c, OAUTH_COOKIE));
  const back = (code: string) => {
    c.header('Set-Cookie', flowCookie('', secureCookie(c), 0));
    return c.redirect(flow?.apple ? appleError(code) : `/?login=${code}`, 302);
  };
  const grant = c.get('grant');
  if (!flow || flow.sid !== grant?.sid) return back('expired');
  if (flow.calendar) {
    c.header('Set-Cookie', flowCookie('', secureCookie(c), 0));
    return calendarFinish(c, p, flow);
  }
  if (c.req.query('error')) return back('cancelled');
  const code = c.req.query('code');
  const state = c.req.query('state');
  if (!code || !state || code.length > 2048 || state.length > 256) return back('failed');
  await limit(c, 'auth-callback');
  const r = await finish(c.env, p, flow, code, state, callbackUrl(c, p));
  if (!r.ok) {
    console.error(JSON.stringify({ msg: 'sign-in failed', provider: p, code: r.code }));
    return back('failed');
  }
  const name = v.safeParse(NameSchema, r.name.slice(0, 24));
  const login: Login = {
    key: await identityKey(c.env.SESSION_SECRET, p, r.sub),
    provider: p,
    label: name.success ? name.output : undefined,
    email: r.email,
    next: safeNext(flow.next),
  };
  c.header('Set-Cookie', flowCookie('', secureCookie(c), 0));
  if (flow.apple) return c.redirect(await appleCallback(c, flow.apple, login), 302);
  return c.redirect(await signIn(c, login), 302);
});

const PROVIDER_NAMES: Record<Provider, string> = {
  line: 'LINE',
  google: 'Google',
  facebook: 'Facebook',
  discord: 'Discord',
  microsoft: 'Microsoft',
  github: 'GitHub',
};
const NOT_YOU = 'ถ้าไม่ใช่คุณ ให้เปิด “บัญชีของฉัน” แล้วกด “ลงชื่อออกทุกอุปกรณ์”';

/** Resolve and rotate only in the cookie jar that initiated the login. */
async function signIn(c: Context<App>, { key, provider, label, email, next }: Login) {
  const current = c.get('session');
  const grant = c.get('grant');
  // A logout during a slow provider exchange or delayed request body must win.
  if (current && grant && (await grantRevoked(c.env, current.uid, grant))) throw fail(403, 'expired');
  const account = await accounts(c).resolve({
    key,
    provider,
    label,
    email,
    current: current ? { uid: current.uid, name: current.name, look: current.look } : null,
    fresh: { uid: newUid(), name: label ?? 'เพื่อนใหม่' },
  });
  if (current && grant) await revokeSessions(c.env, current.uid, grant);
  if (account.how === 'linked') {
    const name = PROVIDER_NAMES[provider];
    tellAccount(c, account.uid, {
      subject: `ผูกบัญชี ${name} แล้ว`,
      title: `ผูกบัญชี ${name} กับ${c.env.APP_NAME}แล้ว`,
      lines: [`ต่อไปใครที่เข้า ${name} บัญชีนั้นได้ จะเข้าบัญชี${c.env.APP_NAME}นี้ได้ด้วย`],
      notes: [NOT_YOU],
      action: { label: 'ดูบัญชีของฉัน', path: '/?account=1' },
    });
  }
  const session: Session = { uid: account.uid, name: account.name, look: account.look, provider };
  c.header('Set-Cookie', sessionCookie(await issueSession(c.env.SESSION_SECRET, session), secureCookie(c)), {
    append: true,
  });
  return `${next}${next.includes('?') ? '&' : '?'}login=${account.how}`;
}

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
  tellAccount(c, s.uid, {
    subject: 'ยกเลิกผูกบัญชีแล้ว',
    title: 'มีการยกเลิกผูกบัญชีที่ใช้เข้าสู่ระบบ',
    lines: [
      left ? `ยังเข้า${c.env.APP_NAME}ได้ด้วยบัญชีอื่นที่ผูกไว้อีก ${left} บัญชี` : 'ไม่เหลือบัญชีที่ผูกไว้แล้ว ถ้าเปลี่ยนเครื่องจะเข้าบัญชีนี้ไม่ได้',
    ],
    notes: [NOT_YOU],
    action: { label: 'ดูบัญชีของฉัน', path: '/?account=1' },
  });
  if (left === 0) {
    const session: Session = { uid: s.uid, name: s.name, look: s.look };
    await refreshCookie(c, session);
  }
  return c.json({ ok: true, left });
});

function signedOut(c: Context<App>) {
  c.header('Set-Cookie', clearCookie(secureCookie(c)));
  c.header('Set-Cookie', flowCookie('', secureCookie(c), 0), { append: true });
  return c.json({ ok: true });
}

app.post('/api/logout', async (c) => {
  const session = c.get('session');
  const grant = c.get('grant');
  if (session && grant) {
    await revokeSessions(c.env, session.uid, grant);
    c.executionCtx.waitUntil(closeScreens(c.env, session.uid, loginMark(grant)));
  }
  return signedOut(c);
});

app.post('/api/logout/all', async (c) => {
  const { uid } = me(c);
  await limit(c, 'me');
  await revokeSessions(c.env, uid);
  await accounts(c).mcpRevokeAll(uid);
  c.executionCtx.waitUntil(closeScreens(c.env, uid, Date.now()));
  tellAccount(c, uid, {
    subject: 'ลงชื่อออกทุกอุปกรณ์แล้ว',
    title: 'บัญชีของคุณลงชื่อออกทุกอุปกรณ์แล้ว',
    lines: ['การเชื่อมต่อกับผู้ช่วย AI ถูกตัดด้วย เข้าใหม่ได้ด้วยบัญชีที่ผูกไว้'],
  });
  return signedOut(c);
});

async function forgetAccount(c: Context<App>, uid: string) {
  if (!(await clearHouses(c.env, uid))) throw fail(409, 'houses_pending');
  await forgetReports(c.env, uid);
  await mailOffice(c.env).mailFarewell(uid);
  await accounts(c).forget(uid);
  await revokeSessions(c.env, uid);
}

app.post('/api/me/erase-houses', eraseNextHouse);

/** Right to erasure for the account itself: linked sign-ins and the saved profile go, then sign out. */
app.post('/api/me/delete', async (c) => {
  const s = c.get('session');
  if (!s) throw fail(401, 'no_session');
  await limit(c, 'me');
  // Older web clients send {}. The current client pins the account across all steps.
  const request = await body(c, v.strictObject({ uid: v.optional(v.string()) }));
  if (request.uid !== undefined && request.uid !== s.uid) throw fail(409, 'account_changed');
  await forgetAccount(c, s.uid);
  return signedOut(c);
});

myHouseRoutes(app);
mailRoutes(app);
calendarRoutes(app);

app.post('/api/houses', async (c) => {
  const s = me(c);
  await limit(c, 'house');
  const {
    name,
    map: askedMap,
    starter: askedStarter,
  } = await body(
    c,
    // The picker always sends `starter`. Its absence keeps older clients on the v2 office wing.
    v.object({ name: HouseNameSchema, map: v.optional(v.picklist(['v1', 'v2'])), starter: v.optional(StarterSchema) }),
  );
  // the e2e pages ask by a header (a rewritten request body is ignored by WebKit), the worker tests by the body
  const e2ePlan = c.req.header('x-e2e-plan');
  const e2eStarter = e2ePlan && c.env.E2E_OLD_MAP === '1' && v.is(StarterSchema, e2ePlan) ? e2ePlan : undefined;
  // (the e2e pages' houses keep the under-house with the plan they ask for, as the specs were written for it)
  const map =
    askedMap ?? (c.req.header('x-e2e-map') === 'v1' ? ('v1' as const) : e2eStarter ? ('v2' as const) : undefined);
  const starter = e2eStarter ?? askedStarter;
  if (!(await directory(c.env).enabled('newHouses'))) throw fail(503, 'feature_paused');
  if (!(await takeShare(c, 'houses'))) throw fail(429, 'daily_limit');
  const id = randomId(10);
  // `map: 'v1'` (an old-style house) is a test seam, and so is the e2e header's plan (the e2e pages' houses start with the office
  // wing the specs were written for, whatever the page picked): they count only on the e2e server
  const view = await openMembership(c, id, async () => {
    const house = await space(c, id).create({
      id,
      name,
      owner: { uid: s.uid, name: s.name, look: s.look },
      ...(map && c.env.E2E_OLD_MAP === '1' ? { map } : {}),
      ...(starter ? { starter } : {}),
    });
    if (!house) throw fail(409, 'id_taken');
    return house;
  });
  return c.json({ house: view satisfies HouseView }, 201);
});

app.get('/api/houses/:id', async (c) => {
  const { uid, name, look } = me(c);
  const r = await space(c, houseId(c)).enter({ uid, name, look });
  if (!r.ok) throw fail(r.code === 'no_house' ? 404 : 403, r.code);
  await rememberHouses(c.env, uid, [r.house.id]);
  return c.json({ house: r.house });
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
  const { s, id } = await member(c, { appearance: true });
  await limit(c, 'house');
  const { theme } = await body(c, v.strictObject({ theme: v.picklist(HOUSE_THEMES) }));
  const result = await space(c, id).setTheme(s.uid, theme);
  if (!result.ok) throw fail(403, 'owner_only');
  return c.json(result);
});

/** Fight mode for the whole house and its meeting and work rooms: the owner and co-owners. */
app.patch('/api/houses/:id/fight', async (c) => {
  const { s, id } = await member(c, { appearance: true });
  await limit(c, 'house');
  const set = await body(
    c,
    v.strictObject({ on: v.optional(v.boolean()), meet: v.optional(v.boolean()), work: v.optional(v.boolean()) }),
  );
  const result = await space(c, id).setFight(s.uid, set);
  if (!result.ok) throw fail(403, 'owner_only');
  return c.json(result);
});

app.patch('/api/houses/:id/festival', async (c) => {
  const { s, id } = await member(c, { appearance: true });
  await limit(c, 'house');
  const { mode } = await body(c, v.strictObject({ mode: v.picklist(['off', 'auto', ...FESTIVAL_IDS] as const) }));
  const result = await space(c, id).setFestival(s.uid, mode);
  if (!result.ok) throw fail(403, 'owner_only');
  return c.json(result);
});

app.post('/api/houses/:id/festival', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'festival');
  const { key, item } = await body(
    c,
    v.strictObject({
      key: v.pipe(v.string(), v.regex(/^\d{4}-[a-z]{1,12}$/)),
      item: v.picklist([0, 1, 2] as const),
    }),
  );
  const result = await space(c, id).addFestivalItem(s.uid, key, item);
  if (!result.ok) throw fail(result.code === 'festival_inactive' ? 409 : 403, result.code);
  return c.json(result);
});

app.post('/api/houses/:id/join', async (c) => {
  const s = me(c);
  const id = houseId(c);
  await limit(c, 'join');
  const { invite } = await body(c, v.object({ invite: v.pipe(v.string(), v.maxLength(80)) }));
  const links = await checkInvite(c.env.SESSION_SECRET, id, invite);
  const house = await openMembership(
    c,
    id,
    async () => {
      const r = await space(c, id).enter({ uid: s.uid, name: s.name, look: s.look }, links);
      if (!r.ok) throw fail(r.code === 'no_house' ? 404 : 403, r.code === 'not_member' ? 'bad_invite' : r.code);
      return r.house;
    },
    links > 0,
  );
  return c.json({ house });
});

app.post('/api/houses/:id/invite', async (c) => {
  const { id, links } = await member(c, { links: true });
  await limit(c, 'invite');
  const { days } = await body(c, v.object({ days: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(30)), 7) }));
  const invite = await issueInvite(c.env.SESSION_SECRET, id, days, links);
  return c.json({ invite, url: `${new URL(c.req.url).origin}/h/${id}?invite=${invite}` });
});

app.post('/api/houses/:id/leave', async (c) => {
  const { s, id, role } = await member(c);
  await limit(c, 'house');
  if (role === 'owner') throw fail(409, 'owner_cannot_leave');
  const r = await space(c, id).remove(s.uid, s.uid, false);
  if (!r.ok) throw fail(409, r.code);
  await accounts(c).mcpLeave(s.uid, id);
  return c.json({ ok: true });
});

/** Leave and erase: the caller's chat, notes, events, replies, files and league rows in this house. */
app.post('/api/houses/:id/forget-me', async (c) => {
  const { s, id, role } = await member(c);
  if (role === 'owner') throw fail(409, 'owner_cannot_leave');
  await limit(c, 'house');
  const r = await space(c, id).forget(s.uid);
  if (!r.ok) throw fail(409, r.code);
  return c.json({ ok: true, files: await eraseHouseData(c, id, s.uid) });
});

app.post('/api/houses/:id/members/:uid/kick', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'house');
  const target = c.req.param('uid');
  if (!UID_RE.test(target)) throw fail(404, 'no_member');
  const r = await space(c, id).remove(s.uid, target, true);
  if (!r.ok) throw fail(403, r.code);
  await accounts(c).mcpLeave(target, id);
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

/** Security history belongs to the current owner. The house checks again after the Worker awaits the rate limit. */
app.get('/api/houses/:id/security-log', async (c) => {
  const { s, id, role } = await member(c);
  if (role !== 'owner') throw fail(403, 'owner_only');
  await limit(c, 'house');
  const result = await space(c, id).securityLog(s.uid);
  if (!result.ok) throw fail(403, result.code);
  c.header('Cache-Control', 'private, no-store');
  return c.json({ entries: result.entries });
});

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

/** Appointments are separate from assignable roles, even for someone with every permission. */
app.post('/api/houses/:id/members/:uid/co-owner', async (c) => {
  const { s, id } = await ownerOnly(c);
  const target = c.req.param('uid');
  if (!UID_RE.test(target)) throw fail(404, 'no_member');
  await limit(c, 'house');
  const { on } = await body(c, CoOwnerSchema);
  const r = await space(c, id).setCoOwner(s.uid, target, on);
  if (!r.ok) throw roleFail(r.code);
  return c.json({ ok: true });
});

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
  await limit(c, 'house');
  const target = c.req.param('uid');
  if (!UID_RE.test(target)) throw fail(404, 'no_member');
  const { role } = await body(c, v.object({ role: v.picklist(LEGACY_ROLES) }));
  const r = await space(c, id).setRole(s.uid, target, role);
  if (!r.ok) throw fail(403, r.code);
  return c.json({ ok: true });
});

app.post('/api/houses/:id/transfer', async (c) => {
  const { s, id, role } = await member(c);
  await limit(c, 'house');
  if (role !== 'owner') throw fail(403, 'owner_only');
  const { to } = await body(c, v.object({ to: v.pipe(v.string(), v.regex(UID_RE)) }));
  const r = await space(c, id).transfer(s.uid, to);
  if (!r.ok) throw fail(r.code === 'no_member' ? 404 : 403, r.code);
  // a LINE code the former owner still holds would hand the house's events to a group of theirs
  await accounts(c).cancelLineCode(id);
  await rememberHouses(c.env, to, [id]);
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
  await accounts(c).cancelLineCode(id);
  return c.json({ ok: true });
});

/** STUN, plus short-lived TURN credentials when the account has a TURN key. Members and admitted guests only. */
app.get('/api/houses/:id/ice', async (c) => {
  const visit = c.req.query('visit');
  if (visit) {
    if (!/^[a-f0-9-]{36}$/.test(visit) || !(await space(c, houseId(c)).visitGrant(me(c).uid, visit)))
      throw fail(403, 'not_allowed');
  } else await member(c);
  await limit(c, 'ice');
  return c.json({ iceServers: await iceServers(c.env) });
});

/** Which login opens a socket, so that signing it out closes the socket too. */
function loginOf(c: Context<App>): Record<string, string> {
  const grant = c.get('grant');
  return grant ? { 'x-tw-login': loginMark(grant) } : {};
}

/** Bound upgrade attempts per signed-in user before the first house RPC, separately from in-game actions. */
async function socketMember(c: Context<App>, bucket: 'house-ws' | 'table-ws') {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') throw fail(400, 'expected_websocket');
  me(c);
  await limit(c, bucket);
  return member(c);
}

app.post('/api/houses/:id/meeting-speech', meetingSpeech);

app.post('/api/houses/:id/standup-review', async (c) => {
  const { s, id } = await member(c);
  const request = await body(c, StandupReviewSchema);
  const result = await space(c, id).reviewStandup(s.uid, request);
  if (result === 'not_allowed') throw fail(403, result);
  if (result === 'standup_changed') throw fail(409, result);
  return c.json(result);
});

/** Meeting rooms linked to a task board, and the plans made from what was said there (ADR 0051). */
app.post('/api/houses/:id/meet-plan', async (c) => {
  const { s, id } = await member(c);
  const request = await body(c, MeetPlanSchema);
  // looking is asked after every change of the room's plans, so it does not use up what a person may do
  await limit(c, request.action === 'info' || request.action === 'get' ? 'meet-plan-read' : 'meet-plan');
  const result = await space(c, id).meetPlan(s.uid, request);
  if (typeof result === 'string') throw fail(/^not_/.test(result) ? 403 : 409, result);
  return c.json(result);
});

app.get('/api/houses/:id/visit', async (c) => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') throw fail(400, 'expected_websocket');
  const s = me(c),
    id = houseId(c),
    code = c.req.query('visit') ?? '';
  await limit(c, 'house-ws');
  const target: Record<string, string> = {};
  if (code === 'new') {
    const meet = c.req.query('meet'),
      table = c.req.query('table');
    if (meet && /^[a-z0-9-]{1,40}$/.test(meet)) target['x-tw-meet'] = meet;
    else if (table && isTable(table)) target['x-tw-table'] = table;
    else throw fail(400, 'no_room');
  } else if (!/^[a-f0-9-]{36}$/.test(code)) throw fail(403, 'not_allowed');
  return space(c, id).fetch(
    forward(c, {
      'x-tw-session': JSON.stringify(c.get('grant')),
      'x-tw-visit': code,
      'x-tw-uid': s.uid,
      'x-tw-name': encodeURIComponent(s.name),
      ...target,
      ...loginOf(c),
    }),
  );
});

app.get('/api/houses/:id/ws', async (c) => {
  const { s, id } = await socketMember(c, 'house-ws');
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
      ...loginOf(c),
      ...(TAB_ID_RE.test(tab) ? { 'x-tw-tab': tab } : {}),
      // the device id and "use this device instead" are optional too (an old client sends neither)
      ...(DEVICE_ID_RE.test(c.req.query('dev') ?? '') ? { 'x-tw-dev': c.req.query('dev') as string } : {}),
      ...(c.req.query('take') === '1' ? { 'x-tw-take': '1' } : {}),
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

const SEARCH_CACHE_MS = 10 * 60_000;
const playlistCache = new Map<string, { at: number; result: unknown }>();

/**
 * The songs of a YouTube playlist (the first 100, what the queue holds at most). It costs a handful of the key's quota
 * units (a page of 50 songs is 1, their lengths another), a twentieth of a search: the directory counts them in the
 * site's day and in each person's share of playlists (see DirectoryDO.musicPlaylist), and the same list is answered
 * from memory for a while. Without a key it says the playlist cannot be read.
 */
app.get('/api/houses/:id/music/playlist', async (c) => {
  await member(c);
  await limit(c, 'music');
  const list = c.req.query('list') ?? '';
  if (!PLAYLIST_ID.test(list)) throw fail(400, 'bad_playlist');
  // the same list asked again soon is answered from memory, at no cost
  const now = Date.now();
  const hit = playlistCache.get(list);
  if (hit && now - hit.at < SEARCH_CACHE_MS) return c.json(hit.result);
  if (!(await takeShare(c, 'playlists')) || !(await directory(c.env).musicPlaylist(me(c).uid)))
    throw fail(429, 'music_quota');
  const r = await playlistVideos(c.env, list);
  if (r === DOWN) throw new HTTPException(502, { message: 'music_lookup_failed' });
  if (!r) throw fail(404, 'playlist_unavailable');
  if (playlistCache.size > 50) playlistCache.clear();
  playlistCache.set(list, { at: now, result: r });
  return c.json(r);
});

/**
 * A search costs 101 of the key's 10,000 daily quota units, which the whole site shares: the directory object counts
 * them per day for the site, each person and each IP address (see DirectoryDO.musicSearch). The same words are
 * answered from memory for a while (per Worker instance) and such an answer costs nothing.
 */
const searchCache = new Map<string, { at: number; results: unknown }>();

/** Search by words. Without `q` it only says whether search is on (it needs a YOUTUBE_API_KEY). */
app.get('/api/houses/:id/music/search', async (c) => {
  await member(c);
  const on = searchEnabled(c.env) && (await directory(c.env).enabled('musicSearch'));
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
  if (!(await directory(c.env).musicSearch(me(c).uid, await networkKey(c)))) throw fail(429, 'music_quota');
  const results = await searchVideos(c.env, q);
  if (results === DOWN) throw new HTTPException(502, { message: 'music_search_failed' });
  if (searchCache.size > 200) searchCache.clear();
  searchCache.set(key, { at: now, results });
  return c.json({ on, results });
});

/** A table id from the path that the house actually runs. */
async function tableName(c: Context<App>, id: string, uid: string): Promise<string> {
  const table = c.req.param('table') ?? '';
  if (!isTable(table)) throw fail(404, 'no_table');
  const admission = await space(c, id).tableAdmission(table, uid);
  if (admission === 'no_table') throw fail(404, 'no_table');
  if (admission !== 'ok') throw fail(403, 'not_allowed');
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

app.get('/api/houses/:id/game-club', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'house');
  const result = await space(c, id).gameClub(s.uid);
  if (!result.ok) throw tableFail(result.code);
  return c.json(result.view);
});
app.post('/api/houses/:id/game-club', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'house');
  const result = await space(c, id).gameClub(s.uid, await body(c, ClubActionSchema));
  if (!result.ok) throw tableFail(result.code);
  return c.json(result.view);
});

app.post('/api/houses/:id/tables', async (c) => {
  const { s, id } = await member(c, { permission: 'tables' });
  await limit(c, 'tables');
  const b = await body(
    c,
    v.object({
      game: v.picklist(GAMES.map((g) => g.id)),
      name: v.optional(TableNameSchema),
      rules: v.optional(RulesPatchSchema),
      access: v.optional(TableAccessSchema),
    }),
  );
  const r = await space(c, id).addTable(s.uid, b.game, b.name, b.rules, b.access);
  if (!r.ok) throw tableFail(r.code);
  return c.json({ table: r.table }, 201);
});

app.post('/api/houses/:id/tables/:table', async (c) => {
  const { s, id } = await member(c, { permission: 'tables' });
  await limit(c, 'tables');
  const table = c.req.param('table');
  if (!isTable(table)) throw fail(404, 'no_table');
  const b = await body(
    c,
    v.object({
      name: v.optional(TableNameSchema),
      rules: v.optional(RulesPatchSchema),
      access: v.optional(TableAccessSchema),
    }),
  );
  const r = await space(c, id).editTable(s.uid, table, b);
  if (!r.ok) throw tableFail(r.code);
  return c.json({ table: r.table, pending: r.pending });
});

app.post('/api/houses/:id/tables/:table/delete', async (c) => {
  const { s, id } = await member(c, { permission: 'tables' });
  await limit(c, 'tables');
  const table = c.req.param('table');
  if (!isTable(table)) throw fail(404, 'no_table');
  const r = await space(c, id).removeTable(s.uid, table);
  if (!r.ok) throw tableFail(r.code);
  return c.json({ ok: true });
});

app.get('/api/houses/:id/tables/:table/ws', async (c) => {
  const visit = c.req.query('visit');
  if (visit) {
    if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') throw fail(400, 'expected_websocket');
    const s = me(c),
      id = houseId(c);
    await limit(c, 'table-ws');
    const table = c.req.param('table');
    if (!/^[a-f0-9-]{36}$/.test(visit) || !isTable(table) || !(await space(c, id).visitGrant(s.uid, visit, table)))
      throw fail(403, 'not_allowed');
    return tableStub(c.env, id, table).fetch(
      forward(c, {
        'x-tw-uid': s.uid,
        'x-tw-name': encodeURIComponent(s.name),
        'x-tw-space': id,
        'x-tw-table': table,
        'x-tw-visit': visit,
        ...loginOf(c),
      }),
    );
  }
  const { s, id } = await socketMember(c, 'table-ws');
  const table = await tableName(c, id, s.uid);
  return tableStub(c.env, id, table).fetch(
    forward(c, {
      'x-tw-uid': s.uid,
      'x-tw-name': encodeURIComponent(s.name),
      'x-tw-space': id,
      'x-tw-table': table,
      ...loginOf(c),
      ...(c.req.query('bin') === '1' ? { 'x-tw-bin': '1' } : {}),
    }),
  );
});

app.get('/api/houses/:id/tables/:table/rounds', async (c) => {
  const { s, id } = await member(c);
  const table = await tableName(c, id, s.uid);
  // only games that keep a round history (Pok Deng) have replays
  if (!gameOfTable(table)?.finished) throw fail(404, 'no_history');
  const n = Number(c.req.query('limit') ?? 20);
  const rounds = await tableStub(c.env, id, table).authorizedRounds(
    s.uid,
    Number.isInteger(n) && n > 0 ? Math.min(n, 50) : 20,
  );
  if (!rounds) throw fail(403, 'not_allowed');
  return c.json({ rounds });
});

app.route('/api/houses/:id', bankRoutes);
app.route('/api/houses/:id/files', fileRoutes);
app.route('/api/houses/:id/task-files', taskFileRoutes);
app.route('/api/houses/:id/leave-files', leaveFileRoutes);
app.get('/api/houses/:id/tasks/boards/:board/export', exportRoute);

// ---------- LINE group reminders ----------
app.get('/api/houses/:id/line', async (c) => {
  const { id } = await member(c);
  const info = await space(c, id).lineInfo();
  return c.json({ enabled: lineBotEnabled(c.env), linked: info.linked });
});

app.post('/api/houses/:id/line/link', async (c) => {
  const { id } = await ownerOnly(c);
  if (!lineBotEnabled(c.env)) throw fail(409, 'line_disabled');
  await limit(c, 'line');
  return c.json({ code: await accounts(c).newLineCode(id), expiresInMin: 30 });
});

app.post('/api/houses/:id/line/unlink', async (c) => {
  const { id } = await ownerOnly(c);
  await limit(c, 'line');
  await accounts(c).cancelLineCode(id);
  await space(c, id).setLineGroup(null);
  return c.json({ ok: true });
});

/** LINE calls this for messages in groups where the bot is a member. Always answer 200 quickly. */
app.post(LINE_HOOK, async (c) => {
  if (!lineBotEnabled(c.env)) throw fail(404, 'not_found');
  const raw = await c.req.text();
  if (!(await verifyLineSignature(c.env.LINE_BOT_CHANNEL_SECRET!, raw, c.req.header('x-line-signature'))))
    throw fail(401, 'bad_signature');
  let events: unknown[];
  try {
    const payload = JSON.parse(raw) as { events?: unknown };
    if (!Array.isArray(payload.events)) throw new Error('events');
    events = payload.events.slice(0, 20);
  } catch {
    throw fail(400, 'bad_json');
  }
  for (const event of events) {
    const link = lineLink(event);
    if (!link || !(await allowLineLink(c.env, link.group))) continue;
    const { group, replyToken, code } = link;
    const house = await accounts(c).useLineCode(code);
    // a house that was deleted meanwhile takes no group
    const name = house ? await space(c, house).setLineGroup(group) : null;
    if (name === null) {
      c.executionCtx.waitUntil(lineReply(c.env, replyToken, 'รหัสไม่ถูกต้องหรือหมดอายุ ขอรหัสใหม่ในตั้งวง'));
      continue;
    }
    c.executionCtx.waitUntil(
      lineReply(c.env, replyToken, `ผูกกลุ่มกับบ้าน “${name}” แล้ว บอทจะแจ้งนัดใหม่และเตือนก่อนเริ่ม 30 นาที`),
    );
  }
  return c.json({ ok: true });
});

// ---------- Web Push: notify a member's browsers while they are away (ADR 0019) ----------
/** Whether this server sends pushes, and the public key a browser subscribes with. Off until VAPID_PRIVATE_KEY is set. */
app.get('/api/houses/:id/push', async (c) => {
  await member(c);
  const keys = await vapid(c.env);
  return c.json({ on: keys !== null, key: keys?.pub ?? null, fcm: await fcmOn(c.env) } satisfies PushInfo);
});

/** This browser (PushSubscription.toJSON()) wants this house's notifications. Calling it again refreshes the keys. */
app.post('/api/houses/:id/push', async (c) => {
  const { s, id } = await member(c);
  await limit(c, 'push');
  const peek = (await c.req.json().catch(() => null)) as { endpoint?: unknown } | null;
  const sub = await body(
    c,
    typeof peek?.endpoint === 'string' && peek.endpoint.startsWith('fcm:')
      ? FcmSubscriptionSchema
      : PushSubscriptionSchema,
  );
  // a browser needs the VAPID key; an Android app device needs the FCM secret (checked again in the house)
  if ('keys' in sub ? !(await vapid(c.env)) : !(await fcmOn(c.env))) throw fail(409, 'push_off');
  const r = await space(c, id).pushSubscribe(
    s.uid,
    {
      endpoint: sub.endpoint,
      p256dh: 'keys' in sub ? sub.keys.p256dh : '',
      auth: 'keys' in sub ? sub.keys.auth : '',
      muted: sub.muted,
    },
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
  if (c.env.E2E_OLD_MAP !== '1') throw fail(404, 'not_found');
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

operations(app, admin);
subscriptionRoutes(app, admin);
monitor(app);

// ---------- operator tools (only when the ADMIN_TOKEN secret is set) ----------
const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

async function admin(c: Context<App>) {
  const token = c.env.ADMIN_TOKEN;
  if (!token || token.trim().length < 32 || token === c.env.SESSION_SECRET) throw fail(404, 'not_found');
  await limit(c, 'admin');
  const got = /^Bearer (.+)$/.exec(c.req.header('Authorization') ?? '')?.[1] ?? '';
  // compare fixed-length digests in constant time
  if (!crypto.subtle.timingSafeEqual(await digest(got), await digest(token))) throw fail(401, 'bad_admin_token');
}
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
  const info = await space(c, houseId(c)).adminInfo();
  if (!info) throw fail(404, 'no_house');
  return c.json({ house: info });
});

/** Erase a house now, with its tables, chips and files. */
app.post('/api/admin/houses/:id/delete', async (c) => {
  await admin(c);
  const id = houseId(c);
  if (!(await space(c, id).adminErase())) throw fail(404, 'no_house');
  return c.json({ ok: true });
});

/** Erasure request for one person in one house, also for someone who was removed (PDPA section 33). */
app.post('/api/admin/houses/:id/members/:uid/forget', async (c) => {
  await admin(c);
  const id = houseId(c);
  const uid = uidParam(c);
  return c.json({ ok: true, ...(await eraseMembership(c, id, uid)) });
});

/** Erase an account's linked sign-ins and saved profile. */
app.post('/api/admin/accounts/:uid/forget', async (c) => {
  await admin(c);
  await forgetAccount(c, uidParam(c));
  return c.json({ ok: true });
});

app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

export default app;
