import { FILE_ID, FileNameSchema, FileTypeSchema, HOUSE_FILE_QUOTA, INLINE_IMAGE_TYPES } from '@tangwong/protocol';
import { type Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import * as v from 'valibot';
import { files, member, space } from './access';
import { randomId } from './auth';
import { directory, syncFileUsage } from './house-wipe';
import { type App, fail, isUpload, limit, takeShare } from './http';

export const fileRoutes = new Hono<App>();

/** A missing room means house chat. Invalid or ambiguous destinations must never widen the audience. */
function destination(c: Context<App>, key: 'ch' | 'parent'): number | undefined {
  const values = c.req.queries(key);
  if (!values) return undefined;
  const value = values[0] ?? '';
  const id = Number(value);
  if (values.length !== 1 || !/^(0|[1-9][0-9]*)$/.test(value) || !Number.isSafeInteger(id) || (key === 'parent' && !id))
    throw fail(400, 'bad_destination');
  return id;
}

// ---------- shared files (แชร์ไฟล์) ----------
fileRoutes.post('/', async (c) => {
  if (!isUpload(c)) throw fail(400, 'binary_required');
  const { s, id, quota } = await member(c, { files: true });
  const name = v.safeParse(FileNameSchema, c.req.query('name') ?? '');
  if (!name.success || /^\.{1,2}$|\p{Bidi_Control}/u.test(name.output)) throw fail(400, 'bad_name');
  const type = v.safeParse(FileTypeSchema, c.req.query('type') || 'application/octet-stream');
  const house = space(c, id);
  // quiet=1: a picture for a vote option. Stored like any house file but not announced in a chat.
  const quiet = c.req.query('quiet') === '1';
  const ch = quiet ? 0 : (destination(c, 'ch') ?? 0);
  const parent = quiet ? undefined : destination(c, 'parent');
  // A file for a private chat is kept for its two people only and announced to them alone.
  const peers = quiet ? undefined : c.req.queries('dm');
  const peer = peers?.[0] ?? '';
  if (peers && (peers.length !== 1 || peer.length < 1 || peer.length > 64 || ch)) throw fail(400, 'bad_destination');
  const dm: [string, string] | undefined = peers ? ([s.uid, peer].sort() as [string, string]) : undefined;
  // Check restricted targets before writing anything, then recheck when announcing after the upload.
  const where = { ch, parent };
  if (peers) {
    if (!(await house.canShareDmFile(s.uid, peer, parent))) throw fail(403, 'not_allowed');
  } else if ((ch || parent) && !(await house.canShareFile(s.uid, where))) throw fail(403, 'not_allowed');
  const data = await c.req.arrayBuffer();
  const store = files(c, id);
  // chat files and task attachments of every house share one stop (ADR 0041)
  if (!(await takeShare(c, 'upload', data.byteLength))) throw fail(429, 'daily_limit');
  const hold = `c${randomId(20, '0123456789abcdefghijklmnopqrstuvwxyz')}`;
  if (!(await directory(c.env).reserveFileSpace(hold, id, data.byteLength))) {
    // a house that is full itself says so: deleting its own files is what helps there
    const { used } = await store.list(0);
    throw fail(409, used + data.byteLength > (quota ?? HOUSE_FILE_QUOTA) ? 'quota_full' : 'site_full');
  }
  const r = await store.put(
    {
      uid: s.uid,
      by: s.name,
      name: name.output,
      type: type.success ? type.output : 'application/octet-stream',
      data,
      ch,
      dm,
    },
    { quota },
  );
  await syncFileUsage(c.env, id, hold);
  if ('error' in r) {
    if (r.error === 'quota_full') throw fail(409, 'quota_full');
    throw r.error === 'too_large' ? new HTTPException(413, { message: 'file_too_large' }) : fail(400, 'empty_file');
  }
  const shared = quiet
    ? await house.canShareFile(s.uid, { ch: 0 })
    : peers
      ? await house.shareDmFile(r.file, peer, parent)
      : await house.shareFile(r.file, where);
  if (!shared) {
    // the room went away (or let the sender go) while the file was on its way: it is not kept anywhere else
    await store.remove(r.file.id, s.uid, true, null);
    await syncFileUsage(c.env, id);
    throw fail(403, 'not_allowed');
  }
  return c.json({ file: r.file }, 201);
});

fileRoutes.get('/', async (c) => {
  const { id, rooms, quota } = await member(c, { files: true });
  return c.json({ ...(await files(c, id).list(100, rooms)), quota });
});

function fileId(c: Context<App>): string {
  const fid = c.req.param('fid') ?? '';
  if (!FILE_ID.test(fid)) throw fail(404, 'no_file');
  return fid;
}

fileRoutes.get('/:fid', async (c) => {
  const { s, id, rooms } = await member(c, { files: true });
  const fid = fileId(c);
  // Each id names immutable bytes, but access can change. Even HEAD and 304 require a fresh room check.
  const tag = `"${fid}"`;
  const matches = c.req
    .header('If-None-Match')
    ?.split(',')
    .some((entry) => {
      const value = entry.trim();
      return value === '*' || value === tag || value === `W/${tag}`;
    });
  const r = await files(c, id).get(fid, rooms, matches || c.req.method === 'HEAD', s.uid);
  if (!r) throw fail(404, 'no_file');
  const cache = { 'Cache-Control': 'private, no-cache, must-revalidate', ETag: tag, Vary: 'Cookie' };
  if (matches) return new Response(null, { status: 304, headers: cache });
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
      ...cache,
    },
  });
});

fileRoutes.post('/:fid/delete', async (c) => {
  const { s, id, rooms, staff } = await member(c, { files: true });
  await limit(c, 'file-delete');
  const fid = fileId(c);
  const r = await files(c, id).remove(fid, s.uid, staff, rooms);
  if (!r.ok) throw fail(r.code === 'no_file' ? 404 : 403, r.code);
  await syncFileUsage(c.env, id);
  await space(c, id).filesRemoved([fid]);
  return c.json({ ok: true });
});
