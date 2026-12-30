import {
  FileNameSchema,
  FileTypeSchema,
  INLINE_IMAGE_TYPES,
  MAX_FILE_BYTES,
  TK_ATT_ID,
  TK_HOUSE_QUOTA,
  TK_VIDEO_BYTES,
  TK_VIDEO_TYPES,
} from '@tangwong/protocol';
import { type Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import * as v from 'valibot';
import { files, member, space } from './access';
import { randomId } from './auth';
import { CHUNK, checkedType } from './file-do';
import { directory, syncFileUsage } from './house-wipe';
import { type App, fail, isUpload, takeShare } from './http';
import { importRoute } from './task-io';

/* Task board attachments (ADR 0041). Bytes are in FileDO, who may see them is asked of the house on every request. */

export const taskFileRoutes = new Hono<App>();

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** A video is only called one when its first bytes are: MP4 has `ftyp` at 4, WebM starts with the EBML magic. */
function videoType(type: string, data: ArrayBuffer): string {
  if (!TK_VIDEO_TYPES.includes(type)) return checkedType(type, data);
  const b = new Uint8Array(data, 0, Math.min(8, data.byteLength));
  const mp4 = String.fromCharCode(...b.slice(4, 8)) === 'ftyp';
  const webm = b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  return (type === 'video/mp4' ? mp4 : webm) ? type : 'application/octet-stream';
}

const tooLarge = () => new HTTPException(413, { message: 'file_too_large' });

taskFileRoutes.post('/', async (c) => {
  if (!isUpload(c)) throw fail(400, 'binary_required');
  // not a file to keep but a board to make: it comes here because a JSON body may only be 8 KiB
  if (c.req.query('import') !== undefined) return importRoute(c);
  const { s, id } = await member(c, { files: true });
  const name = v.safeParse(FileNameSchema, c.req.query('name') ?? '');
  if (!name.success || /^\.{1,2}$|\p{Bidi_Control}/u.test(name.output)) throw fail(400, 'bad_name');
  const asked = v.safeParse(FileTypeSchema, c.req.query('type') || 'application/octet-stream');
  const board = Number(c.req.query('board'));
  if (!Number.isSafeInteger(board) || board < 1) throw fail(400, 'bad_destination');
  const data = await c.req.arrayBuffer();
  if (data.byteLength === 0) throw fail(400, 'empty_file');
  const type = videoType(asked.success ? asked.output : 'application/octet-stream', data);
  if (data.byteLength > (TK_VIDEO_TYPES.includes(type) ? TK_VIDEO_BYTES : MAX_FILE_BYTES)) throw tooLarge();

  if (!(await takeShare(c, 'upload', data.byteLength))) throw fail(429, 'daily_limit');
  const fid = `t${randomId(20, ID_ALPHABET)}`;
  const house = space(c, id);
  const r = await house.taskFileReserve(s.uid, { id: fid, board, name: name.output, type, size: data.byteLength });
  if (!r.ok) throw fail(r.code === 'tk_not_found' ? 404 : r.code === 'tk_quota_full' ? 409 : 403, r.code);
  if (!(await directory(c.env).reserveFileSpace(fid, id, data.byteLength))) {
    await house.taskFileCancel(fid);
    throw fail(409, 'site_full');
  }
  try {
    await files(c, id).taskPut(fid, data);
    // the board went away while the bytes were on their way: nothing else would ever remove them
    if (!(await house.taskFileKept(fid))) {
      await files(c, id).taskRemove([fid]);
      throw fail(404, 'tk_not_found');
    }
  } catch (e) {
    await house.taskFileCancel(fid);
    throw e;
  } finally {
    await syncFileUsage(c.env, id, fid);
  }
  return c.json({ file: { id: fid, uid: s.uid, name: name.output, type, size: data.byteLength, at: Date.now() } }, 201);
});

/** How full the house's attachment space is; `warn` from nine tenths, for the bar and the admin's notice. */
taskFileRoutes.get('/usage', async (c) => {
  const { id } = await member(c, { files: true });
  const used = await space(c, id).taskFileUsage();
  return c.json({ used, quota: TK_HOUSE_QUOTA, warn: used >= TK_HOUSE_QUOTA * 0.9 });
});

/** One `bytes=` range within `size`, `null` for none we serve (send it all), `false` for one past the end. */
export function byteRange(header: string | undefined, size: number): { from: number; to: number } | null | false {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return from >= size || from > to ? false : { from, to };
}

function stream(c: Context<App>, house: string, fid: string, from: number, to: number) {
  const store = files(c, house);
  let n = Math.floor(from / CHUNK);
  return new ReadableStream<Uint8Array>({
    async pull(out) {
      const data = await store.taskChunk(fid, n);
      if (!data) return out.error(new Error('Incomplete file'));
      const start = n * CHUNK;
      out.enqueue(new Uint8Array(data).subarray(Math.max(0, from - start), Math.min(data.byteLength, to - start + 1)));
      n++;
      if (n * CHUNK > to) out.close();
    },
  });
}

taskFileRoutes.get('/:fid', async (c) => {
  const { s, id } = await member(c, { files: true });
  const fid = c.req.param('fid');
  const file = TK_ATT_ID.test(fid) ? await space(c, id).taskFileFor(s.uid, fid) : null;
  if (!file) throw fail(404, 'no_file');
  const tag = `"${fid}"`;
  const cache = { 'Cache-Control': 'private, no-cache, must-revalidate', ETag: tag, Vary: 'Cookie' };
  if (c.req.header('If-None-Match') === tag) return new Response(null, { status: 304, headers: cache });
  const video = TK_VIDEO_TYPES.includes(file.type);
  const inline = (video || INLINE_IMAGE_TYPES.includes(file.type)) && c.req.query('dl') === undefined;
  const range = byteRange(c.req.header('Range'), file.size);
  if (range === false)
    return new Response(null, { status: 416, headers: { ...cache, 'Content-Range': `bytes */${file.size}` } });
  const { from, to } = range ?? { from: 0, to: file.size - 1 };
  const filename = encodeURIComponent(file.name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16)}`);
  const length = to - from + 1;
  const body = c.req.method === 'HEAD' ? null : stream(c, id, fid, from, to).pipeThrough(new FixedLengthStream(length));
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      'Content-Type': inline ? file.type : 'application/octet-stream',
      'Content-Length': String(length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
      'Content-Security-Policy':
        "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Accept-Ranges': 'bytes',
      ...(range ? { 'Content-Range': `bytes ${from}-${to}/${file.size}` } : {}),
      ...cache,
    },
  });
});
