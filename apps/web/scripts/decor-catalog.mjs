// Furniture and decoration picked from LimeZu "Modern Interiors" (bought, limezu.itch.io). The pack itself is
// not in this repo: `scripts/decor.mjs` reads it from LIMEZU_DIR and writes the atlas the game uses.
// Each entry: id, Thai and English names (both are searchable), a category, how it sits in the room, and the
// source file under 1_Interiors/16x16/Theme_Sorter_Singles (or a rectangle of a theme sheet, see `sheet`).
//   kind 'stand' = stands on the floor and blocks walking at its base
//   kind 'floor' = lies flat on the floor (rugs, mats); people walk over it and it draws under everyone
//   kind 'wall'  = hangs on a wall; never blocks
/** @typedef {{id: string, th: string, en: string, cat: string, kind: 'stand' | 'floor' | 'wall', src: string, turns?: string[], stretch?: boolean, use?: string, faces?: string[], foot?: number, kw?: string, top?: boolean}} DecorSource */
// `turns`: the same piece drawn facing other ways (in turning order after `src`), where the pack has them.
// Any piece can also be mirrored left/right in the game, so one side view covers both sides.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const L = (n) => `2_Living_Room_Singles/Living_Room_Singles_${n}.png`;
const C = (n) => `13_Conference_Hall_Singles/Conference_Hall_Singles_${n}.png`;
const S = (n) => `5_Classroom_and_Library_Singles/Classroom_and_Library_Singles_${n}.png`;
const D = (n) => `26_Condominium_Singles/Condominium_Singles_${n}.png`;
const J = (n) => `20_Japanese_Interiors_Singles/Japanese_Interiors_Singles_${n}.png`;
// Some "singles" in the pack are only one piece of a bigger object (half a rug, one length of a long
// shelf). Those are cut from the theme sheet instead: file under 1_Interiors/16x16/Theme_Sorter and a
// rectangle in pixels.
const sheet = (file, x, y, w, h) => `sheet:${file}#${x},${y},${w},${h}`;
// LimeZu "Modern Office" (a second bought pack): its numbered singles, or rectangles of its main sheet
const O = (n) => `office:4_Modern_Office_singles/16x16/Modern_Office_Singles_${n}.png`;
const OS = (x, y, w, h) => `office:Modern_Office_16x16.png#${x},${y},${w},${h}`;

/** @type {DecorSource[]} */
const BASE = [
  // plants
  { id: 'palm', th: 'ต้นปาล์มในกระถาง', en: 'potted palm', cat: 'plant', kind: 'stand', src: L(14) },
  { id: 'plant-big', th: 'ไม้ใบกระถางดิน', en: 'potted plant', cat: 'plant', kind: 'stand', src: L(16) },
  { id: 'plant-small', th: 'ต้นไม้ในกระถางไม้', en: 'potted tree', cat: 'plant', kind: 'stand', src: L(13) },
  { id: 'flower-pot', th: 'กระถางดอกไม้', en: 'flower pot', cat: 'plant', kind: 'stand', src: L(15) },
  { id: 'bonsai', th: 'บอนไซ', en: 'bonsai', cat: 'plant', kind: 'stand', src: J(57) },
  { id: 'fern', th: 'ไม้ประดับกระถางดิน', en: 'clay pot fern', cat: 'plant', kind: 'stand', src: J(56) },
  // furniture
  { id: 'sideboard', th: 'โต๊ะยาวไม้', en: 'wooden sideboard', cat: 'furniture', kind: 'stand', src: L(29) },
  { id: 'wardrobe', th: 'ตู้เสื้อผ้าไม้', en: 'wooden wardrobe', cat: 'furniture', kind: 'stand', src: L(37) },
  { id: 'glass-cabinet', th: 'ตู้ไม้บานกระจก', en: 'glass cabinet', cat: 'furniture', kind: 'stand', src: L(38) },
  {
    id: 'drawer-desk-light',
    th: 'โต๊ะลิ้นชักไม้สีอ่อน',
    en: 'light wooden drawer desk',
    cat: 'furniture',
    kind: 'stand',
    src: L(51),
  },
  {
    id: 'drawer-desk-dark',
    th: 'โต๊ะลิ้นชักไม้สีเข้ม',
    en: 'dark wooden drawer desk',
    cat: 'furniture',
    kind: 'stand',
    src: L(55),
  },
  { id: 'nightstand', th: 'ตู้ข้างเตียง', en: 'nightstand', cat: 'furniture', kind: 'stand', src: L(63) },
  { id: 'cream-cabinet', th: 'ตู้เตี้ยสีครีม', en: 'cream low cabinet', cat: 'furniture', kind: 'stand', src: L(70) },
  { id: 'clock', th: 'นาฬิกาตั้งพื้น', en: 'grandfather clock', cat: 'furniture', kind: 'stand', src: L(90) },
  { id: 'locker', th: 'ตู้ล็อกเกอร์', en: 'locker', cat: 'furniture', kind: 'stand', src: S(40) },
  { id: 'bookshelf', th: 'ชั้นหนังสือ', en: 'bookshelf', cat: 'furniture', kind: 'stand', src: S(43) },
  { id: 'bookshelf-2', th: 'ชั้นหนังสือสีอ่อน', en: 'light bookshelf', cat: 'furniture', kind: 'stand', src: S(45) },
  { id: 'rolling-board', th: 'กระดานล้อเลื่อน', en: 'rolling whiteboard', cat: 'furniture', kind: 'stand', src: S(39) },
  { id: 'podium', th: 'แท่นพูด', en: 'podium', cat: 'furniture', kind: 'stand', src: C(29) },
  { id: 'mailboxes', th: 'ตู้จดหมาย', en: 'mailboxes', cat: 'furniture', kind: 'stand', src: D(76) },
  { id: 'low-table', th: 'โต๊ะญี่ปุ่นเตี้ย', en: 'low table', cat: 'furniture', kind: 'stand', src: J(19) },
  { id: 'low-table-wood', th: 'โต๊ะเตี้ยไม้', en: 'wooden low table', cat: 'furniture', kind: 'stand', src: J(26) },
  { id: 'kotatsu', th: 'โต๊ะโคทัตสึ', en: 'kotatsu', cat: 'furniture', kind: 'stand', src: J(48) },
  { id: 'futon-blue', th: 'ฟูกนอนสีฟ้า', en: 'blue futon', cat: 'furniture', kind: 'floor', src: J(77) },
  { id: 'futon-gold', th: 'ฟูกนอนสีเหลือง', en: 'yellow futon', cat: 'furniture', kind: 'floor', src: J(80) },
  { id: 'door-wood', th: 'ประตูไม้', en: 'wooden door', cat: 'furniture', kind: 'stand', src: D(85) },
  // seats
  { id: 'chair-wood', th: 'เก้าอี้ไม้', en: 'wooden chair', cat: 'seat', kind: 'stand', src: L(92) },
  { id: 'chair-wood-dark', th: 'เก้าอี้ไม้สีเข้ม', en: 'dark wooden chair', cat: 'seat', kind: 'stand', src: L(93) },
  { id: 'office-chair', th: 'เก้าอี้สำนักงาน', en: 'office chair', cat: 'seat', kind: 'stand', src: C(37), turns: [C(39)] },
  { id: 'armchair', th: 'เก้าอี้นวม', en: 'armchair', cat: 'seat', kind: 'stand', src: C(40) },
  {
    id: 'student-chair',
    th: 'เก้าอี้นักเรียน',
    en: 'student chair',
    cat: 'seat',
    kind: 'stand',
    src: S(1),
    turns: [S(3), S(2), S(4)],
  },
  {
    id: 'floor-chair',
    th: 'เก้าอี้นั่งพื้น',
    en: 'floor chair',
    cat: 'seat',
    kind: 'stand',
    src: J(69),
    turns: [J(119), J(120)],
  },
  // lights
  { id: 'lamp-red', th: 'โคมไฟตั้งโต๊ะสีแดง', en: 'red table lamp', cat: 'light', kind: 'stand', src: L(71) },
  { id: 'lamp-cream', th: 'โคมไฟตั้งโต๊ะสีครีม', en: 'cream table lamp', cat: 'light', kind: 'stand', src: L(72) },
  { id: 'lamp-blue', th: 'โคมไฟตั้งโต๊ะสีฟ้า', en: 'blue table lamp', cat: 'light', kind: 'stand', src: L(73) },
  { id: 'floor-lamp-blue', th: 'โคมไฟตั้งพื้นสีฟ้า', en: 'blue floor lamp', cat: 'light', kind: 'stand', src: L(79) },
  { id: 'floor-lamp-red', th: 'โคมไฟตั้งพื้นสีแดง', en: 'red floor lamp', cat: 'light', kind: 'stand', src: L(81) },
  { id: 'floor-lamp-white', th: 'โคมไฟตั้งพื้นสีขาว', en: 'white floor lamp', cat: 'light', kind: 'stand', src: L(87) },
  { id: 'string-lights', th: 'ไฟประดับ', en: 'string lights', cat: 'light', kind: 'wall', src: L(12) },
  // rugs and mats
  {
    id: 'rug-red',
    th: 'พรมแดง',
    en: 'red rug',
    cat: 'rug',
    kind: 'floor',
    src: sheet('13_Conference_Hall_16x16.png', 81, 67, 14, 26),
  },
  {
    id: 'rug-blue',
    th: 'พรมน้ำเงิน',
    en: 'blue rug',
    cat: 'rug',
    kind: 'floor',
    src: sheet('13_Conference_Hall_16x16.png', 113, 67, 14, 26),
  },
  { id: 'doormat-beige', th: 'พรมเช็ดเท้าสีครีม', en: 'beige doormat', cat: 'rug', kind: 'floor', src: D(63) },
  { id: 'doormat-brown', th: 'พรมเช็ดเท้าสีน้ำตาล', en: 'brown doormat', cat: 'rug', kind: 'floor', src: D(66) },
  { id: 'doormat-green', th: 'พรมเช็ดเท้าขอบเขียว', en: 'green doormat', cat: 'rug', kind: 'floor', src: D(69) },
  { id: 'doormat-maroon', th: 'พรมเช็ดเท้าขอบแดง', en: 'maroon doormat', cat: 'rug', kind: 'floor', src: D(70) },
  { id: 'mat-red', th: 'เสื่อขอบแดง', en: 'red-edged mat', cat: 'rug', kind: 'floor', src: J(5) },
  // on the wall
  { id: 'world-map', th: 'แผนที่โลก', en: 'world map', cat: 'wall', kind: 'wall', src: S(31) },
  { id: 'notice-board', th: 'บอร์ดประกาศ', en: 'notice board', cat: 'wall', kind: 'wall', src: S(33) },
  { id: 'blackboard', th: 'กระดานดำ', en: 'blackboard', cat: 'wall', kind: 'wall', src: S(36) },
  { id: 'portrait-1', th: 'กรอบรูปคน', en: 'portrait', cat: 'wall', kind: 'wall', src: C(54) },
  { id: 'portrait-2', th: 'กรอบรูปคนสีฟ้า', en: 'blue portrait', cat: 'wall', kind: 'wall', src: C(55) },
  { id: 'scroll', th: 'ภาพม้วนแขวน', en: 'hanging scroll', cat: 'wall', kind: 'wall', src: J(105) },
  // other things
  { id: 'mirror', th: 'กระจกตั้งพื้น', en: 'standing mirror', cat: 'deco', kind: 'stand', src: L(27) },
  { id: 'fruit-basket', th: 'ตะกร้าผลไม้', en: 'fruit basket', cat: 'deco', kind: 'stand', src: L(49) },
  { id: 'globe', th: 'ลูกโลก', en: 'globe', cat: 'deco', kind: 'stand', src: S(34) },
  { id: 'extinguisher', th: 'ถังดับเพลิง', en: 'fire extinguisher', cat: 'deco', kind: 'stand', src: C(59) },
  { id: 'heater', th: 'ฮีตเตอร์', en: 'heater', cat: 'deco', kind: 'stand', src: J(45) },
  // ---- LimeZu Modern Office ----
  // office chairs drawn facing all four ways: front, side (back on the right), back, other side
  {
    id: 'office-chair-grey',
    th: 'เก้าอี้สำนักงานสีเทา',
    en: 'grey office chair',
    cat: 'seat',
    kind: 'stand',
    src: OS(32, 135, 16, 23),
    turns: [OS(66, 133, 12, 23), OS(0, 135, 16, 23), OS(82, 133, 12, 23)],
  },
  {
    id: 'office-chair-orange',
    th: 'เก้าอี้สำนักงานสีส้ม',
    en: 'orange office chair',
    cat: 'seat',
    kind: 'stand',
    src: OS(32, 167, 16, 23),
    turns: [OS(66, 165, 12, 23), OS(0, 167, 16, 23), OS(82, 165, 12, 23)],
  },
  { id: 'beanbag-blue', th: 'เก้าอี้ไข่สีฟ้า', en: 'blue egg chair', cat: 'seat', kind: 'stand', src: O(196) },
  { id: 'beanbag-grey', th: 'เก้าอี้ไข่สีเทา', en: 'grey egg chair', cat: 'seat', kind: 'stand', src: O(197) },
  { id: 'beanbag-pink', th: 'เก้าอี้ไข่สีชมพู', en: 'pink egg chair', cat: 'seat', kind: 'stand', src: O(198) },
  { id: 'beanbag-gold', th: 'เก้าอี้ไข่สีทอง', en: 'gold egg chair', cat: 'seat', kind: 'stand', src: O(199) },
  { id: 'sofa-grey', th: 'โซฟาสีเทา', en: 'grey sofa', cat: 'seat', kind: 'stand', src: OS(1, 276, 31, 24) },
  {
    id: 'sofa-grey-back',
    th: 'โซฟาสีเทา (หันหลัง)',
    en: 'grey sofa (back)',
    cat: 'seat',
    kind: 'stand',
    src: OS(0, 308, 31, 24),
  },
  { id: 'armchair-grey', th: 'เก้าอี้นวมสีเทา', en: 'grey armchair', cat: 'seat', kind: 'stand', src: O(206) },
  { id: 'computer-desk', th: 'โต๊ะคอมพิวเตอร์', en: 'computer desk', cat: 'furniture', kind: 'stand', src: O(323) },
  {
    id: 'computer-desk-light',
    th: 'โต๊ะคอมพิวเตอร์สีอ่อน',
    en: 'light computer desk',
    cat: 'furniture',
    kind: 'stand',
    src: O(326),
  },
  { id: 'meeting-table', th: 'โต๊ะประชุม', en: 'meeting table', cat: 'furniture', kind: 'stand', src: OS(17, 9, 46, 39) },
  { id: 'wood-table', th: 'โต๊ะไม้', en: 'wooden table', cat: 'furniture', kind: 'stand', src: O(192) },
  { id: 'side-table', th: 'โต๊ะข้าง', en: 'side table', cat: 'furniture', kind: 'stand', src: OS(100, 288, 25, 21) },
  {
    id: 'office-shelf',
    th: 'ชั้นวางของออฟฟิศ',
    en: 'office shelf',
    cat: 'furniture',
    kind: 'stand',
    src: OS(113, 200, 30, 30),
  },
  { id: 'wood-cabinet', th: 'ตู้เตี้ยไม้', en: 'low wooden cabinet', cat: 'furniture', kind: 'stand', src: O(183) },
  { id: 'printer', th: 'เครื่องพิมพ์', en: 'printer', cat: 'deco', kind: 'stand', src: O(148) },
  { id: 'printer-small', th: 'เครื่องพิมพ์เล็ก', en: 'small printer', cat: 'deco', kind: 'stand', src: O(149) },
  { id: 'copier', th: 'เครื่องถ่ายเอกสาร', en: 'photocopier', cat: 'deco', kind: 'stand', src: O(167) },
  { id: 'paper-stack', th: 'กองเอกสาร', en: 'paper stack', cat: 'deco', kind: 'stand', src: O(155) },
  { id: 'monitor', th: 'จอคอมพิวเตอร์', en: 'computer monitor', cat: 'deco', kind: 'stand', src: O(130) },
  { id: 'monitor-two', th: 'จอคอมพิวเตอร์ 2 จอ', en: 'two monitors', cat: 'deco', kind: 'stand', src: O(132) },
  { id: 'big-monitor', th: 'จอใหญ่บนขาตั้ง', en: 'big monitor on a stand', cat: 'deco', kind: 'stand', src: O(277) },
  { id: 'laptop', th: 'โน้ตบุ๊ก', en: 'laptop', cat: 'deco', kind: 'stand', src: O(136) },
  { id: 'desk-lamp', th: 'โคมไฟโต๊ะทำงาน', en: 'desk lamp', cat: 'light', kind: 'stand', src: O(142) },
  {
    id: 'vending',
    th: 'ตู้ขายเครื่องดื่ม',
    en: 'drinks vending machine',
    cat: 'deco',
    kind: 'stand',
    src: OS(37, 373, 23, 34),
  },
  { id: 'water-cooler', th: 'ตู้กดน้ำ', en: 'water cooler', cat: 'deco', kind: 'stand', src: OS(193, 248, 14, 30) },
  { id: 'coffee-machine', th: 'เครื่องชงกาแฟ', en: 'coffee machine', cat: 'deco', kind: 'stand', src: O(280) },
  { id: 'plant-office', th: 'ไม้ใบกระถางขาว', en: 'potted plant (office)', cat: 'plant', kind: 'stand', src: O(98) },
  { id: 'plant-office-big', th: 'ไม้ใบกระถางใหญ่', en: 'big potted plant', cat: 'plant', kind: 'stand', src: O(99) },
  { id: 'plant-office-small', th: 'ต้นไม้กระถางเล็ก', en: 'small potted plant', cat: 'plant', kind: 'stand', src: O(100) },
  {
    id: 'chart-board',
    th: 'ไวท์บอร์ดกราฟ',
    en: 'chart whiteboard',
    cat: 'wall',
    kind: 'wall',
    src: OS(145, 199, 30, 23),
  },
  {
    id: 'pie-board',
    th: 'ไวท์บอร์ดกราฟวงกลม',
    en: 'pie chart whiteboard',
    cat: 'wall',
    kind: 'wall',
    src: OS(145, 231, 30, 23),
  },
  {
    id: 'blank-board',
    th: 'ไวท์บอร์ดเปล่า',
    en: 'blank whiteboard',
    cat: 'wall',
    kind: 'wall',
    src: OS(145, 167, 30, 23),
  },
  { id: 'art-red', th: 'ภาพศิลปะกรอบขาว', en: 'art print (white frame)', cat: 'wall', kind: 'wall', src: O(96) },
  { id: 'art-cork', th: 'ภาพศิลปะกรอบไม้', en: 'art print (wood frame)', cat: 'wall', kind: 'wall', src: O(97) },
  { id: 'certificate', th: 'ประกาศนียบัตร', en: 'certificate', cat: 'wall', kind: 'wall', src: O(113) },
  { id: 'team-photo', th: 'ภาพทีมงาน', en: 'team picture', cat: 'wall', kind: 'wall', src: O(164) },
  { id: 'backpack-blue', th: 'กระเป๋าเป้สีฟ้า', en: 'blue backpack', cat: 'deco', kind: 'stand', src: O(329) },
  { id: 'backpack-orange', th: 'กระเป๋าเป้สีส้ม', en: 'orange backpack', cat: 'deco', kind: 'stand', src: O(331) },
  { id: 'money-stack', th: 'กองเงิน', en: 'stack of money', cat: 'deco', kind: 'stand', src: O(337) },
  // stretchable tables (drag a corner in decorate mode): one per colour of the office pack
  {
    id: 'table-checker',
    th: 'โต๊ะยืดได้ ลายตาราง',
    en: 'stretch table (checker)',
    cat: 'furniture',
    kind: 'stand',
    stretch: true,
    src: OS(17, 9, 46, 39),
  },
  {
    id: 'table-beige',
    th: 'โต๊ะยืดได้ สีครีม',
    en: 'stretch table (beige)',
    cat: 'furniture',
    kind: 'stand',
    stretch: true,
    src: OS(97, 9, 46, 39),
  },
  {
    id: 'table-grey',
    th: 'โต๊ะยืดได้ สีเทา',
    en: 'stretch table (grey)',
    cat: 'furniture',
    kind: 'stand',
    stretch: true,
    src: OS(177, 9, 46, 39),
  },
  {
    id: 'table-wood',
    th: 'โต๊ะยืดได้ ลายไม้',
    en: 'stretch table (wood)',
    cat: 'furniture',
    kind: 'stand',
    stretch: true,
    src: OS(17, 73, 46, 39),
  },
  {
    id: 'table-white',
    th: 'โต๊ะยืดได้ สีขาว',
    en: 'stretch table (white)',
    cat: 'furniture',
    kind: 'stand',
    stretch: true,
    src: OS(97, 73, 46, 39),
  },
  // pieces of the ready-made rooms (packages/protocol/src/prefab.ts) that the first hand-made mockup used as slices of a theme sheet
  // whole wide straight desks of the Modern Office sheet (41 px: the PC sets of the pack are made for these)
  {
    id: 'desk-wide-beige',
    th: 'โต๊ะทำงานกว้างสีเบจ',
    en: 'wide straight desk (beige)',
    cat: 'office',
    kind: 'stand',
    kw: 'โต๊ะ',
    src: OS(114, 457, 41, 23),
  },
  {
    id: 'desk-wide-cream',
    th: 'โต๊ะทำงานกว้างสีครีมลายริ้ว',
    en: 'wide straight desk (cream)',
    cat: 'office',
    kind: 'stand',
    kw: 'โต๊ะ',
    src: OS(114, 489, 41, 23),
  },
  {
    id: 'desk-wide-white',
    th: 'โต๊ะทำงานกว้างสีขาว',
    en: 'wide straight desk (white)',
    cat: 'office',
    kind: 'stand',
    kw: 'โต๊ะ',
    src: OS(18, 489, 41, 23),
  },
  {
    id: 'water-bottles',
    th: 'ขวดน้ำดื่มวางซ้อน',
    en: 'stacked water bottles',
    cat: 'kitchen',
    kind: 'stand',
    top: true,
    src: sheet('12_Kitchen_16x16.png', 195, 217, 11, 18),
  },
  {
    id: 'hang-utensils-rack',
    th: 'ที่แขวนอุปกรณ์ครัวชุดใหญ่',
    en: 'hanging utensil rack',
    cat: 'wall',
    kind: 'wall',
    src: sheet('12_Kitchen_16x16.png', 0, 279, 32, 14),
  },
  {
    id: 'picture-forest',
    th: 'ภาพป่าสีเขียวกรอบไม้',
    en: 'forest picture',
    cat: 'wall',
    kind: 'wall',
    src: sheet('1_Generic_16x16.png', 5, 218, 21, 13),
  },
  {
    id: 'dining-table-long-light-a',
    th: 'โต๊ะอาหารไม้อ่อนตัวยาว (ท่อนบน)',
    en: 'long light dining table (back half)',
    cat: 'furniture',
    kind: 'stand',
    src: sheet('12_Kitchen_16x16.png', 57, 240, 30, 21),
  },
  {
    id: 'dining-table-long-light-b',
    th: 'โต๊ะอาหารไม้อ่อนตัวยาว (ท่อนล่าง)',
    en: 'long light dining table (front half)',
    cat: 'furniture',
    kind: 'stand',
    src: sheet('12_Kitchen_16x16.png', 57, 261, 30, 21),
  },
  {
    id: 'sink-basin-top',
    th: 'อ่างล้างจานวางบนเคาน์เตอร์',
    en: 'sink basin for a counter top',
    cat: 'kitchen',
    kind: 'stand',
    top: true,
    kw: 'ซิงค์ อ่างล้างจาน',
    // the pack's whole white sink unit (tap and basin); it first shipped cut to its top 10 rows, see `moved`
    src: sheet('12_Kitchen_16x16.png', 133, 113, 24, 14),
    moved: { slotH: 10, x: 488, y: 1316 },
  },
  {
    id: 'toilet-stalls-3',
    th: 'ห้องสุขา 3 ห้องบานกระจก',
    en: 'row of 3 toilet stalls',
    cat: 'bath',
    kind: 'stand',
    src: sheet('3_Bathroom_16x16.png', 13, 263, 61, 51),
  },
  {
    id: 'rug-gold-big',
    th: 'พรมผืนใหญ่สีทอง',
    en: 'big golden rug',
    cat: 'rug',
    kind: 'floor',
    src: sheet('1_Generic_16x16.png', 146, 116, 60, 40),
  },
];

// ---- the big catalog: scripts/decor/*.txt -----------------------------------------------------------------
// One line per piece:  theme number | id | Thai name | English name | category | options
// `theme number` picks a single from that theme folder (see THEMES). Options, separated by spaces:
//   wall | floor | stand   how it sits (default: wall for category wall, floor for rug, else stand)
//   sit | sleep | lamp | board | eat   what people can do with it (seats and lamps already default to sit / lamp)
//   turns:N,N     numbers of the other views of the same piece, in turning order after the main picture
//   faces:a,b,..  the way a sitter faces on each view (down, left, up, right), main picture first
//   foot:N        only the middle N pixels at the foot block walking (tall thin things: poles, trees)
//   top           small thing that stands on a table: drawn in front of furniture whose top it sits on
//   kw:a,b        extra search words (synonyms)
// Lines starting with # are comments. Each theme folder is under 1_Interiors/16x16/Theme_Sorter_Singles.
const THEMES = {
  bed: '4_Bedroom_Singles',
  bath: '3_Bathroom_Singles',
  kit: '12_Kitchen_Singles',
  living: '2_Living_Room_Singles',
  conf: '13_Conference_Hall_Singles',
  class: '5_Classroom_and_Library_Singles',
  condo: '26_Condominium_Singles',
  jp: '20_Japanese_Interiors_Singles',
  music: '6_Music_and_Sport',
  gym: '8_Gym_Singles',
  art: '7_Art_Singles',
  fish: '9_Fishing_Singles',
  bday: '10_Birthday_Party_Singles',
  hall: '11_Halloween_Singles',
  xmas: '15_Christmas_Singles',
  base: '14_Basement_Singles',
  groc: '16_Grocery_Store_Singles',
  jail: '18_Jail_Singles',
  hosp: '19_Hospital_SIngles',
  cloth: '21_Clothing_Store_Singles',
  mus: '22_Museum_Singles',
  tv: '23_Television_and_Film_Studio_SIngles',
  ice: '24_Ice_Cream_Shop_Singles',
  shoot: '25_Shooting_Range_Singles',
  off: 'office', // the Modern Office singles
};
const DEFAULT_KIND = { rug: 'floor', wall: 'wall' };
const USES = new Set(['sit', 'sleep', 'lamp', 'board', 'eat']);

/** @returns {DecorSource[]} */
function loadMore() {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'decor');
  const out = [];
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .sort()) {
    for (const [i, raw] of fs.readFileSync(path.join(dir, file), 'utf8').split('\n').entries()) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const where = `${file}:${i + 1}`;
      const parts = line.split('|').map((x) => x.trim());
      if (parts.length < 5) throw new Error(`${where}: need theme n | id | th | en | cat`);
      const [pick, id, th, en, cat, opts = ''] = parts;
      const [theme, n] = pick.split(/\s+/);
      if (!THEMES[theme] || !/^\d+$/.test(n ?? '')) throw new Error(`${where}: bad source "${pick}"`);
      const src = (num) => (theme === 'off' ? O(num) : `t:${THEMES[theme]}#${num}`);
      /** @type {DecorSource} */
      const d = { id, th, en, cat, kind: DEFAULT_KIND[cat] ?? 'stand', src: src(n) };
      for (const tok of opts.split(/\s+/).filter(Boolean)) {
        if (tok === 'wall' || tok === 'floor' || tok === 'stand') d.kind = tok;
        else if (USES.has(tok)) d.use = tok;
        else if (tok === 'top') d.top = true;
        else if (tok.startsWith('turns:')) d.turns = tok.slice(6).split(',').map(src);
        else if (tok.startsWith('faces:')) d.faces = tok.slice(6).split(',');
        else if (tok.startsWith('face:')) d.faces = [tok.slice(5)];
        else if (tok.startsWith('foot:')) d.foot = Number(tok.slice(5));
        else if (tok.startsWith('kw:')) d.kw = tok.slice(3).replaceAll(',', ' ');
        else throw new Error(`${where}: unknown option "${tok}"`);
      }
      if (d.faces && d.faces.length !== 1 + (d.turns?.length ?? 0) && !(d.faces.length === 1 && !d.turns))
        throw new Error(`${where}: faces must list one way per picture`);
      out.push(d);
    }
  }
  return out;
}

// scripts/decor/fixes.json: pieces whose single in the pack is only a slice of the object (found by scripts/cut-audit.py).
// `rects` swaps a picture for the whole object cut from the theme sheet; `remove` drops slices that other entries now cover.
//   "id": { "0": "sheet:<file>#x,y,w,h" }  key 0 = the main picture, 1.. = the turned pictures
const FIXES = JSON.parse(
  fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'decor/fixes.json'), 'utf8'),
);
const GONE = new Set(FIXES.remove);
/** @returns {DecorSource[]} */
function applyFixes(list) {
  const known = new Set(list.map((d) => d.id));
  for (const id of [...Object.keys(FIXES.rects), ...FIXES.remove])
    if (!known.has(id)) throw new Error(`fixes.json: unknown id ${id}`);
  return list
    .filter((d) => !GONE.has(d.id))
    .map((d) => {
      const fix = FIXES.rects[d.id];
      if (!fix) return d;
      const out = { ...d };
      for (const [view, src] of Object.entries(fix)) {
        if (view === '0') out.src = src;
        else {
          out.turns = [...(out.turns ?? [])];
          out.turns[Number(view) - 1] = src;
        }
      }
      return out;
    });
}

export const DECOR = applyFixes([...BASE, ...loadMore()]);
