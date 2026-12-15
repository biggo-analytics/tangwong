import type { MonitorHouse, MonitorOverview } from '@tangwong/protocol';
import type { Context, Hono } from 'hono';
import { verifyWithJwks } from 'hono/jwt';
import { HOUSE_ID, space } from './access';
import { MUSIC_UNITS_PER_DAY } from './directory-do';
import { directory } from './house-wipe';
import { type App, fail, limit } from './http';
import { MAX_PEERS } from './space-do';
import { providerJson } from './upstream';

let cached: { issuer: string; keys: JsonWebKey[]; until: number } | undefined;

/** Pin the provider to the configured team. Cache public keys only, never a token or an authorization decision. */
async function keys(issuer: string): Promise<JsonWebKey[]> {
  if (cached?.issuer === issuer && cached.until > Date.now()) return cached.keys;
  const result = await providerJson(`${issuer}/cdn-cgi/access/certs`).catch(() => null);
  const data = result?.data;
  if (!data || typeof data !== 'object' || !('keys' in data) || !Array.isArray(data.keys) || !data.keys.length)
    throw fail(503, 'access_unavailable');
  cached = { issuer, keys: data.keys, until: Date.now() + 60_000 };
  return cached.keys;
}

async function viewer(c: Context<App>) {
  const team = c.env.MONITOR_ACCESS_TEAM;
  const aud = c.env.MONITOR_ACCESS_AUD;
  if (!team || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(team) || !aud?.trim()) throw fail(404, 'not_found');
  await limit(c, 'monitor');
  const token = c.req.header('Cf-Access-Jwt-Assertion');
  if (!token) throw fail(401, 'access_required');
  const iss = `https://${team}.cloudflareaccess.com`;
  const claims = await verifyWithJwks(token, {
    keys: await keys(iss),
    allowedAlgorithms: ['RS256'],
    verification: { iss, aud },
  }).catch(() => null);
  if (claims?.type !== 'app' || typeof claims.exp !== 'number' || typeof claims.sub !== 'string' || !claims.sub)
    throw fail(403, 'access_denied');
}

/** One bounded page, or one directory match. Only explicitly listed fields may cross this boundary. */
export function monitor(app: Hono<App>) {
  app.get('/api/monitor/overview', async (c) => {
    await viewer(c);
    const after = c.req.query('after') ?? '';
    const id = c.req.query('id') ?? '';
    if ((after && !HOUSE_ID.test(after)) || (id && !HOUSE_ID.test(id)) || (after && id)) throw fail(400, 'bad_filter');
    const { ids, ...summary } = await directory(c.env).monitor(after, id);
    const results = await Promise.allSettled(
      ids.map(async (key): Promise<MonitorHouse | null> => {
        const info = await space(c, key).adminInfo();
        if (!info) return null;
        const { name, created, active, members, banned, online, onlineUsers, daily, storageBytes } = info;
        return { id: key, name, created, active, members, banned, online, onlineUsers, daily, storageBytes };
      }),
    );
    const houses: MonitorHouse[] = [];
    const unavailable: string[] = [];
    for (const [i, result] of results.entries()) {
      if (result.status === 'fulfilled' && result.value) houses.push(result.value);
      else unavailable.push(ids[i]!);
    }
    return c.json({
      ...summary,
      at: Date.now(),
      capacity: MAX_PEERS,
      musicLimit: MUSIC_UNITS_PER_DAY,
      houses,
      unavailable,
    } satisfies MonitorOverview);
  });
}
