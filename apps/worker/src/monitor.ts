import type {
  MonitorDetail,
  MonitorHistory,
  MonitorHouse,
  MonitorLive,
  MonitorOverview,
  MonitorPeople,
} from '@tangwong/protocol';
import type { Context, Hono } from 'hono';
import { verifyWithJwks } from 'hono/jwt';
import * as v from 'valibot';
import { accounts, files, HOUSE_ID, space } from './access';
import { cloudUsage } from './cloud';
import { FEATURES, MUSIC_UNITS_PER_DAY } from './directory-do';
import { directory, mailOffice } from './house-wipe';
import { type App, body, fail, limit, me } from './http';
import { monitoring } from './metrics';
import { mergePeople, PEOPLE_HOUSES } from './people';
import { closeReport, reportImage, reportList } from './report-admin';
import { MAX_PEERS } from './space-do';
import { operatorRoutes } from './subscription-routes';
import { providerJson } from './upstream';
import { thaiMidnight } from './usage';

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

/** `bucket` lets a slow-changing reading keep its own rate limit, out of the budget of each refresh. */
async function viewer(c: Context<App>, bucket = 'monitor') {
  const team = c.env.MONITOR_ACCESS_TEAM;
  const aud = c.env.MONITOR_ACCESS_AUD;
  if (!monitoring(c.env) || !aud) throw fail(404, 'not_found');
  await limit(c, bucket);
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
  return c.env.MONITOR_OPERATOR_SUBS?.split(',').some((s) => s.trim() === claims.sub) ?? false;
}

const state = v.picklist(['open', 'acknowledged', 'resolved']);
const change = v.variant('kind', [
  v.strictObject({
    kind: v.literal('feature'),
    name: v.picklist(FEATURES),
    expected: v.boolean(),
    enabled: v.boolean(),
  }),
  v.strictObject({ kind: v.literal('incident'), at: v.pipe(v.number(), v.safeInteger()), expected: state, state }),
]);

/** One bounded page, or one directory match. Only explicitly listed fields may cross this boundary. */
export function monitor(app: Hono<App>) {
  operatorRoutes(app, '/api/monitor/houses/:id/subscription', async (c) => {
    if (!(await viewer(c)) || (c.req.method === 'POST' && c.req.header('Origin') !== new URL(c.req.url).origin))
      throw fail(403, 'action_denied');
  });
  app.get('/api/monitor/live', live);
  // Waiting reports, their pictures and closing them: for an operator only (a read-only viewer never reads a report).
  const operator = async (c: Context<App>, write = false) => {
    if (!(await viewer(c, 'monitor-reports')) || (write && c.req.header('Origin') !== new URL(c.req.url).origin))
      throw fail(403, 'action_denied');
  };
  app.get('/api/monitor/reports', async (c) => {
    await operator(c);
    return reportList(c);
  });
  app.get('/api/monitor/reports/:report/images/:n', async (c) => {
    await operator(c);
    return reportImage(c, true);
  });
  app.post('/api/monitor/reports/:report/close', async (c) => {
    await operator(c, true);
    return closeReport(c);
  });
  app.post('/api/monitor/actions', async (c) => {
    if (!(await viewer(c)) || c.req.header('Origin') !== new URL(c.req.url).origin) throw fail(403, 'action_denied');
    await limit(c, 'monitor-change');
    const action = await body(c, change);
    if (!(await directory(c.env).monitorChange(action))) throw fail(409, 'outdated');
    return c.body(null, 204);
  });
  app.get('/api/monitor/analytics', async (c) => {
    await viewer(c);
    const hours = c.req.query('hours') ?? '24';
    if (!['1', '24', '168'].includes(hours)) throw fail(400, 'bad_filter');
    return c.json(await directory(c.env).analytics(Number(hours)));
  });
  app.get('/api/monitor/history', async (c) => {
    await viewer(c, 'monitor-history');
    const [kept, links] = await Promise.all([
      directory(c.env).history(),
      accounts(c)
        .linkHistory()
        .catch(() => null),
    ]);
    return c.json({ ...kept, accounts: links, at: Date.now() } satisfies MonitorHistory);
  });
  app.get('/api/monitor/people', async (c) => {
    await viewer(c, 'monitor-history');
    const days = Number(c.req.query('days') ?? '7');
    if (![7, 30, 90].includes(days)) throw fail(400, 'bad_filter');
    const now = Date.now();
    const from = thaiMidnight(now) - (days - 1) * 86_400_000;
    const { houses, used } = await directory(c.env).usedSince(from, PEOPLE_HOUSES);
    const read = await Promise.allSettled(
      houses.map(async (h) => ({ name: h.name, usage: await space(c, h.id).usageReport(from) })),
    );
    const usable = read.flatMap((r) =>
      r.status === 'fulfilled' && r.value.usage ? [{ name: r.value.name, usage: r.value.usage }] : [],
    );
    return c.json({
      at: now,
      from,
      days,
      houses: { used, read: usable.length, partial: usable.length < used },
      ...mergePeople(usable),
    } satisfies MonitorPeople);
  });
  app.get('/api/monitor/cloud', async (c) => {
    await viewer(c, 'monitor-history');
    return c.json(await cloudUsage(c.env));
  });
  app.get('/api/monitor/files', async (c) => {
    await viewer(c);
    return c.json(await directory(c.env).fileSpace());
  });
  app.get('/api/monitor/houses/:id', async (c) => {
    await viewer(c);
    const id = c.req.param('id');
    if (!HOUSE_ID.test(id) || !(await directory(c.env).registeredHouses([id])).length) throw fail(404, 'not_found');
    const detail = await space(c, id).monitorDetail();
    if (!detail) throw fail(404, 'not_found');
    const { quota, ...summary } = detail;
    const usage = await files(c, id).monitorUsage();
    return c.json({ ...summary, files: { ...usage, quota: quota ?? usage.quota } } satisfies MonitorDetail);
  });
  app.post('/api/quality', async (c) => {
    if (!monitoring(c.env)) throw fail(404, 'not_found');
    me(c);
    await limit(c, 'quality');
    const s = await body(c, sample);
    if (s.kind === 'coverage') {
      await directory(c.env).count({
        voiceExpected: s.expected,
        voiceMissing: s.missing,
        ...(s.missingMs === undefined ? {} : { voiceMissingTimed: s.missing, voiceMissingMs: s.missingMs }),
      });
      return c.body(null, 204);
    }
    const counters =
      s.kind === 'ready'
        ? { ready: 1, readyMs: s.ms, reconnect: Number(s.reconnect) }
        : {
            voice: 1,
            jitterMs: s.jitter,
            jitterHigh: Number(s.jitter > 30),
            rtt: Number(s.rtt !== undefined),
            rttMs: s.rtt ?? 0,
            loss: Number(s.lossBps !== undefined),
            lossBps: s.lossBps ?? 0,
            sfu: Number(s.sfu),
            mesh: Number(!s.sfu),
          };
    await directory(c.env).count(counters);
    return c.body(null, 204);
  });
  app.get('/api/monitor/overview', async (c) => {
    const operator = await viewer(c);
    const after = c.req.query('after') ?? '';
    const id = c.req.query('id') ?? '';
    if ((after && !HOUSE_ID.test(after)) || (id && !HOUSE_ID.test(id)) || (after && id)) throw fail(400, 'bad_filter');
    const [{ ids, ...summary }, linkedAccounts, mail] = await Promise.all([
      directory(c.env).monitor(after, id),
      accounts(c)
        .linkedAccountCount()
        .catch(() => null),
      mailOffice(c.env)
        .mailState()
        .catch(() => null),
    ]);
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
      linkedAccounts,
      operator,
      at: Date.now(),
      capacity: MAX_PEERS,
      musicLimit: MUSIC_UNITS_PER_DAY,
      houses,
      unavailable,
      mail,
    } satisfies MonitorOverview);
  });
}

const bounded = (max: number, min = 0) => v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const sample = v.variant('kind', [
  v.strictObject({ kind: v.literal('ready'), ms: bounded(60000), reconnect: v.boolean() }),
  v.pipe(
    v.strictObject({
      kind: v.literal('coverage'),
      expected: bounded(MAX_PEERS - 1, 1),
      missing: bounded(MAX_PEERS - 1),
      missingMs: v.optional(bounded((MAX_PEERS - 1) * 86_400_000)),
    }),
    v.check((s) => s.missing <= s.expected && (s.missingMs ?? 0) <= s.missing * 86_400_000),
  ),
  v.strictObject({
    kind: v.literal('voice'),
    jitter: bounded(5000),
    rtt: v.optional(bounded(60000)),
    lossBps: v.optional(bounded(10000)),
    sfu: v.boolean(),
  }),
]);

/** Each request deduplicates in memory; no identifiers are returned or saved by the directory. */
async function live(c: Context<App>) {
  await viewer(c);
  const { houses, known, until, counts } = await directory(c.env).live();
  const users = new Set<string>();
  const totals = { connections: 0, rooms: 0, meeting: 0, microphones: 0, cameras: 0, shares: 0, games: 0 };
  let sampled = 0,
    homes = 0;
  const results = await Promise.allSettled(houses.map((id) => space(c, id).livePresence()));
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    sampled++;
    const row = result.value;
    if (row.connections) homes++;
    for (const id of row.users) users.add(id);
    for (const k of Object.keys(totals) as Array<keyof typeof totals>) totals[k] += row[k];
  }
  return c.json({
    ...totals,
    users: users.size,
    homes,
    sampled,
    known,
    at: Date.now(),
    until,
    counts,
  } satisfies MonitorLive);
}
