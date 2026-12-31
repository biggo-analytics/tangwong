import type { HouseView } from '@tangwong/protocol';
import type { Context, Hono } from 'hono';
import * as v from 'valibot';
import { bank, HOUSE_ID, space } from './access';
import { sign } from './auth';
import { directory } from './house-wipe';
import { type App, body, fail, limit, me } from './http';

const PAGE = 20;
const localHouses = v.strictObject({ ids: v.pipe(v.array(v.pipe(v.string(), v.regex(HOUSE_ID))), v.maxLength(PAGE)) });

/** Distribute the index over 4096 objects; no uid, profile or access rights are stored there. */
async function index(env: Env, uid: string) {
  const owner = await sign(env.SESSION_SECRET, `homes|${uid}`);
  const id = env.ACCOUNTS.idFromName(`homes:${owner.slice(0, 2)}`);
  return { owner, shard: env.ACCOUNTS.get(id, { locationHint: 'apac' }) };
}

/** For verified memberships, including an operator's migration of historical records. */
export async function rememberHouses(env: Env, uid: string, ids: string[]) {
  if (!ids.length) return;
  const { owner, shard } = await index(env, uid);
  await shard.addHomes(owner, ids);
}

/** Reserve only when SpaceDO might add a member. A failed bank opening cannot undo a committed membership. */
export async function openMembership(c: Context<App>, id: string, enter: () => Promise<HouseView>, canJoin = true) {
  const { uid } = me(c);
  if (!canJoin) {
    // Even with an invalid or expired invite, a current member may still enter.
    const view = await enter();
    await Promise.all([bank(c, id).open(uid), rememberHouses(c.env, uid, [id])]);
    return view;
  }
  const { owner, shard } = await index(c.env, uid);
  const ticket = await shard.beginHomeChange(owner, id);
  if (!ticket) throw fail(401, 'no_session');
  let joined = false;
  try {
    const view = await enter();
    joined = true;
    await bank(c, id).open(uid);
    return view;
  } finally {
    await shard.finishHomeChange(owner, ticket, joined);
  }
}

export function isHouseCursor(value: string): boolean {
  return /^[1-9][0-9]{0,15}$/.test(value) && Number.isSafeInteger(Number(value));
}

/** Includes historical memberships for erasure. Never return these IDs directly to a client. */
export async function indexedHouses(env: Env, uid: string, cursor?: string, size = PAGE) {
  if (cursor !== undefined && !isHouseCursor(cursor)) throw fail(400, 'bad_cursor');
  if (!Number.isInteger(size) || size < 1 || size > PAGE) throw fail(400, 'bad_limit');
  const { owner, shard } = await index(env, uid);
  return shard.homePage(owner, cursor === undefined ? Number.MAX_SAFE_INTEGER : Number(cursor), size);
}

/** Pages of the index a sign-out goes through, newest houses first. */
const SIGN_OUT_PAGES = 10;

/**
 * An ended login keeps nothing open: tell this person's houses to close the screens `out` ends (see endsLogin). The login is
 * refused everywhere already, so a house that cannot be reached now only loses the socket at its next reconnect.
 */
export async function closeScreens(env: Env, uid: string, out: string | number) {
  let cursor: string | undefined;
  for (let page = 0; page < SIGN_OUT_PAGES; page++) {
    const { ids, next } = await indexedHouses(env, uid, cursor);
    const told = await Promise.allSettled(ids.map((id) => env.SPACE.get(env.SPACE.idFromName(id)).signOut(uid, out)));
    if (told.some((r) => r.status === 'rejected')) console.error(JSON.stringify({ msg: 'sign-out not told' }));
    if (next === null) return;
    cursor = next;
  }
}

export async function forgetHouses(env: Env, uid: string, ids: string[]) {
  const { owner, shard } = await index(env, uid);
  await shard.removeHomes(owner, ids);
}

export async function clearHouses(env: Env, uid: string) {
  const { owner, shard } = await index(env, uid);
  return shard.sealHomes(owner);
}

/** Only the house knows current membership, role and name. Read at most one page, even if all entries are stale. */
async function summaries(c: Context<App>, uid: string, ids: string[]) {
  const results = await Promise.all(ids.map((id) => space(c, id).houseSummary(uid)));
  return results.filter((h) => h !== null);
}

export function myHouseRoutes(app: Hono<App>) {
  app.get('/api/me/houses', async (c) => {
    const { uid } = me(c);
    await limit(c, 'my-houses');
    const { ids, next } = await indexedHouses(c.env, uid, c.req.query('cursor'));
    return c.json({ uid, houses: await summaries(c, uid, ids), next });
  });

  app.post('/api/me/houses/sync', async (c) => {
    const { uid } = me(c);
    await limit(c, 'sync-houses');
    const { ids } = await body(c, localHouses);
    // Preserve the device's newest-first ordering in the descending sequence index.
    if (ids.length) {
      const known = await directory(c.env).registeredHouses([...new Set(ids)]);
      const houses = await summaries(c, uid, known);
      await rememberHouses(c.env, uid, houses.map((h) => h.id).reverse());
    }
    return c.json({ ok: true, uid });
  });
}
