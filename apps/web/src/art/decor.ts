// Furniture and decoration from the LimeZu atlas (built by scripts/decor.mjs). Items are found by Thai or
// English name, drawn at whole-pixel scales, and say how they sit in a room (see DecorKind).
import type { ChessPair } from '@tangwong/games';
import { carSeats, deskTopWidth, STRETCH_MAX, STRETCH_MIN, tableBody } from '@tangwong/protocol';
import { BOARD_SETS, SET, SET_FEET, type SetGame, setCanvas } from './board-set';
import carPack from './cars.json';
import catalog from './furniture';
import type { GameSetDef } from './game-set';
import broomUrl from './house/legacy-broom.png';
import clockUrl from './house/legacy-clock.png';
import coolerUrl from './house/legacy-cooler.png';
import fanUrl from './house/legacy-fan.png';
import stoolBlueUrl from './house/legacy-stool-blue.png';
import stoolRedUrl from './house/legacy-stool-red.png';
import trayUrl from './house/legacy-tray.png';
import plankUrl from './house/plank.png';
import bikeAUrl from './house/thai-bike-a.png';
import bikeBUrl from './house/thai-bike-b.png';
import cotUrl from './house/thai-cot.png';
import jarUrl from './house/thai-jar.png';
import lineUrl from './house/thai-line.png';
import pokUrl from './house/thai-pok.png';
import slippersUrl from './house/thai-slippers.png';
import stoveUrl from './house/thai-stove.png';
import xoUrl from './house/thai-xo.png';
import zaisuUrl from './house/whisper-chairs.png';
import spacePack from './space.json';
import { SPY, SPY_FEET, SPY_TAG_UP, type SpyLayer, type SpyPieceId, spySetCanvas } from './spy-set';
import treeSource from './trees.json';

// loadFurniture resolves the shared catalog before the lazy house module runs.
const treePack = import.meta.env.PROD ? (catalog as typeof catalog & { trees: typeof treeSource }).trees : treeSource;

export { STRETCH_MAX, STRETCH_MIN };

export type DecorCat =
  | 'furniture'
  | 'seat'
  | 'light'
  | 'plant'
  | 'animal'
  | 'city'
  | 'vehicle'
  | 'camp'
  | 'beach'
  | 'grave'
  | 'station'
  | 'military'
  | 'building'
  | 'garden'
  | 'rug'
  | 'wall'
  | 'deco'
  | 'bedroom'
  | 'bath'
  | 'kitchen'
  | 'office'
  | 'school'
  | 'music'
  | 'sport'
  | 'art'
  | 'festival'
  | 'shop'
  | 'medical'
  | 'studio'
  | 'museum'
  | 'toy'
  | 'jail'
  | 'vehicle'
  | 'farm'
  | 'crop'
  | 'craft'
  | 'pet'
  | 'fence'
  | 'boardgame';
/** stand: on the floor, blocks walking at its base · floor: flat, walked over, under everyone · wall: hung up */
export type DecorKind = 'stand' | 'floor' | 'wall';
export interface DecorItem {
  id: string;
  th: string;
  en: string;
  cat: DecorCat;
  kind: DecorKind;
  /** place in the atlas and size, in art pixels */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The same piece facing other ways, in turning order after the main picture (only where the pack has them). */
  turns?: DecorPic[];
  /** A table that can be stretched to any size (9-slice: fixed corners, tiled edges and top). */
  stretch?: boolean;
  /** A board-game set (table, board and two chairs as one piece): the game it plays. Drawn by art/board-set.ts. */
  boardSet?: SetGame | 'spy';
  /** A set whose sitters' heads stand this many art px above its top edge: the tag over it floats above them. */
  tagUp?: number;
  /** One of the first house's game spots (the XO easel, the pok deng mat, the dummy cot): its table and seats, see art/game-set.ts. */
  gameSet?: GameSetDef;
  /** A piece that is animated: its picture file holds `frames` views side by side, one shown every `ms`. */
  anim?: { frames: number; ms: number };
  /** A swing: it moves only while someone sits on it, and seats this many people side by side. */
  swing?: number;
  /** A tree that grows in real time (pictures in src/art/trees, not the atlas). x/y are unused for these. */
  grow?: GrowKind;
  /** On a growing item looked up for a placed piece: its stage now (1..4) and that stage's picture. */
  stage?: number;
  /** A tree that does not grow: its size is chosen with the turn button (turn 0 = full tree, 1..3 = stage 1..3). */
  sized?: boolean;
  /** What people can do with it, when the catalog says so (otherwise seats sit and standing lights light up). */
  use?: DecorUse;
  /** The way a sitter faces on each picture (main picture first), for seats drawn from several sides. */
  faces?: ('down' | 'up' | 'left' | 'right')[];
  /** Only this many pixels in the middle at the foot block walking (poles, trees); default is the whole width. */
  foot?: number;
  /** A small thing that stands on a table (a plate): drawn in front of the table it sits on, see TOP_BIAS. */
  top?: boolean;
  /** Extra search words (synonyms), space separated. */
  kw?: string;
  /**
   * The picture is in a file of its own (the first house's furniture, see LEGACY_ITEMS) instead of the atlas: x, y and
   * the turns' x, y are then positions in that file, which is `w` x `h` px.
   */
  own?: { src: string; w: number; h: number };
  /**
   * What blocks walking, as rectangles [dx, up, w, h] from the picture's bottom-left corner (dx right, `up` above the
   * base line to the rectangle's top). Default: the bottom 6 px. An empty list blocks nothing.
   */
  feet?: [number, number, number, number][];
}
/** Things that stand on a table are sorted this many px lower than their own base so they draw over it. */
export const TOP_BIAS = 16;
/** How far a piece set "in front" or "behind" moves in the draw order (px of base line): over or under what stands near it. */
export const LAYER_BIAS = 40;
/** The draw order key of a piece: its base line, moved by what stands on a desk top and by its layer. */
export function drawOrder(
  d: Pick<DecorItem, 'top'>,
  p: { y: number; desk?: number; layer?: 'front' | 'back' },
): number {
  const o = d.top ? p.y + TOP_BIAS + (p.desk !== undefined ? 12 : 0) : p.y;
  return p.layer === 'front' ? o + LAYER_BIAS : p.layer === 'back' ? o - LAYER_BIAS : o;
}
/** A tree that grows: the id of one of the pack's trees in trees.json (oak-green, pine-green, apple ...). */
export type GrowKind = string;
/** One picture in the atlas (art pixels). */
export interface DecorPic {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How many ways a piece can face (1 when the pack drew only one view). */
export const decorTurns = (d: DecorItem): number => 1 + (d.turns?.length ?? 0);
/** The picture for a turn (wraps around; 0 is the main picture). */
export function decorPic(d: DecorItem, turn = 0): DecorPic {
  const i = ((turn % decorTurns(d)) + decorTurns(d)) % decorTurns(d);
  return i === 0 ? d : d.turns![i - 1]!;
}

/** What a placed piece does when someone uses it (outside decorate mode). One line per new kind of piece. */
export type DecorUse = 'sit' | 'lamp' | 'sleep' | 'board' | 'eat';
const USE_BY_ID: Record<string, DecorUse> = {
  'futon-blue': 'sleep',
  'futon-gold': 'sleep',
  'notice-board': 'board',
  blackboard: 'board',
  'rolling-board': 'board',
  // the whiteboards and the other boards hung on a wall open the house board too
  'whiteboard-blank': 'board',
  'whiteboard-notes': 'board',
  'blank-board': 'board',
  'chart-board': 'board',
  'pie-board': 'board',
  'schedule-board-1': 'board',
  'schedule-board-2': 'board',
  'schedule-board-3': 'board',
  'fruit-basket': 'eat',
};
export const decorUse = (d: DecorItem): DecorUse | undefined =>
  USE_BY_ID[d.id] ?? d.use ?? (d.cat === 'seat' ? 'sit' : d.cat === 'light' && d.kind === 'stand' ? 'lamp' : undefined);
/** Which way a person sits on a seat, per view in turning order (the pictures' own order in the pack). */
type Face = 'down' | 'up' | 'left' | 'right';
const FACING: Record<string, Face[]> = {
  'office-chair': ['down', 'up'],
  'student-chair': ['down', 'left', 'up', 'right'],
  'floor-chair': ['down', 'left', 'right'],
  'office-chair-grey': ['down', 'left', 'up', 'right'],
  'office-chair-orange': ['down', 'left', 'up', 'right'],
};
/** The way someone sits on a seat: mirroring swaps left and right; seats without views face the viewer. */
export function decorFacing(d: DecorItem, turn: number, flip: boolean): Face {
  const list = FACING[d.id] ?? d.faces;
  const f = list?.[((turn % list.length) + list.length) % list.length] ?? 'down';
  return flip ? (f === 'left' ? 'right' : f === 'right' ? 'left' : f) : f;
}

/** One way a placed piece can look: which picture, mirrored or not, and the way a sitter faces. */
export interface DecorView {
  turn: number;
  flip: boolean;
  face: Face;
}
const ROUND: Face[] = ['down', 'left', 'up', 'right'];
/**
 * The ways a piece can be turned, in turning order (down → left → up → right). A side the pack drew only once
 * is mirrored for the other side; a view the pack never drew (e.g. a chair's back) is skipped. Pieces without
 * views turn by mirroring only.
 */
export function decorViews(d: DecorItem): DecorView[] {
  // a tree of a chosen size: the "turns" are its sizes, full tree first, then small to large
  if (d.sized) return [0, 1, 2, 3].map((turn) => ({ turn, flip: false, face: 'down' as Face }));
  const list = FACING[d.id] ?? d.faces;
  if (!list)
    return [
      { turn: 0, flip: false, face: 'down' },
      { turn: 0, flip: true, face: 'down' },
    ];
  const out: DecorView[] = [];
  for (const face of ROUND) {
    const own = list.indexOf(face);
    if (own >= 0) {
      out.push({ turn: own, flip: false, face });
      continue;
    }
    const other = face === 'left' ? 'right' : face === 'right' ? 'left' : null;
    const mirror = other ? list.indexOf(other) : -1;
    if (mirror >= 0) out.push({ turn: mirror, flip: true, face });
  }
  return out;
}
/** The pack drew this piece facing more than one way (so "หมุน" really turns it, not just mirrors it). */
export const decorHasTurns = (d: DecorItem): boolean =>
  !!d.sized || ((FACING[d.id] ?? d.faces) !== undefined && decorViews(d).length > 1);
/** The stage (1..4) a sized tree shows for a turn: turn 0 is the full tree. */
export const sizedStage = (turn = 0): number => (((turn % 4) + 4) % 4 === 0 ? 4 : ((turn % 4) + 4) % 4);
/** The view after (turn, flip) in turning order. */
export function decorNextView(d: DecorItem, turn: number, flip: boolean): DecorView {
  const views = decorViews(d);
  const i = views.findIndex((v) => v.turn === turn && v.flip === flip);
  return views[(i + 1) % views.length]!;
}

const [ATLAS_W = 256, ATLAS_H = 0] = catalog.size;

// ---- trees that grow ------------------------------------------------------------------------------------
/** One growth stage per real day: planted = stage 1, a full tree on the third day (stage 4). */
export const DAY_MS = 86_400_000;
export const GROW_STAGES = 4;
/** The stage (1..4) of a tree planted at `at` (ms). A piece without a time (older houses) is fully grown. */
export function growStage(at: number | undefined, now: number): number {
  if (at === undefined || !Number.isFinite(at)) return GROW_STAGES;
  return 1 + Math.max(0, Math.min(GROW_STAGES - 1, Math.floor((now - at) / DAY_MS)));
}
/**
 * Until when (on the growth clock) `decorAs(d, at)` keeps giving what it gives at `now`: the start of the piece's next
 * stage, or Infinity for a full tree and for everything that does not grow. Lets the map keep what it worked out per piece.
 */
export function growsUntil(d: DecorItem, at: number | undefined, now: number): number {
  if (!d.grow || d.sized) return Number.POSITIVE_INFINITY;
  const stage = growStage(at, now);
  return stage >= GROW_STAGES ? Number.POSITIVE_INFINITY : (at as number) + stage * DAY_MS;
}
declare global {
  interface Window {
    /** Test hook: milliseconds added to the clock that decides how far trees have grown. */
    __decorNow?: number;
  }
}
/** The clock for growing trees (real time, plus the test hook's offset). */
export const decorNow = (): number => Date.now() + (typeof window === 'undefined' ? 0 : (window.__decorNow ?? 0));

// The pictures are the LimeZu trees cut by tangwong-art/tools/pack_trees.py: one file per stage (trees/<kind>-<1..4>.png) and
// one sheet of the trees that do not grow. trees.json holds their sizes, so a picture never has to load to be measured.
const TREE_FILES = import.meta.glob(['./trees/*.png', '!./trees/crop-*.png'], {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const treeFile = (name: string): string => TREE_FILES[`./trees/${name}.png`] ?? '';
const TREE_URLS: Record<GrowKind, string[]> = Object.fromEntries(
  treePack.kinds.map((k) => [k.id, [1, 2, 3, 4].map((n) => treeFile(`${k.id}-${n}`))]),
);
/** The trees' own sizes (art px), stage 1..4 (the four sizes of a tree, a fruit tree's sapling to its ripe tree). */
const TREE_SIZE: Record<GrowKind, [number, number][]> = Object.fromEntries(
  treePack.kinds.map((k) => [k.id, k.sizes as [number, number][]]),
);
const treeImgs = new Map<string, HTMLImageElement>();
/** The picture of a growing tree at a stage (loaded once, on first use). */
export function treeImage(kind: GrowKind, stage: number): HTMLImageElement {
  const key = `${kind}${stage}`;
  let im = treeImgs.get(key);
  if (!im) {
    im = new Image();
    im.src = TREE_URLS[kind]![stage - 1]!;
    treeImgs.set(key, im);
  }
  return im;
}
const ownImgs = new Map<string, HTMLImageElement>();
/** The picture file of a piece that has one of its own (loaded once, on first use). */
export function ownImage(d: DecorItem): HTMLImageElement | null {
  if (!d.own) return null;
  let im = ownImgs.get(d.own.src);
  if (!im) {
    im = new Image();
    im.src = d.own.src;
    ownImgs.set(d.own.src, im);
  }
  return im;
}
/** The two trees every house had before the pack's trees came keep their ids (placed pieces name them): now the green oak and the green pine. */
const OLD_TREE_IDS: Record<string, [string, string, string, string]> = {
  'oak-green': ['tree-round', 'ต้นไม้', 'Tree', 'ต้นไม้ ต้นโอ๊ก tree oak'],
  'pine-green': ['tree-pine', 'ต้นสน', 'Pine', 'ต้นไม้ ต้นสน pine fir'],
};
const treeKw = (k: { id: string; fam: string }) =>
  `ต้นไม้ tree ${k.fam === 'fruit' ? 'ผลไม้ fruit' : k.fam === 'crop' ? 'พืช ผัก ฟาร์ม crop' : ''} ${k.id.replace('-', ' ')} ${k.id.startsWith('pine') ? 'ต้นสน pine' : ''}`
    .replace(/\s+/g, ' ')
    .trim();
// the green oak and green pine first (the old trees), then the rest of the pack in its order
const TREE_KINDS = [...treePack.kinds].sort((a, b) => Number(!OLD_TREE_IDS[a.id]) - Number(!OLD_TREE_IDS[b.id]));
const growName = (k: { id: string; th: string; en: string; fam: string }, tail: [string, string]) => {
  const old = OLD_TREE_IDS[k.id];
  return old
    ? { th: `${old[1]} (${tail[0]})`, en: `${old[2]} (${tail[1]})`, kw: old[3] }
    : { th: `${k.th} (${tail[0]})`, en: `${k.en} (${tail[1]})`, kw: treeKw(k) };
};
type GrowKindRow = (typeof treePack.kinds)[number];
const growItems = (kinds: readonly GrowKindRow[]): DecorItem[] =>
  kinds.map((k) => ({
    id: OLD_TREE_IDS[k.id]?.[0] ?? `tree-${k.id}`,
    ...growName(k, ['ปลูกแล้วโต', 'grows']),
    cat: k.cat as DecorCat,
    kind: 'stand' as const,
    x: 0,
    y: 0,
    w: TREE_SIZE[k.id]![GROW_STAGES - 1]![0],
    h: TREE_SIZE[k.id]![GROW_STAGES - 1]![1],
    grow: k.id,
  }));
/** The same trees at a size picked with "ปรับขนาด" (no growing): the turns hold each stage's size. */
const sizedItems = (kinds: readonly GrowKindRow[]): DecorItem[] =>
  kinds.map((k) => {
    const [w, h] = TREE_SIZE[k.id]![GROW_STAGES - 1]!;
    return {
      id: `${OLD_TREE_IDS[k.id]?.[0] ?? `tree-${k.id}`}-sized`,
      ...growName(k, ['เลือกขนาด', 'pick a size']),
      cat: k.cat as DecorCat,
      kind: 'stand' as const,
      x: 0,
      y: 0,
      w,
      h,
      grow: k.id,
      sized: true,
      turns: [0, 1, 2].map((i) => ({ x: 0, y: 0, w: TREE_SIZE[k.id]![i]![0], h: TREE_SIZE[k.id]![i]![1] })),
    };
  });
const GROW_ITEMS = growItems(TREE_KINDS);
const SIZED_ITEMS = sizedItems(TREE_KINDS);
/** The pack's trees that do not grow (forest, street, palm, dead trees ...): one picture each on one sheet. */
const STATIC_TREE_SHEET = { src: treeFile('statics'), w: treePack.sheet[0]!, h: treePack.sheet[1]! };
const STATIC_TREES: DecorItem[] = treePack.statics.map((t) => ({
  id: `tree-${t.id}`,
  th: t.th,
  en: t.en,
  cat: 'plant' as const,
  kind: 'stand' as const,
  x: t.x,
  y: t.y,
  w: t.w,
  h: t.h,
  own: STATIC_TREE_SHEET,
  foot: 12,
  kw: 'ต้นไม้ tree',
}));

// ---- cars ------------------------------------------------------------------------------------------------------
// Placed like any furniture, then sat in and driven (packages/protocol/src/car.ts). The pictures are the pack's cars,
// packed by tangwong-art/tools/pack_cars.py; cars.json holds each view's rectangle in turn order (CAR_DIRS).
const CAR_FILES = import.meta.glob('./cars/cars.png', { eager: true, query: '?url', import: 'default' }) as Record<
  string,
  string
>;
const CAR_SHEET = { src: CAR_FILES['./cars/cars.png'] ?? '', w: carPack.sheet[0]!, h: carPack.sheet[1]! };
const CAR_COLOURS: [string, string][] = [
  ['ฟ้า', 'blue'],
  ['เทาน้ำเงิน', 'slate'],
  ['เขียวน้ำทะเล', 'teal'],
  ['แดง', 'red'],
  ['ส้ม', 'orange'],
  ['เทา', 'silver'],
  ['เทา', 'grey'],
  ['เขียว', 'green'],
  ['ม่วงอ่อน', 'lilac'],
  ['เขียวเข้ม', 'dark green'],
  ['เหลือง', 'yellow'],
  ['น้ำตาลอ่อน', 'tan'],
  ['ขาว', 'white'],
  ['เทาหลังคาเข้ม', 'grey dark roof'],
  ['ม่วงคาดเขียว', 'purple green stripe'],
  ['ม่วง', 'purple'],
  ['เขียวหลังคาเข้ม', 'green dark roof'],
  ['เหลืองคาดขาว', 'yellow white stripe'],
  ['น้ำตาลหลังคาเข้ม', 'tan dark roof'],
  ['ขาวหลังคาเข้ม', 'white dark roof'],
  ['ฟ้าอ่อน', 'light blue'],
  ['น้ำทะเลเข้ม', 'deep teal'],
  ['ขาวมุก', 'pearl white'],
  ['เขียวมะนาว', 'lime'],
  ['แดงสด', 'bright red'],
  ['ส้มแดง', 'red orange'],
];
const CAR_ITEMS: DecorItem[] = carPack.cars.map((views, i) => {
  const [main, ...turns] = views.map(([x, y, w, h]) => ({ x: x!, y: y!, w: w!, h: h! }));
  const id = `car-${i + 1}`;
  const [th, en] = CAR_COLOURS[i]!;
  const seats = carSeats(id);
  return {
    id,
    th: `${seats === 2 ? 'รถเล็ก' : 'รถเก๋ง'} สี${th} (${seats} ที่นั่ง)`,
    en: `${en} car, ${seats} seats`,
    cat: 'vehicle' as const,
    kind: 'stand' as const,
    ...main!,
    turns,
    own: CAR_SHEET,
    kw: 'รถยนต์ ขับ car drive',
  };
});

// ---- the space theme's own furniture ------------------------------------------------------------------------
// Drawn from scratch by tangwong-art/tools/own_space.py (no pack has these): one sheet, sizes and places in space.json.
const SPACE_FILES = import.meta.glob('./space/own.png', { eager: true, query: '?url', import: 'default' }) as Record<
  string,
  string
>;
const SPACE_SHEET = { src: SPACE_FILES['./space/own.png'] ?? '', w: spacePack.sheet[0]!, h: spacePack.sheet[1]! };
const SPACE_CATS: Record<string, DecorCat> = {
  'space-window-space': 'wall',
  'space-window-space-mid': 'wall',
  'space-window-space-small': 'wall',
  'space-porthole-planet': 'wall',
  'space-porthole-ice': 'wall',
  'space-bridge-console': 'office',
  'space-holo-table': 'furniture',
  'space-sleep-pod': 'bedroom',
  'space-alien-plant': 'plant',
  'space-rug-galaxy': 'rug',
  'space-rug-galaxy-small': 'rug',
  'space-pod-chair-pink': 'seat',
  'space-pod-chair-teal': 'seat',
  'space-pad-light': 'light',
  'space-pad-light-teal': 'light',
};
const SPACE_ITEMS: DecorItem[] = spacePack.items.map((t) => ({
  id: t.id,
  th: t.th,
  en: t.id.slice('space-'.length).replaceAll('-', ' '),
  cat: SPACE_CATS[t.id] ?? 'deco',
  kind: t.kind as DecorKind,
  x: t.x,
  y: t.y,
  w: t.w,
  h: t.h,
  own: SPACE_SHEET,
  kw: 'อวกาศ space',
}));

// ---- the first house's own furniture ------------------------------------------------------------------------
// These pieces used to be drawn into the static map (art.js). Their pictures are the very same ones (files in
// ./house: the Thai pieces made by scripts/thai-props.mjs, the pieces the old map drew with code, and the whisper room's
// two LimeZu floor chairs); each house gets them as ordinary placed pieces, once (packages/protocol/src/legacy.ts).
const own = (src: string, w: number, h: number) => ({ src, w, h });
const LEGACY_ITEMS: DecorItem[] = [
  {
    id: 'legacy-jar',
    th: 'ตุ่มน้ำ',
    en: 'water jar',
    cat: 'kitchen',
    kind: 'stand',
    w: 28,
    h: 30,
    own: own(jarUrl, 28, 30),
    feet: [[3, 13, 24, 12]],
  },
  {
    id: 'legacy-stove',
    th: 'เตาถ่านหม้อต้ม',
    en: 'charcoal stove',
    cat: 'kitchen',
    kind: 'stand',
    w: 26,
    h: 36,
    own: own(stoveUrl, 26, 36),
    feet: [[2, 18, 22, 16]],
  },
  {
    id: 'legacy-clothesline',
    th: 'ราวตากผ้า',
    en: 'clothesline',
    cat: 'deco',
    kind: 'stand',
    w: 86,
    h: 36,
    own: own(lineUrl, 86, 36),
    feet: [
      [3, 8, 5, 7],
      [79, 8, 5, 7],
    ],
    kw: 'เสื้อ ซักผ้า',
  },
  {
    id: 'legacy-bike-red',
    th: 'มอเตอร์ไซค์สีแดง',
    en: 'red motorbike',
    cat: 'deco',
    kind: 'stand',
    w: 46,
    h: 28,
    own: own(bikeAUrl, 46, 28),
    feet: [[1, 12, 44, 11]],
    kw: 'รถ จักรยานยนต์',
  },
  {
    id: 'legacy-bike-green',
    th: 'สกูตเตอร์สีเขียว',
    en: 'green scooter',
    cat: 'deco',
    kind: 'stand',
    w: 46,
    h: 28,
    own: own(bikeBUrl, 46, 28),
    feet: [[1, 12, 44, 11]],
    kw: 'รถ มอเตอร์ไซค์ จักรยานยนต์',
  },
  {
    id: 'legacy-slippers',
    th: 'รองเท้าแตะ (คู่)',
    en: 'pair of slippers',
    cat: 'deco',
    kind: 'floor',
    w: 14,
    h: 12,
    own: own(slippersUrl, 14, 12),
  },
  {
    id: 'legacy-cooler',
    th: 'กระติกน้ำแข็ง',
    en: 'cool box',
    cat: 'kitchen',
    kind: 'stand',
    w: 12,
    h: 14,
    own: own(coolerUrl, 12, 14),
    kw: 'ถังแช่',
  },
  {
    id: 'legacy-plank',
    th: 'แผ่นไม้ติดผนัง',
    en: 'wall plank',
    cat: 'wall',
    kind: 'wall',
    w: 16,
    h: 5,
    own: own(plankUrl, 16, 5),
    kw: 'ชั้นวาง',
  },
  {
    id: 'legacy-clock',
    th: 'นาฬิกาแขวนกลม',
    en: 'round wall clock',
    cat: 'wall',
    kind: 'wall',
    w: 15,
    h: 15,
    own: own(clockUrl, 15, 15),
  },
  {
    id: 'legacy-tray',
    th: 'กระด้งแขวนผนัง',
    en: 'woven tray',
    cat: 'wall',
    kind: 'wall',
    w: 21,
    h: 21,
    own: own(trayUrl, 21, 21),
    kw: 'ตะแกรง',
  },
  {
    id: 'legacy-broom',
    th: 'ไม้กวาดแขวนผนัง',
    en: 'hanging broom',
    cat: 'wall',
    kind: 'wall',
    w: 13,
    h: 25,
    own: own(broomUrl, 13, 25),
  },
  {
    id: 'legacy-stool-red',
    th: 'ม้านั่งกลมสีแดง',
    en: 'round stool (red)',
    cat: 'seat',
    kind: 'floor',
    w: 13,
    h: 15,
    own: own(stoolRedUrl, 13, 15),
  },
  {
    id: 'legacy-stool-blue',
    th: 'ม้านั่งกลมสีฟ้า',
    en: 'round stool (blue)',
    cat: 'seat',
    kind: 'floor',
    w: 13,
    h: 15,
    own: own(stoolBlueUrl, 13, 15),
  },
  {
    id: 'legacy-zaisu',
    th: 'เก้าอี้นั่งพื้นไม้ไผ่',
    en: 'bamboo floor chair',
    cat: 'seat',
    kind: 'floor',
    w: 13,
    h: 16,
    own: own(zaisuUrl, 26, 16),
    // the sheet holds the chair that faces right, then the one that faces left
    turns: [{ x: 13, y: 0, w: 13, h: 16 }],
    faces: ['right', 'left'],
  },
  {
    id: 'legacy-xo-set',
    th: 'ลานโอเอ็กซ์ (กระดานตั้งกับเก้าอี้สองตัว)',
    en: 'XO lawn (easel and two chairs)',
    cat: 'boardgame',
    kind: 'stand',
    w: 75,
    h: 42,
    own: own(xoUrl, 75, 42),
    // the easel and the foot of each chair block walking, as the old map had them
    feet: [
      [16, 22, 44, 20],
      [2, 18, 12, 6],
      [63, 18, 12, 6],
    ],
    gameSet: {
      game: 'xo',
      name: 'ลานโอเอ็กซ์',
      seats: [
        { seat: 0, face: 'right', box: [1, 6, 12, 21] },
        { seat: 1, face: 'left', box: [62, 6, 12, 21] },
      ],
    },
    kw: 'เกม โอเอ็กซ์ xo กระดาน เก้าอี้ โต๊ะ',
  },
  {
    id: 'legacy-pok-set',
    th: 'วงป๊อกเด้ง (เสื่อ เบาะสี่ใบ และโต๊ะไพ่)',
    en: 'pok deng mat (cushions and card table)',
    cat: 'boardgame',
    kind: 'floor',
    w: 114,
    h: 84,
    own: own(pokUrl, 114, 84),
    // a mat is walked over; only the card table in the middle blocks
    feet: [[43, 54, 28, 22]],
    gameSet: {
      game: 'pokdeng',
      name: 'วงป๊อกเด้ง',
      // the cushions: bottom, left, top, right (the table's seats in that order)
      seats: [
        { seat: 0, face: 'up', box: [49, 55, 16, 16] },
        { seat: 1, face: 'right', box: [23, 33, 16, 16] },
        { seat: 2, face: 'down', box: [49, 11, 16, 16] },
        { seat: 3, face: 'left', box: [75, 33, 16, 16] },
      ],
      hit: [
        [49, 55, 16, 16],
        [23, 33, 16, 16],
        [49, 11, 16, 16],
        [75, 33, 16, 16],
        [45, 30, 24, 22],
      ],
      near: [40, -16, 74, 10],
    },
    kw: 'เกม ไพ่ ป๊อกเด้ง pok deng เสื่อ เบาะ โต๊ะ',
  },
  {
    id: 'legacy-dummy-set',
    th: 'วงดัมมี่ (แคร่ไม้ไผ่)',
    en: 'dummy cot (bamboo bed)',
    cat: 'boardgame',
    kind: 'stand',
    w: 98,
    h: 46,
    own: own(cotUrl, 98, 46),
    feet: [[1, 44, 96, 40]],
    gameSet: {
      game: 'dummy',
      name: 'วงดัมมี่',
      // the four places along the cot's front (a table of fewer seats uses the first ones)
      seats: [17, 39, 61, 83].map((dx, i) => ({ seat: i, face: 'up' as const, at: [dx, -2] as [number, number] })),
    },
    kw: 'เกม ไพ่ ดัมมี่ dummy แคร่ ไม้ไผ่',
  },
  {
    id: 'legacy-fan',
    th: 'พัดลมตั้งพื้น',
    en: 'standing fan',
    cat: 'deco',
    kind: 'stand',
    w: 16,
    h: 26,
    own: own(fanUrl, 32, 26),
    // two pictures side by side (the blades as a plus, then as a cross); a fan someone placed before it was retired
    // stands still on the first one, because an animation keeps the whole map repainting
    feet: [],
    kw: 'ลม ใบพัด เย็น',
  },
].map((d) => ({ x: 0, y: 0, ...d }) as DecorItem);
const stageCache = new Map<string, DecorItem>();
/**
 * The item as a placed piece looks right now: a growing tree gets the size and picture of its stage, everything
 * else is returned as is. `at` is when it was planted (left out = fully grown). Results are cached, so the same
 * stage gives the same object.
 */
export function decorAs(d: DecorItem, at: number | undefined, now?: number): DecorItem {
  // (the clock is read only for a piece that grows: the map asks this for every piece on every frame)
  if (!d.grow || d.sized) return d;
  const stage = growStage(at, now ?? decorNow());
  const key = `${d.id}|${stage}`;
  let r = stageCache.get(key);
  if (!r) {
    const [w, h] = TREE_SIZE[d.grow]![stage - 1]!;
    r = { ...d, w, h, stage };
    stageCache.set(key, r);
  }
  return r;
}

// the trees that grow come first: they are the ones people ask about, and the grid draws the head of the list first
// everything that may lie on a desk top draws over the desk (the `top` flag), whatever the catalog says
/** The atlas rectangle of a catalog piece, for the board sets' table and chair. */
const atlasPic = (id: string) => {
  const d = (catalog.items as DecorItem[]).find((i) => i.id === id)!;
  return { x: d.x, y: d.y, w: d.w, h: d.h };
};
const SET_PICS = { table: atlasPic('table-wood'), chair: atlasPic('chair-side-dark') };
/** The three board-game sets: a table with a board on it and a chair each side, one piece, 74 x 42 px. */
const BOARD_ITEMS: DecorItem[] = BOARD_SETS.map((s) => ({
  id: s.id,
  th: s.th,
  en: s.en,
  cat: 'boardgame' as const,
  kind: 'stand' as const,
  x: 0,
  y: 0,
  w: SET.w,
  h: SET.h,
  boardSet: s.game,
  feet: SET_FEET,
  kw: 'เกม กระดาน โต๊ะ board game เก้าอี้ chess checkers xo makruk หมากรุก',
}));
/** The หาสายลับ set (a sofa corner round a coffee table, 8 seats, 94 x 82 px): one piece, drawn by art/spy-set.ts. */
const SPY_ITEM: DecorItem = {
  id: 'spy-set',
  th: 'โต๊ะหาสายลับ (8 ที่นั่ง)',
  en: 'Spy game sofa set',
  cat: 'boardgame',
  kind: 'stand',
  x: 0,
  y: 0,
  w: SPY.w,
  h: SPY.h,
  boardSet: 'spy',
  tagUp: SPY_TAG_UP,
  feet: SPY_FEET,
  kw: 'เกม หาสายลับ สายลับ spy โซฟา โต๊ะ ปาร์ตี้ ไพ่',
};
const CATALOG = (catalog.items as DecorItem[]).map((d) =>
  deskTopWidth(d.id) !== undefined && !d.top ? { ...d, top: true } : d,
);
export const DECOR: DecorItem[] = [
  ...GROW_ITEMS,
  ...SIZED_ITEMS,
  ...STATIC_TREES,
  ...CAR_ITEMS,
  ...SPACE_ITEMS,
  ...BOARD_ITEMS,
  SPY_ITEM,
  ...CATALOG,
  ...LEGACY_ITEMS,
];
export const DECOR_BY_ID: Map<string, DecorItem> = new Map(DECOR.map((d) => [d.id, d]));

// ---- the pack pieces (Modern Farm, Modern Exteriors): lists and sheets that load when they are needed ---------------------------
// tangwong-art/tools/pack_items.py cuts them: one sheet and one list (pack/<group>.json) per group. The lists are separate chunks,
// loaded when a house has one of the group's pieces or the decorate panel opens, so the player bundle carries none of them; the
// house server has the same sizes in packages/protocol/src/pack/<group>.json (the web client never loads the server's size table:
// apps/web/test/pack-items.test.ts checks that the two agree).
/** A group's pieces all start with its prefix. */
const PACK_PREFIX: Record<string, string> = {
  'farm-props': 'fm-',
  'farm-crops': 'fc-',
  'farm-fences': 'ff-',
  'crop-growth': 'tree-crop-',
  animals: 'an-',
  'animated-props': 'ap-',
  'city-props': 'cp-',
  'garage-sales': 'gs-',
  villas: 'vl-',
  worksite: 'ws-',
  shopping: 'sh-',
  vehicles: 'vh-',
  camping: 'ca-',
  'hotel-hospital': 'hh-',
  school: 'sc-',
  pool: 'pl-',
  police: 'po-',
  'office-ex': 'of-',
  garden: 'ga-',
  'fire-station': 'fs-',
  graveyard: 'gv-',
  station: 'st-',
  beach: 'bc-',
  'post-office': 'pt-',
  military: 'mb-',
  houses: 'hs-',
};
const PACK_KW: Record<string, string> = {
  'farm-props': 'ฟาร์ม farm',
  'farm-crops': 'ฟาร์ม พืช ผัก ผลไม้ farm crop',
  'farm-fences': 'ฟาร์ม รั้ว fence',
  animals: 'สัตว์ เลี้ยง animal pet ฟาร์ม',
};
/** [id, x, y, w, h, flags (s stands · f flat · n stands, blocks nothing), th, en, category] */
/** (animals add the other ways round as [x, y, w, h] each) */
type PackRow = [
  string,
  number,
  number,
  number,
  number,
  string,
  string,
  string,
  string,
  [number, number, number, number][]?,
];
const PACK_LISTS = import.meta.glob('./pack/*.json') as Record<
  string,
  () => Promise<{ default: { sheet: [number, number]; theme?: [string, string]; items: PackRow[] } }>
>;
const packSheet = (gid: string): string => new URL(`./pack/${gid}.png`, import.meta.url).href;
const packLoads = new Map<string, Promise<void>>();
const packOf = (id: string): string | undefined => Object.keys(PACK_PREFIX).find((g) => id.startsWith(PACK_PREFIX[g]!));
/** True when one of these items is a pack piece whose group has not loaded yet. */
export const packsMissing = (ids: Iterable<string>): boolean => {
  for (const id of ids) {
    const g = packOf(id);
    if (g && !DECOR_BY_ID.has(id) && !packLoads.has(g)) return true;
  }
  return false;
};
/** A picture file by name: Vite turns the template into one asset URL for each file under the folder (no chunk of its own). */
const cropFile = (name: string): string => new URL(`./trees/${name}.png`, import.meta.url).href;
/** The crops that grow (cabbage to zucchini): four pictures each, a list of their own. */
async function loadCropGrowth(): Promise<void> {
  const { default: g } = (await PACK_LISTS['./pack/crop-growth.json']!()) as unknown as {
    default: { kinds: GrowKindRow[] };
  };
  for (const k of g.kinds) {
    TREE_URLS[k.id] = [1, 2, 3, 4].map((n) => cropFile(`${k.id}-${n}`));
    TREE_SIZE[k.id] = k.sizes as [number, number][];
  }
  for (const d of [...growItems(g.kinds), ...sizedItems(g.kinds)]) {
    if (DECOR_BY_ID.has(d.id)) continue;
    DECOR.push(d);
    DECOR_BY_ID.set(d.id, d);
  }
}
function loadPack(gid: string): Promise<void> {
  let job = packLoads.get(gid);
  if (!job) {
    job = (async () => {
      if (gid === 'crop-growth') return loadCropGrowth();
      const { default: g } = await PACK_LISTS[`./pack/${gid}.json`]!();
      const src = packSheet(gid);
      const own = { src, w: g.sheet[0], h: g.sheet[1] };
      for (const [id, x, y, w, h, fl, th, en, cat, views] of g.items) {
        if (DECOR_BY_ID.has(id)) continue;
        const d: DecorItem = {
          id,
          th,
          en,
          cat: cat as DecorCat,
          kind: fl === 'f' ? 'floor' : 'stand',
          x,
          y,
          w,
          h,
          own,
          kw: g.theme ? `${g.theme[0]} ${g.theme[1]}` : PACK_KW[gid],
        };
        if (fl === 'n') d.feet = [];
        if (/^ap-(park|spring)-swing-/.test(id)) {
          // eight frames side by side; the park swing seats two, the spring horse one
          d.anim = { frames: 8, ms: 110 };
          d.swing = id.startsWith('ap-park') ? 2 : 1;
          d.use = 'sit';
        }
        if (views?.length) d.turns = views.map(([vx, vy, vw, vh]) => ({ x: vx, y: vy, w: vw, h: vh }));
        DECOR.push(d);
        DECOR_BY_ID.set(id, d);
      }
    })();
    packLoads.set(gid, job);
    // a failed load (offline, a missing chunk) may be tried again later
    job.catch(() => packLoads.delete(gid));
  }
  return job;
}
/** Load the groups these items belong to, or every group when none are named (the decorate panel lists them all). */
export function ensurePacks(ids?: Iterable<string>): Promise<void> {
  const groups = new Set<string>();
  if (!ids) for (const g of Object.keys(PACK_PREFIX)) groups.add(g);
  else
    for (const id of ids) {
      const g = packOf(id);
      if (g) groups.add(g);
    }
  return Promise.all([...groups].map(loadPack)).then(() => undefined);
}
export const DECOR_CATS: Record<DecorCat, string> = {
  boardgame: 'เกมกระดาน',
  vehicle: 'รถ',
  furniture: 'เฟอร์นิเจอร์',
  seat: 'ที่นั่ง',
  light: 'ไฟ',
  plant: 'ต้นไม้',
  rug: 'พรม',
  wall: 'ติดผนัง',
  deco: 'ของตกแต่ง',
  bedroom: 'ห้องนอน',
  bath: 'ห้องน้ำ',
  kitchen: 'ครัว',
  office: 'ออฟฟิศ',
  school: 'โรงเรียน/ห้องสมุด',
  music: 'ดนตรี',
  sport: 'กีฬา/ฟิตเนส',
  art: 'ศิลปะ',
  festival: 'เทศกาล',
  shop: 'ร้านค้า',
  medical: 'โรงพยาบาล',
  studio: 'สตูดิโอ',
  museum: 'พิพิธภัณฑ์',
  toy: 'ของเล่น/เกม',
  jail: 'ห้องขัง/สนามยิง',
  farm: 'ฟาร์ม',
  animal: 'สัตว์',
  city: 'เมืองและถนน',
  camp: 'แคมป์',
  beach: 'ชายหาดและสระน้ำ',
  grave: 'สุสาน',
  station: 'สถานีรถไฟ',
  military: 'ฐานทัพ',
  building: 'อาคารและบ้าน',
  garden: 'สวนและวิลล่า',
  crop: 'พืชผลและเมล็ด',
  craft: 'งานฝีมือและเวิร์กช็อป',
  pet: 'ของสัตว์เลี้ยง',
  fence: 'รั้วและประตู',
};
export const DECOR_CREDIT = 'ภาพของแต่งบ้าน: LimeZu (limezu.itch.io)';

/** Items nobody can place any more (pieces already placed still draw). */
const RETIRED: ReadonlySet<string> = new Set(['legacy-fan']);

const fold = (s: string) => s.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();

/** Items whose Thai or English name (or category) contains every word typed, best matches first. */
export function searchDecor(q: string, cat?: DecorCat): DecorItem[] {
  const words = fold(q).split(' ').filter(Boolean);
  const pickable = DECOR.filter((d) => !RETIRED.has(d.id));
  const list = cat ? pickable.filter((d) => d.cat === cat) : pickable;
  if (!words.length) return [...list];
  const scored: [DecorItem, number][] = [];
  for (const d of list) {
    const th = fold(d.th);
    const en = fold(d.en);
    const hay = `${th} ${en} ${d.id} ${fold(DECOR_CATS[d.cat])} ${d.cat} ${d.kw ? fold(d.kw) : ''}`;
    if (!words.every((w) => hay.includes(w))) continue;
    // a name that starts with what was typed ranks first
    const q0 = words.join(' ');
    scored.push([d, th.startsWith(q0) || en.startsWith(q0) ? 0 : th.includes(q0) || en.includes(q0) ? 1 : 2]);
  }
  return scored.sort((a, b) => a[1] - b[1]).map(([d]) => d);
}

let atlas: Promise<HTMLImageElement> | null = null;
/** The atlas once it has loaded (the board sets are drawn from it). */
let atlasImg: HTMLImageElement | null = null;
/** The atlas image, loaded once. Rejects when it is missing (a build without the bought pack). */
export function loadDecor(): Promise<HTMLImageElement> {
  atlas ??= new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => {
      atlasImg = img;
      ok(img);
    };
    img.onerror = () => {
      atlas = null;
      fail(new Error('decor atlas missing'));
    };
    img.src = catalog.atlas;
  });
  return atlas;
}

/** The size a placed piece is drawn at: a stretch table with its own w/h, else the picture's size. */
export function decorSize(d: DecorItem, turn = 0, w?: number, h?: number): { w: number; h: number } {
  const p = decorPic(d, turn);
  return d.stretch && w && h ? { w, h } : { w: p.w, h: p.h };
}

/** What a board-game set shows: the position string of its table while a game runs (left out = an empty board). */
export interface SetLive {
  pos?: string | null;
  pair?: ChessPair;
  /** The spy set: which seats have a card in front of them (bit i = seat i), and which part to draw (default both). */
  cards?: number;
  layer?: SpyLayer;
}

/** The spy set's picture: its LimeZu pieces come from the atlas, the stretched table by `stretchCanvas`. */
function spyPicture(img: HTMLImageElement, live?: SetLive): HTMLCanvasElement {
  return spySetCanvas(
    (g, id: SpyPieceId, x, base, flip, sw, sh) => drawDecor(g, img, DECOR_BY_ID.get(id)!, x, base, 0, !!flip, sw, sh),
    live?.layer,
    live?.cards,
  );
}

/** Draw an item with its bottom-left corner at (x, base), like the map's other props. */
export function drawDecor(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  d: DecorItem,
  x: number,
  base: number,
  turn = 0,
  flip = false,
  sw?: number,
  sh?: number,
  live?: SetLive,
  frame = 0,
) {
  if (d.boardSet === 'spy') {
    g.drawImage(spyPicture(img, live), x, base - SPY.h);
    return;
  }
  if (d.boardSet) {
    g.drawImage(setCanvas(d.boardSet, img, SET_PICS, live?.pos, live?.pair), x, base - SET.h);
    return;
  }
  if (d.grow) {
    const im = treeImage(d.grow, d.sized ? sizedStage(turn) : (d.stage ?? GROW_STAGES));
    if (!im.complete || !im.naturalWidth) return;
    if (!flip) g.drawImage(im, x, base - im.naturalHeight);
    else {
      g.save();
      g.translate(x + im.naturalWidth, base - im.naturalHeight);
      g.scale(-1, 1);
      g.drawImage(im, 0, 0);
      g.restore();
    }
    return;
  }
  if (d.stretch && sw && sh) {
    const c = stretchCanvas(img, d, sw, sh);
    if (!flip) g.drawImage(c, x, base - sh);
    else {
      g.save();
      g.translate(x + sw, base - sh);
      g.scale(-1, 1);
      g.drawImage(c, 0, 0);
      g.restore();
    }
    return;
  }
  const p = decorPic(d, turn);
  // a piece with a picture file of its own is drawn from that file (nothing until it has loaded)
  const src = d.own ? ownImage(d)! : img;
  if (d.own && (!src.complete || !src.naturalWidth)) return;
  if (!flip) {
    g.drawImage(src, p.x + frame * p.w, p.y, p.w, p.h, x, base - p.h, p.w, p.h);
    return;
  }
  // mirrored left/right within the same box
  g.save();
  g.translate(x + p.w, base - p.h);
  g.scale(-1, 1);
  g.drawImage(src, p.x + frame * p.w, p.y, p.w, p.h, 0, 0, p.w, p.h);
  g.restore();
}

/**
 * Has the picture drawDecor draws this piece from loaded? A tree and a piece with a picture file of its own load theirs
 * on first use, and drawDecor draws nothing until then (the same arguments decide which picture that is).
 */
export function decorLoaded(d: DecorItem, turn = 0, sw?: number, sh?: number): boolean {
  if (d.boardSet) return true;
  const im = d.grow
    ? treeImage(d.grow, d.sized ? sizedStage(turn) : (d.stage ?? GROW_STAGES))
    : d.stretch && sw && sh
      ? null
      : ownImage(d);
  return !im || (im.complete && !!im.naturalWidth);
}

/** Which view of an animated piece shows at this time (0 for a piece that does not move). */
export const decorFrame = (d: DecorItem, now: number): number =>
  d.anim ? Math.floor(now / d.anim.ms) % d.anim.frames : 0;

/**
 * Part of a picture drawn again, over a sleeper (the bed's own blanket part): the rows from `rows` down, or the first
 * `cols` columns (a bed seen from the side). `flip` is the piece mirrored, so the columns are then the right ones.
 */
export function drawDecorPart(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  d: DecorItem,
  x: number,
  base: number,
  turn = 0,
  flip = false,
  part: { rows?: number; cols?: number } = {},
) {
  const p = decorPic(d, turn);
  const r = Math.max(0, Math.min(p.h, part.rows ?? 0));
  const c = Math.max(0, Math.min(p.w, part.cols ?? p.w));
  const h = p.h - r;
  if (h <= 0 || c <= 0) return;
  const top = base - p.h + r;
  if (!flip) {
    g.drawImage(img, p.x, p.y + r, c, h, x, top, c, h);
    return;
  }
  g.save();
  g.translate(x + p.w, top);
  g.scale(-1, 1);
  g.drawImage(img, p.x, p.y + r, c, h, 0, 0, c, h);
  g.restore();
}

/** The part of a standing item that blocks walking: its bottom 6 px (a "foot" the size of its width). */
export function decorSolid(
  d: DecorItem,
  x: number,
  base: number,
  turn = 0,
  sw?: number,
  sh?: number,
): [number, number, number, number] | null {
  if (d.kind !== 'stand' && !d.feet?.length) return null;
  if (d.feet) return footBox(decorSolids(d, x, base));
  const p = decorSize(d, turn, sw, sh);
  // a tree blocks only its trunk (12 x 4 at the foot, in the middle)
  if (d.grow) return [x + (p.w >> 1) - 6, base - 4, 12, 4];
  // a tall thin thing (pole, Christmas tree): only its foot in the middle
  if (d.foot && d.foot < p.w) return [x + ((p.w - d.foot) >> 1), base - 4, d.foot, Math.min(4, p.h)];
  // a desk or table blocks over its whole top, not only the 6 px at its foot (the same rule as the house's itemSolids)
  const foot = Math.min(tableBody(d.id, p.h) ?? 6, p.h);
  return [x, base - foot, p.w, foot];
}

/** Every part of a standing item that blocks walking (one box, or the pieces of a `feet` list). */
export function decorSolids(
  d: DecorItem,
  x: number,
  base: number,
  turn = 0,
  sw?: number,
  sh?: number,
): [number, number, number, number][] {
  // a flat piece is walked over, unless it names parts that block (the pok deng mat's card table)
  if (d.kind !== 'stand' && !d.feet?.length) return [];
  if (d.feet) return d.feet.map(([dx, up, w, h]) => [x + dx, base - up, w, h]);
  const f = decorSolid(d, x, base, turn, sw, sh);
  return f ? [f] : [];
}
/** The box around a list of rectangles, or null for none. */
function footBox(list: [number, number, number, number][]): [number, number, number, number] | null {
  if (!list.length) return null;
  const x0 = Math.min(...list.map((r) => r[0]));
  const y0 = Math.min(...list.map((r) => r[1]));
  const x1 = Math.max(...list.map((r) => r[0] + r[2]));
  const y1 = Math.max(...list.map((r) => r[1] + r[3]));
  return [x0, y0, x1 - x0, y1 - y0];
}

/** CSS for showing an item as a picture (catalog tiles): background from the atlas at a whole-pixel scale. */
const setTiles = new Map<string, string>();
export function decorStyle(d: DecorItem, scale: number): Record<string, string> {
  if (d.boardSet) {
    let url = setTiles.get(d.id);
    if (!url && atlasImg) {
      url = (d.boardSet === 'spy' ? spyPicture(atlasImg) : setCanvas(d.boardSet, atlasImg, SET_PICS)).toDataURL();
      setTiles.set(d.id, url);
    }
    return {
      width: `${d.w * scale}px`,
      height: `${d.h * scale}px`,
      backgroundImage: url ? `url(${url})` : 'none',
      backgroundSize: '100% 100%',
      imageRendering: 'pixelated',
    };
  }
  if (d.grow)
    return {
      width: `${d.w * scale}px`,
      height: `${d.h * scale}px`,
      backgroundImage: `url(${TREE_URLS[d.grow]![GROW_STAGES - 1]})`,
      backgroundSize: '100% 100%',
      imageRendering: 'pixelated',
    };
  if (d.own)
    return {
      width: `${d.w * scale}px`,
      height: `${d.h * scale}px`,
      backgroundImage: `url(${d.own.src})`,
      backgroundPosition: `-${d.x * scale}px -${d.y * scale}px`,
      backgroundSize: `${d.own.w * scale}px ${d.own.h * scale}px`,
      imageRendering: 'pixelated',
    };
  return {
    width: `${d.w * scale}px`,
    height: `${d.h * scale}px`,
    backgroundImage: `url(${catalog.atlas})`,
    backgroundPosition: `-${d.x * scale}px -${d.y * scale}px`,
    backgroundSize: `${ATLAS_W * scale}px ${ATLAS_H * scale}px`,
    imageRendering: 'pixelated',
  };
}

// ---- stretchable tables --------------------------------------------------------------------------------
/** 9-slice borders of the office tables: 8 px corners, a 6-row front edge with the legs, a 12 px tile that repeats. */
const ST = { l: 8, r: 8, t: 8, b: 6, tile: 12 };
// STRETCH_MIN / STRETCH_MAX (shared with the server) are re-exported at the top; the corners must fit in the minimum.
const stretchCache = new Map<string, HTMLCanvasElement>();

/**
 * A stretchable table drawn at w x h from its picture in the atlas: the corners (with the legs) stay as drawn,
 * the edges and the top repeat a tile from the middle, which keeps the pack's 2-pixel textures seamless.
 */
export function stretchCanvas(img: HTMLImageElement, d: DecorItem, w: number, h: number): HTMLCanvasElement {
  const key = `${d.id}|${w}|${h}`;
  const hit = stretchCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return c;
  const { l, r, t, b, tile } = ST;
  const W = d.w;
  const H = d.h;
  const cx = Math.floor((W - tile) / 2);
  const cy = t + Math.floor((H - t - b - tile) / 2);
  const part = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => {
    for (let y = 0; y < dh; y += sh)
      for (let x = 0; x < dw; x += sw) {
        const cw = Math.min(sw, dw - x);
        const ch = Math.min(sh, dh - y);
        g.drawImage(img, d.x + sx, d.y + sy, cw, ch, dx + x, dy + y, cw, ch);
      }
  };
  const mw = w - l - r;
  const mh = h - t - b;
  part(0, 0, l, t, 0, 0, l, t);
  part(W - r, 0, r, t, w - r, 0, r, t);
  part(0, H - b, l, b, 0, h - b, l, b);
  part(W - r, H - b, r, b, w - r, h - b, r, b);
  part(cx, 0, tile, t, l, 0, mw, t);
  part(cx, H - b, tile, b, l, h - b, mw, b);
  part(0, cy, l, tile, 0, t, l, mh);
  part(W - r, cy, r, tile, w - r, t, r, mh);
  part(cx, cy, tile, tile, l, t, mw, mh);
  stretchCache.set(key, c);
  return c;
}
