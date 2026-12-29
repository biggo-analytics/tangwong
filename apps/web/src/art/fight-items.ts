// Pixel pictures of the fight items, drawn in code (10 x 10): the slots and the shop use them as icons (A.svgRows) and the
// map draws the same rows in the hand of whoever holds one. See packages/protocol/src/fight-items.ts for the rules.
import type { FightItemId } from '@tangwong/protocol';

const X = '#3A2E22';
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
      '.XXXXXX...',
      'XyyyyyyX..',
      'XyrrrryX..',
      'XyyyyyyX..',
      '.XXXhXX...',
      '...XhX....',
      '...XhX....',
      '...XhX....',
      '...XXX....',
      '..........',
    ],
    pal: { X, y: '#F2C94C', r: '#E5484D', h: '#B0793E' },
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
  'mallet',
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

/** Draws an item's picture at (x, y) of g, `s` times its size; a picture may be mirrored (the hand on the left). */
export function drawItem(g: CanvasRenderingContext2D, id: FightItemId, x: number, y: number, s: number, flip = false) {
  const im = packImage(id);
  if (im) {
    // centred in the 10 x 10 box the code pictures fill
    const px = Math.round(x + (5 * s - (im.naturalWidth * s) / 2));
    const py = Math.round(y + (5 * s - (im.naturalHeight * s) / 2));
    if (flip) {
      g.save();
      g.translate(px + im.naturalWidth * s, py);
      g.scale(-1, 1);
      g.drawImage(im, 0, 0, im.naturalWidth * s, im.naturalHeight * s);
      g.restore();
    } else g.drawImage(im, px, py, im.naturalWidth * s, im.naturalHeight * s);
    return;
  }
  const pic = ITEM_PICS[id];
  pic.rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = row[i];
      const col = c && c !== '.' ? pic.pal[c] : undefined;
      if (!col) continue;
      g.fillStyle = col;
      const cx = flip ? row.length - 1 - i : i;
      g.fillRect(x + cx * s, y + j * s, s, s);
    }
  });
}
