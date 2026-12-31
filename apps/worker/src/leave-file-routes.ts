import { INLINE_IMAGE_TYPES, LV_FILE_ID, LV_FILE_TYPES } from '@tangwong/protocol';
import { Hono } from 'hono';
import { member, space } from './access';
import { randomId } from './auth';
import { beginsLike } from './file-do';
import { type App, fail, isUpload, takeShare } from './http';
import { keepBytes, sendStored, uploadName } from './stored-file';

/*
 * Documents of leave requests, such as a medical certificate (ADR 0056). An upload belongs to whoever made it until a
 * request names it; from then on whoever may read the reason of that request may open it, asked of the house every time.
 */

export const leaveFileRoutes = new Hono<App>();

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

leaveFileRoutes.post('/', async (c) => {
  if (!isUpload(c)) throw fail(400, 'binary_required');
  const { s, id } = await member(c);
  const name = uploadName(c);
  const type = c.req.query('type') ?? '';
  // no larger than LV_FILE_BYTES: the body limit of uploads is the same
  const data = await c.req.arrayBuffer();
  if (data.byteLength === 0) throw fail(400, 'empty_file');
  if (!LV_FILE_TYPES.includes(type) || !beginsLike(type, data)) throw fail(400, 'lv_filetype');
  if (!(await takeShare(c, 'upload', data.byteLength))) throw fail(429, 'daily_limit');

  const file = { id: `v${randomId(20, ID_ALPHABET)}`, name, type, size: data.byteLength };
  const house = space(c, id);
  const stuck = await house.leaveFileReserve(s.uid, file);
  if (stuck) throw fail(stuck === 'no_member' ? 403 : 409, stuck);
  const kept = await keepBytes(c, id, file, data, {
    kept: () => house.leaveFileKept(file.id),
    cancel: () => house.leaveFileCancel(file.id),
  });
  if (!kept) throw fail(403, 'no_member');
  return c.json({ file: { ...file, at: Date.now() } }, 201);
});

leaveFileRoutes.get('/:fid', async (c) => {
  const { s, id } = await member(c);
  const fid = c.req.param('fid');
  const file = LV_FILE_ID.test(fid) ? await space(c, id).leaveFileFor(s.uid, fid) : null;
  if (!file) throw fail(404, 'no_file');
  return sendStored(c, id, file, INLINE_IMAGE_TYPES.includes(file.type) && c.req.query('dl') === undefined);
});
