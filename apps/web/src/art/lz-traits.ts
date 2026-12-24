// What a layered character looks like in plain colours: a skin tone, a hair colour and shape and a shirt colour.
// The 3D office builds its blocks from these, and saving a look fills the classic fields (so a client that has
// not been reloaded yet still shows something close). Colours come from the part pictures themselves (the most
// common opaque colour of the front frame); until a picture has loaded the catalog's average colour stands in.
import { type HAIR_STYLES, HAIRS, type LayeredLook, type Look, SHIRTS, SKINS } from '@tangwong/protocol';
import { CHARS, type CharLayer } from './chars';

type HairStyle = (typeof HAIR_STYLES)[number];
export interface LzTraits {
  skin: string;
  hair: string;
  shirt: string;
  style: HairStyle;
}

const hex = (rgb: readonly number[]) => `#${rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;
const rgbOf = (color: string): [number, number, number] => {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** The index of the palette colour nearest to this one. */
export function nearest(color: string, palette: readonly string[]): number {
  const [r, g, b] = rgbOf(color);
  let best = 0;
  let bestD = Number.POSITIVE_INFINITY;
  palette.forEach((p, i) => {
    const [pr, pg, pb] = rgbOf(p);
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/**
 * The hair shape from the rows the front picture covers (frame rows 0 to 31): long hair falls to the shoulders,
 * a bob to the jaw, spiky hair stands above the usual crown, the rest is short. A bald head has no hair rows.
 */
export function hairStyleOf(top: number, bottom: number): HairStyle {
  if (bottom < top) return 'bald';
  if (bottom >= 25) return 'long';
  if (bottom >= 22) return 'bob';
  if (top <= 8) return 'spiky';
  return 'short';
}

let measured = 0;
/** Changes whenever a picture has been read, so a drawing that caches by look knows to redraw. */
export const traitsVersion = () => measured;
const colors = new Map<string, string>();
/** Parts whose picture was asked for already (a missing one is not asked again on every frame). */
const asked = new Map<string, Promise<void>>();
const shapes = new Map<string, HairStyle>();
const key = (layer: CharLayer, i: number) => `${layer}/${CHARS[layer][i]?.id}`;

function frame(url: string): Promise<ImageData | null> {
  return new Promise((ok) => {
    if (typeof document === 'undefined') return ok(null);
    const im = new Image();
    im.onload = () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = 16;
        cv.height = 32;
        const g = cv.getContext('2d');
        if (!g) return ok(null);
        g.drawImage(im, 0, 0, 16, 32, 0, 0, 16, 32);
        const data = g.getImageData(0, 0, 16, 32);
        ok(data?.data?.some((v) => v > 0) ? data : null);
      } catch {
        ok(null);
      }
    };
    im.onerror = () => ok(null);
    // a picture that never answers (no network, no art) must not hold the save back
    setTimeout(() => ok(null), 2500);
    im.src = url;
  });
}

/** The two outline colours every part of the pack is drawn with (#3a3a50 and #46465e). */
const OUTLINES = [
  [58, 58, 80],
  [70, 70, 94],
] as const;

/** The most common opaque colour that is not the outline. */
function dominant(data: ImageData): string | null {
  const count = new Map<number, number>();
  for (let i = 0; i < data.data.length; i += 4) {
    const [r, g, b, a] = [data.data[i]!, data.data[i + 1]!, data.data[i + 2]!, data.data[i + 3]!];
    if (a < 200 || OUTLINES.some(([or, og, ob]) => (r - or) ** 2 + (g - og) ** 2 + (b - ob) ** 2 < 300)) continue;
    const k = (r << 16) | (g << 8) | b;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  let best = -1;
  let bestN = 0;
  for (const [k, n] of count)
    if (n > bestN) {
      best = k;
      bestN = n;
    }
  return best < 0 ? null : hex([(best >> 16) & 255, (best >> 8) & 255, best & 255]);
}

function rows(data: ImageData): [number, number] {
  let top = 32;
  let bottom = -1;
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 16; x++)
      if (data.data[(y * 16 + x) * 4 + 3]! > 0) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  return [top, bottom];
}

const layerOf = (layer: 'body' | 'hair' | 'outfit', lz: LayeredLook) => lz[layer];
const urlOf = (layer: CharLayer, i: number) => `${CHARS.dir}/${layer}/${CHARS[layer][i]?.id}.png`;

/** The traits now: measured colours where the pictures have been read, the catalog's averages before. */
export function lzTraits(lz: LayeredLook): LzTraits {
  const pick = (layer: 'body' | 'hair' | 'outfit') => {
    const i = layerOf(layer, lz);
    return colors.get(key(layer, i)) ?? hex(CHARS[layer][i]?.rgb ?? [128, 128, 128]);
  };
  const group = CHARS.hair[lz.hair]?.g ?? 0;
  return { skin: pick('body'), hair: pick('hair'), shirt: pick('outfit'), style: shapes.get(`g${group}`) ?? 'short' };
}

/** Read the part pictures of a look once (a few small files, cached by part), then give its traits. */
export async function warmLzTraits(lz: LayeredLook): Promise<LzTraits> {
  const jobs: Promise<void>[] = [];
  let fresh = false;
  for (const layer of ['body', 'hair', 'outfit'] as const) {
    const i = layerOf(layer, lz);
    const k = key(layer, i);
    if (!CHARS[layer][i]) continue;
    let job = asked.get(k);
    if (!job) {
      fresh = true;
      job = frame(urlOf(layer, i)).then((data) => {
        const c = data && dominant(data);
        if (c) colors.set(k, c);
        if (layer === 'hair' && data) shapes.set(`g${CHARS.hair[i]?.g ?? 0}`, hairStyleOf(...rows(data)));
      });
      asked.set(k, job);
    }
    jobs.push(job);
  }
  await Promise.all(jobs);
  if (fresh) measured++;
  return lzTraits(lz);
}

/** The classic fields nearest to a layered look, for clients that still draw the old figure. */
export async function classicOf(lz: LayeredLook): Promise<Pick<Look, 'skin' | 'hair' | 'style' | 'shirt' | 'pattern'>> {
  const t = await warmLzTraits(lz);
  return {
    skin: nearest(t.skin, SKINS),
    hair: nearest(t.hair, HAIRS),
    style: t.style,
    shirt: nearest(t.shirt, SHIRTS),
    pattern: 'none',
  };
}
