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
  boom: {
    rows: [
      '..........',
      '.XX.......',
      'XyyX......',
      'XyyyX.....',
      '.XyyyX....',
      '..XyyyXXX.',
      '...XyyyyyX',
      '....XXXXXX',
      '..........',
      '..........',
    ],
    pal: { X, y: '#E0A030' },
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
