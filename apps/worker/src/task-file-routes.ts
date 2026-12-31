import {
  FileTypeSchema,
  INLINE_IMAGE_TYPES,
  MAX_FILE_BYTES,
  TK_ATT_ID,
  TK_HOUSE_QUOTA,
  TK_VIDEO_BYTES,
  TK_VIDEO_TYPES,
} from '@tangwong/protocol';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import * as v from 'valibot';
import { member, space } from './access';
import { randomId } from './auth';
import { checkedType } from './file-do';
import { type App, fail, isUpload, takeShare } from './http';
import { keepBytes, sendStored, uploadName } from './stored-file';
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
  const name = uploadName(c);
  const asked = v.safeParse(FileTypeSchema, c.req.query('type') || 'application/octet-stream');
  const board = Number(c.req.query('board'));
  if (!Number.isSafeInteger(board) || board < 1) throw fail(400, 'bad_destination');
  const data = await c.req.arrayBuffer();
  if (data.byteLength === 0) throw fail(400, 'empty_file');
  const type = videoType(asked.success ? asked.output : 'application/octet-stream', data);
  if (data.byteLength > (TK_VIDEO_TYPES.includes(type) ? TK_VIDEO_BYTES : MAX_FILE_BYTES)) throw tooLarge();

  if (!(await takeShare(c, 'upload', data.byteLength))) throw fail(429, 'daily_limit');
  const file = { id: `t${randomId(20, ID_ALPHABET)}`, name, type, size: data.byteLength };
  const house = space(c, id);
  const r = await house.taskFileReserve(s.uid, { ...file, board });
  if (!r.ok) throw fail(r.code === 'tk_not_found' ? 404 : r.code === 'tk_quota_full' ? 409 : 403, r.code);
  const kept = await keepBytes(c, id, file, data, {
    kept: () => house.taskFileKept(file.id),
    cancel: () => house.taskFileCancel(file.id),
  });
  if (!kept) throw fail(404, 'tk_not_found');
  return c.json({ file: { ...file, uid: s.uid, at: Date.now() } }, 201);
});

/** How full the house's attachment space is; `warn` from nine tenths, for the bar and the admin's notice. */
taskFileRoutes.get('/usage', async (c) => {
  const { id } = await member(c, { files: true });
  const used = await space(c, id).taskFileUsage();
  return c.json({ used, quota: TK_HOUSE_QUOTA, warn: used >= TK_HOUSE_QUOTA * 0.9 });
});

taskFileRoutes.get('/:fid', async (c) => {
  const { s, id } = await member(c, { files: true });
  const fid = c.req.param('fid');
  const file = TK_ATT_ID.test(fid) ? await space(c, id).taskFileFor(s.uid, fid) : null;
  if (!file) throw fail(404, 'no_file');
  const shown = TK_VIDEO_TYPES.includes(file.type) || INLINE_IMAGE_TYPES.includes(file.type);
  return sendStored(c, id, file, shown && c.req.query('dl') === undefined);
});
