// หาสายลับ card art: the 40 scenes a round's secret place can be, composed on a 112x80 px canvas from real LimeZu pieces
// (the game's decor atlas, Room Builder floor and wall tiles, the layered character parts) plus the hand-drawn signature
// pieces of src/art/spy-drawn.ts. The figure in a scene is the player's own avatar, dressed in the role's outfit or hat when
// the pack has a match (src/art/spy-looks.ts). Used by the game screen (games/spy) and, as a mock-up, by spy-pilot.html.
import { pieces, url as piecesUrl } from 'virtual:spy-pieces';
import { CHARS } from './chars';
import { DECOR_BY_ID, drawDecor, loadDecor } from './decor';
import roomsCatalog from './rooms.json';
import { weddingLayer } from './spy-drawn';

export const TILE = 16;
export const W = 112; // scene size in px: 7 tiles wide
export const H = 80;
const WALL_H = 32; // cap row + face row
const END_X = { L: 0, M: 16, R: 32 } as const;

export interface Piece {
  id: string;
  x: number;
  base: number; // bottom edge y
  flip?: boolean;
}
export interface Figure {
  x: number;
  base: number;
  outfit: number;
  hair: number;
  acc?: number;
  body?: number;
  eyes?: number;
  flip?: boolean;
  /** Column of the standing row: 0 right, 1 away from the camera, 2 left, 3 toward the camera (default). */
  col?: number;
  /** Drawn before the 'mid' drawn pieces (a sitter behind a seat back). */
  early?: boolean;
  /** Hand-drawn wedding clothes over this body (instead of an outfit). */
  dress?: 'bride' | 'groom';
}
export interface SceneSpec {
  wall: number; // index into rooms.json walls
  floor: number; // index into rooms.json floors
  back: Piece[]; // drawn first (wall-hung pieces, furniture against the wall)
  figures?: Figure[];
  front?: Piece[]; // drawn after the figures
  dim?: boolean; // the spy room: dark overlay with a warm glow
  glow?: [number, number]; // glow centre
}

const P = (id: string, x: number, base: number, flip = false): Piece => ({ id, x, base, flip });

/** Hair, outfit and accessory picks are indexes into chars.json (outfit = the pack's 132 clothes). */
export const SCENES: Record<string, SceneSpec> = {
  hospital: {
    wall: 1,
    floor: 3,
    back: [
      P('window-white-hosp', 8, 27),
      P('wall-clock-2', 50, 24),
      P('window-white-hosp', 76, 27),
      P('cabinet-hosp-grey', 82, 48),
      P('bed-hosp-side-white', 6, 62),
      P('monitor-station', 40, 52),
    ],
    figures: [{ x: 58, base: 76, outfit: 130, hair: 14 }],
    front: [P('stool-hosp-blue', 34, 76)],
  },
  restaurant: {
    wall: 3,
    floor: 0,
    back: [
      P('window-wood', 8, 27),
      P('range-hood', 76, 19),
      P('fridge-double-steel', 40, 44),
      P('stove-pan', 76, 44),
      P('prep-table', 4, 56),
      P('dish-curry', 14, 42),
    ],
    figures: [{ x: 58, base: 66, outfit: 34, hair: 28 }],
    front: [P('wood-table', 76, 78), P('stool-round-tan', 62, 78), P('stool-round-tan', 98, 78)],
  },
  office: {
    wall: 4,
    floor: 2,
    back: [
      P('whiteboard-notes', 8, 27),
      P('wall-clock-1', 50, 24),
      P('printer-desk-1', 84, 50),
      P('pc-setup-1', 6, 58),
      P('pc-setup-1', 46, 58),
    ],
    figures: [{ x: 90, base: 78, outfit: 20, hair: 7, acc: 7 }],
    front: [
      P('office-chair', 20, 72),
      P('office-chair', 60, 72),
      P('plant-big', 4, 78),
      P('water-bottle-cooler', 70, 40),
    ],
  },
  cafe: {
    wall: 0,
    floor: 4,
    back: [P('window-wood', 8, 27), P('poster-coffee', 46, 24), P('bookshelf-oak', 76, 40)],
    figures: [{ x: 52, base: 44, outfit: 131, hair: 21 }],
    front: [
      P('counter-oak', 32, 46),
      P('counter-oak', 48, 46),
      P('counter-oak', 64, 46),
      P('coffee-machine', 36, 38),
      P('tray-croissant', 66, 38),
      P('wood-table', 10, 76),
      P('donut-plate', 15, 62),
      P('stool-round-brown', 36, 78),
      P('stool-round-brown', 2, 78),
    ],
  },
  library: {
    wall: 5,
    floor: 0,
    back: [
      P('bookshelf-oak', 2, 36),
      P('bookshelf-red-top', 36, 36),
      P('bookshelf-white', 70, 36),
      P('ladder-wood', 100, 46),
      P('desk-open-book', 6, 70),
    ],
    figures: [{ x: 66, base: 72, outfit: 63, hair: 49 }],
    front: [P('globe-grey', 96, 74), P('register-desk', 38, 76), P('desk-lamp', 90, 56)],
  },
  school: {
    wall: 4,
    floor: 0,
    back: [P('blackboard', 14, 28), P('wall-clock-2', 62, 24), P('chalk-sign-1', 88, 34)],
    figures: [{ x: 40, base: 52, outfit: 25, hair: 35 }],
    front: [
      P('school-desk-chair', 8, 70),
      P('school-desk-chair', 48, 70),
      P('school-desk-chair', 84, 70),
      P('globe-grey', 92, 54),
    ],
  },
  spy: {
    wall: 2,
    floor: 5,
    dim: true,
    glow: [84, 40],
    back: [
      P('window-white-hosp', 12, 27),
      P('curtain-red', 8, 27),
      P('wardrobe', 40, 48),
      P('floor-lamp-red', 88, 50),
      P('circle-candles', 6, 66),
    ],
    figures: [{ x: 58, base: 76, outfit: 116, hair: 70, acc: 35, eyes: 3 }],
    front: [P('table-papers', 78, 76), P('safe-small', 22, 52)],
  },
};

/** The player's avatar as the pilot drew it (also the fallback of a player without a layered look). */
export const OWN: Partial<Figure> = { body: 2, eyes: 2, outfit: 74, hair: 56 };

/** The other 24 locations. The figure is the player's own avatar (option ค); its accessory comes from ROLE_ACC. */
const F = (x: number, base: number): Figure[] => [{ x, base, outfit: 74, hair: 56, body: 2, eyes: 2 }];
const MORE: Record<string, SceneSpec> = {
  airport: {
    wall: 1,
    floor: 5,
    back: [
      P('wall-tv-big', 8, 26),
      P('schedule-board-2', 44, 26),
      P('wall-clock-2', 78, 24),
      P('security-gate', 92, 54),
      P('waiting-bench-grey', 30, 54),
    ],
    figures: F(52, 76),
    front: [P('trolley-green', 4, 78), P('parcels-stack', 74, 78), P('backpack-hike-green', 84, 76)],
  },
  supermarket: {
    wall: 0,
    floor: 9,
    back: [
      P('sale-hang-20', 52, 22),
      P('chiller-drinks', 4, 46),
      P('chiller-veg', 30, 46),
      P('chiller-glass', 56, 46),
      P('deli-case-1', 82, 54),
    ],
    figures: F(44, 76),
    front: [P('cart-side-veg', 4, 78), P('crate-peppers', 82, 78), P('basket-veg', 70, 78)],
  },
  beach: {
    wall: 4,
    floor: 6,
    back: [
      P('sea-picture', 0, 30),
      P('sea-picture', 30, 30),
      P('sea-picture', 60, 30),
      P('sea-picture', 82, 30),
      P('parasol-blue', 72, 58),
      P('palm', 2, 54),
    ],
    figures: F(44, 74),
    front: [P('fishing-chair-tall-yellow', 18, 76), P('cooler-red', 84, 78), P('picnic-basket-1', 64, 78)],
  },
  cinema: {
    wall: 5,
    floor: 7,
    back: [
      P('poster-space', 4, 26),
      P('whiteboard-blank', 52, 28),
      P('poster-moon', 92, 26),
      P('candy-cabinet-1', 84, 52),
    ],
    figures: F(46, 74),
    front: [P('armchair-round-red', 6, 76), P('armchair-round-red', 26, 76), P('armchair-round-red', 66, 78)],
  },
  hotel: {
    wall: 0,
    floor: 4,
    back: [
      P('window-wood', 8, 27),
      P('bed-double-gold', 4, 66),
      P('nightstand-wood-plain', 38, 56),
      P('bedside-lamp-beige', 40, 38),
      P('wardrobe-tall-orange-2', 74, 50),
    ],
    figures: F(60, 78),
    front: [P('trolley-green', 90, 78), P('doormat-beige', 30, 80)],
  },
  zoo: {
    wall: 4,
    floor: 6,
    back: [P('palm', 4, 54), P('plant-museum-palm', 26, 52), P('dino-small', 40, 58), P('cactus-group', 88, 58)],
    figures: F(70, 74),
    front: [P('plush-elephant', 20, 70), P('rope-blue', 0, 80), P('rope-blue', 43, 80), P('rope-blue', 69, 80)],
  },
  fitness: {
    wall: 4,
    floor: 11,
    back: [
      P('gym-mirror-blue', 4, 28),
      P('gym-mirror-blue', 54, 28),
      P('treadmill-front', 6, 58),
      P('exercise-bike', 30, 60),
      P('dumbbell-rack', 66, 52),
    ],
    figures: F(84, 76),
    front: [P('yoga-mat-green', 40, 78), P('fit-ball-red', 70, 78)],
  },
  bank: {
    wall: 8,
    floor: 2,
    back: [
      P('wall-clock-2', 50, 24),
      P('safe-small', 62, 46),
      P('shop-table-gold', 8, 58),
      P('cash-register', 14, 42),
      P('plant-office', 94, 58),
    ],
    figures: F(70, 74),
    front: [P('rope-gold-blue', 36, 80), P('coat-stand', 94, 74)],
  },
  train: {
    wall: 7,
    floor: 5,
    back: [
      P('schedule-board-1', 8, 26),
      P('wall-clock-2', 50, 24),
      P('schedule-board-2', 74, 26),
      P('bench-wood-long', 4, 58),
      P('bench-wood-long', 70, 58),
    ],
    figures: F(50, 76),
    front: [P('trolley-green', 90, 78), P('toy-train-blue', 20, 80)],
  },
  wedding: {
    wall: 0,
    floor: 2,
    back: [
      P('garland-white', 6, 24),
      P('garland-white', 40, 24),
      P('bunting-3', 66, 14),
      P('balloon-red', 4, 56),
      P('shop-table-white', 40, 56),
      P('cake-birthday', 46, 38),
      P('balloon-blue', 94, 56),
    ],
    figures: F(70, 74),
    front: [P('bouquet-white', 18, 70), P('rug-pink-long', 20, 80), P('chair-gold-carved', 6, 78)],
  },
  amusement: {
    wall: 4,
    floor: 8,
    back: [
      P('bunting-3', 4, 14),
      P('bunting-3', 52, 14),
      P('toy-shop-red', 4, 54),
      P('icecream-cart-1', 76, 56),
      P('arcade-1', 44, 52),
    ],
    figures: F(56, 76),
    front: [P('balloon-red', 24, 72), P('balloon-yellow', 90, 74), P('balloon-blue', 34, 78)],
  },
  barber: {
    wall: 3,
    floor: 9,
    back: [
      P('mirror-wide-silver', 4, 30),
      P('mirror-wide-silver', 40, 30),
      P('towel-shelf', 80, 50),
      P('chair-big-black', 10, 60),
      P('chair-big-black', 46, 60),
    ],
    figures: F(26, 76),
    front: [P('stool-lips-red', 66, 78)],
  },
  gas: {
    wall: 1,
    floor: 5,
    back: [
      P('chiller-drinks', 4, 46),
      P('vending-drinks-2', 34, 46),
      P('coffee-vending-1', 60, 46),
      P('sign-open', 88, 18),
      P('shop-table-light', 80, 62),
      P('cash-register', 86, 48),
    ],
    figures: F(50, 78),
    front: [P('tires-stack', 4, 78), P('tire', 22, 78), P('toy-car-red-2', 94, 78)],
  },
  cruise: {
    wall: 4,
    floor: 0,
    back: [
      P('sea-picture', 0, 30),
      P('sea-picture', 30, 30),
      P('sea-picture', 60, 30),
      P('sea-picture', 82, 30),
      P('parasol-white', 72, 56),
    ],
    figures: F(52, 76),
    front: [
      P('fishing-chair-tall-blue', 8, 70),
      P('cooler-blue', 90, 72),
      P('rope-blue', 0, 80),
      P('rope-blue', 43, 80),
      P('rope-blue', 69, 80),
    ],
  },
  police: {
    wall: 7,
    floor: 5,
    back: [P('cctv-wall-1', 4, 40), P('cell-door-grey', 40, 32), P('desk-id-1', 92, 56), P('security-gate', 20, 70)],
    figures: F(56, 76),
    front: [P('desk-papers', 78, 78), P('desk-lamp', 70, 70)],
  },
  museum: {
    wall: 8,
    floor: 2,
    back: [
      P('painting-landscape', 40, 26),
      P('portrait-1', 66, 26),
      P('portrait-2', 82, 26),
      P('column-white', 4, 58),
      P('dino-small', 22, 62),
      P('statue-stone-1', 90, 62),
    ],
    figures: F(70, 76),
    front: [P('bench-museum', 36, 78), P('rope-post-gold', 62, 74)],
  },
  farm: {
    wall: 2,
    floor: 6,
    back: [
      P('poster-chicken', 20, 24),
      P('crate-peppers', 4, 52),
      P('wood-crate-stack', 36, 52),
      P('firewood-stack', 60, 52),
      P('pumpkin-pile', 82, 56),
    ],
    figures: F(48, 74),
    front: [P('cart-side-veg', 8, 78), P('basket-veg', 84, 78)],
  },
  spa: {
    wall: 0,
    floor: 9,
    back: [
      P('exam-bed-white', 6, 60),
      P('towel-shelf', 46, 54),
      P('bonsai-pot', 82, 54),
      P('bed-screen-beige', 70, 74),
    ],
    figures: F(52, 78),
    front: [P('bathmat-slat', 16, 80), P('plant-ficus', 98, 72)],
  },
  homekitchen: {
    wall: 3,
    floor: 0,
    back: [
      P('hang-pans', 8, 22),
      P('spice-shelf-wood', 36, 22),
      P('range-hood', 72, 19),
      P('fridge-white-tall', 4, 48),
      P('counter-wood-sink', 22, 48),
      P('stove-oven', 70, 48),
      P('rice-cooker', 52, 38),
      P('counter-white', 52, 48),
    ],
    figures: F(40, 72),
    front: [P('kitchen-mat-blue', 4, 80), P('wood-table', 80, 78)],
  },
  bookstore: {
    wall: 2,
    floor: 0,
    back: [
      P('bookshelf-short-1', 4, 48),
      P('bookshelf-short-2', 32, 48),
      P('bookshelf-tall-1', 60, 48),
      P('poster-stand-1', 90, 52),
    ],
    figures: F(50, 74),
    front: [P('table-cream-books', 8, 78), P('register-desk', 84, 78)],
  },
  concert: {
    wall: 6,
    floor: 7,
    back: [
      P('speaker-tall', 6, 52),
      P('studio-light-1', 24, 44),
      P('drumkit-red', 40, 54),
      P('amp', 86, 46),
      P('speaker-tall', 96, 52),
    ],
    figures: F(60, 76),
    front: [P('guitar-electric-red', 20, 72), P('mic-stand', 74, 74), P('synth-stand-red', 4, 78)],
  },
  park: {
    wall: 4,
    floor: 6,
    back: [
      P('palm', 4, 54),
      P('bush-tall', 30, 48),
      P('plant-shrub', 46, 52),
      P('bench-wood-long', 70, 58),
      P('flower-stand-pink', 4, 58),
    ],
    figures: F(52, 76),
    front: [P('picnic-basket-1', 14, 78), P('ball-orange', 88, 78), P('bush-pots-three', 76, 78)],
  },
  arcade: {
    wall: 6,
    floor: 11,
    back: [
      P('arcade-1', 4, 54),
      P('arcade-1', 22, 54),
      P('arcade-1', 40, 54),
      P('arcade-1', 58, 54),
      P('vending-snack', 90, 52),
    ],
    figures: F(74, 76),
    front: [P('beanbag-sport-blue', 6, 78), P('toy-shop-yellow', 80, 78)],
  },
  meeting: {
    wall: 1,
    floor: 2,
    back: [P('whiteboard-notes', 8, 28), P('wall-tv-big', 60, 26), P('water-cooler', 4, 62), P('coat-rack-1', 98, 56)],
    figures: F(48, 56),
    front: [P('chair-black', 20, 70), P('meeting-table', 30, 72), P('chair-black', 78, 70)],
  },
};
Object.assign(SCENES, MORE);
const MORE2: Record<string, SceneSpec> = {
  military: {
    wall: 7,
    floor: 5,
    back: [
      P('world-map', 50, 26),
      P('cot-white', 4, 56),
      P('cot-orange', 22, 56),
      P('crate-wood', 78, 56),
      P('desk-id-2', 92, 56),
    ],
    figures: F(50, 76),
    front: [P('backpack-hike-green', 88, 78), P('extinguisher', 70, 60)],
  },
  space: {
    wall: 7,
    floor: 11,
    back: [
      P('wall-tv-big', 6, 26),
      P('schedule-board-3', 40, 26),
      P('window-single-hosp', 90, 26),
      P('tesla-machine', 2, 62),
      P('server-rack', 56, 52),
      P('monitor-station', 80, 54),
    ],
    figures: F(52, 76),
    front: [P('nurse-robot', 76, 78)],
  },
  lab: {
    wall: 1,
    floor: 3,
    back: [
      P('window-white-hosp', 8, 27),
      P('wall-clock-2', 50, 24),
      P('glass-cabinet-white', 72, 46),
      P('lab-bench', 4, 58),
      P('lab-station-1', 40, 56),
    ],
    figures: F(64, 76),
    front: [P('clipboard', 30, 76), P('skeleton-white', 96, 74)],
  },
  clothing: {
    wall: 0,
    floor: 10,
    back: [
      P('hanger-rail-pink', 6, 22),
      P('hanger-rail-blue', 40, 22),
      P('mannequins-three', 4, 56),
      P('rack-blue', 42, 54),
      P('rack-pink', 66, 54),
      P('mirror-fit-silver', 96, 52),
    ],
    figures: F(30, 78),
    front: [P('hats-table', 74, 80)],
  },
  toyshop: {
    wall: 3,
    floor: 9,
    back: [
      P('toy-shop-red', 4, 54),
      P('kids-shelf-1', 40, 50),
      P('doll-fairy-blonde', 74, 52),
      P('plush-pink', 90, 56),
    ],
    figures: F(54, 76),
    front: [P('play-mat', 6, 80), P('teddy-sand', 40, 78), P('toy-train-red', 70, 80)],
  },
  laundry: {
    wall: 4,
    floor: 11,
    back: [
      P('washing-machine', 4, 44),
      P('washing-machine', 26, 44),
      P('washing-machine', 48, 44),
      P('washer-basket', 72, 50),
      P('window-white-hosp', 86, 27),
    ],
    figures: F(58, 76),
    front: [P('laundry-basket-2', 6, 78), P('laundry-tub-blue', 90, 78), P('bench-white', 30, 78)],
  },
  worship: {
    wall: 0,
    floor: 5,
    back: [
      P('column-white', 6, 62),
      P('statue-stone-1', 44, 56),
      P('column-white', 90, 62),
      P('window-white-hosp', 70, 27),
    ],
    figures: F(74, 78),
    front: [P('circle-candles', 32, 80), P('rug-carved-long', 4, 80), P('lectern-book', 94, 78)],
  },
  stadium: {
    wall: 4,
    floor: 0,
    back: [
      P('bunting-3', 36, 14),
      P('hoop', 8, 28),
      P('hoop', 90, 28),
      P('bench-white', 36, 50),
      P('net-blue', 66, 50),
    ],
    figures: F(52, 76),
    front: [P('podium-pair', 70, 80), P('ball-basket', 24, 80), P('ball-orange', 8, 78), P('trophy-gold', 100, 70)],
  },
  florist: {
    wall: 0,
    floor: 4,
    back: [P('flower-rack-1', 4, 50), P('flower-rack-2', 36, 50), P('bouquets-jars', 70, 52), P('plant-big', 98, 54)],
    figures: F(52, 76),
    front: [P('shop-table-light', 70, 78), P('bouquet-red', 6, 78), P('flower-stand-pink', 22, 80)],
  },
  vet: {
    wall: 1,
    floor: 3,
    back: [
      P('window-white-hosp', 8, 27),
      P('wall-clock-2', 50, 24),
      P('glass-cabinet-white', 76, 46),
      P('exam-bed-white', 6, 62),
      P('fish-tank', 40, 50),
    ],
    figures: F(58, 76),
    front: [P('plush-brown', 18, 50), P('bin-hosp-green', 96, 78), P('plush-grey', 30, 78)],
  },
};
Object.assign(SCENES, MORE2);
// the wedding card in its second outfit (a suit); not a 41st pool card
SCENES['wedding-m'] = SCENES.wedding!;

/** Hand-drawn signature pieces per location. `drop` = "decor-id@x" of LimeZu pieces taken out of the scene.
 *  layer: under = behind the LimeZu back pieces, back = with them, front = after the figure, floor = over the floor tiles. */
export interface DrawnPlace {
  /** A drawn piece id, or (lz) a LimeZu decor id. */
  id: string;
  x: number;
  base: number;
  layer: 'floor' | 'under' | 'back' | 'mid' | 'front';
  flip?: boolean;
  lz?: boolean;
}
export interface SceneEdit {
  /** "decor-id@x" of LimeZu pieces taken out of the scene. */
  drop?: string[];
  /** Take out every LimeZu piece except the ones in `keep`. */
  dropAll?: boolean;
  keep?: string[];
  wall?: number;
  floor?: number;
  /** Overrides for the player's figure (position, outfit, direction, accessory). */
  fig?: Partial<Figure>;
  /** Other people in the scene. */
  extraFigs?: Figure[];
  add: DrawnPlace[];
}
const D = (id: string, x: number, base: number, layer: DrawnPlace['layer'] = 'back', flip = false): DrawnPlace => ({
  id,
  x,
  base,
  layer,
  flip,
});
/** A LimeZu piece added to a scene by an edit. */
const L = (id: string, x: number, base: number, layer: DrawnPlace['layer'] = 'back', flip = false): DrawnPlace => ({
  id,
  x,
  base,
  layer,
  flip,
  lz: true,
});
const SEATS_B = [3, 25, 47, 69, 91];
const SEATS_A = [14, 36, 58, 80];
export const EDITS: Record<string, SceneEdit> = {
  airport: { drop: ['schedule-board-2@44'], add: [D('plane-window', 40, 29)] },
  beach: {
    drop: ['sea-picture@0', 'sea-picture@30', 'sea-picture@60', 'sea-picture@82'],
    add: [D('sea-beach', 0, 38, 'floor'), D('surfboard', 102, 76), D('beach-ball', 62, 79, 'front')],
  },
  cinema: {
    dropAll: true,
    wall: 5,
    floor: 7,
    fig: { x: 47, base: 72, col: 1 },
    extraFigs: [
      { x: 36, base: 57, outfit: 20, hair: 7, col: 1, early: true },
      { x: 80, base: 57, outfit: 104, hair: 91, body: 4, eyes: 4, col: 1, early: true },
      { x: 3, base: 72, outfit: 45, hair: 3, body: 0, col: 1 },
    ],
    add: [
      D('cinema-wide', 6, 31),
      ...SEATS_A.map((x) => D('cinema-seat', x, 62, 'mid')),
      ...SEATS_B.map((x) => D('cinema-seat', x, 80, 'front')),
    ],
  },
  zoo: {
    drop: [
      'palm@4',
      'plant-museum-palm@26',
      'dino-small@40',
      'cactus-group@88',
      'plush-elephant@20',
      'rope-blue@0',
      'rope-blue@43',
      'rope-blue@69',
    ],
    fig: { x: 46, base: 79 },
    add: [
      D('elephant', 4, 56),
      D('giraffe', 44, 56),
      D('zebra', 80, 56),
      D('zoo-fence', 0, 63, 'back'),
      D('zoo-sign', 90, 79, 'front'),
    ],
  },
  train: {
    drop: ['schedule-board-1@8', 'wall-clock-2@50', 'schedule-board-2@74', 'toy-train-blue@20'],
    add: [D('train-carriage', 3, 40, 'under'), D('platform-sign', 48, 12), D('platform-edge', 0, 46, 'floor')],
  },
  wedding: {
    drop: [
      'cake-birthday@46',
      'shop-table-white@40',
      'garland-white@40',
      'balloon-blue@94',
      'bouquet-white@18',
      'rug-pink-long@20',
      'chair-gold-carved@6',
    ],
    fig: { x: 36, base: 76, dress: 'bride', acc: undefined },
    add: [
      D('aisle-runner', 29, 80, 'floor'),
      D('flower-arch', 22, 60, 'under'),
      L('shop-table-white', 78, 62),
      L('cake-birthday', 84, 44),
    ],
  },
  amusement: { drop: ['arcade-1@44'], add: [D('ferris-wheel', 34, 54, 'under')] },
  barber: { add: [D('barber-pole', 98, 66), D('scissors-sign', 90, 28)] },
  gas: {
    drop: [
      'chiller-drinks@4',
      'vending-drinks-2@34',
      'coffee-vending-1@60',
      'shop-table-light@80',
      'cash-register@86',
      'toy-car-red-2@94',
    ],
    fig: { x: 40, base: 79 },
    add: [D('gas-pump', 8, 62), D('gas-pump', 30, 62), D('car', 58, 74, 'front')],
  },
  cruise: {
    drop: [
      'sea-picture@0',
      'sea-picture@30',
      'sea-picture@60',
      'sea-picture@82',
      'rope-blue@0',
      'rope-blue@43',
      'rope-blue@69',
      'parasol-white@72',
    ],
    fig: { x: 33 },
    add: [
      D('sea-deck', 0, 32, 'floor'),
      D('ship-rail', 0, 40, 'back'),
      D('life-ring', 51, 38, 'back'),
      L('parasol-white', 55, 78, 'front'),
    ],
  },
  farm: {
    dropAll: true,
    fig: { x: 46, base: 76 },
    add: [
      D('hay-bale', 4, 54),
      D('hay-bale', 24, 54),
      D('hay-bale', 14, 44),
      D('hay-bale', 92, 56),
      D('pig', 2, 76, 'front'),
      D('hen-white', 24, 62, 'front'),
      D('hen-brown', 34, 72, 'front', true),
      D('hen-brown', 98, 62, 'front', true),
      D('cow', 72, 74, 'front'),
    ],
  },
  spa: {
    drop: ['exam-bed-white@6', 'towel-shelf@46', 'bed-screen-beige@70'],
    add: [L('exam-bed-white', 30, 58), L('exam-bed-white', 52, 58, 'back', true), L('bed-screen-beige', 66, 74)],
  },
  park: {
    drop: [
      'palm@4',
      'flower-stand-pink@4',
      'bush-pots-three@76',
      'bush-tall@30',
      'plant-shrub@46',
      'picnic-basket-1@14',
    ],
    add: [
      D('grass', 0, 80, 'floor'),
      D('tree', 0, 54, 'under'),
      D('tree-small', 90, 52, 'under'),
      D('fountain', 34, 58),
      D('park-lamp', 66, 64),
      L('picnic-basket-1', 80, 52),
    ],
  },
  military: { drop: ['cot-white@4', 'cot-orange@22'], add: [D('army-tent', 2, 60), D('sandbags', 74, 79, 'front')] },
  space: {
    dropAll: true,
    floor: 11,
    wall: 7,
    fig: { x: 44, base: 79 },
    add: [
      D('iss-rack-a', 1, 33, 'under'),
      D('iss-rack-b', 19, 33, 'under'),
      D('porthole', 40, 31, 'under'),
      D('hatch', 72, 33, 'under'),
      D('iss-rack-a', 93, 33, 'under'),
      D('handrail', 0, 38, 'back'),
      D('float-shadow', 72, 76, 'back'),
      D('astronaut', 72, 62, 'front'),
    ],
  },
  worship: {
    drop: ['statue-stone-1@44', 'circle-candles@32'],
    add: [D('buddha-altar', 36, 60), D('incense-bowl', 30, 80, 'front')],
  },
  stadium: {
    drop: ['bunting-3@36', 'net-blue@66'],
    add: [D('scoreboard', 38, 28), D('soccer-goal', 66, 56)],
  },
  vet: {
    drop: ['wall-clock-2@50', 'plush-grey@30', 'plush-brown@18', 'fish-tank@40', 'exam-bed-white@6'],
    add: [
      D('paw-cross', 48, 28),
      L('exam-bed-white', 8, 60),
      L('exam-bed-white', 30, 60, 'back', true),
      D('dog', 24, 53, 'back'),
    ],
  },
};
EDITS['wedding-m'] = { ...EDITS.wedding!, fig: { x: 36, base: 76, dress: 'groom', acc: undefined } };

/** Role accessory per location (chars.json acc index); absent = none fits, the avatar stays plain. */
export const ROLE_ACC: Record<string, number> = {
  hospital: 72,
  restaurant: 77,
  office: 7,
  cafe: 44,
  library: 63,
  school: 66,
  airport: 7,
  beach: 17,
  cinema: 44,
  zoo: 17,
  bank: 63,
  train: 7,
  wedding: 80,
  amusement: 80,
  barber: 49,
  gas: 17,
  cruise: 17,
  police: 26,
  museum: 63,
  homekitchen: 77,
  bookstore: 63,
  concert: 17,
  arcade: 44,
  meeting: 63,
};

export const mk = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
};

export const loadImg = (src: string) =>
  new Promise<HTMLImageElement | null>((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = src;
  });

let decorImg: HTMLImageElement;
let roomsImg: HTMLImageElement;
let piecesImg: HTMLImageElement;
/** The two base atlases the scenes are cut from (after loadSpyArt). */
export const atlases = () => ({ decor: decorImg, rooms: roomsImg });
let loading: Promise<void> | null = null;
/** Only the Spy game loads these sheets. A temporary network error can be retried. */
export function loadSpyArt(): Promise<void> {
  loading ??= Promise.all([loadDecor(), loadImg(roomsCatalog.atlas), loadImg(piecesUrl)])
    .then(([d, r, sheet]) => {
      if (!r || !sheet) throw new Error('Missing Spy scene atlas');
      decorImg = d;
      roomsImg = r;
      piecesImg = sheet;
    })
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}

/** The inner bottom-left stays at (x, base), with a one-pixel margin around the piece. */
function drawDrawn(g: CanvasRenderingContext2D, id: string, x: number, base: number, flip = false) {
  const [sx, sy, w, h] = pieces[id]!;
  const dx = x - 1;
  const dy = base - h + 1;
  if (!flip) g.drawImage(piecesImg, sx, sy, w, h, dx, dy, w, h);
  else {
    g.save();
    g.translate(dx + w, dy);
    g.scale(-1, 1);
    g.drawImage(piecesImg, sx, sy, w, h, 0, 0, w, h);
    g.restore();
  }
}

const partCache = new Map<string, Promise<HTMLImageElement | null>>();
export const part = (layer: 'body' | 'eyes' | 'outfit' | 'hair' | 'acc', i: number) => {
  const p = CHARS[layer][i];
  const url = `${CHARS.dir}/${layer}/${p?.id}.png`;
  let pr = partCache.get(url);
  if (!pr) {
    pr = p ? loadImg(url) : Promise.resolve(null);
    partCache.set(url, pr);
  }
  return pr;
};

/** The layered character's front frame on its own 16x32 canvas. */
export async function figureCanvas(f: Figure) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 32;
  const g = c.getContext('2d')!;
  await drawFigure(g, { ...f, x: 0, base: 32 });
  return c;
}

/** One 16x32 front frame (row 0, column 3) of a layered character, drawn with its feet on `base`. */
export async function drawFigure(g: CanvasRenderingContext2D, f: Figure) {
  const ims = await Promise.all([
    part('body', f.body ?? 1),
    part('eyes', f.eyes ?? 0),
    f.dress ? Promise.resolve(null) : part('outfit', f.outfit),
    part('hair', f.hair),
    f.acc != null ? part('acc', f.acc) : Promise.resolve(null),
  ]);
  const t = mk(16, 32);
  const col = (f.col ?? 3) * 16;
  const [body, eyes, outfit, hair, acc] = ims;
  for (const im of [body, eyes, outfit]) if (im) t.g.drawImage(im, col, 0, 16, 32, 0, 0, 16, 32);
  if (f.dress) t.g.drawImage(weddingLayer(f.dress, 'under'), 0, 0);
  for (const im of [hair, acc]) if (im) t.g.drawImage(im, col, 0, 16, 32, 0, 0, 16, 32);
  if (f.dress === 'bride') t.g.drawImage(weddingLayer('bride', 'over'), 0, 0);
  g.drawImage(t.c, f.x, f.base - 32);
}

/** The scene on its own canvas (112x80 px). */
export async function buildScene(name: string, spec0: SceneSpec, over?: Partial<Figure>, drawn = true) {
  const edit = drawn ? EDITS[name] : undefined;
  const gone = new Set(edit?.drop ?? []);
  const only = new Set(edit?.keep ?? []);
  const keep = (p: Piece) => (edit?.dropAll ? only.has(`${p.id}@${p.x}`) : !gone.has(`${p.id}@${p.x}`));
  const base: SceneSpec = { ...spec0, wall: edit?.wall ?? spec0.wall, floor: edit?.floor ?? spec0.floor };
  const spec: SceneSpec = {
    ...base,
    figures: [
      ...(base.figures ?? []).map((f) => ({ ...f, ...(over ?? {}), ...(edit?.fig ?? {}) })),
      ...(edit?.extraFigs ?? []).map((f) => ({ ...OWN, acc: undefined, ...f })),
    ],
  };
  const { c, g } = mk(W, H);
  const fl = roomsCatalog.floors[spec.floor]!;
  const wl = roomsCatalog.walls[spec.wall]!;
  // floor: the first row sits under the wall's shadow
  for (let ty = WALL_H / TILE; ty < H / TILE; ty++)
    for (let tx = 0; tx < W / TILE; tx++)
      g.drawImage(
        roomsImg,
        fl.x + 16,
        fl.y + (ty === WALL_H / TILE ? 0 : 16),
        TILE,
        TILE,
        tx * TILE,
        ty * TILE,
        TILE,
        TILE,
      );
  // wall: cap row + face row, ends L / M / R
  for (let tx = 0; tx < W / TILE; tx++) {
    const end = tx === 0 ? 'L' : tx === W / TILE - 1 ? 'R' : 'M';
    g.drawImage(roomsImg, wl.x + END_X[end], wl.y, TILE, TILE, tx * TILE, 0, TILE, TILE);
    g.drawImage(roomsImg, wl.x + END_X[end], wl.y + 16, TILE, TILE, tx * TILE, 16, TILE, TILE);
  }
  const put = (p: Piece) => {
    const d = DECOR_BY_ID.get(p.id);
    if (!d) throw new Error(`missing decor piece ${p.id}`);
    drawDecor(g, decorImg, d, p.x, p.base, 0, p.flip);
  };
  const mine = (layer: DrawnPlace['layer']) => (edit?.add ?? []).filter((a) => a.layer === layer);
  const putDrawn = (layer: DrawnPlace['layer']) => {
    for (const a of mine(layer)) {
      if (a.lz) put(P(a.id, a.x, a.base, a.flip));
      else drawDrawn(g, a.id, a.x, a.base, a.flip);
    }
  };
  putDrawn('floor');
  putDrawn('under');
  for (const p of spec.back.filter(keep)) put(p);
  putDrawn('back');
  for (const f of (spec.figures ?? []).filter((x) => x.early)) await drawFigure(g, f);
  putDrawn('mid');
  for (const f of (spec.figures ?? []).filter((x) => !x.early)) await drawFigure(g, f);
  for (const p of (spec.front ?? []).filter(keep)) put(p);
  putDrawn('front');
  if (spec.dim) {
    // the dim room: a dark wash with stepped warm light around the lamp (the lamp is drawn again on top)
    g.fillStyle = 'rgba(12,8,34,0.62)';
    g.fillRect(0, 0, W, H);
    const [gx, gy] = spec.glow ?? [56, 40];
    g.globalCompositeOperation = 'lighter';
    for (const [r, a] of [
      [34, 0.05],
      [24, 0.06],
      [14, 0.07],
    ] as const) {
      g.fillStyle = `rgba(255,170,90,${a})`;
      g.beginPath();
      g.ellipse(gx, gy, r * 1.3, r, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    for (const p of spec.back) if (p.id === 'floor-lamp-red') put(p);
  }
  return c;
}

/** A card back / tile pattern made of the LimeZu floor tile of a style (for the hidden state). */
export function drawBack(cv: HTMLCanvasElement, floor: number, dim: boolean) {
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const fl = roomsCatalog.floors[floor]!;
  for (let ty = 0; ty < cv.height / TILE; ty++)
    for (let tx = 0; tx < cv.width / TILE; tx++)
      g.drawImage(roomsImg, fl.x + 16, fl.y + 16, TILE, TILE, tx * TILE, ty * TILE, TILE, TILE);
  g.fillStyle = dim ? 'rgba(12,8,34,0.6)' : 'rgba(52,50,70,0.28)';
  g.fillRect(0, 0, cv.width, cv.height);
  // a LimeZu closed door in the middle, as the "card is closed" picture
  const d = DECOR_BY_ID.get('door-wood');
  if (d) drawDecor(g, decorImg, d, Math.floor((cv.width - d.w) / 2), Math.floor((cv.height + d.h) / 2));
}

/** A player's head from the LimeZu character parts, for the chips. */
export async function drawHead(cv: HTMLCanvasElement, f: Figure) {
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const ims = await Promise.all([
    part('body', f.body ?? 1),
    part('eyes', f.eyes ?? 0),
    part('outfit', f.outfit),
    part('hair', f.hair),
  ]);
  const t = mk(16, 32);
  for (const im of ims) if (im) t.g.drawImage(im, 48, 0, 16, 32, 0, 0, 16, 32);
  g.drawImage(t.c, 0, 6, 16, 20, 0, 0, 16, 20);
}
