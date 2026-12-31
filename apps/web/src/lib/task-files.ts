import { MAX_FILE_BYTES, TK_VIDEO_BYTES, TK_VIDEO_TYPES, type TkFile } from '@tangwong/protocol';
import { ApiError, api } from './api';
import { fitSize } from './shrink-image';

/*
 * Attaching a file to a card or comment (ADR 0041): `addTaskFile` shrinks a picture, checks the size and uploads it.
 * Name the returned id in `tk.card.edit` or `tk.com.add` within a day, or the server drops the upload.
 */

/** The longest side of an uploaded picture. */
export const TASK_IMAGE_SIDE = 2560;

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob | null>((done) => c.toBlob(done, type, q));

/**
 * A photo redrawn at most {@link TASK_IMAGE_SIDE} on its longest side, which also drops the camera's metadata. PNG
 * stays PNG (it may be see-through) unless that is too big; GIF (it may move) and everything else goes as it is.
 */
export async function prepareTaskImage(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    const { w, h } = fitSize(bitmap.width, bitmap.height, TASK_IMAGE_SIDE);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    if (!g) return file;
    g.drawImage(bitmap, 0, 0, w, h);
    if (file.type === 'image/png') {
      const png = await toBlob(canvas, 'image/png');
      if (png && png.size <= MAX_FILE_BYTES) return png;
    }
    // JPEG has no transparency: put white behind what is see-through
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    let out: Blob | null = null;
    for (const q of [0.85, 0.75]) {
      out = await toBlob(canvas, 'image/jpeg', q);
      if (out && out.size <= MAX_FILE_BYTES) return out;
    }
    return out ?? file;
  } finally {
    bitmap.close();
  }
}

/** The name an upload keeps: a picture saved as JPEG is no .png or .webp any more. */
export const nameFor = (file: File, body: Blob) =>
  (body !== file && body.type === 'image/jpeg' ? file.name.replace(/\.(png|webp)$/i, '.jpg') : file.name) || 'file';

/** Upload one file for a board. Throws `ApiError`; `errorText` words it. */
export async function addTaskFile(house: string, board: number, file: File): Promise<TkFile> {
  const body = await prepareTaskImage(file);
  const video = TK_VIDEO_TYPES.includes(body.type);
  if (body.size > (video ? TK_VIDEO_BYTES : MAX_FILE_BYTES))
    throw new ApiError(413, video ? 'video_too_large' : 'file_too_large');
  return api.uploadTaskFile(house, board, body, nameFor(file, body));
}
