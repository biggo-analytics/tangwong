import type { Context } from 'hono';
import * as v from 'valibot';
import { REPLY_IMAGES, REPORT_IMAGE_BYTES } from './directory-do';
import { directory, mailOffice } from './house-wipe';
import { type App, body, fail } from './http';
import { mailDomain } from './mail';

/** How an operator closes a report: the result and a short note the reporter can read (shown as text only). */
export const REPLY_MAX = 300;
const closing = v.strictObject({
  status: v.optional(v.picklist(['fixed', 'wontfix']), 'fixed'),
  reply: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(REPLY_MAX)), ''),
});

const REPORT_ID = /^[a-z0-9]{16}$/;
/** The cursor of the report list: `<created>.<id>`. */
export const REPORT_CURSOR = /^\d{1,15}\.[a-z0-9]{0,16}$/;

/** A closing with pictures is multipart: `meta` (the same JSON) and up to REPLY_IMAGES `image` files. */
const MULTIPART_MAX = REPLY_IMAGES * REPORT_IMAGE_BYTES + 20_000;

async function closingOf(
  c: Context<App>,
): Promise<{ status: 'fixed' | 'wontfix'; reply: string; images: ArrayBuffer[] }> {
  if (!(c.req.header('Content-Type') ?? '').toLowerCase().startsWith('multipart/form-data')) {
    return { ...(await body(c, closing)), images: [] };
  }
  if (Number(c.req.header('Content-Length') ?? 0) > MULTIPART_MAX) throw fail(400, 'image_too_large');
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    throw fail(400, 'bad_form');
  }
  const meta = form.get('meta');
  let raw: unknown;
  try {
    raw = JSON.parse(typeof meta === 'string' ? meta : '');
  } catch {
    throw fail(400, 'bad_json');
  }
  const parsed = v.safeParse(closing, raw);
  if (!parsed.success) throw fail(400, parsed.issues[0]?.message ?? 'invalid');
  const files = form.getAll('image');
  if (files.length > REPLY_IMAGES) throw fail(400, 'too_many_images');
  const images: ArrayBuffer[] = [];
  let total = 0;
  for (const f of files) {
    if (typeof f === 'string' || f.type !== 'image/jpeg') throw fail(400, 'image_not_jpeg');
    if (!f.size || f.size > REPORT_IMAGE_BYTES) throw fail(400, 'image_too_large');
    const bytes = await f.arrayBuffer();
    const head = new Uint8Array(bytes, 0, 3);
    if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) throw fail(400, 'image_not_jpeg');
    total += bytes.byteLength;
    if (total > REPLY_IMAGES * REPORT_IMAGE_BYTES) throw fail(400, 'image_too_large');
    images.push(bytes);
  }
  return { ...parsed.output, images };
}

export async function closeReport(c: Context<App>) {
  const id = c.req.param('report') ?? '';
  const { status, reply, images } = await closingOf(c);
  if (!REPORT_ID.test(id)) throw fail(404, 'no_report');
  const from = mailDomain(c.env) ? await directory(c.env).reportSender(id) : null;
  const result = await directory(c.env).closeReport(id, status, reply, images);
  if (result === 'full') throw fail(429, 'report_limit');
  if (!result) throw fail(404, 'no_report');
  if (from)
    c.executionCtx.waitUntil(
      mailOffice(c.env)
        .mailReport(from, {
          id: `report:${id}`,
          about: 'report',
          subject: status === 'fixed' ? 'เรื่องที่คุณแจ้งแก้แล้ว' : 'ทีมงานตอบเรื่องที่คุณแจ้งแล้ว',
          title: status === 'fixed' ? 'เรื่องที่คุณแจ้งแก้แล้ว' : 'เรื่องที่คุณแจ้งปิดแล้ว',
          lines: reply ? [reply] : ['ขอบคุณที่ช่วยแจ้งเข้ามา'],
          facts: [['เลขรับเรื่อง', id]],
          ...(images.length && { notes: ['ทีมงานแนบรูปไว้ด้วย ดูได้ในหน้าแจ้งปัญหา'] }),
          action: { label: `เปิด${c.env.APP_NAME}`, path: '/' },
        })
        .catch(() => undefined),
    );
  console.log(JSON.stringify({ msg: 'report_closed', id, status, images: images.length }));
  return c.json({ ok: true });
}

function jpegResponse(bytes: ArrayBuffer, id: string, n: number, inline: boolean) {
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

/** A picture the team attached to a closed report's reply. `owner` is the reporter's keyed sender code. */
export async function replyImage(c: Context<App>, owner: string) {
  const id = c.req.param('report') ?? '';
  const n = Number(c.req.param('n'));
  if (!REPORT_ID.test(id) || !Number.isInteger(n) || n < 0 || n >= REPLY_IMAGES) throw fail(404, 'no_image');
  const bytes = await directory(c.env).replyImage(id, owner, n);
  if (!bytes) throw fail(404, 'no_image');
  return jpegResponse(bytes, id, n, true);
}

/** A picture of a report. Only for an operator: never cached, never run as a page, shown inline only when asked. */
export async function reportImage(c: Context<App>, inline: boolean) {
  const id = c.req.param('report') ?? '';
  const n = Number(c.req.param('n'));
  if (!REPORT_ID.test(id) || !Number.isInteger(n) || n < 0 || n > 2) throw fail(404, 'no_image');
  const bytes = await directory(c.env).reportImage(id, n);
  if (!bytes) throw fail(404, 'no_image');
  return jpegResponse(bytes, id, n, inline);
}

export async function reportList(c: Context<App>) {
  const after = c.req.query('after') ?? '';
  if (after && !REPORT_CURSOR.test(after)) throw fail(400, 'bad_cursor');
  return c.json(await directory(c.env).reportPage(after), 200, { 'Cache-Control': 'private, no-store' });
}
