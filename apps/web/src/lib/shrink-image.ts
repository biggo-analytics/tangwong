/** Most pictures on one report, the longest side after shrinking (px), and the most bytes one may weigh. */
export const REPORT_IMAGES = 3;
export const REPORT_IMAGE_SIDE = 1280;
export const REPORT_IMAGE_BYTES = 500_000;

/** The size that fits inside `max` on the longest side, keeping the shape (never larger than the original). */
export function fitSize(w: number, h: number, max = REPORT_IMAGE_SIDE): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', q));

/**
 * A picture the browser shrank before it is sent: a JPEG with its longest side at most {@link REPORT_IMAGE_SIDE}
 * and at most {@link REPORT_IMAGE_BYTES}. Drawing it again also drops the camera's metadata (place, time, device).
 * Throws when the file is not a picture the browser can read.
 */
export async function shrinkImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const { w, h } = fitSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no_canvas');
    // a flat white base, since JPEG has no transparency
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.drawImage(bitmap, 0, 0, w, h);
    let out: Blob | null = null;
    for (const q of [0.82, 0.7, 0.55, 0.4]) {
      out = await toBlob(canvas, q);
      if (out && out.size <= REPORT_IMAGE_BYTES) return out;
    }
    if (!out) throw new Error('no_image');
    throw new Error('image_too_large');
  } finally {
    bitmap.close();
  }
}
