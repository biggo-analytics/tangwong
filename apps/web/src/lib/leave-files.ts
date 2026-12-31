import { LV_FILE_BYTES, LV_FILE_TYPES, type LvFile } from '@tangwong/protocol';
import { ApiError, request } from './api';
import { nameFor, prepareTaskImage } from './task-files';

/*
 * Documents of a leave request (ADR 0056), such as a medical certificate. An upload is the uploader's alone until a
 * request names its id; one that no request names is gone after a day.
 */

// a 10 MB file takes almost three minutes on a slow uplink
const TIMEOUT_MS = 180_000;
const files = (house: string) => `/api/houses/${encodeURIComponent(house)}/leave-files`;

/** Where a document opens: a picture in the page, `save` as a file. */
export const leaveFileUrl = (house: string, id: string, save = false) =>
  `${files(house)}/${encodeURIComponent(id)}${save ? '?dl=1' : ''}`;

/** Upload one document. A photo is made smaller first, which also takes the camera's notes out of it. */
export async function addLeaveFile(house: string, file: File): Promise<LvFile> {
  const body = await prepareTaskImage(file);
  if (!LV_FILE_TYPES.includes(body.type)) throw new ApiError(400, 'lv_filetype');
  if (body.size > LV_FILE_BYTES) throw new ApiError(413, 'file_too_large');
  const q = new URLSearchParams({ name: nameFor(file, body), type: body.type });
  const { data, status } = await request<{ file?: LvFile }>(
    `${files(house)}?${q}`,
    { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body },
    TIMEOUT_MS,
  );
  if (typeof data.file?.id !== 'string') throw new ApiError(status, 'invalid_response');
  return data.file;
}
