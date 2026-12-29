// The farming poses (watering, digging, chopping, harvesting, fishing) are drawn in the LimeZu Farmer pieces, which have
// frames for these actions that the Interiors generator does not. While the pose lasts, a person's own pieces are
// matched to the nearest farm ones (skin, eyes, outfit and hair by colour; the hairstyle by the style group) and the
// tool is drawn over them. Everything here is pure except the image loading at the bottom.

import type { CharLayer } from './chars';
import { CHARS } from './chars';
import farm from './farm.json';

type Rgb = [number, number, number];
interface FarmPart {
  id: string;
  rgb: Rgb | null;
  style?: string;
}
const FARM = farm as unknown as {
  dir: string;
  body: FarmPart[];
  eyes: FarmPart[];
  outfit: FarmPart[];
  hair: FarmPart[];
};

export interface FarmLook {
  body: string;
  eyes: string;
  outfit: string;
  hair: string;
}

const dist = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** The farm piece whose colour is nearest to `rgb` (the first one when there is no colour to go by). */
export function nearest(rgb: Rgb | undefined, list: FarmPart[]): FarmPart {
  let best = list[0]!;
  if (!rgb) return best;
  let bd = Number.POSITIVE_INFINITY;
  for (const p of list) {
    if (!p.rgb) continue;
    const d = dist(rgb, p.rgb);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

const STYLES = [...new Set(FARM.hair.map((h) => h.style!))].sort();

/** The farm pieces for a look given as the ids of its Interiors pieces (body, eyes, outfit, hair). */
export function farmLook(ids: { body?: string; eyes?: string; outfit?: string; hair?: string }): FarmLook {
  const of = (layer: CharLayer, id?: string) => CHARS[layer].find((p) => p.id === id);
  const hair = of('hair', ids.hair);
  // the style group picks the farm hairstyle, the colour picks the farm colour inside it
  const style = STYLES[((hair?.g ?? 0) + STYLES.length) % STYLES.length];
  const styled = FARM.hair.filter((h) => h.style === style);
  return {
    body: nearest(of('body', ids.body)?.rgb, FARM.body).id,
    eyes: nearest(of('eyes', ids.eyes)?.rgb, FARM.eyes).id,
    outfit: nearest(of('outfit', ids.outfit)?.rgb, FARM.outfit).id,
    hair: nearest(hair?.rgb, styled.length ? styled : FARM.hair).id,
  };
}

/** The piece ids out of a look's image urls (`/chars/<layer>/<id>.png`, in draw order). */
export function idsFromKey(key: string): { body?: string; eyes?: string; outfit?: string; hair?: string } {
  const out: Record<string, string> = {};
  for (const u of key.split('|')) {
    const m = /\/chars\/(body|eyes|outfit|hair)\/([^/]+)\.png$/.exec(u);
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

// ---------- images ----------
const imgs = new Map<string, HTMLImageElement>();
function img(url: string): HTMLImageElement | null {
  let im = imgs.get(url);
  if (!im) {
    im = new Image();
    im.src = url;
    imgs.set(url, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

/** The farm sheets of a look and the tool: null while any of them is still loading. */
export function farmSheets(look: FarmLook, tool?: string): HTMLImageElement[] | null {
  const urls = [
    `${FARM.dir}/body/${look.body}.png`,
    `${FARM.dir}/eyes/${look.eyes}.png`,
    `${FARM.dir}/outfit/${look.outfit}.png`,
    `${FARM.dir}/hair/${look.hair}.png`,
    ...(tool ? [`${FARM.dir}/tool/${tool}.png`] : []),
  ];
  const ims = urls.map(img);
  return ims.every(Boolean) ? (ims as HTMLImageElement[]) : null;
}
