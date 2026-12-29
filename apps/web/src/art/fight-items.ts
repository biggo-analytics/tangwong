// Pixel pictures of the fight items, drawn in code (10 x 10): the slots and the shop use them as icons (A.svgRows) and the
// map draws the same rows in the hand of whoever holds one. See packages/protocol/src/fight-items.ts for the rules.
import type { FightItemId } from '@tangwong/protocol';

const X = '#3A3A50';
export interface ItemPic {
  rows: string[];
  pal: Record<string, string>;
}

export const ITEM_PICS: Record<FightItemId, ItemPic> = {
  hand: {
    rows: [
      '...XXXX...',
      '..XhhhhX..',
      '.XhXhXhXX.',
      '.XhhhhhhX.',
      '.XhhhhhhX.',
      '.XhhhhhhX.',
      '..XhhhhX..',
      '..XssssX..',
      '...XXXX...',
      '..........',
    ],
    pal: { X, h: '#F2C09A', s: '#D99B73' },
  },
  pillow: {
    rows: [
      '..........',
      '.XXXXXXXX.',
      'XwwwbwwwwX',
      'XwwwbwwwwX',
      'XwwwbwwwwX',
      'XwwwbwwwwX',
      'XwwwbwwwwX',
      '.XXXXXXXX.',
      '..........',
      '..........',
    ],
    pal: { X, w: '#FFF8EA', b: '#8FB0E8' },
  },
  mallet: {
    rows: [
      '.XXXXXXXX.',
      'XhhrrrrrrX',
      'XhrrrrrrrX',
      'XrrrrrrrdX',
      '.XXXXXXXX.',
      '...XwwX...',
      '...XwwX...',
      '...XwwX...',
      '...XwwX...',
      '....XX....',
    ],
    pal: { X, r: '#E5484D', h: '#F7A39C', d: '#B3303A', w: '#C98A55' },
  },
  bat: {
    rows: [
      '......XX..',
      '.....XhhX.',
      '....XhhhX.',
      '...XhhhX..',
      '..XhhhX...',
      '.XhhhX....',
      '.XhhX.....',
      'XhXXX.....',
      'XXX.......',
      '..........',
    ],
    pal: { X, h: '#C98F52' },
  },
  knife: {
    rows: [
      '.......XX.',
      '......XbbX',
      '.....XbbX.',
      '....XbbX..',
      '...XbbX...',
      '..XhXX....',
      '.XhhX.....',
      'XhhX......',
      '.XX.......',
      '..........',
    ],
    pal: { X, b: '#D6DEE6', h: '#7A4B2A' },
  },
  pan: {
    rows: [
      '..XXXX....',
      '.XggggX...',
      'XgggggggX.',
      'XggggggXhX',
      'XggggggXhX',
      'XgggggggX.',
      '.XggggX.XX',
      '..XXXX....',
      '..........',
      '..........',
    ],
    pal: { X, g: '#5E6672', h: '#7A4B2A' },
  },
  fish: {
    rows: [
      '..........',
      '...XXXX.XX',
      '.XXbbbbXbX',
      'XbwbbbbbbX',
      'XbbbbbbbbX',
      '.XXbbbbXbX',
      '...XXXX.XX',
      '..........',
      '..........',
      '..........',
    ],
    pal: { X, b: '#5BA3D9', w: '#FFFFFF' },
  },
  popper: {
    rows: [
      '.....c.r..',
      '..XXXXXXX.',
      '.XbbbbbbbX',
      'XbbbbbbbX.',
      '.XbbbXXX..',
      '..XhhX....',
      '..XhhX....',
      '...XX.....',
      '..........',
      '..........',
    ],
    pal: { X, b: '#E8873A', h: '#7A4B2A', c: '#5BC0EB', r: '#E5484D' },
  },
  balloon: {
    rows: [
      '...XXXX...',
      '..XbbbbX..',
      '.XbwbbbbX.',
      '.XbwbbbbX.',
      '.XbbbbbbX.',
      '..XbbbbX..',
      '...XbbX...',
      '....XX....',
      '..........',
      '..........',
    ],
    pal: { X, b: '#4FC3F7', w: '#E1F5FE' },
  },
  flour: {
    rows: [
      '....XX....',
      '...XwwX...',
      '..XwwwwX..',
      '.XwwwwwwX.',
      '.XwwwwwwX.',
      '.XwwwwwwX.',
      '..XwwwwX..',
      '...XXXX...',
      '..........',
      '..........',
    ],
    pal: { X, w: '#F5F0E6' },
  },
  wgun: {
    rows: [
      '..........',
      '.XXXXXXX..',
      'XbbbbbbbX.',
      'XbbbbbbbXX',
      '.XXXXbbXcX',
      '....XhX.X.',
      '....XhX...',
      '....XXX...',
      '..........',
      '..........',
    ],
    pal: { X, b: '#4FC3F7', h: '#1E88E5', c: '#B3E5FC' },
  },
  gun: {
    rows: [
      '..........',
      '.XXXXXXXXX',
      'XggggggggX',
      'XgggggggX.',
      '.XXXgXXXX.',
      '...XgX....',
      '...XgX....',
      '...XXX....',
      '..........',
      '..........',
    ],
    pal: { X, g: '#4A5160' },
  },
  helmet: {
    rows: [
      '...XXXX...',
      '..XyyyyX..',
      '.XyyyyyyX.',
      '.XyywyyyX.',
      'XXyyyyyyXX',
      'XyyyyyyyyX',
      'XXXXXXXXXX',
      '..........',
      '..........',
      '..........',
    ],
    pal: { X, y: '#F2C94C', w: '#FFF3B0' },
  },
  shield: {
    rows: [
      'XXXXXXXXXX',
      'XbbbXXbbbX',
      'XbbbXXbbbX',
      'XXXXXXXXXX',
      'XbbbXXbbbX',
      '.XbbXXbbX.',
      '..XbXXbX..',
      '...XXXX...',
      '..........',
      '..........',
    ],
    pal: { X, b: '#5B7FCB' },
  },
  speed: {
    rows: [
      '..........',
      '.XXXX.....',
      '.XggX.....',
      '.XggX.....',
      '.XggXX....',
      '.XgggggX..',
      'yXgggggggX',
      'yXwwwwwwwX',
      '.XXXXXXXXX',
      '..........',
    ],
    pal: { X, g: '#3F9D74', w: '#FFFFFF', y: '#F2B92E' },
  },
  potion: {
    rows: [
      '...XXXX...',
      '....XX....',
      '...XggX...',
      '..XgrrgX..',
      '.XgrrrrgX.',
      '.XgrrrrgX.',
      '.XgrrrrgX.',
      '..XgggGX..',
      '...XXXX...',
      '..........',
    ],
    pal: { X, g: '#D8EDF0', r: '#E5484D', G: '#A9C5CB' },
  },
};

/**
 * The items that have a picture from the pack (tangwong-art, public/fight/items/<id>.png); the rest are drawn in code above.
 * A picture that has not loaded (yet, or under placeholders) falls back to the code drawing.
 */
export const PACK_ITEMS: ReadonlySet<FightItemId> = new Set<FightItemId>([
  'pillow',
  'bat',
  'knife',
  'pan',
  'fish',
  'popper',
  'balloon',
  'wgun',
  'potion',
  'helmet',
]);
export const packUrl = (id: FightItemId) => `/fight/items/${id}.png`;
const packImages = new Map<FightItemId, HTMLImageElement>();
/** The pack picture of an item once it is loaded (null before). */
const fxImages = new Map<string, HTMLImageElement>();
/** A picture of an effect from the packs: the sparkle sheet (8 frames of 16 px) or the confetti. */
export function fxImage(name: 'glitter' | 'confetti'): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let im = fxImages.get(name);
  if (!im) {
    im = new Image();
    im.src = `/fight/fx/${name}.png`;
    fxImages.set(name, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

export const itemImage = (id: FightItemId): HTMLImageElement | null => packImage(id);
function packImage(id: FightItemId): HTMLImageElement | null {
  if (!PACK_ITEMS.has(id) || typeof Image === 'undefined') return null;
  let im = packImages.get(id);
  if (!im) {
    im = new Image();
    im.src = packUrl(id);
    packImages.set(id, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

/** Items that are held by the handle at the bottom and tilt outwards; the others are held by the middle. */
const UPRIGHT: ReadonlySet<FightItemId> = new Set<FightItemId>(['bat', 'mallet', 'balloon']);
export const isUpright = (id: FightItemId): boolean => UPRIGHT.has(id);

/**
 * Draws an item 1:1 with its pixels, with the point it is held by at the origin of g (the middle of the picture, or the
 * middle of its bottom edge for the upright ones); a picture may be mirrored (held on the left).
 */
export function drawItem(g: CanvasRenderingContext2D, id: FightItemId, flip = false) {
  const im = packImage(id);
  const w = im ? im.naturalWidth : 10;
  const h = im ? im.naturalHeight : 10;
  g.save();
  if (flip) g.scale(-1, 1);
  const ox = Math.round(-w / 2);
  const oy = Math.round(UPRIGHT.has(id) ? -h : -h / 2);
  if (im) g.drawImage(im, ox, oy);
  else {
    const pic = ITEM_PICS[id];
    pic.rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = row[i];
        const col = c && c !== '.' ? pic.pal[c] : undefined;
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(ox + i, oy + j, 1, 1);
      }
    });
  }
  g.restore();
}

/**
 * Where a held thing is gripped (px from the top-left of its picture) and which way its business end points from there
 * (degrees on the screen, 0 = right, -90 = up), so that one turn puts it along the arm of the swing.
 */
export const GRIP: Partial<Record<FightItemId, { gx: number; gy: number; base: number }>> = {
  bat: { gx: 5.5, gy: 22, base: -90 },
  mallet: { gx: 5, gy: 9, base: -90 },
  pan: { gx: 17, gy: 4.5, base: 180 },
  fish: { gx: 11, gy: 11, base: -135 },
  knife: { gx: 9, gy: 7.5, base: -135 },
  pillow: { gx: 3, gy: 6.5, base: 0 },
};

/** Draws a gripped thing with the grip at the origin and the business end pointing along +x (turn g first). */
export function drawGripped(g: CanvasRenderingContext2D, id: FightItemId): boolean {
  const gr = GRIP[id];
  if (!gr) return false;
  g.save();
  g.rotate((-gr.base * Math.PI) / 180);
  const im = packImage(id);
  if (im) g.drawImage(im, Math.round(-gr.gx), Math.round(-gr.gy));
  else {
    const pic = ITEM_PICS[id];
    pic.rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = row[i];
        const col = c && c !== '.' ? pic.pal[c] : undefined;
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(Math.round(-gr.gx) + i, Math.round(-gr.gy) + j, 1, 1);
      }
    });
  }
  g.restore();
  return true;
}

let stallPic: HTMLImageElement | null = null;
/**
 * The shop table's top: a counter with a till, one shelf behind it, a striped awning above and the goods on sale (all
 * pictures from the packs, one baked picture), drawn over the table's own picture. (x, y) = the middle of its bottom
 * edge. It only draws; the footprint of the table is unchanged.
 */
export const STALL_W = 48;
export const STALL_H = 60;
export function drawStallTop(g: CanvasRenderingContext2D, x: number, y: number) {
  if (typeof Image === 'undefined') return;
  if (!stallPic) {
    stallPic = new Image();
    stallPic.src = '/fight/stall/stall.png';
  }
  if (stallPic.complete && stallPic.naturalWidth)
    g.drawImage(stallPic, Math.round(x - STALL_W / 2), Math.round(y - STALL_H));
}

/** The fist: small, with a purple-grey outline and the lines of the knuckles. */
export function drawFist(g: CanvasRenderingContext2D, x: number, y: number) {
  const rows = ['.XXXXX.', 'XsSsSsX', 'XsssssX', 'XsssssX', '.XXXXX.'];
  const col: Record<string, string> = { X, s: '#F6CFA8', S: '#D99B73' };
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = col[row[i]!];
      if (!c) continue;
      g.fillStyle = c;
      g.fillRect(Math.round(x) - 3 + i, Math.round(y) - 2 + j, 1, 1);
    }
  });
}
