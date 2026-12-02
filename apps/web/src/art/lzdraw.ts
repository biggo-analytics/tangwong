// Draws layered LimeZu characters straight from the part files (character editor cards and stage).
import type { LayeredLook } from '@tangwong/protocol';
import { lzUrls } from './chars';

const loaded = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement | null>>();

function load(url: string): Promise<HTMLImageElement | null> {
  let p = pending.get(url);
  if (!p) {
    p = new Promise((ok) => {
      const im = new Image();
      im.onload = () => {
        loaded.set(url, im);
        ok(im);
      };
      im.onerror = () => ok(null);
      im.src = url;
    });
    pending.set(url, p);
  }
  return p;
}

/** All part images of a look in draw order (a missing file is skipped). */
export async function lzImages(lz: LayeredLook): Promise<HTMLImageElement[]> {
  const urls = lzUrls(lz) ?? [];
  const ims = await Promise.all(urls.map(load));
  return ims.filter((i): i is HTMLImageElement => !!i);
}

/** Same, but only if every part is already loaded (otherwise starts loading and returns null). */
export function lzImagesNow(lz: LayeredLook): HTMLImageElement[] | null {
  const urls = lzUrls(lz) ?? [];
  const ims = urls.map((u) => loaded.get(u));
  if (ims.some((i) => !i)) {
    for (const u of urls) void load(u);
    return null;
  }
  return ims as HTMLImageElement[];
}

/** Whole-number crops of the 16x32 frame: [width, height, x offset, y offset, zoom]. */
export const CROPS = {
  body: [16, 32, 0, 0, 2],
  head: [16, 18, 0, -6, 3], // hair to chin, rows 6-23
  face: [12, 8, -2, -16, 4], // eyes band, rows 16-23
  torso: [12, 10, -2, -21, 3], // chest to feet, rows 21-30
  outfit: [12, 13, -2, -19, 4], // face to feet at 4x (48x52): the clothes are big enough to tell apart, still a person
} as const;
export type Crop = keyof typeof CROPS;

/** Draw frame (col, row) of the sheet for the given part images at (x, y). */
export function drawFrame(
  g: CanvasRenderingContext2D,
  ims: HTMLImageElement[],
  col: number,
  row: number,
  x = 0,
  y = 0,
) {
  for (const im of ims) g.drawImage(im, col * 16, row * 32, 16, 32, x, y, 16, 32);
}
