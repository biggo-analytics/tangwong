import type { Context, Hono } from 'hono';
import * as v from 'valibot';
import { HOUSE_ID, space } from './access';
import { randomId, reportSender } from './auth';
import { FEATURES, REPORT_IMAGE_BYTES } from './directory-do';
import { directory } from './house-wipe';
import { type App, body, fail, limit, me, takeShare } from './http';
import { rememberHouses } from './my-houses';
import { closeReport, replyImage, reportImage } from './report-admin';

const report = v.strictObject({
  category: v.picklist(['bug', 'abuse', 'privacy', 'idea', 'feature']),
  message: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(600)),
});
const flag = v.strictObject({ name: v.picklist(FEATURES), enabled: v.boolean() });

const sender = (env: Env, uid: string) => reportSender(env.SESSION_SECRET, uid);
export async function forgetReports(env: Env, uid: string) {
  await directory(env).clearReports(await sender(env, uid));
}

export function operations(app: Hono<App>, admin: (c: Context<App>) => Promise<void>) {
  app.post('/api/reports', async (c) => {
    const user = me(c);
    await limit(c, 'support');
    const { category, message } = await body(c, report);
    if (!(await takeShare(c, 'reports'))) throw fail(429, 'report_limit');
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

  // One shrunk JPEG at a time, for a report of the same person (the page sends at most three).
  app.put('/api/reports/:report/images', async (c) => {
    const user = me(c);
    const id = c.req.param('report');
    if (!/^[a-z0-9]{16}$/.test(id)) throw fail(404, 'no_report');
    if (Number(c.req.header('Content-Length') ?? 0) > REPORT_IMAGE_BYTES) throw fail(400, 'image_too_large');
    const bytes = await c.req.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > REPORT_IMAGE_BYTES) throw fail(400, 'image_too_large');
    const head = new Uint8Array(bytes, 0, 3);
    if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) throw fail(400, 'image_not_jpeg');
    const result = await directory(c.env).addReportImage(id, await sender(c.env, user.uid), bytes, c.get('receivedAt'));
    if (result === 'erased') throw fail(401, 'no_session');
    if (result === 'paused') throw fail(503, 'feature_paused');
    if (result === 'no_report') throw fail(404, 'no_report');
    if (result === 'full') throw fail(429, 'report_limit');
    return c.json({ ok: true }, 201);
  });

  // The operator reads a picture: never inline in a page of the site, and never cached.
  app.get('/api/admin/reports/:report/images/:n', async (c) => {
    await admin(c);
    return reportImage(c, false);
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
  // No body means "fixed" with no note, so `pnpm admin close-report` keeps working.
  app.post('/api/admin/reports/:report/close', async (c) => {
    await admin(c);
    return closeReport(c);
  });

  // The reporter's own list: what is waiting (no text) and what was closed, with the operator's note.
  app.get('/api/reports/mine', async (c) => {
    const user = me(c);
    await limit(c, 'support-mine');
    const reports = await directory(c.env).myReports(await sender(c.env, user.uid));
    return c.json({ reports }, 200, { 'Cache-Control': 'private, no-store' });
  });

  // A picture the team attached to the reply: only for the person who made the report.
  app.get('/api/reports/:report/reply-images/:n', async (c) => {
    const user = me(c);
    return replyImage(c, await sender(c.env, user.uid));
  });
}
