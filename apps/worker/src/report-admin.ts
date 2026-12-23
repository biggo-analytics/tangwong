import type { Context } from 'hono';
import * as v from 'valibot';
import { directory } from './house-wipe';
import { type App, body, fail } from './http';

/** How an operator closes a report: the result and a short note the reporter can read (shown as text only). */
export const REPLY_MAX = 300;
const closing = v.strictObject({
  status: v.optional(v.picklist(['fixed', 'wontfix']), 'fixed'),
  reply: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(REPLY_MAX)), ''),
});

const REPORT_ID = /^[a-z0-9]{16}$/;
/** The cursor of the report list: `<created>.<id>`. */
export const REPORT_CURSOR = /^\d{1,15}\.[a-z0-9]{0,16}$/;

export async function closeReport(c: Context<App>) {
  const id = c.req.param('report') ?? '';
  const { status, reply } = await body(c, closing);
  if (!REPORT_ID.test(id) || !(await directory(c.env).closeReport(id, status, reply))) throw fail(404, 'no_report');
  console.log(JSON.stringify({ msg: 'report_closed', id, status }));
  return c.json({ ok: true });
}

/** A picture of a report. Only for an operator: never cached, never run as a page, shown inline only when asked. */
export async function reportImage(c: Context<App>, inline: boolean) {
  const id = c.req.param('report') ?? '';
  const n = Number(c.req.param('n'));
  if (!REPORT_ID.test(id) || !Number.isInteger(n) || n < 0 || n > 2) throw fail(404, 'no_image');
  const bytes = await directory(c.env).reportImage(id, n);
  if (!bytes) throw fail(404, 'no_image');
  return new Response(bytes, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'",
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="report-${id}-${n + 1}.jpg"`,
    },
  });
}

export async function reportList(c: Context<App>) {
  const after = c.req.query('after') ?? '';
  if (after && !REPORT_CURSOR.test(after)) throw fail(400, 'bad_cursor');
  return c.json(await directory(c.env).reportPage(after), 200, { 'Cache-Control': 'private, no-store' });
}
