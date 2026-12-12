import type { Context, Hono } from 'hono';
import * as v from 'valibot';
import { HOUSE_ID, space } from './access';
import { randomId, sign } from './auth';
import { FEATURES } from './directory-do';
import { directory } from './house-wipe';
import { type App, body, fail, limit, me } from './http';
import { rememberHouses } from './my-houses';

const report = v.strictObject({
  category: v.picklist(['bug', 'abuse', 'privacy']),
  message: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(600)),
});
const flag = v.strictObject({ name: v.picklist(FEATURES), enabled: v.boolean() });

const sender = (env: Env, uid: string) => sign(env.SESSION_SECRET, `support:${uid}`);
export async function forgetReports(env: Env, uid: string) {
  await directory(env).clearReports(await sender(env, uid));
}

export function operations(app: Hono<App>, admin: (c: Context<App>) => Promise<void>) {
  app.post('/api/reports', async (c) => {
    const user = me(c);
    await limit(c, 'support');
    const { category, message } = await body(c, report);
    const id = randomId(16);
    const result = await directory(c.env).report(
      id,
      await sender(c.env, user.uid),
      category,
      message,
      c.get('receivedAt'),
    );
    if (result === 'erased') throw fail(401, 'no_session');
    if (result === 'paused') throw fail(503, 'feature_paused');
    if (result === 'full') throw fail(429, 'report_limit');
    return c.json({ id }, 201);
  });

  app.get('/api/admin/overview', async (c) => {
    await admin(c);
    const after = c.req.query('after') ?? '';
    if (after && !HOUSE_ID.test(after)) throw fail(400, 'bad_cursor');
    const { ids, ...overview } = await directory(c.env).overview(after);
    const results = await Promise.allSettled(
      ids.map(async (id) => {
        const info = await space(c, id).adminInfo();
        if (!info) return null;
        const { name, members, online, onlineUsers, daily, storageBytes, active } = info;
        return { id, name, members, online, onlineUsers, daily, storageBytes, active };
      }),
    );
    // Missing or overloaded houses are not zeroes. Preserve the queue and cursor during a partial outage.
    const houses = results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
    const unavailable = ids.filter((_, i) => {
      const row = results[i];
      return row?.status !== 'fulfilled' || !row.value;
    });
    return c.json({ ...overview, houses, unavailable });
  });

  // Resume by house and rowid. Never expose account IDs or enumerate the directory on a user request.
  app.post('/api/admin/index-houses', async (c) => {
    await admin(c);
    const { cursor } = await body(c, v.strictObject({ cursor: v.optional(v.string(), '') }));
    const match = /^([a-z0-9]{10})\.(0|[1-9]\d{0,15})$/.exec(cursor);
    const after = Number(match?.[2] ?? 0);
    if ((cursor && !match) || !Number.isSafeInteger(after)) throw fail(400, 'bad_cursor');
    const dir = directory(c.env);
    const id = after ? match![1]! : await dir.nextHouse(match?.[1] ?? '');
    if (!id) return c.json({ ok: true, processed: 0, next: null });
    const { uids, next } = await space(c, id).memberPage(after);
    for (let i = 0; i < uids.length; i += 4) {
      await Promise.all(uids.slice(i, i + 4).map((uid) => rememberHouses(c.env, uid, [id])));
    }
    return c.json({ ok: true, processed: uids.length, next: `${id}.${next ?? 0}` });
  });

  app.post('/api/admin/features', async (c) => {
    await admin(c);
    const { name, enabled } = await body(c, flag);
    await directory(c.env).setEnabled(name, enabled);
    console.log(JSON.stringify({ msg: 'feature_changed', name, enabled }));
    return c.json({ ok: true });
  });
  app.post('/api/admin/reports/:report/close', async (c) => {
    await admin(c);
    const id = c.req.param('report');
    if (!/^[a-z0-9]{16}$/.test(id) || !(await directory(c.env).closeReport(id))) throw fail(404, 'no_report');
    console.log(JSON.stringify({ msg: 'report_closed', id }));
    return c.json({ ok: true });
  });
}
