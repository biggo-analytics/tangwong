// Ready-made rooms ("ห้องพร้อมใช้"): one tap places a room with its floor, walls, doors and furniture, all in one
// transaction. The house server and the web client both read this one list, so they always agree on what a template
// is and whether it fits. The templates follow the approved mockup (apps/web/rooms-pilot.html) with real catalog items
// (apps/web/src/art/decor.json): after placing, every piece is ordinary furniture that can be moved or deleted.
//
// The list is self-contained on purpose: the server does not know the catalog, so each piece carries the picture size
// and kind it was authored with (a web test checks them against the catalog). Positions are map px measured from the
// top-left corner of the room's footprint to the bottom-left of the picture (the same anchor as decor.x / decor.y).
import {
  type Anchor,
  type Check,
  checkCorridor,
  checkLand,
  checkRoom,
  checkWall,
  type connectedPlots,
  derive,
  doorwayProbe,
  faceOf,
  type Layout,
  type LayoutReason,
  MAX_DOORS,
  orphanDoors,
  overlaps,
  plotsJoined,
  type Room,
  sharedEdge,
  TILE,
  type TileRect,
  toggleDoor,
  withoutOrphanDoors,
} from './layout';
import { MAP_SPAWN, type MapVersion, mapOf } from './map';

export type PrefabKind = 'stand' | 'floor' | 'wall';
export interface PrefabPiece {
  item: string;
  dx: number;
  dy: number;
  /** The picture's size (art px) and kind as in the catalog. */
  w: number;
  h: number;
  kind: PrefabKind;
  /** Which picture (a seat's facing) and whether it is mirrored; default 0 / false. */
  turn?: number;
  flip?: boolean;
  /** Stands on another piece (a monitor on a desk): allowed to overlap it. */
  on?: boolean;
}
export interface Prefab {
  id: string;
  name: string;
  /** One line about what is in it. */
  sub: string;
  /** A private room: it can have an owner (the plate on its door, a lock, knocking). */
  private?: boolean;
  /** A meeting room: it works like the house's built-in one (own board, chat, lock and knock, stand-up, seats, card). */
  meeting?: boolean;
  /** Walking in turns the visitor's mic off (the bathroom). */
  autoMute?: boolean;
  /** Footprint in tiles, walls included. */
  w: number;
  h: number;
  /** Style ids of the floor and walls (see the rooms atlas). */
  floor: number;
  wall: number;
  /** Doors in the room's own walls, in tiles from the footprint's top-left corner. */
  doors: TileRect[];
  /** Interior walls (partitions), in tiles from the footprint's top-left corner. */
  walls: TileRect[];
  /** Furniture, in the order it is placed (a piece that stands on another comes after it). */
  pieces: PrefabPiece[];
}

export const PREFAB_ID = /^[a-z0-9-]{1,24}$/;

/** The PC sets that lie on a desk top (the catalog's picture sizes). */
const PC_SET: Record<string, PrefabPiece> = {
  'pc-setup-1': { item: 'pc-setup-1', dx: 0, dy: 0, w: 36, h: 26, kind: 'stand', on: true },
  'pc-setup-2': { item: 'pc-setup-2', dx: 0, dy: 0, w: 42, h: 23, kind: 'stand', on: true },
  'pc-setup-3': { item: 'pc-setup-3', dx: 0, dy: 0, w: 36, h: 26, kind: 'stand', on: true },
  'pc-printer-setup': { item: 'pc-printer-setup', dx: 0, dy: 0, w: 37, h: 23, kind: 'stand', on: true },
  'pc-printer-setup-2': { item: 'pc-printer-setup-2', dx: 0, dy: 0, w: 37, h: 23, kind: 'stand', on: true },
};

export const PREFABS: readonly Prefab[] = [
  {
    id: 'office-8',
    name: 'ออฟฟิศ 8 ที่นั่ง',
    sub: 'โต๊ะทำงาน 8 ตัว ไวท์บอร์ด ตู้ขายขนม ตู้กดน้ำ เครื่องพิมพ์ และโซฟานั่งรอ',
    w: 19,
    h: 14,
    floor: 5,
    wall: 1,
    doors: [{ x: 7, y: 13, w: 2, h: 1 }],
    walls: [],
    pieces: [
      // desks and PC sets as in the first mockup (whole LimeZu sets on whole wide desks), each desk a little different
      { item: 'desk-wide-cream', dx: 20, dy: 104, w: 41, h: 23, kind: 'stand' },
      { item: 'desk-wide-beige', dx: 72, dy: 104, w: 41, h: 23, kind: 'stand' },
      { item: 'desk-wide-white', dx: 132, dy: 104, w: 41, h: 23, kind: 'stand' },
      { item: 'desk-wide-beige', dx: 185, dy: 104, w: 41, h: 23, kind: 'stand' },
      { item: 'desk-wide-beige', dx: 20, dy: 163, w: 41, h: 23, kind: 'stand' },
      { item: 'desk-wide-cream', dx: 72, dy: 163, w: 41, h: 23, kind: 'stand' },
      { item: 'desk-wide-beige', dx: 132, dy: 163, w: 41, h: 23, kind: 'stand' },
      { item: 'desk-wide-white', dx: 185, dy: 163, w: 41, h: 23, kind: 'stand' },
      // the PC sets lie on the desk top (drawn over the desk through TOP_BIAS)
      { item: 'pc-setup-1', dx: 22, dy: 92, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'pc-setup-2', dx: 72, dy: 92, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'pc-printer-setup', dx: 134, dy: 92, w: 37, h: 23, kind: 'stand', on: true },
      { item: 'pc-setup-3', dx: 187, dy: 92, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'pc-setup-2', dx: 20, dy: 151, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'pc-printer-setup-2', dx: 74, dy: 151, w: 37, h: 23, kind: 'stand', on: true },
      { item: 'pc-setup-2', dx: 132, dy: 151, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'pc-setup-1', dx: 187, dy: 151, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 32, dy: 121, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-orange', dx: 84, dy: 121, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-grey', dx: 144, dy: 121, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-orange', dx: 197, dy: 121, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-orange', dx: 32, dy: 180, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-grey', dx: 84, dy: 180, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-grey', dx: 144, dy: 180, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-orange', dx: 197, dy: 180, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'plant-office', dx: 19, dy: 51, w: 16, h: 28, kind: 'stand' },
      { item: 'chart-board', dx: 56, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'office-shelf', dx: 90, dy: 51, w: 30, h: 30, kind: 'stand' },
      { item: 'team-photo', dx: 134, dy: 26, w: 24, h: 20, kind: 'wall' },
      { item: 'pie-board', dx: 170, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'art-red', dx: 216, dy: 25, w: 14, h: 17, kind: 'wall' },
      { item: 'vending', dx: 235, dy: 62, w: 23, h: 34, kind: 'stand' },
      { item: 'water-cooler', dx: 262, dy: 59, w: 14, h: 30, kind: 'stand' },
      { item: 'printer-desk-3', dx: 237, dy: 131, w: 26, h: 27, kind: 'stand' },
      { item: 'drawer-blue-tall', dx: 266, dy: 130, w: 15, h: 22, kind: 'stand' },
      { item: 'sofa-grey', dx: 229, dy: 199, w: 31, h: 24, kind: 'stand' },
      { item: 'plant-office', dx: 270, dy: 206, w: 16, h: 28, kind: 'stand' },
      { item: 'plant-office', dx: 19, dy: 202, w: 16, h: 28, kind: 'stand' },
    ],
  },
  {
    id: 'private-work',
    private: true,
    name: 'ห้องส่วนตัว (ทำงาน)',
    sub: 'โต๊ะทำงานประจำ ชั้นหนังสือ ตู้เอกสาร และมุมโซฟาอ่านหนังสือ',
    w: 11,
    h: 10,
    floor: 0,
    wall: 0,
    doors: [{ x: 4, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'window-wood', dx: 40, dy: 23, w: 25, h: 20, kind: 'wall' },
      { item: 'sea-picture', dx: 82, dy: 22, w: 30, h: 16, kind: 'wall' },
      { item: 'desk-wide-beige', dx: 40, dy: 85, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 40, dy: 73, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 52, dy: 102, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'bookshelf', dx: 106, dy: 62, w: 32, h: 34, kind: 'stand' },
      { item: 'plant-office-small', dx: 147, dy: 66, w: 12, h: 26, kind: 'stand' },
      { item: 'drawer-blue-tall', dx: 19, dy: 69, w: 15, h: 22, kind: 'stand' },
      { item: 'rug-gold-big', dx: 83, dy: 138, w: 60, h: 40, kind: 'floor' },
      { item: 'sofa-grey', dx: 98, dy: 133, w: 31, h: 24, kind: 'stand' },
      { item: 'floor-lamp-white', dx: 144, dy: 133, w: 15, h: 34, kind: 'stand' },
      { item: 'plant-office', dx: 19, dy: 142, w: 16, h: 28, kind: 'stand' },
    ],
  },
  {
    id: 'private-rest',
    private: true,
    name: 'ห้องส่วนตัว (พักผ่อน)',
    sub: 'เตียงนอน ตู้ข้างเตียง ตู้เสื้อผ้า โซฟา และพรม',
    w: 11,
    h: 10,
    floor: 6,
    wall: 6,
    doors: [{ x: 4, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'string-lights', dx: 22, dy: 13, w: 27, h: 10, kind: 'wall' },
      { item: 'window-wood', dx: 76, dy: 26, w: 25, h: 20, kind: 'wall' },
      { item: 'bed-grey-blue', dx: 21, dy: 71, w: 36, h: 25, kind: 'stand' },
      { item: 'nightstand', dx: 58, dy: 64, w: 16, h: 20, kind: 'stand' },
      { item: 'lamp-cream', dx: 60, dy: 50, w: 12, h: 16, kind: 'stand', on: true },
      { item: 'wardrobe-wide-white', dx: 112, dy: 72, w: 31, h: 36, kind: 'stand' },
      { item: 'rug-navy-square', dx: 104, dy: 138, w: 30, h: 30, kind: 'floor' },
      { item: 'sofa-grey', dx: 105, dy: 124, w: 31, h: 24, kind: 'stand' },
      { item: 'plant-small', dx: 142, dy: 139, w: 18, h: 31, kind: 'stand' },
      { item: 'floor-lamp-white', dx: 144, dy: 99, w: 15, h: 34, kind: 'stand' },
    ],
  },
  {
    id: 'private-suite',
    private: true,
    name: 'ห้องส่วนตัว (ทำงาน + พักผ่อน)',
    sub: 'ห้องสำหรับ 1 คน ผนังกั้นมุมทำงานกับมุมนอน มีทางเดินเชื่อม โต๊ะ ชั้นหนังสือ เตียง ตู้เสื้อผ้า และโซฟาทั้งสองฝั่ง',
    w: 21,
    h: 10,
    floor: 0,
    wall: 0,
    // one door to the corridor on the work side; the partition (tile 10) stops short of the south wall: the doorway
    doors: [{ x: 4, y: 9, w: 2, h: 1 }],
    walls: [{ x: 10, y: 2, w: 1, h: 5 }],
    pieces: [
      { item: 'window-wood', dx: 40, dy: 23, w: 25, h: 20, kind: 'wall' },
      { item: 'sea-picture', dx: 82, dy: 22, w: 30, h: 16, kind: 'wall' },
      { item: 'desk-wide-beige', dx: 40, dy: 85, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 40, dy: 73, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 52, dy: 102, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'bookshelf', dx: 106, dy: 62, w: 32, h: 34, kind: 'stand' },
      { item: 'plant-office-small', dx: 147, dy: 66, w: 12, h: 26, kind: 'stand' },
      { item: 'drawer-blue-tall', dx: 19, dy: 69, w: 15, h: 22, kind: 'stand' },
      { item: 'rug-gold-big', dx: 81, dy: 138, w: 60, h: 40, kind: 'floor' },
      { item: 'sofa-grey', dx: 96, dy: 133, w: 31, h: 24, kind: 'stand' },
      { item: 'floor-lamp-white', dx: 38, dy: 142, w: 15, h: 34, kind: 'stand' },
      { item: 'plant-office', dx: 19, dy: 142, w: 16, h: 28, kind: 'stand' },
      // the rest half: the private-rest layout, 10 tiles (160 px) to the right
      { item: 'string-lights', dx: 182, dy: 13, w: 27, h: 10, kind: 'wall' },
      { item: 'window-wood', dx: 236, dy: 26, w: 25, h: 20, kind: 'wall' },
      { item: 'bed-grey-blue', dx: 181, dy: 71, w: 36, h: 25, kind: 'stand' },
      { item: 'nightstand', dx: 218, dy: 64, w: 16, h: 20, kind: 'stand' },
      { item: 'lamp-cream', dx: 220, dy: 50, w: 12, h: 16, kind: 'stand', on: true },
      { item: 'wardrobe-wide-white', dx: 272, dy: 72, w: 31, h: 36, kind: 'stand' },
      { item: 'rug-navy-square', dx: 264, dy: 138, w: 30, h: 30, kind: 'floor' },
      { item: 'sofa-grey', dx: 265, dy: 124, w: 31, h: 24, kind: 'stand' },
      { item: 'plant-small', dx: 302, dy: 139, w: 18, h: 31, kind: 'stand' },
      { item: 'floor-lamp-white', dx: 304, dy: 99, w: 15, h: 34, kind: 'stand' },
    ],
  },
  {
    id: 'pantry',
    name: 'แพนทรี',
    sub: 'โต๊ะอาหาร 2 ตัว นั่งได้ 8 คน มีตู้เย็น 2 ขนาด อ่างล้างจาน เคาน์เตอร์ เครื่องผสมอาหาร เครื่องปิ้งขนมปัง น้ำดื่ม ตู้กดน้ำ และตู้แช่',
    w: 14,
    h: 10,
    floor: 1,
    wall: 8,
    doors: [{ x: 6, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'fridge-white-tall', dx: 21, dy: 56, w: 16, h: 36, kind: 'stand' },
      { item: 'fridge-double-steel', dx: 40, dy: 58, w: 29, h: 36, kind: 'stand' },
      { item: 'counter-wood-drawer', dx: 70, dy: 56, w: 29, h: 14, kind: 'stand' },
      { item: 'counter-wood-drawer', dx: 99, dy: 56, w: 29, h: 14, kind: 'stand' },
      { item: 'counter-wood-drawer', dx: 129, dy: 56, w: 29, h: 14, kind: 'stand' },
      // on the counters: separate pieces that lie on the counter top (drawn over it, see TOP_BIAS)
      { item: 'sink-basin-top', dx: 73, dy: 51, w: 24, h: 14, kind: 'stand', on: true },
      { item: 'mixer', dx: 102, dy: 47, w: 15, h: 15, kind: 'stand', on: true },
      { item: 'water-bottles', dx: 118, dy: 48, w: 11, h: 18, kind: 'stand', on: true },
      { item: 'toaster-grey', dx: 138, dy: 47, w: 13, h: 11, kind: 'stand', on: true },
      { item: 'water-cooler', dx: 162, dy: 59, w: 14, h: 30, kind: 'stand' },
      { item: 'vending-snack', dx: 182, dy: 59, w: 18, h: 23, kind: 'stand' },
      { item: 'hang-utensils-rack', dx: 112, dy: 24, w: 32, h: 14, kind: 'wall' },
      { item: 'picture-forest', dx: 166, dy: 21, w: 21, h: 13, kind: 'wall' },
      { item: 'dining-table-long-light-a', dx: 40, dy: 109, w: 30, h: 21, kind: 'stand' },
      { item: 'dining-table-long-light-b', dx: 40, dy: 130, w: 30, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 27, dy: 110, w: 13, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 70, dy: 110, w: 13, h: 21, kind: 'stand', flip: true },
      { item: 'chair-side-red', dx: 27, dy: 127, w: 13, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 70, dy: 127, w: 13, h: 21, kind: 'stand', flip: true },
      { item: 'dining-table-long-light-a', dx: 141, dy: 109, w: 30, h: 21, kind: 'stand' },
      { item: 'dining-table-long-light-b', dx: 141, dy: 130, w: 30, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 128, dy: 110, w: 13, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 171, dy: 110, w: 13, h: 21, kind: 'stand', flip: true },
      { item: 'chair-side-red', dx: 128, dy: 127, w: 13, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 171, dy: 127, w: 13, h: 21, kind: 'stand', flip: true },
      // food on the tables: separate pieces that sit on the table top (they draw over the table, see TOP_BIAS)
      { item: 'dish-veg', dx: 41, dy: 104, w: 13, h: 11, kind: 'stand', on: true },
      { item: 'dish-fry', dx: 56, dy: 104, w: 14, h: 12, kind: 'stand', on: true },
      { item: 'dish-salad', dx: 45, dy: 120, w: 12, h: 11, kind: 'stand', on: true },
      { item: 'dish-pizza', dx: 57, dy: 121, w: 12, h: 10, kind: 'stand', on: true },
      { item: 'dish-fire', dx: 142, dy: 104, w: 14, h: 12, kind: 'stand', on: true },
      { item: 'dish-veg', dx: 157, dy: 104, w: 13, h: 11, kind: 'stand', on: true },
      { item: 'dish-curry', dx: 146, dy: 120, w: 12, h: 10, kind: 'stand', on: true },
      { item: 'dish-rice', dx: 157, dy: 121, w: 13, h: 10, kind: 'stand', on: true },
      { item: 'plant-office', dx: 190, dy: 142, w: 16, h: 28, kind: 'stand' },
    ],
  },
  {
    id: 'meeting',
    name: 'ห้องประชุม',
    meeting: true,
    sub: 'โต๊ะประชุมยาวพร้อมเก้าอี้ 8 ตัว ไวท์บอร์ด และโซฟานั่งรอ',
    w: 14,
    h: 14,
    floor: 5,
    wall: 1,
    doors: [{ x: 6, y: 13, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'blank-board', dx: 60, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'chart-board', dx: 134, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'plant-office', dx: 19, dy: 66, w: 16, h: 28, kind: 'stand' },
      { item: 'plant-office', dx: 189, dy: 66, w: 16, h: 28, kind: 'stand' },
      { item: 'meeting-table', dx: 66, dy: 126, w: 46, h: 39, kind: 'stand' },
      { item: 'meeting-table', dx: 112, dy: 126, w: 46, h: 39, kind: 'stand' },
      ...[70, 94, 118, 142].map(
        (dx): PrefabPiece => ({ item: 'office-chair-grey', dx, dy: 88, w: 16, h: 23, kind: 'stand', turn: 0 }),
      ),
      ...[70, 94, 118, 142].map(
        (dx): PrefabPiece => ({ item: 'office-chair-grey', dx, dy: 152, w: 16, h: 21, kind: 'stand', turn: 2 }),
      ),
      { item: 'sofa-grey', dx: 160, dy: 204, w: 31, h: 24, kind: 'stand' },
      { item: 'water-cooler', dx: 19, dy: 204, w: 14, h: 30, kind: 'stand' },
    ],
  },
  {
    id: 'bath',
    name: 'ห้องน้ำ',
    autoMute: true,
    sub: 'ห้องสุขาบานกระจก 3 ห้อง แยกจากอ่างล้างมือ มีกระจก ถังขยะ และพรมเช็ดเท้า',
    w: 11,
    h: 8,
    floor: 3,
    wall: 4,
    doors: [{ x: 4, y: 7, w: 2, h: 1 }],
    // one partition remains, between the stalls and the basin (the stall picture has its own dividers)
    walls: [{ x: 6, y: 2, w: 1, h: 3 }],
    pieces: [
      { item: 'toilet-stalls-3', dx: 22, dy: 64, w: 61, h: 51, kind: 'stand' },
      { item: 'sink-vanity-mirror-2', dx: 114, dy: 66, w: 31, h: 34, kind: 'stand' },
      { item: 'bin-grey', dx: 147, dy: 108, w: 12, h: 13, kind: 'stand' },
      { item: 'doormat-beige', dx: 66, dy: 110, w: 29, h: 15, kind: 'floor' },
      { item: 'plant-office-small', dx: 20, dy: 110, w: 12, h: 26, kind: 'stand' },
    ],
  },
  // Smaller variants of the ready-made rooms for the shared-wall plan 'compact-c'. Same
  // furniture, set closer; each footprint (walls included) is noted with its floor (tiles inside the walls). Every
  // default (south) door keeps its clear 2-tile lane; the plan's own doors (on the side walls, or in a shared wall) are
  // in the plan, and the furniture also stays clear of those.
  {
    // 8 x 7: floor 6 x 4
    id: 'private-c',
    private: true,
    name: 'ห้องส่วนตัว (เล็ก)',
    sub: 'ห้องส่วนตัวขนาดเล็ก โต๊ะทำงาน และชั้นหนังสือ',
    w: 8,
    h: 7,
    floor: 0,
    wall: 0,
    doors: [{ x: 3, y: 6, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'window-wood', dx: 24, dy: 23, w: 25, h: 20, kind: 'wall' },
      { item: 'sea-picture', dx: 66, dy: 22, w: 30, h: 16, kind: 'wall' },
      { item: 'desk-wide-beige', dx: 68, dy: 62, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 68, dy: 50, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 80, dy: 79, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'bookshelf', dx: 17, dy: 64, w: 32, h: 34, kind: 'stand' },
    ],
  },
  {
    // 8 x 9: floor 6 x 6, the same room with a sofa corner
    id: 'private-cl',
    private: true,
    name: 'ห้องส่วนตัว (เล็ก มุมโซฟา)',
    sub: 'ห้องส่วนตัวขนาดเล็ก โต๊ะทำงาน ชั้นหนังสือ และมุมโซฟา',
    w: 8,
    h: 9,
    floor: 0,
    wall: 0,
    doors: [{ x: 3, y: 8, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'window-wood', dx: 24, dy: 23, w: 25, h: 20, kind: 'wall' },
      { item: 'sea-picture', dx: 66, dy: 22, w: 30, h: 16, kind: 'wall' },
      { item: 'desk-wide-beige', dx: 68, dy: 62, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 68, dy: 50, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 80, dy: 79, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'bookshelf', dx: 17, dy: 64, w: 32, h: 34, kind: 'stand' },
      { item: 'rug-gold-big', dx: 52, dy: 126, w: 60, h: 40, kind: 'floor' },
      { item: 'sofa-grey', dx: 80, dy: 119, w: 31, h: 24, kind: 'stand' },
      { item: 'plant-office', dx: 19, dy: 126, w: 16, h: 28, kind: 'stand' },
    ],
  },
  {
    // 17 x 10: floor 15 x 7, 8 desks in two rows (the west column and the south door's lane stay free), a vending
    // machine and a water cooler
    id: 'office-c',
    name: 'ออฟฟิศ 8 ที่นั่ง (เล็ก)',
    sub: 'โต๊ะทำงาน 8 ตัว ไวท์บอร์ด ตู้ขายขนม และตู้กดน้ำ จัดชิดกัน',
    w: 17,
    h: 10,
    floor: 5,
    wall: 1,
    doors: [{ x: 14, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      ...[36, 82, 128, 174].flatMap((dx, i): PrefabPiece[] => [
        { item: i % 2 ? 'desk-wide-cream' : 'desk-wide-beige', dx, dy: 75, w: 41, h: 23, kind: 'stand' },
        { item: i % 2 ? 'desk-wide-white' : 'desk-wide-beige', dx, dy: 125, w: 41, h: 23, kind: 'stand' },
        {
          ...PC_SET[['pc-setup-1', 'pc-setup-2', 'pc-printer-setup', 'pc-setup-3'][i]!]!,
          dx: dx + (i === 1 ? 0 : 2),
          dy: 63,
        },
        {
          ...PC_SET[['pc-setup-2', 'pc-printer-setup-2', 'pc-setup-2', 'pc-setup-1'][i]!]!,
          dx: dx + (i === 0 || i === 2 ? 0 : 2),
          dy: 113,
        },
        {
          item: i % 2 ? 'office-chair-orange' : 'office-chair-grey',
          dx: dx + 12,
          dy: 92,
          w: 16,
          h: 21,
          kind: 'stand',
          turn: 2,
        },
        {
          item: i % 2 ? 'office-chair-grey' : 'office-chair-orange',
          dx: dx + 12,
          dy: 142,
          w: 16,
          h: 21,
          kind: 'stand',
          turn: 2,
        },
      ]),
      { item: 'chart-board', dx: 40, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'team-photo', dx: 100, dy: 26, w: 24, h: 20, kind: 'wall' },
      { item: 'pie-board', dx: 140, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'art-red', dx: 196, dy: 25, w: 14, h: 17, kind: 'wall' },
      { item: 'vending', dx: 228, dy: 62, w: 23, h: 34, kind: 'stand' },
      { item: 'water-cooler', dx: 232, dy: 96, w: 14, h: 30, kind: 'stand' },
    ],
  },
  {
    // 10 x 9: floor 8 x 6, one long table with 8 chairs (the west column stays free for the doors)
    id: 'meeting-c',
    name: 'ห้องประชุม (เล็ก)',
    meeting: true,
    sub: 'โต๊ะประชุมยาวพร้อมเก้าอี้ 8 ตัว และไวท์บอร์ด',
    w: 10,
    h: 9,
    floor: 5,
    wall: 1,
    doors: [{ x: 1, y: 8, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'blank-board', dx: 54, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'chart-board', dx: 96, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'meeting-table', dx: 50, dy: 102, w: 46, h: 39, kind: 'stand' },
      { item: 'meeting-table', dx: 96, dy: 102, w: 46, h: 39, kind: 'stand' },
      ...[54, 78, 102, 126].map(
        (dx): PrefabPiece => ({ item: 'office-chair-grey', dx, dy: 64, w: 16, h: 23, kind: 'stand', turn: 0 }),
      ),
      ...[54, 78, 102, 126].map(
        (dx): PrefabPiece => ({ item: 'office-chair-grey', dx, dy: 128, w: 16, h: 21, kind: 'stand', turn: 2 }),
      ),
    ],
  },
  {
    // 10 x 8: floor 8 x 5, counters along the wall and one dining table for 4
    id: 'pantry-c',
    name: 'แพนทรี (เล็ก)',
    sub: 'โต๊ะอาหาร 4 ที่นั่ง ตู้เย็น 2 ขนาด อ่างล้างจาน เคาน์เตอร์ และตู้กดน้ำ',
    w: 10,
    h: 8,
    floor: 1,
    wall: 8,
    doors: [{ x: 1, y: 7, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'fridge-white-tall', dx: 17, dy: 56, w: 16, h: 36, kind: 'stand' },
      { item: 'fridge-double-steel', dx: 35, dy: 58, w: 29, h: 36, kind: 'stand' },
      { item: 'counter-wood-drawer', dx: 66, dy: 56, w: 29, h: 14, kind: 'stand' },
      { item: 'counter-wood-drawer', dx: 95, dy: 56, w: 29, h: 14, kind: 'stand' },
      { item: 'sink-basin-top', dx: 69, dy: 51, w: 24, h: 14, kind: 'stand', on: true },
      { item: 'mixer', dx: 98, dy: 47, w: 15, h: 15, kind: 'stand', on: true },
      { item: 'toaster-grey', dx: 112, dy: 47, w: 13, h: 11, kind: 'stand', on: true },
      { item: 'water-cooler', dx: 128, dy: 59, w: 14, h: 30, kind: 'stand' },
      { item: 'hang-utensils-rack', dx: 78, dy: 24, w: 32, h: 14, kind: 'wall' },
      { item: 'picture-forest', dx: 38, dy: 21, w: 21, h: 13, kind: 'wall' },
      { item: 'dining-table-long-light-a', dx: 78, dy: 91, w: 30, h: 21, kind: 'stand' },
      { item: 'dining-table-long-light-b', dx: 78, dy: 112, w: 30, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 65, dy: 96, w: 13, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 108, dy: 96, w: 13, h: 21, kind: 'stand', flip: true },
      { item: 'chair-side-red', dx: 65, dy: 112, w: 13, h: 21, kind: 'stand' },
      { item: 'chair-side-red', dx: 108, dy: 112, w: 13, h: 21, kind: 'stand', flip: true },
      { item: 'dish-veg', dx: 79, dy: 86, w: 13, h: 11, kind: 'stand', on: true },
      { item: 'dish-pizza', dx: 91, dy: 103, w: 12, h: 10, kind: 'stand', on: true },
    ],
  },
  {
    // 8 x 8: floor 6 x 5
    id: 'bath-c',
    name: 'ห้องน้ำ (เล็ก)',
    autoMute: true,
    sub: 'ห้องสุขา 3 ห้องบานกระจก อ่างล้างมือพร้อมกระจก ถังขยะ และพรมเช็ดเท้า',
    w: 8,
    h: 8,
    floor: 3,
    wall: 4,
    doors: [{ x: 3, y: 7, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'toilet-stalls-3', dx: 17, dy: 64, w: 61, h: 51, kind: 'stand' },
      { item: 'sink-vanity-mirror-2', dx: 80, dy: 66, w: 31, h: 34, kind: 'stand' },
      { item: 'bin-grey', dx: 98, dy: 110, w: 12, h: 13, kind: 'stand' },
      { item: 'doormat-beige', dx: 20, dy: 96, w: 29, h: 15, kind: 'floor' },
      { item: 'plant-office-small', dx: 34, dy: 110, w: 12, h: 26, kind: 'stand' },
    ],
  },
  // the farmhouse theme ("บ้านไร่"): six rooms that also make the whole house of the plan below
  {
    id: 'farm-living',
    name: 'ห้องนั่งเล่นบ้านไร่',
    sub: 'เตาผิง โซฟาแดง 4 ที่ ชั้นหนังสือ โต๊ะเล่นเกมเล็ก และกีตาร์',
    w: 16,
    h: 10,
    floor: 1,
    wall: 2,
    // the second door leads into the kitchen next door (through the shared wall)
    doors: [
      { x: 7, y: 9, w: 2, h: 1 },
      { x: 15, y: 6, w: 1, h: 2 },
    ],
    walls: [],
    pieces: [
      { item: 'window-wood', dx: 30, dy: 28, w: 25, h: 20, kind: 'wall' },
      { item: 'paint-field', dx: 66, dy: 29, w: 30, h: 23, kind: 'wall' },
      { item: 'window-wood', dx: 196, dy: 28, w: 25, h: 20, kind: 'wall' },
      { item: 'paint-wide-pond', dx: 158, dy: 29, w: 30, h: 23, kind: 'wall' },
      { item: 'garland-gold', dx: 116, dy: 24, w: 25, h: 18, kind: 'wall' },
      { item: 'bookshelf-red-tall', dx: 18, dy: 62, w: 27, h: 40, kind: 'stand' },
      { item: 'bookshelf-red-short', dx: 46, dy: 56, w: 27, h: 31, kind: 'stand' },
      { item: 'firewood-rack', dx: 94, dy: 54, w: 14, h: 14, kind: 'stand' },
      { item: 'stove-wood-brick', dx: 112, dy: 56, w: 32, h: 40, kind: 'stand' },
      { item: 'clock', dx: 148, dy: 56, w: 16, h: 37, kind: 'stand' },
      { item: 'hbookshelf-wide', dx: 178, dy: 60, w: 48, h: 40, kind: 'stand' },
      { item: 'floor-lamp-red', dx: 76, dy: 58, w: 15, h: 33, kind: 'stand' },
      { item: 'rug-green-big', dx: 108, dy: 112, w: 43, h: 28, kind: 'floor' },
      { item: 'loveseat-red', dx: 100, dy: 84, w: 22, h: 19, kind: 'stand' },
      { item: 'loveseat-red', dx: 136, dy: 84, w: 22, h: 19, kind: 'stand' },
      { item: 'low-table-wood', dx: 115, dy: 104, w: 30, h: 14, kind: 'stand' },
      { item: 'picnic-basket-1', dx: 122, dy: 98, w: 15, h: 17, kind: 'stand', on: true },
      { item: 'wing-chair-red', dx: 76, dy: 110, w: 19, h: 27, kind: 'stand' },
      { item: 'wing-chair-red', dx: 163, dy: 110, w: 19, h: 27, kind: 'stand', flip: true },
      { item: 'round-table-red', dx: 38, dy: 116, w: 24, h: 24, kind: 'stand' },
      { item: 'stool-round-brown', dx: 23, dy: 116, w: 13, h: 13, kind: 'stand' },
      { item: 'stool-round-brown', dx: 64, dy: 117, w: 13, h: 13, kind: 'stand' },
      { item: 'flower-vase-yellow', dx: 45, dy: 102, w: 9, h: 17, kind: 'stand', on: true },
      { item: 'bench-wood-long', dx: 18, dy: 142, w: 32, h: 24, kind: 'stand' },
      { item: 'plant-small', dx: 52, dy: 142, w: 18, h: 31, kind: 'stand' },
      { item: 'guitar-acoustic', dx: 226, dy: 58, w: 13, h: 29, kind: 'stand' },
      { item: 'plant-ficus', dx: 226, dy: 142, w: 14, h: 29, kind: 'stand' },
      { item: 'sideboard', dx: 178, dy: 142, w: 30, h: 18, kind: 'stand' },
      { item: 'radio-grey', dx: 186, dy: 132, w: 15, h: 14, kind: 'stand', on: true },
    ],
  },
  {
    id: 'farm-kitchen',
    name: 'ครัวบ้านไร่',
    sub: 'โต๊ะยาว 8 ที่ เตาอบ อ่างล้างจาน ตู้เย็น ตู้จาน และลังผัก',
    w: 14,
    h: 10,
    floor: 8,
    wall: 8,
    doors: [{ x: 9, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'fridge-white-tall', dx: 18, dy: 56, w: 16, h: 36, kind: 'stand' },
      { item: 'counter-wood-drawer', dx: 35, dy: 56, w: 29, h: 14, kind: 'stand' },
      { item: 'stove-oven', dx: 64, dy: 57, w: 16, h: 28, kind: 'stand' },
      { item: 'counter-wood-sink', dx: 80, dy: 56, w: 29, h: 14, kind: 'stand' },
      { item: 'counter-wood-drawer', dx: 109, dy: 56, w: 29, h: 14, kind: 'stand' },
      { item: 'range-hood', dx: 64, dy: 26, w: 16, h: 15, kind: 'wall' },
      { item: 'hang-utensils-rack', dx: 30, dy: 24, w: 32, h: 14, kind: 'wall' },
      { item: 'window-wood', dx: 82, dy: 27, w: 25, h: 20, kind: 'wall' },
      { item: 'wall-cabinet-2', dx: 112, dy: 25, w: 35, h: 17, kind: 'wall' },
      { item: 'spice-shelf-wood', dx: 152, dy: 24, w: 27, h: 12, kind: 'wall' },
      { item: 'kettle', dx: 38, dy: 47, w: 15, h: 17, kind: 'stand', on: true },
      { item: 'bread-loaf', dx: 52, dy: 47, w: 13, h: 11, kind: 'stand', on: true },
      { item: 'fruit-basket', dx: 122, dy: 48, w: 14, h: 18, kind: 'stand', on: true },
      { item: 'cabinet-glass-low', dx: 140, dy: 58, w: 27, h: 32, kind: 'stand' },
      { item: 'crates-items', dx: 182, dy: 56, w: 26, h: 23, kind: 'stand' },
      { item: 'table-wood', dx: 62, dy: 112, w: 46, h: 39, kind: 'stand' },
      { item: 'table-wood', dx: 108, dy: 112, w: 46, h: 39, kind: 'stand' },
      { item: 'chair-wood', dx: 68, dy: 78, w: 12, h: 22, kind: 'stand' },
      { item: 'chair-wood', dx: 88, dy: 78, w: 12, h: 22, kind: 'stand' },
      { item: 'chair-wood', dx: 114, dy: 78, w: 12, h: 22, kind: 'stand' },
      { item: 'chair-wood', dx: 134, dy: 78, w: 12, h: 22, kind: 'stand' },
      { item: 'stool-round-brown', dx: 68, dy: 126, w: 13, h: 13, kind: 'stand' },
      { item: 'stool-round-brown', dx: 88, dy: 126, w: 13, h: 13, kind: 'stand' },
      { item: 'stool-round-brown', dx: 114, dy: 126, w: 13, h: 13, kind: 'stand' },
      { item: 'stool-round-brown', dx: 131, dy: 126, w: 13, h: 13, kind: 'stand' },
      { item: 'dish-salad', dx: 68, dy: 98, w: 12, h: 11, kind: 'stand', on: true },
      { item: 'dish-veg', dx: 89, dy: 102, w: 13, h: 11, kind: 'stand', on: true },
      { item: 'bread-tray-1', dx: 101, dy: 97, w: 15, h: 12, kind: 'stand', on: true },
      { item: 'dish-pizza', dx: 118, dy: 101, w: 12, h: 10, kind: 'stand', on: true },
      { item: 'flower-vase-yellow', dx: 138, dy: 99, w: 9, h: 17, kind: 'stand', on: true },
      { item: 'basket-veg', dx: 190, dy: 84, w: 14, h: 16, kind: 'stand' },
      { item: 'basket-veg-3', dx: 175, dy: 86, w: 14, h: 16, kind: 'stand' },
      { item: 'crate-peppers', dx: 178, dy: 142, w: 28, h: 23, kind: 'stand' },
      { item: 'plant-big', dx: 36, dy: 142, w: 14, h: 23, kind: 'stand' },
      { item: 'doormat-brown-long', dx: 146, dy: 143, w: 29, h: 15, kind: 'floor' },
      { item: 'nightstand-wood-sunflower', dx: 18, dy: 142, w: 15, h: 27, kind: 'stand' },
    ],
  },
  {
    id: 'farm-bath',
    name: 'ห้องน้ำบ้านไร่',
    autoMute: true,
    sub: 'ห้องสุขา 3 ห้อง อ่างล้างมือไม้ อ่างอาบน้ำ และชั้นผ้าเช็ดตัว',
    w: 8,
    h: 10,
    floor: 3,
    wall: 8,
    doors: [{ x: 3, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'toilet-stalls-3', dx: 17, dy: 64, w: 61, h: 51, kind: 'stand' },
      { item: 'sink-vanity-mirror', dx: 80, dy: 66, w: 31, h: 34, kind: 'stand' },
      { item: 'bathtub-white', dx: 82, dy: 112, w: 29, h: 25, kind: 'stand' },
      { item: 'bathmat-checks', dx: 52, dy: 106, w: 26, h: 18, kind: 'floor' },
      { item: 'towel-shelf', dx: 18, dy: 112, w: 28, h: 34, kind: 'stand' },
      { item: 'washer-basket', dx: 18, dy: 142, w: 16, h: 34, kind: 'stand' },
      { item: 'plant-small', dx: 93, dy: 142, w: 18, h: 31, kind: 'stand' },
    ],
  },
  {
    id: 'farm-office',
    name: 'ห้องทำงานบ้านไร่',
    sub: 'โต๊ะทำงาน 8 ตัว กระดานดำ ชั้นหนังสือ ตู้กดน้ำ และเครื่องพิมพ์',
    w: 17,
    h: 11,
    floor: 0,
    wall: 0,
    doors: [
      { x: 7, y: 0, w: 2, h: 2 },
      { x: 16, y: 6, w: 1, h: 2 },
    ],
    walls: [],
    pieces: [
      { item: 'window-wood', dx: 22, dy: 28, w: 25, h: 20, kind: 'wall' },
      { item: 'blackboard', dx: 53, dy: 28, w: 28, h: 23, kind: 'wall' },
      { item: 'window-wood', dx: 160, dy: 28, w: 25, h: 20, kind: 'wall' },
      { item: 'chart-board', dx: 194, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'paint-sunflowers', dx: 236, dy: 27, w: 14, h: 20, kind: 'wall' },
      { item: 'plant-small', dx: 18, dy: 58, w: 18, h: 31, kind: 'stand' },
      { item: 'hbookshelf-2', dx: 84, dy: 60, w: 27, h: 40, kind: 'stand' },
      { item: 'water-cooler', dx: 146, dy: 58, w: 14, h: 30, kind: 'stand' },
      { item: 'plant-ficus', dx: 240, dy: 58, w: 14, h: 29, kind: 'stand' },
      { item: 'desk-wide-cream', dx: 20, dy: 92, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-1', dx: 22, dy: 80, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 32, dy: 109, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-beige', dx: 66, dy: 92, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 66, dy: 80, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 78, dy: 109, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-beige', dx: 150, dy: 92, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 150, dy: 80, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 162, dy: 109, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-cream', dx: 196, dy: 92, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-3', dx: 198, dy: 80, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 208, dy: 109, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-beige', dx: 20, dy: 140, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 20, dy: 128, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 32, dy: 157, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-cream', dx: 66, dy: 140, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-printer-setup', dx: 68, dy: 128, w: 37, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 78, dy: 157, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-cream', dx: 150, dy: 140, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-3', dx: 152, dy: 130, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 162, dy: 157, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-beige', dx: 196, dy: 140, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 196, dy: 128, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 208, dy: 157, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'rug-carved', dx: 113, dy: 130, w: 30, h: 30, kind: 'floor' },
      { item: 'printer-desk-3', dx: 116, dy: 158, w: 26, h: 27, kind: 'stand' },
    ],
  },
  {
    id: 'farm-meeting',
    name: 'ห้องประชุมบ้านไร่',
    meeting: true,
    sub: 'โต๊ะไม้ยาว เก้าอี้ 8 ตัว กระดานดำ และมุมกาแฟ',
    w: 10,
    h: 11,
    floor: 1,
    wall: 2,
    doors: [{ x: 0, y: 5, w: 1, h: 2 }],
    walls: [],
    pieces: [
      { item: 'window-orange-hosp', dx: 20, dy: 27, w: 24, h: 17, kind: 'wall' },
      { item: 'blackboard', dx: 50, dy: 28, w: 28, h: 23, kind: 'wall' },
      { item: 'chart-board', dx: 82, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'window-orange-hosp', dx: 117, dy: 27, w: 24, h: 17, kind: 'wall' },
      { item: 'table-wood', dx: 40, dy: 112, w: 46, h: 39, kind: 'stand' },
      { item: 'table-wood', dx: 86, dy: 112, w: 46, h: 39, kind: 'stand' },
      { item: 'laptop-open', dx: 50, dy: 99, w: 13, h: 21, kind: 'stand', on: true },
      { item: 'fruit-basket', dx: 78, dy: 100, w: 14, h: 18, kind: 'stand', on: true },
      { item: 'laptop-open', dx: 104, dy: 99, w: 13, h: 21, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 44, dy: 76, w: 16, h: 23, kind: 'stand' },
      { item: 'office-chair-orange', dx: 66, dy: 76, w: 16, h: 23, kind: 'stand' },
      { item: 'office-chair-orange', dx: 90, dy: 76, w: 16, h: 23, kind: 'stand' },
      { item: 'office-chair-orange', dx: 112, dy: 76, w: 16, h: 23, kind: 'stand' },
      { item: 'office-chair-orange', dx: 44, dy: 130, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-orange', dx: 66, dy: 130, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-orange', dx: 90, dy: 130, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-orange', dx: 112, dy: 130, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'sideboard', dx: 18, dy: 158, w: 30, h: 18, kind: 'stand' },
      { item: 'espresso-1', dx: 20, dy: 148, w: 14, h: 19, kind: 'stand', on: true },
      { item: 'kettle', dx: 33, dy: 147, w: 15, h: 17, kind: 'stand', on: true },
      { item: 'plant-small', dx: 124, dy: 158, w: 18, h: 31, kind: 'stand' },
      { item: 'floor-lamp-red', dx: 20, dy: 62, w: 15, h: 33, kind: 'stand' },
      { item: 'plant-ficus', dx: 128, dy: 60, w: 14, h: 29, kind: 'stand' },
    ],
  },
  {
    id: 'farm-private',
    name: 'ห้องส่วนตัวบ้านไร่',
    private: true,
    sub: 'โต๊ะคอม เตียง ตู้เสื้อผ้า และเก้าอี้อ่านหนังสือ',
    w: 8,
    h: 11,
    floor: 0,
    wall: 0,
    doors: [{ x: 3, y: 0, w: 2, h: 2 }],
    walls: [],
    pieces: [
      { item: 'frame-leaf', dx: 26, dy: 24, w: 10, h: 13, kind: 'wall' },
      { item: 'window-wood', dx: 86, dy: 27, w: 25, h: 20, kind: 'wall' },
      { item: 'hbookshelf-1', dx: 18, dy: 56, w: 27, h: 31, kind: 'stand' },
      { item: 'wardrobe', dx: 85, dy: 64, w: 27, h: 39, kind: 'stand' },
      { item: 'desk-wide-cream', dx: 18, dy: 100, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-1', dx: 20, dy: 90, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-orange', dx: 30, dy: 117, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'rug-brown-round', dx: 74, dy: 110, w: 30, h: 28, kind: 'floor' },
      { item: 'armchair-round-yellow', dx: 76, dy: 104, w: 20, h: 24, kind: 'stand' },
      { item: 'floor-lamp-red', dx: 97, dy: 104, w: 15, h: 33, kind: 'stand' },
      { item: 'bed-tan', dx: 74, dy: 156, w: 36, h: 25, kind: 'stand' },
      { item: 'nightstand-wood-sunflower', dx: 58, dy: 156, w: 15, h: 27, kind: 'stand' },
      { item: 'cream-cabinet', dx: 18, dy: 158, w: 27, h: 23, kind: 'stand' },
      { item: 'flower-vase-yellow', dx: 27, dy: 144, w: 9, h: 17, kind: 'stand', on: true },
    ],
  },
  // the space theme ("อวกาศ"): six rooms that also make the whole house of the plan below
  {
    id: 'space-living',
    name: 'ห้องพักลูกเรือ',
    sub: 'หน้าต่างอวกาศบานใหญ่ โซฟา เก้าอี้ไข่ ตู้เกม และตู้กาแฟ',
    w: 17,
    h: 10,
    floor: 26,
    wall: 9,
    doors: [{ x: 8, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'space-porthole-planet', dx: 38, dy: 29, w: 24, h: 24, kind: 'wall' },
      { item: 'space-window-space', dx: 100, dy: 30, w: 92, h: 25, kind: 'wall' },
      { item: 'poster-space', dx: 196, dy: 24, w: 44, h: 15, kind: 'wall' },
      { item: 'arcade-1', dx: 18, dy: 62, w: 16, h: 35, kind: 'stand' },
      { item: 'bookshelf-white', dx: 38, dy: 62, w: 32, h: 34, kind: 'stand' },
      { item: 'space-alien-plant', dx: 74, dy: 64, w: 24, h: 46, kind: 'stand' },
      { item: 'robot-statue', dx: 180, dy: 58, w: 15, h: 21, kind: 'stand' },
      { item: 'coffee-vending-1', dx: 202, dy: 62, w: 23, h: 33, kind: 'stand' },
      { item: 'vending-snacks', dx: 230, dy: 62, w: 25, h: 34, kind: 'stand' },
      { item: 'space-rug-galaxy', dx: 94, dy: 122, w: 84, h: 52, kind: 'floor' },
      { item: 'sofa-dark', dx: 102, dy: 84, w: 31, h: 24, kind: 'stand' },
      { item: 'sofa-dark', dx: 138, dy: 84, w: 31, h: 24, kind: 'stand' },
      { item: 'space-pod-chair-pink', dx: 70, dy: 112, w: 22, h: 24, kind: 'stand' },
      { item: 'space-pod-chair-teal', dx: 178, dy: 112, w: 22, h: 24, kind: 'stand' },
      { item: 'table-glass', dx: 126, dy: 108, w: 20, h: 18, kind: 'stand' },
      { item: 'space-telescope', dx: 18, dy: 120, w: 30, h: 38, kind: 'stand' },
      { item: 'beanbag-sport-blue', dx: 24, dy: 142, w: 19, h: 17, kind: 'stand' },
      { item: 'beanbag-sport-pink', dx: 50, dy: 142, w: 19, h: 17, kind: 'stand' },
      { item: 'beanbag-grey', dx: 78, dy: 142, w: 16, h: 18, kind: 'stand' },
      { item: 'globe-grey', dx: 186, dy: 142, w: 13, h: 21, kind: 'stand' },
      { item: 'space-astronaut-suit', dx: 206, dy: 142, w: 24, h: 40, kind: 'stand' },
      { item: 'space-alien-plant', dx: 231, dy: 142, w: 24, h: 46, kind: 'stand' },
    ],
  },
  {
    id: 'space-meeting',
    name: 'ห้องประชุมโฮโลแกรม',
    meeting: true,
    sub: 'โต๊ะฉายดาวเคราะห์ เก้าอี้ 8 ตัว และจอ 2 จอ',
    w: 12,
    h: 10,
    floor: 25,
    wall: 9,
    doors: [{ x: 1, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'space-window-space-mid', dx: 44, dy: 30, w: 60, h: 25, kind: 'wall' },
      { item: 'wall-screen-chart', dx: 108, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'wall-screen-pie', dx: 141, dy: 28, w: 30, h: 23, kind: 'wall' },
      { item: 'space-astronaut-suit', dx: 18, dy: 64, w: 24, h: 40, kind: 'stand' },
      { item: 'server-rack', dx: 152, dy: 64, w: 23, h: 34, kind: 'stand' },
      { item: 'chair-big-black', dx: 58, dy: 78, w: 16, h: 21, kind: 'stand' },
      { item: 'chair-big-black', dx: 78, dy: 78, w: 16, h: 21, kind: 'stand' },
      { item: 'chair-big-black', dx: 118, dy: 78, w: 16, h: 21, kind: 'stand' },
      { item: 'chair-big-black', dx: 138, dy: 78, w: 16, h: 21, kind: 'stand' },
      { item: 'space-holo-table', dx: 52, dy: 130, w: 92, h: 56, kind: 'stand' },
      { item: 'office-chair-grey', dx: 66, dy: 144, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-grey', dx: 86, dy: 144, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-grey', dx: 106, dy: 144, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'office-chair-grey', dx: 126, dy: 144, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'space-alien-plant', dx: 152, dy: 142, w: 24, h: 46, kind: 'stand' },
    ],
  },
  {
    id: 'space-bath',
    name: 'ห้องน้ำสถานีอวกาศ',
    autoMute: true,
    sub: 'ห้องสุขา 3 ห้อง ฝักบัว อ่างล้างมือ และเครื่องซักผ้า',
    w: 9,
    h: 10,
    floor: 27,
    wall: 10,
    doors: [{ x: 3, y: 9, w: 2, h: 1 }],
    walls: [],
    pieces: [
      { item: 'toilet-stalls-3', dx: 17, dy: 64, w: 61, h: 51, kind: 'stand' },
      { item: 'sink-vanity-mirror-3', dx: 82, dy: 66, w: 31, h: 34, kind: 'stand' },
      { item: 'shower-cabin-2', dx: 95, dy: 112, w: 32, h: 40, kind: 'stand' },
      { item: 'bathmat-white', dx: 64, dy: 106, w: 26, h: 15, kind: 'floor' },
      { item: 'towel-shelf', dx: 18, dy: 112, w: 28, h: 34, kind: 'stand' },
      { item: 'washing-machine', dx: 18, dy: 142, w: 20, h: 29, kind: 'stand' },
      { item: 'plant-hosp-1', dx: 112, dy: 142, w: 14, h: 23, kind: 'stand' },
    ],
  },
  {
    id: 'space-office',
    name: 'ห้องควบคุมยาน',
    sub: 'โต๊ะทำงาน 6 ตัว แผงควบคุม 2 ที่นั่ง ตู้เซิร์ฟเวอร์ และเครื่องพิมพ์',
    w: 17,
    h: 11,
    floor: 27,
    wall: 9,
    doors: [
      { x: 7, y: 0, w: 2, h: 2 },
      { x: 16, y: 6, w: 1, h: 2 },
    ],
    walls: [],
    pieces: [
      { item: 'space-window-space-mid', dx: 28, dy: 30, w: 60, h: 25, kind: 'wall' },
      { item: 'space-window-space-mid', dx: 150, dy: 30, w: 60, h: 25, kind: 'wall' },
      { item: 'space-porthole-ice', dx: 222, dy: 29, w: 24, h: 24, kind: 'wall' },
      { item: 'server-rack', dx: 18, dy: 64, w: 23, h: 34, kind: 'stand' },
      { item: 'server-rack', dx: 42, dy: 64, w: 23, h: 34, kind: 'stand' },
      { item: 'space-astronaut-suit', dx: 78, dy: 64, w: 24, h: 40, kind: 'stand' },
      { item: 'water-bottle-cooler', dx: 148, dy: 58, w: 14, h: 30, kind: 'stand' },
      { item: 'robot-statue', dx: 238, dy: 56, w: 15, h: 21, kind: 'stand' },
      { item: 'desk-wide-white', dx: 20, dy: 96, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 20, dy: 84, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 32, dy: 113, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-white', dx: 66, dy: 96, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-1', dx: 68, dy: 84, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 78, dy: 113, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-white', dx: 150, dy: 86, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-3', dx: 152, dy: 74, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 162, dy: 103, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-white', dx: 196, dy: 86, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 196, dy: 74, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 208, dy: 103, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-white', dx: 20, dy: 143, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-printer-setup', dx: 22, dy: 131, w: 37, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 32, dy: 160, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'desk-wide-white', dx: 66, dy: 143, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-2', dx: 66, dy: 131, w: 42, h: 23, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 78, dy: 160, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'space-bridge-console', dx: 158, dy: 146, w: 74, h: 40, kind: 'stand' },
      { item: 'chair-big-black', dx: 174, dy: 159, w: 16, h: 21, kind: 'stand', turn: 1 },
      { item: 'chair-big-black', dx: 204, dy: 159, w: 16, h: 21, kind: 'stand', turn: 1 },
      { item: 'printer-desk-2', dx: 116, dy: 158, w: 26, h: 27, kind: 'stand' },
    ],
  },
  {
    id: 'space-private',
    name: 'ห้องส่วนตัวแคปซูล',
    private: true,
    sub: 'แคปซูลนอน โต๊ะคอม เก้าอี้ไข่ และกล้องโทรทรรศน์',
    w: 8,
    h: 11,
    floor: 29,
    wall: 6,
    doors: [{ x: 0, y: 5, w: 1, h: 2 }],
    walls: [],
    pieces: [
      { item: 'space-window-space-small', dx: 48, dy: 30, w: 34, h: 25, kind: 'wall' },
      { item: 'space-porthole-ice', dx: 86, dy: 29, w: 24, h: 24, kind: 'wall' },
      { item: 'space-sleep-pod', dx: 18, dy: 68, w: 28, h: 46, kind: 'stand' },
      { item: 'locker', dx: 52, dy: 62, w: 15, h: 31, kind: 'stand' },
      { item: 'dresser-grey', dx: 90, dy: 56, w: 15, h: 18, kind: 'stand' },
      { item: 'desk-wide-white', dx: 66, dy: 102, w: 41, h: 23, kind: 'stand' },
      { item: 'pc-setup-1', dx: 68, dy: 90, w: 36, h: 26, kind: 'stand', on: true },
      { item: 'office-chair-grey', dx: 78, dy: 119, w: 16, h: 21, kind: 'stand', turn: 2 },
      { item: 'space-rug-galaxy-small', dx: 34, dy: 156, w: 58, h: 38, kind: 'floor' },
      { item: 'space-pod-chair-teal', dx: 52, dy: 148, w: 22, h: 24, kind: 'stand' },
      { item: 'space-telescope', dx: 80, dy: 158, w: 30, h: 38, kind: 'stand' },
      { item: 'space-alien-plant', dx: 16, dy: 158, w: 24, h: 46, kind: 'stand' },
    ],
  },
  {
    id: 'space-kitchen',
    name: 'ครัวยานอวกาศ',
    sub: 'โต๊ะ 8 ที่ ตู้เย็นสองบาน เตาอบ และตู้น้ำ',
    w: 10,
    h: 11,
    floor: 28,
    wall: 9,
    doors: [{ x: 4, y: 0, w: 2, h: 2 }],
    walls: [],
    pieces: [
      { item: 'space-porthole-planet', dx: 28, dy: 29, w: 24, h: 24, kind: 'wall' },
      { item: 'range-hood', dx: 126, dy: 26, w: 16, h: 15, kind: 'wall' },
      { item: 'digit-sign', dx: 104, dy: 24, w: 15, h: 16, kind: 'wall' },
      { item: 'fridge-double-steel', dx: 17, dy: 62, w: 29, h: 36, kind: 'stand' },
      { item: 'dispenser-blue', dx: 47, dy: 58, w: 14, h: 32, kind: 'stand' },
      { item: 'oven-1', dx: 98, dy: 60, w: 28, h: 29, kind: 'stand' },
      { item: 'stove-dark', dx: 127, dy: 58, w: 16, h: 25, kind: 'stand' },
      { item: 'chair-hosp-blue', dx: 38, dy: 94, w: 14, h: 21, kind: 'stand' },
      { item: 'chair-hosp-blue', dx: 60, dy: 94, w: 14, h: 21, kind: 'stand' },
      { item: 'chair-hosp-blue', dx: 84, dy: 94, w: 14, h: 21, kind: 'stand' },
      { item: 'chair-hosp-blue', dx: 106, dy: 94, w: 14, h: 21, kind: 'stand' },
      { item: 'table-grey', dx: 34, dy: 128, w: 46, h: 39, kind: 'stand' },
      { item: 'table-grey', dx: 80, dy: 128, w: 46, h: 39, kind: 'stand' },
      { item: 'stool-bar-blue', dx: 40, dy: 144, w: 12, h: 17, kind: 'stand' },
      { item: 'stool-bar-blue', dx: 62, dy: 144, w: 12, h: 17, kind: 'stand' },
      { item: 'stool-bar-blue', dx: 86, dy: 144, w: 12, h: 17, kind: 'stand' },
      { item: 'stool-bar-blue', dx: 108, dy: 144, w: 12, h: 17, kind: 'stand' },
      { item: 'tray-food-blue', dx: 40, dy: 113, w: 15, h: 9, kind: 'stand', on: true },
      { item: 'dish-salad', dx: 62, dy: 114, w: 12, h: 11, kind: 'stand', on: true },
      { item: 'tray-food-white', dx: 84, dy: 113, w: 15, h: 9, kind: 'stand', on: true },
      { item: 'burger', dx: 106, dy: 115, w: 12, h: 13, kind: 'stand', on: true },
      { item: 'vending-drinks-2', dx: 18, dy: 159, w: 23, h: 34, kind: 'stand' },
      { item: 'plant-hosp-1', dx: 128, dy: 159, w: 14, h: 23, kind: 'stand' },
    ],
  },
];

export const prefabById = (id: string): Prefab | undefined => PREFABS.find((p) => p.id === id);

/** Place a template with its top-left tile at (x, y): the room, the walls and doors in it, and the furniture. */
export interface PrefabOp {
  t: 'room.prefab';
  prefab: string;
  x: number;
  y: number;
}

export const prefabRect = (p: Prefab, x: number, y: number): TileRect => ({ x, y, w: p.w, h: p.h });
const shift = (r: TileRect, x: number, y: number): TileRect => ({ x: r.x + x, y: r.y + y, w: r.w, h: r.h });
export const prefabWalls = (p: Prefab, x: number, y: number): TileRect[] => p.walls.map((r) => shift(r, x, y));
export const prefabDoors = (p: Prefab, x: number, y: number): TileRect[] => p.doors.map((r) => shift(r, x, y));

/** The furniture of a template placed at (x, y): where each piece goes in map px. */
export interface PlacedPiece {
  item: string;
  x: number;
  y: number;
  turn: number;
  flip: boolean;
}
export const prefabPieces = (p: Prefab, x: number, y: number, pieces = p.pieces): PlacedPiece[] =>
  pieces.map((q) => ({
    item: q.item,
    x: x * TILE + q.dx,
    y: y * TILE + q.dy,
    turn: q.turn ?? 0,
    flip: !!q.flip,
  }));

/** Id given to the room while it is only being checked. */
/** A plan's land must share at least this much edge with land that is there (a plan is not a brush stroke). */
const PLAN_TOUCH_MIN = 2;
const PENDING = 2_147_000_000;

/** Is every tile of this door already an opening made by a corridor (not by a door opened by hand)? */
function doorwayOpenBy(layout: Layout, d: TileRect, probe: typeof doorwayProbe): boolean {
  const at = probe(layout, d.x, d.y);
  for (let ty = d.y; ty < d.y + d.h; ty++)
    for (let tx = d.x; tx < d.x + d.w; tx++) if ((at(tx, ty) ?? 0) <= 0) return false;
  return true;
}

// The placement sequence, IDs, limits and refusal order are shared by preview and Worker.
const placement = { checkRoom, checkWall, checkCorridor, doorwayProbe, orphanDoors };

const same = (a: TileRect, b: TileRect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** What a checked placement adds to the layout, one room at a time (shared by single templates and whole plans). */
function placeRoom(
  layout: Layout,
  decor: readonly Anchor[],
  p: Prefab,
  x: number,
  y: number,
  doors: readonly TileRect[],
  name: string,
  seq: { n: number },
  rules: typeof placement,
  /** A plan may find its doorway already opened by a corridor left by an earlier placement. */
  openOk = false,
): { ok: true; next: Layout } | { ok: false; reason: LayoutReason } {
  const rect = prefabRect(p, x, y);
  const c = rules.checkRoom(layout, rect, decor);
  if (!c.ok) return c;
  const room: Room = { id: PENDING + ++seq.n, name, ...rect, floor: p.floor, wall: p.wall };
  let next: Layout = { ...layout, rooms: [...layout.rooms, room] };
  for (const w of prefabWalls(p, x, y)) {
    const wc = rules.checkWall(next, w, decor);
    if (!wc.ok) return wc;
    next = { ...next, walls: [...(next.walls ?? []), { id: PENDING + ++seq.n, ...w }] };
  }
  for (const d of doors) {
    const r = toggleDoor(next, d.x, d.y, rules.doorwayProbe);
    // a corridor left by an earlier placement may already have opened a doorway that covers this door: it is open, so
    // the door is satisfied (the worker still adds its own door row, which changes nothing)
    if (!r.ok && openOk && r.reason === 'door_exists' && doorwayOpenBy(next, d, rules.doorwayProbe)) continue;
    if (!r.ok) return r;
    // a door left behind in the same place (rooms deleted earlier leave their doors): it fits, so it is reused
    if (r.action === 'remove' && same(r.rect, d)) continue;
    if (r.action !== 'add' || r.rect.x !== d.x || r.rect.y !== d.y || r.rect.w !== d.w || r.rect.h !== d.h)
      return { ok: false, reason: 'door_exists' as LayoutReason };
    next = { ...next, doors: [...(next.doors ?? []), { id: PENDING + ++seq.n, ...d }] };
  }
  if ((next.doors ?? []).length > MAX_DOORS) return { ok: false, reason: 'limit' };
  return { ok: true, next };
}

/** A corridor this many tiles straight out from a wall (or nearer) draws the room's door to that wall. */
const DOOR_REACH = 4;

/** Is the 2 × 2 of floor just inside this door (template tiles) clear of partitions and of what stands on the floor? */
function laneClear(p: Prefab, d: TileRect): boolean {
  const lane =
    d.w === 2 ? { x: d.x, y: d.y === 0 ? 2 : p.h - 3, w: 2, h: 2 } : { x: d.x === 0 ? 1 : p.w - 3, y: d.y, w: 2, h: 2 };
  if (p.walls.some((w) => overlaps(w, lane))) return false;
  return !p.pieces.some(
    (q) =>
      q.kind === 'stand' &&
      !q.on &&
      q.dx < (lane.x + lane.w) * TILE &&
      q.dx + q.w > lane.x * TILE &&
      q.dy - Math.min(q.h, TILE) < (lane.y + lane.h) * TILE &&
      q.dy > lane.y * TILE,
  );
}

type Side = 'n' | 's' | 'w' | 'e';
/** The door a template offers on one wall: the one it was drawn with, else the clear spot nearest the middle. */
function doorOn(p: Prefab, side: Side): TileRect | undefined {
  const drawn = p.doors.find((d) =>
    side === 'n' ? d.y === 0 : side === 's' ? d.y === p.h - 1 : side === 'w' ? d.x === 0 : d.x === p.w - 1,
  );
  if (drawn) return drawn;
  const across = side === 'n' || side === 's';
  const first = across ? 1 : 2;
  const last = (across ? p.w : p.h) - 3;
  const middle = (first + last) / 2;
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b)
    .map((at) =>
      across
        ? { x: at, y: side === 'n' ? 0 : p.h - 1, w: 2, h: side === 'n' ? 2 : 1 }
        : { x: side === 'w' ? 0 : p.w - 1, y: at, w: 1, h: 2 },
    )
    .find((d) => laneClear(p, d));
}

/**
 * The door a ready-made room placed by itself comes with (a template's other doors only make sense inside its whole
 * plan): on the wall that faces the nearest corridor, else on the front (bottom) wall, else on the back wall when the
 * furniture leaves no way in at the front. None when a corridor already opens a doorway. In map tiles.
 */
export function defaultPrefabDoors(
  layout: Layout,
  p: Prefab,
  x: number,
  y: number,
  rules: Pick<typeof placement, 'doorwayProbe'> = placement,
): TileRect[] {
  const rect = prefabRect(p, x, y);
  const room: Room = { id: PENDING, name: p.name, ...rect, floor: p.floor, wall: p.wall };
  if (derive({ ...layout, rooms: [room], walls: [], doors: [] }).doors.length) return [];
  const next: Layout = {
    ...layout,
    rooms: [...layout.rooms, room],
    walls: [...(layout.walls ?? []), ...prefabWalls(p, x, y).map((w, i) => ({ id: PENDING + i, ...w }))],
  };
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;
  const gap = (side: Side) =>
    Math.min(
      ...layout.corridors.map((c) => {
        const across = side === 'n' || side === 's';
        if (across ? c.x >= right || c.x + c.w <= x : c.y >= bottom || c.y + c.h <= y) return Infinity;
        const g =
          side === 'n' ? y - c.y - c.h : side === 's' ? c.y - bottom : side === 'w' ? x - c.x - c.w : c.x - right;
        return g >= 0 && g <= DOOR_REACH ? g : Infinity;
      }),
      Infinity,
    );
  const sides: Side[] = ['s', 'n', 'w', 'e'];
  const facing = sides.filter((s) => gap(s) < Infinity).sort((a, b) => gap(a) - gap(b));
  const on = (list: readonly Side[]) => list.map((s) => doorOn(p, s)).filter((d) => !!d);
  const tries = [...on(facing), ...on(['s', 'n']), ...p.doors, ...on(['w', 'e'])];
  const probe = rules.doorwayProbe(next, x, y);
  const fits = (d: TileRect) => {
    const r = toggleDoor(next, d.x, d.y, () => probe);
    return r.ok && same(r.rect, d);
  };
  // a door never cuts into, or opens onto, a room that is somebody's: the next wall is tried
  const theirs = layout.rooms.filter((q) => q.owner);
  const intoOwned = (d: TileRect) => {
    const out = {
      ...d,
      x: d.x === rect.x && d.w === 1 ? d.x - 1 : d.x === right - 1 && d.w === 1 ? d.x + 1 : d.x,
      y: d.w === 1 ? d.y : d.y === rect.y ? d.y - 1 : d.y + 1,
      h: d.w === 1 ? d.h : 1,
    };
    return theirs.some((q) => overlaps(d, q) || overlaps(out, q));
  };
  const all = tries.map((d) => shift(d, x, y));
  // (no other wall left: the house refuses the placement for anybody who may not open that room)
  return [all.find((d) => fits(d) && !intoOwned(d)) ?? all.find(fits) ?? all[0]!];
}

/** The template's pieces for these doors (map tiles): a picture or window where the back wall has its door is left out. */
export function prefabPiecesFor(p: Prefab, doors: readonly TileRect[], x: number, y: number): PrefabPiece[] {
  const back = doors.map((d) => shift(d, -x, -y)).filter((d) => d.y === 0);
  return back.length ? p.pieces.filter((q) => !hungOverDoor(q, back)) : p.pieces;
}

/**
 * Can this template go here? The same rules as building by hand, all at once: the footprint is a room that fits
 * (size, land, no overlap, no furniture of the house in it), its walls and doors are allowed, and the house has room
 * for the furniture. Nothing is half placed: one failure refuses the whole thing, with the reason.
 */
export function checkPrefab(
  layout: Layout,
  decor: readonly Anchor[],
  op: PrefabOp,
  maxDecor: number,
  rules = placement,
): Check {
  layout = withoutOrphanDoors(layout, rules.orphanDoors);
  const p = prefabById(op.prefab);
  if (!p) return { ok: false, reason: 'bad_prefab' };
  if (decor.length + p.pieces.length > maxDecor) {
    // the footprint is checked first so a blocked spot says why, then the furniture limit
    const c = rules.checkRoom(layout, prefabRect(p, op.x, op.y), decor);
    return c.ok ? { ok: false, reason: 'decor_limit' } : c;
  }
  const doors = defaultPrefabDoors(layout, p, op.x, op.y, rules);
  const r = placeRoom(layout, decor, p, op.x, op.y, doors, p.name, { n: 0 }, rules);
  return r.ok ? { ok: true } : r;
}

// ---------------------------------------------------------------------------------------------------------------
// Whole plans ("ผังออฟฟิศทั้งชุด"): land, corridors and several ready-made rooms placed together at fixed spots of
// the map. The plan is the one approved in apps/web/rooms-pilot.html section 5. It is placed with exactly the same
// rules, step by step on a scratch copy of the layout, so one blocked piece refuses everything and nothing is half done.
// ---------------------------------------------------------------------------------------------------------------

export interface PlanRoom {
  prefab: string;
  /** Top-left tile of the footprint (house tiles). */
  x: number;
  y: number;
  /** The room's name when it should differ from the template's (a number for each private room). */
  name?: string;
  /** Doors in the room's own walls, used instead of the template's: a room south of a corridor opens on its north wall. */
  doors?: TileRect[];
  /** Template pieces left out of this room (items, by id). */
  without?: string[];
}
export interface Plan {
  id: string;
  name: string;
  sub: string;
  /** New land plots, in the order they are added (each touches land that is already there). */
  land: TileRect[];
  corridors: TileRect[];
  rooms: PlanRoom[];
  /** The map version of the house this plan is for (absent: v1, the first house with its built-in meeting room beside it). */
  map?: MapVersion;
  /** The floor style of the plan's corridors (absent: 0, the first floor style). */
  floor?: number;
  /** Where new arrivals stand once the plan's office is placed (map px; every map v2 plan has one: its entrance). */
  spawn?: { x: number; y: number };
  /**
   * Map v2: the plan joins the under-house into one building with it (the house's layout gets `fuse`, see FUSED_RECT): the lawn, yard,
   * fence, trees, walkway and stairs of the map are gone, and the furniture that stood there is moved inside when the plan is placed.
   */
  fuse?: boolean;
}

/**
 * The office wing. House tiles: the first house's map is 59 × 28 tiles and the meeting room stands at tiles 46 to 57.5
 * across and 6 to 20.5 down, so new land starts at tile 59 (the plan sketch drew the same pieces from tile 58; every
 * piece here is one tile to the east so the 2-tile lane between the meeting room and the office is on land that can be
 * built). One main corridor (y 22 to 24) with the office, pantry, bath and 4 private rooms above it and 4 below.
 */
// 4 private suites (21 wide) in each row, side by side
const PRIVATE_X = [110, 131, 152, 173];
// a lower room's doorway (in its north wall) faces the door of the upper room across the corridor: both at x 4..5 of the room
const NORTH_DOOR: TileRect[] = [{ x: 4, y: 0, w: 2, h: 2 }];
// map v2's plan (below): the 6 work rooms of the top row (11 wide each, side by side)
const TOP_X = [-15, -4, 7, 18, 29, 40];
const V2_PLANS: readonly Plan[] = [
  {
    id: 'office-wing',
    name: 'ผังออฟฟิศทั้งชุด',
    sub: 'วางติดห้องประชุมเดิม มีออฟฟิศ 8 ที่นั่ง แพนทรี ห้องน้ำ และห้องส่วนตัว 8 ห้อง พร้อมที่ดินและทางเดินหลักเส้นเดียว',
    land: [
      { x: 59, y: 8, w: 21, h: 18 },
      { x: 80, y: 12, w: 30, h: 14 },
      { x: 110, y: 12, w: 42, h: 14 },
      { x: 152, y: 12, w: 43, h: 14 },
      // the lower rooms and the 2 tiles of tall wall face under them (plots are at most 64 tiles on a side)
      { x: 110, y: 26, w: 42, h: 12 },
      { x: 152, y: 26, w: 43, h: 12 },
    ],
    corridors: [
      // the 2-tile lane between the meeting room and the office, then the main corridor, 4 tiles deep (the tall south
      // face of the upper rooms takes its 2 upper rows; 32 is the longest piece)
      { x: 59, y: 8, w: 2, h: 14 },
      { x: 59, y: 22, w: 32, h: 4 },
      { x: 91, y: 22, w: 32, h: 4 },
      { x: 123, y: 22, w: 32, h: 4 },
      { x: 155, y: 22, w: 32, h: 4 },
      { x: 187, y: 22, w: 8, h: 4 },
    ],
    rooms: [
      { prefab: 'office-8', x: 61, y: 8 },
      { prefab: 'pantry', x: 82, y: 12 },
      { prefab: 'bath', x: 97, y: 14 },
      ...PRIVATE_X.map((x, i): PlanRoom => ({ prefab: 'private-suite', x, y: 12, name: `ห้องส่วนตัว ${i + 1}` })),
      ...PRIVATE_X.map(
        (x, i): PlanRoom => ({
          prefab: 'private-suite',
          x,
          y: 26,
          name: `ห้องส่วนตัว ${i + 5}`,
          doors: NORTH_DOOR,
          // no window on the north wall that faces the corridor
          without: ['window-wood'],
        }),
      ),
    ],
  },
  {
    id: 'office-wing',
    map: 'v2',
    name: 'ผังออฟฟิศทั้งชุด',
    sub: 'ด้านบนมีห้องประชุมและออฟฟิศ 8 ที่นั่ง ซ้ายเป็นแพนทรี ขวาเป็นห้องน้ำ ล้อมด้วยห้องส่วนตัว 8 ห้อง ใต้ถุนอยู่ล่างสุด',
    // the junction of the corridor between the meeting room and the office and the one on the house's top edge
    spawn: { x: 336, y: -24 },
    land: [
      { x: 0, y: -4, w: 37, h: 4 },
      { x: 0, y: -18, w: 37, h: 14 },
      { x: 0, y: -32, w: 37, h: 14 },
      // the two side corridors' strips (the whole height of the block, house edge included)
      { x: -4, y: -32, w: 4, h: 60 },
      { x: 37, y: -32, w: 4, h: 60 },
      // west of the west corridor: work room 7 and the pantry; east of the east one: work room 8 and the bath
      { x: -15, y: -32, w: 11, h: 46 },
      { x: 41, y: -32, w: 11, h: 44 },
      // the pantry's strip, outside the west corridor (the pantry is 14 wide, its face is 2 rows under it)
      { x: -18, y: 2, w: 3, h: 12 },
    ],
    corridors: [
      // the side corridors, from the top corridor down to the yard level
      { x: -4, y: -18, w: 4, h: 18 },
      { x: -4, y: 0, w: 4, h: 28 },
      { x: 37, y: -18, w: 4, h: 18 },
      { x: 37, y: 0, w: 4, h: 28 },
      // the top corridor under the work rooms
      { x: -15, y: -22, w: 26, h: 4 },
      { x: 11, y: -22, w: 30, h: 4 },
      { x: 41, y: -22, w: 11, h: 4 },
      // between the meeting room and the office (the spawn corridor), and under them, on the house's top edge
      { x: 20, y: -18, w: 2, h: 14 },
      { x: 0, y: -4, w: 19, h: 4 },
      { x: 19, y: -4, w: 18, h: 4 },
    ],
    rooms: [
      { prefab: 'office-8', x: 1, y: -18 },
      { prefab: 'meeting', x: 22, y: -18 },
      // outside the side corridors, doors on the wall that faces them
      { prefab: 'pantry', x: -18, y: 2, doors: [{ x: 13, y: 6, w: 1, h: 2 }] },
      { prefab: 'bath', x: 41, y: 2, doors: [{ x: 0, y: 4, w: 1, h: 2 }] },
      ...TOP_X.map((x, i): PlanRoom => ({ prefab: 'private-work', x, y: -32, name: `ห้องส่วนตัว ${i + 1}` })),
      { prefab: 'private-work', x: -15, y: -18, name: 'ห้องส่วนตัว 7', doors: NORTH_DOOR, without: ['window-wood'] },
      { prefab: 'private-work', x: 41, y: -18, name: 'ห้องส่วนตัว 8', doors: NORTH_DOOR, without: ['window-wood'] },
    ],
  },
  // Compact idea ก. One block north of the house, 46 wide, 4 levels of rooms side by side. One central lane (x 20..22) runs
  // from the spawn up through two 4-deep cross corridors (2 rows of tall face + 2 to walk).
  {
    id: 'compact-a',
    map: 'v2',
    name: 'ผังกระชับ ก',
    sub: 'ห้องเรียงชิดกันเป็นแถว มีทางเดินกลางเส้นเดียว',
    // the foot of the central lane, on the house-edge walkway
    spawn: { x: 336, y: -24 },
    land: [{ x: -2, y: -60, w: 46, h: 60 }],
    corridors: [
      // the house-edge walkway (the spawn), the central lane, and the two cross corridors
      { x: -2, y: -4, w: 32, h: 4 },
      { x: 30, y: -4, w: 14, h: 4 },
      { x: 20, y: -50, w: 2, h: 32 },
      { x: 20, y: -18, w: 2, h: 14 },
      { x: -2, y: -22, w: 32, h: 4 },
      { x: 30, y: -22, w: 14, h: 4 },
      { x: -2, y: -50, w: 32, h: 4 },
      { x: 30, y: -50, w: 14, h: 4 },
    ],
    rooms: [
      { prefab: 'office-8', x: 1, y: -18 },
      { prefab: 'meeting', x: 22, y: -18 },
      { prefab: 'private-work', x: -2, y: -32, name: 'ห้องส่วนตัว 1' },
      { prefab: 'private-work', x: 9, y: -32, name: 'ห้องส่วนตัว 2' },
      { prefab: 'bath', x: 22, y: -30 },
      { prefab: 'private-work', x: 33, y: -32, name: 'ห้องส่วนตัว 3' },
      { prefab: 'pantry', x: 6, y: -46, doors: [{ x: 6, y: 0, w: 2, h: 2 }] },
      { prefab: 'private-work', x: 22, y: -46, name: 'ห้องส่วนตัว 4', doors: NORTH_DOOR, without: ['window-wood'] },
      { prefab: 'private-work', x: 33, y: -46, name: 'ห้องส่วนตัว 5', doors: NORTH_DOOR, without: ['window-wood'] },
      { prefab: 'private-work', x: -2, y: -60, name: 'ห้องส่วนตัว 6' },
      { prefab: 'private-work', x: 9, y: -60, name: 'ห้องส่วนตัว 7' },
      { prefab: 'private-work', x: 22, y: -60, name: 'ห้องส่วนตัว 8' },
    ],
  },
  // Compact idea ข. Rooms touch and the public ones have doors straight through the shared walls; no painted corridor at
  // all (the rows are 4 apart: 2 of tall face + 2 of bare land to walk on, and a strip of bare land on the east joins them).
  {
    id: 'compact-b',
    map: 'v2',
    name: 'ผังกระชับ ข',
    sub: 'ห้องติดกันเปิดประตูถึงกันได้ ไม่มีทางเดินปู',
    // on the bare land between the house and the first row of rooms, between the two doors of the office and the meeting room
    spawn: { x: 336, y: -24 },
    land: [{ x: 0, y: -60, w: 48, h: 60 }],
    corridors: [],
    rooms: [
      {
        prefab: 'office-8',
        x: 1,
        y: -18,
        doors: [
          { x: 7, y: 13, w: 2, h: 1 },
          { x: 18, y: 6, w: 1, h: 2 },
        ],
      },
      {
        prefab: 'meeting',
        x: 20,
        y: -18,
        doors: [
          { x: 6, y: 13, w: 2, h: 1 },
          { x: 0, y: 6, w: 1, h: 2 },
        ],
      },
      {
        prefab: 'pantry',
        x: 1,
        y: -32,
        doors: [
          { x: 6, y: 9, w: 2, h: 1 },
          { x: 13, y: 5, w: 1, h: 2 },
        ],
      },
      {
        prefab: 'bath',
        x: 15,
        y: -30,
        doors: [
          { x: 4, y: 7, w: 2, h: 1 },
          { x: 0, y: 3, w: 1, h: 2 },
        ],
      },
      { prefab: 'private-work', x: 26, y: -32, name: 'ห้องส่วนตัว 1' },
      { prefab: 'private-work', x: 1, y: -46, name: 'ห้องส่วนตัว 2' },
      { prefab: 'private-work', x: 12, y: -46, name: 'ห้องส่วนตัว 3' },
      { prefab: 'private-work', x: 23, y: -46, name: 'ห้องส่วนตัว 4' },
      { prefab: 'private-work', x: 34, y: -46, name: 'ห้องส่วนตัว 5' },
      { prefab: 'private-work', x: 1, y: -60, name: 'ห้องส่วนตัว 6' },
      { prefab: 'private-work', x: 12, y: -60, name: 'ห้องส่วนตัว 7' },
      { prefab: 'private-work', x: 23, y: -60, name: 'ห้องส่วนตัว 8' },
    ],
  },
  // What a new map v2 house starts with (ADR 0047). Rooms share walls (see sharedWall in layout.ts): one block 37 wide north of
  // the house, fused with the under-house into one building (`fuse`, see FUSED_RECT in layout.ts). Three columns: 4 small
  // private rooms (8 wide), a 2-wide hallway, a middle column (office, then meeting room and a private room, then pantry and
  // bath, 17 wide), a 2-wide hallway, 3 more private rooms. The lowest rooms' tall south face (rows 0 and 1) rests on the
  // under-house's back wall (rows 2 and 3): no lawn, no walkway between them. The office's south door stands over the
  // under-house entrance (tiles 23 and 24: the lane right of the desks, so one can walk up from it), and its east door joins the
  // right hallway. Rooms in a column share their
  // top/bottom wall (the lower room's north wall is the upper room's south wall); the two pairs in the middle column also
  // share a side wall, so four rooms meet in one tile.
  {
    id: 'compact-c',
    map: 'v2',
    fuse: true,
    name: 'ผังกระชับ ค',
    sub: 'ห้องเล็กใช้ผนังร่วมกันติดใต้ถุน มีทางเดิน 2 เส้น กว้างเส้นละ 2 ช่อง',
    // the block, and nothing else: no walkway, no empty corner (the top right is not land)
    land: [
      { x: 0, y: -25, w: 29, h: 27 },
      { x: 29, y: -19, w: 8, h: 21 },
    ],
    // inside the under-house, just below the entrance
    spawn: { x: 380, y: 100 },
    // a sandy hallway floor, apart from every room's floor
    floor: 6,
    corridors: [
      // the two hallways, down to the under-house's back wall
      { x: 8, y: -25, w: 2, h: 27 },
      { x: 27, y: -25, w: 2, h: 27 },
    ],
    rooms: [
      {
        prefab: 'office-c',
        x: 10,
        y: -10,
        doors: [
          // south: over the under-house entrance; west and east: the two hallways
          { x: 13, y: 9, w: 2, h: 1 },
          { x: 0, y: 6, w: 1, h: 2 },
          { x: 16, y: 6, w: 1, h: 2 },
        ],
      },
      {
        prefab: 'meeting-c',
        x: 10,
        y: -18,
        doors: [
          { x: 0, y: 3, w: 1, h: 2 },
          // through the wall it shares with the pantry above
          { x: 1, y: 0, w: 2, h: 2 },
        ],
      },
      { prefab: 'private-cl', x: 19, y: -18, name: 'ห้องส่วนตัว 8', doors: [{ x: 7, y: 4, w: 1, h: 2 }] },
      {
        prefab: 'pantry-c',
        x: 10,
        y: -25,
        doors: [
          { x: 0, y: 4, w: 1, h: 2 },
          // through the wall it shares with the bath
          { x: 9, y: 4, w: 1, h: 2 },
        ],
      },
      { prefab: 'bath-c', x: 19, y: -25, doors: [{ x: 7, y: 4, w: 1, h: 2 }] },
      ...[-7, -13, -19, -25].map(
        (y, i): PlanRoom => ({
          prefab: 'private-c',
          x: 0,
          y,
          name: `ห้องส่วนตัว ${i + 1}`,
          doors: [{ x: 7, y: 4, w: 1, h: 2 }],
        }),
      ),
      ...[-7, -13, -19].map(
        (y, i): PlanRoom => ({
          prefab: 'private-c',
          x: 29,
          y,
          name: `ห้องส่วนตัว ${i + 5}`,
          doors: [{ x: 0, y: 4, w: 1, h: 2 }],
        }),
      ),
    ],
  },
  // The farmhouse (map v2): one block south of the house, 44 x 50 tiles of land with a front yard. Neighbouring rooms
  // share their side walls; the door between the living room and the kitchen belongs to the living room.
  {
    id: 'farmhouse',
    map: 'v2',
    name: 'บ้านไร่',
    sub: 'บ้านทั้งหลังใต้บ้านเดิม มีห้องนั่งเล่น ครัว ห้องน้ำ ห้องทำงาน 8 โต๊ะ ห้องประชุม ห้องส่วนตัว และลานหน้าบ้าน',
    land: [{ x: 0, y: 28, w: 44, h: 50 }],
    // in front of the house, on the yard below the hallway
    spawn: { x: 352, y: 1048 },
    // a sandy hallway floor, apart from every room's floor
    floor: 6,
    corridors: [
      { x: 4, y: 43, w: 18, h: 4 },
      { x: 22, y: 43, w: 18, h: 4 },
      { x: 21, y: 45, w: 2, h: 15 },
    ],
    // the office comes first: it tells that this house has the plan (and so where people arrive)
    rooms: [
      { prefab: 'farm-office', x: 4, y: 47 },
      { prefab: 'farm-living', x: 4, y: 33 },
      { prefab: 'farm-kitchen', x: 19, y: 33 },
      { prefab: 'farm-bath', x: 32, y: 33 },
      { prefab: 'farm-meeting', x: 23, y: 47 },
      { prefab: 'farm-private', x: 32, y: 47 },
    ],
  },
  // the space theme: the same ground and hallway as the farmhouse, so a house takes one of the two. The office
  // comes first: it tells that the house has the plan (and so where people arrive)
  {
    id: 'space',
    map: 'v2',
    name: 'อวกาศ',
    sub: 'บ้านทั้งหลังใต้บ้านเดิม มีห้องพักลูกเรือ ครัว ห้องน้ำ ห้องควบคุมยาน 6 โต๊ะ ห้องประชุม ห้องส่วนตัว และทางเดินกลาง',
    land: [{ x: 0, y: 28, w: 44, h: 50 }],
    spawn: { x: 352, y: 1048 },
    floor: 30,
    corridors: [
      { x: 4, y: 43, w: 18, h: 4 },
      { x: 22, y: 43, w: 18, h: 4 },
      { x: 21, y: 45, w: 2, h: 15 },
    ],
    rooms: [
      { prefab: 'space-office', x: 4, y: 47 },
      { prefab: 'space-living', x: 4, y: 33 },
      { prefab: 'space-meeting', x: 20, y: 33 },
      { prefab: 'space-bath', x: 31, y: 33 },
      { prefab: 'space-private', x: 23, y: 47 },
      { prefab: 'space-kitchen', x: 30, y: 47 },
    ],
  },
];
/**
 * The same plans for a map v3 house (ADR 0048), which has no under-house, lawn or yard to lean on: every tile a plan needs is its own
 * land. Most plans already were (their blocks are on land of their own); three lean on the first house and change here:
 * the office wing's side corridors stop where the pantry and the bath end (they ran down to the yard) and compact-c, which was
 * built into the under-house's back wall, is no longer fused: its block gets a three-row walkway under it, in front of the office's south door,
 * where people arrive, that reaches the foot of both corridors. The farmhouse keeps only its building and a doorstep (no front yard). A house with no first house has no lawn at all: land that
 * no room or corridor covers is drawn as plain walkway floor.
 */
const BARE: Readonly<Record<string, Partial<Plan>>> = {
  'office-wing': {
    sub: 'ด้านบนมีห้องประชุมและออฟฟิศ 8 ที่นั่ง ซ้ายเป็นแพนทรี ขวาเป็นห้องน้ำ ล้อมด้วยห้องส่วนตัว 8 ห้อง',
    land: [
      { x: 0, y: -4, w: 37, h: 4 },
      { x: 0, y: -18, w: 37, h: 14 },
      { x: 0, y: -32, w: 37, h: 14 },
      { x: -4, y: -32, w: 4, h: 46 },
      { x: 37, y: -32, w: 4, h: 44 },
      { x: -15, y: -32, w: 11, h: 46 },
      { x: 41, y: -32, w: 11, h: 44 },
      { x: -18, y: 2, w: 3, h: 12 },
    ],
    corridors: [
      { x: -4, y: -18, w: 4, h: 18 },
      { x: -4, y: 0, w: 4, h: 14 },
      { x: 37, y: -18, w: 4, h: 18 },
      { x: 37, y: 0, w: 4, h: 12 },
      { x: -15, y: -22, w: 26, h: 4 },
      { x: 11, y: -22, w: 30, h: 4 },
      { x: 41, y: -22, w: 11, h: 4 },
      { x: 20, y: -18, w: 2, h: 14 },
      { x: 0, y: -4, w: 19, h: 4 },
      { x: 19, y: -4, w: 18, h: 4 },
    ],
  },
  'compact-c': {
    sub: 'ห้องเล็กใช้ผนังร่วมกัน มีทางเดิน 2 เส้น กว้างเส้นละ 2 ช่อง',
    fuse: false,
    land: [
      { x: 0, y: -25, w: 29, h: 27 },
      { x: 29, y: -19, w: 8, h: 21 },
      // the walkway under the block: three rows in front of the office's south door that reach the foot of both corridors, so the
      // way to every corridor never goes through the office (its desks leave only thin lanes)
      { x: 8, y: 2, w: 21, h: 3 },
    ],
    spawn: { x: 380, y: 48 },
  },
  // (the template's arrival stands too close to the front of the rooms for a person to move about: the middle of the hall)
  'compact-b': {
    spawn: { x: 336, y: -16 },
  },
  // only the building and its hallway, and a doorstep at the hallway's south end (no front yard, no strip above the rooms)
  farmhouse: {
    sub: 'บ้านทั้งหลัง มีห้องนั่งเล่น ครัว ห้องน้ำ ห้องทำงาน 8 โต๊ะ ห้องประชุม และห้องส่วนตัว',
    land: [
      { x: 4, y: 33, w: 36, h: 27 },
      { x: 19, y: 60, w: 6, h: 2 },
    ],
    spawn: { x: 352, y: 984 },
  },
  // the same ground and hallway as the farmhouse, so the same doorstep
  space: {
    sub: 'บ้านทั้งหลัง มีห้องพักลูกเรือ ครัว ห้องน้ำ ห้องควบคุมยาน 6 โต๊ะ ห้องประชุม ห้องส่วนตัว และทางเดินกลาง',
    land: [
      { x: 4, y: 33, w: 36, h: 27 },
      { x: 19, y: 60, w: 6, h: 2 },
    ],
    spawn: { x: 352, y: 984 },
  },
};
export const PLANS: readonly Plan[] = [
  ...V2_PLANS,
  ...V2_PLANS.filter((p) => p.map === 'v2').map((p): Plan => ({ ...p, ...BARE[p.id], map: 'v3' })),
];
/** The plan of this id for a house of this map version (v1 unless said otherwise: the plan every house had before map v2). */
export const planById = (id: string, map: MapVersion = 'v1'): Plan | undefined =>
  PLANS.find((p) => p.id === id && (p.map ?? 'v1') === map);
/** The plans a house of this map version can place. */
export const plansOf = (map: MapVersion): Plan[] => PLANS.filter((p) => (p.map ?? 'v1') === map);
/** Where new arrivals stand in a map v2 house that has the office wing (the junction of the spawn corridor and the top-edge corridor). */
export const WING_SPAWN = { x: 336, y: -24 } as const;
/**
 * The v2 plan whose office a house has (the first in PLANS order with its office standing), if any. Plans that share that office
 * (the wing and the two compact ones) are told apart by how many of their rooms stand.
 */
function wingPlanOf(layout: Pick<Layout, 'map' | 'rooms'>): Plan | undefined {
  if (mapOf(layout.map) === 'v1') return undefined;
  const stands = (r: PlanRoom) => {
    const q = planRoom(r)!.rect;
    return layout.rooms.some((x) => x.x === q.x && x.y === q.y && x.w === q.w && x.h === q.h);
  };
  const plans = plansOf(mapOf(layout.map)).filter((p) => p.spawn);
  const first = plans.find((p) => stands(p.rooms[0]!));
  if (!first) return undefined;
  const office = planRoom(first.rooms[0]!)!.rect;
  const same = plans.filter((p) => {
    const q = planRoom(p.rooms[0]!)!.rect;
    return q.x === office.x && q.y === office.y && q.w === office.w && q.h === office.h;
  });
  let best = first;
  for (const p of same) if (p.rooms.filter(stands).length > best.rooms.filter(stands).length) best = p;
  return best;
}
/** Is a plan with an entrance of a v2 house placed (its office stands where the plan puts it)? Any other house: false. */
export const hasWing = (layout: Pick<Layout, 'map' | 'rooms'>): boolean => !!wingPlanOf(layout);
/** Where a new arrival of this house stands: the entrance of the plan whose office is placed, else the map's own spawn. */
export const spawnOf = (
  layout: Pick<Layout, 'map' | 'rooms'> & { land?: readonly TileRect[] },
): { x: number; y: number } => {
  const plan = wingPlanOf(layout);
  if (plan) return { ...plan.spawn! };
  // a map v3 house whose plan is gone: the middle of its first plot
  const first = mapOf(layout.map) === 'v3' ? layout.land?.[0] : undefined;
  if (first) return { x: (first.x + first.w / 2) * TILE, y: (first.y + first.h / 2) * TILE };
  return { ...MAP_SPAWN[mapOf(layout.map)] };
};

/** One plan room made concrete: its template, footprint, name, doors, walls and furniture at their map positions. */
export interface PlanRoomPlaced {
  p: Prefab;
  rect: TileRect;
  name: string;
  doors: TileRect[];
  walls: TileRect[];
  pieces: PlacedPiece[];
}
/** A hung piece (picture, window) that would cover a doorway cut in the same wall is left out. */
const hungOverDoor = (q: PrefabPiece, doors: readonly TileRect[]) =>
  q.kind === 'wall' &&
  doors.some((d) => q.dx < (d.x + d.w) * TILE - 4 && q.dx + q.w > d.x * TILE + 4 && q.dy - q.h < (d.y + d.h) * TILE);
/** The template's pieces that stay when its doors are the plan's own (all of them unless the plan moves the doors). */
export const planPiecesOf = (p: Prefab, doors: readonly TileRect[]): PrefabPiece[] =>
  doors === p.doors ? p.pieces : p.pieces.filter((q) => !hungOverDoor(q, doors));
export function planRoom(r: PlanRoom): PlanRoomPlaced | undefined {
  const p = prefabById(r.prefab);
  if (!p) return undefined;
  const own = r.doors ?? p.doors;
  const keep = planPiecesOf(p, own).filter((q) => !r.without?.includes(q.item));
  return {
    p,
    rect: prefabRect(p, r.x, r.y),
    name: r.name ?? p.name,
    doors: own.map((d) => shift(d, r.x, r.y)),
    walls: prefabWalls(p, r.x, r.y),
    pieces: prefabPieces({ ...p, pieces: keep }, r.x, r.y),
  };
}

/**
 * The rectangles of `r` that are not covered by `covered`, as few as a row sweep gives: each row's free runs, joined
 * with the same run in the row above.
 */
function uncovered(r: TileRect, covered: readonly TileRect[]): TileRect[] {
  const out: TileRect[] = [];
  let open: TileRect[] = [];
  for (let ty = r.y; ty < r.y + r.h; ty++) {
    const runs: [number, number][] = [];
    let from: number | null = null;
    for (let tx = r.x; tx <= r.x + r.w; tx++) {
      const free = tx < r.x + r.w && !covered.some((c) => tx >= c.x && tx < c.x + c.w && ty >= c.y && ty < c.y + c.h);
      if (free && from === null) from = tx;
      if (!free && from !== null) {
        runs.push([from, tx]);
        from = null;
      }
    }
    const next: TileRect[] = [];
    for (const [a, b] of runs) {
      const up = open.find((o) => o.x === a && o.x + o.w === b && o.y + o.h === ty);
      if (up) {
        up.h++;
        next.push(up);
      } else {
        const n = { x: a, y: ty, w: b - a, h: 1 };
        out.push(n);
        next.push(n);
      }
    }
    open = next;
  }
  return out;
}

/** The rectangles of `r` that `covered` does not cover. */
export const tilesNotCovered = uncovered;

/**
 * The land the plan adds: for each of its plots, only the tiles that are not land yet (as one or more rectangles). A
 * plot that is already there adds nothing; one that is half there adds the rest. Land that overlaps is fine: only
 * rooms, corridors and furniture can be in the way.
 */
/** The plots in an order where each touches land that is there or a plot before it (the order they are added in must keep that). */
function joinOrder(existing: readonly TileRect[], land: readonly TileRect[]): TileRect[] {
  const left = [...land];
  const have = [...existing];
  const out: TileRect[] = [];
  while (left.length) {
    const i = left.findIndex((r) => have.some((p) => overlaps(r, p) || sharedEdge(r, p) >= PLAN_TOUCH_MIN));
    const [r] = left.splice(Math.max(0, i), 1);
    out.push(r!);
    have.push(r!);
  }
  return out;
}

export function planLand(layout: Layout, plan: Plan, subtract = tilesNotCovered): TileRect[] {
  const covered: TileRect[] = [...layout.land];
  const out: TileRect[] = [];
  // (a plan joining a map v3 house that has land already is added from the plot that touches it, outwards: any of its plots may be the one)
  const plots = mapOf(layout.map) === 'v3' && layout.land.length ? joinOrder(layout.land, plan.land) : plan.land;
  for (const r of plots) {
    const add = subtract(r, covered);
    out.push(...add);
    covered.push(...add);
  }
  return out;
}

export interface PlanOp {
  t: 'room.plan';
  plan: string;
  /** Tiles to move the plan from where it is drawn (map v3: a plan joins the house wherever there is room; absent: 0). */
  dx?: number;
  dy?: number;
}

/** The plan moved by (dx, dy) tiles: land, corridors, rooms and its entrance. A plan of a map v3 house is placed this way. */
export function shiftPlan(plan: Plan, dx = 0, dy = 0): Plan {
  if (!dx && !dy) return plan;
  const mv = <T extends { x: number; y: number }>(r: T): T => ({ ...r, x: r.x + dx, y: r.y + dy });
  return {
    ...plan,
    land: plan.land.map(mv),
    corridors: plan.corridors.map(mv),
    rooms: plan.rooms.map(mv),
    ...(plan.spawn ? { spawn: { x: plan.spawn.x + dx * TILE, y: plan.spawn.y + dy * TILE } } : {}),
  };
}

/** Can the whole plan go here? Land, corridors and rooms with their walls and doors, all or nothing. */
export function checkPlan(
  layout: Layout,
  decor: readonly Anchor[],
  op: PlanOp,
  maxDecor: number,
  geometry?: { connected: typeof connectedPlots; subtract: typeof tilesNotCovered; rules?: typeof placement },
): Check {
  const found = planById(op.plan, mapOf(layout.map));
  if (!found) return { ok: false, reason: 'bad_prefab' };
  // (only a house with no first house moves a plan: every other map has the one place the plan was drawn for)
  const moved = mapOf(layout.map) === 'v3' && (op.dx || op.dy);
  const plan = moved ? shiftPlan(found, op.dx, op.dy) : found;
  const seq = { n: 0 };
  const rules = geometry?.rules ?? placement;
  layout = withoutOrphanDoors(layout, rules.orphanDoors);
  // a fused plan is placed on the house as it is once fused: only the under-house building is the first house's map
  const joined = plan.fuse ? plotsJoined(layout, geometry?.connected) : null;
  if (plan.fuse) layout = { ...layout, fuse: true };
  let next = layout;
  for (const r of planLand(layout, plan, geometry?.subtract)) {
    const c = checkLand(next, r);
    if (!c.ok) return c;
    next = { ...next, land: [...next.land, { id: PENDING + ++seq.n, ...r }] };
  }
  // the land someone bought is never taken away or cut off: a plot that touched the old map's lawn side (not the building) would hang in the
  // air, so the plan is refused instead
  if (joined) {
    const after = plotsJoined(next, geometry?.connected);
    if ([...joined].some((id) => !after.has(id))) return { ok: false, reason: 'land_cut' };
  }
  for (const r of plan.corridors) {
    const c = rules.checkCorridor(next, r, decor, true);
    if (!c.ok) return c;
    next = { ...next, corridors: [...next.corridors, { id: PENDING + ++seq.n, floor: plan.floor ?? 0, ...r }] };
  }
  let pieces = 0;
  for (const pr of plan.rooms) {
    const q = planRoom(pr);
    if (!q) return { ok: false, reason: 'bad_prefab' };
    const r = placeRoom(next, decor, q.p, pr.x, pr.y, q.doors, q.name, seq, rules, true);
    if (!r.ok) return r;
    next = r.next;
    pieces += q.pieces.length;
  }
  if (decor.length + pieces > maxDecor) return { ok: false, reason: 'decor_limit' };
  return { ok: true };
}

/** The footprint that holds the whole plan (land and rooms), for the ghost's frame and where the camera goes. */
export function planBounds(plan: Plan): TileRect {
  const all = [...plan.land, ...plan.corridors, ...plan.rooms.map((r) => planRoom(r)!.rect)];
  const x0 = Math.min(...all.map((r) => r.x));
  const y0 = Math.min(...all.map((r) => r.y));
  return {
    x: x0,
    y: y0,
    w: Math.max(...all.map((r) => r.x + r.w)) - x0,
    h: Math.max(...all.map((r) => r.y + r.h)) - y0,
  };
}

/**
 * Where a whole plan can join a map v3 house: the smallest move (in tiles) that puts its box edge to edge with the land the house has, with
 * `check` (checkPlan, or the Wasm one) saying yes. The first plan of a house (no land yet) stays where it is drawn. Undefined when it fits
 * nowhere around the house.
 */
export function planOffset(
  layout: Layout,
  decor: readonly Anchor[],
  plan: Plan,
  maxDecor: number,
  check: typeof checkPlan = checkPlan,
): { dx: number; dy: number } | undefined {
  if (!layout.land.length) return { dx: 0, dy: 0 };
  const x0 = Math.min(...layout.land.map((p) => p.x));
  const y0 = Math.min(...layout.land.map((p) => p.y));
  const x1 = Math.max(...layout.land.map((p) => p.x + p.w));
  const y1 = Math.max(...layout.land.map((p) => p.y + p.h));
  const b = planBounds(plan);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const tries: { dx: number; dy: number; d: number }[] = [];
  const add = (dx: number, dy: number) => {
    const d = Math.abs(b.x + dx + b.w / 2 - cx) + Math.abs(b.y + dy + b.h / 2 - cy);
    tries.push({ dx, dy, d });
  };
  // Some plot of the plan must touch land that is there (that is how plots join): try every way a plot of the plan lies edge to edge with a
  // plot of the house. A plan that lands on a room or corridor of the house is dropped before the full check.
  const seen = new Set<string>();
  const once = (dx: number, dy: number) => {
    const k = `${dx},${dy}`;
    if (!seen.has(k)) {
      seen.add(k);
      add(dx, dy);
    }
  };
  for (const pl of layout.land)
    for (const q of plan.land) {
      for (let dy = pl.y - q.h - q.y + 1; dy <= pl.y + pl.h - q.y - 1; dy++) {
        once(pl.x + pl.w - q.x, dy);
        once(pl.x - q.w - q.x, dy);
      }
      for (let dx = pl.x - q.w - q.x + 1; dx <= pl.x + pl.w - q.x - 1; dx++) {
        once(dx, pl.y + pl.h - q.y);
        once(dx, pl.y - q.h - q.y);
      }
    }
  const spots = [...layout.rooms, ...layout.rooms.map((r) => faceOf(r)), ...layout.corridors];
  const mine = [...plan.corridors, ...plan.rooms.map((r) => planRoom(r)!.rect)];
  const moved = (r: TileRect, t: { dx: number; dy: number }) => ({ ...r, x: r.x + t.dx, y: r.y + t.dy });
  // (and its land lies beside the house's, not over it: taking the plan back later must not take land of the first one with it)
  const clear = (t: { dx: number; dy: number }) =>
    !mine.some((m) => spots.some((o) => overlaps(moved(m, t), o))) &&
    !plan.land.some((m) => layout.land.some((o) => overlaps(moved(m, t), o)));
  tries.sort((p, q) => p.d - q.d);
  for (const t of tries)
    if (clear(t) && check(layout, decor, { t: 'room.plan', plan: plan.id, dx: t.dx, dy: t.dy }, maxDecor).ok) return t;
  return undefined;
}
