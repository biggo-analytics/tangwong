// Layered-character parts from the LimeZu pack (built by scripts/chars.mjs). A look's `lz` indexes these lists.
import type { LayeredLook } from '@tangwong/protocol';
import catalog from './chars.json';

export type CharLayer = 'body' | 'eyes' | 'outfit' | 'hair' | 'acc';
export interface CharPart {
  id: string;
  label: string;
  /** style group and colour number (outfit, hair, acc) */
  g?: number;
  c?: number;
  /** Thai name of the accessory kind */
  name?: string;
  /** average colour of the part's front picture, for matching colours across styles */
  rgb?: [number, number, number];
  /** thumbnail position in the layer's atlas */
  x: number;
  y: number;
}
export interface CharThumb {
  src: string;
  w: number;
  h: number;
  size: [number, number];
}

export const CHARS = catalog as unknown as Record<CharLayer, CharPart[]> &
  Record<`${CharLayer}Thumb`, CharThumb> & { dir: string };

/** Part image urls in draw order (body, eyes, outfit, hair, accessory); null if any index is not in the catalog. */
export function lzUrls(lz: LayeredLook): string[] | null {
  const parts = [CHARS.body[lz.body], CHARS.eyes[lz.eyes], CHARS.outfit[lz.outfit], CHARS.hair[lz.hair]];
  const acc = lz.acc >= 0 ? CHARS.acc[lz.acc] : undefined;
  if (parts.some((p) => !p) || (lz.acc >= 0 && !acc)) return null;
  const layers: CharLayer[] = ['body', 'eyes', 'outfit', 'hair'];
  const urls = parts.map((p, i) => `${CHARS.dir}/${layers[i]}/${p!.id}.png`);
  if (acc) urls.push(`${CHARS.dir}/acc/${acc.id}.png`);
  return urls;
}
