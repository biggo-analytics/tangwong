// The floor and wall styles the room builder offers, picked from the LimeZu "Room Builder" sheets.
// Positions were confirmed by looking at the sheets (see rooms.mjs for how a wall is put together).
//
// Room_Builder_Floors_16x16.png: four column groups g = 0..3 (x = g * 64 px); a style is a block of 3 × 2 tiles
//   that repeats; style row r starts at tile row 2 + 2r.
// Room_Builder_Walls_16x16.png: three column groups g = 0..2 (x = g * 176 px); a style is a block of 10 × 2 tiles
//   at y = r * 32: columns 0-2 are the wall face (left end, middle, right end), column 3 a face with both ends
//   closed, columns 4-6 a T of plain wall (the stem, column 5 row 1, is the side wall).
export const FLOORS = [
  { id: 'wood-gold', name: 'ไม้ทอง', g: 0, r: 5 },
  { id: 'wood-brown', name: 'ไม้น้ำตาล', g: 1, r: 5 },
  { id: 'cream', name: 'ครีม', g: 1, r: 0 },
  { id: 'tile-white', name: 'กระเบื้องขาว', g: 0, r: 1 },
  { id: 'herringbone', name: 'ก้างปลา', g: 2, r: 4 },
  { id: 'stone', name: 'ปูนเทา', g: 3, r: 2 },
  { id: 'sand', name: 'ทราย', g: 1, r: 2 },
  { id: 'wood-red', name: 'ไม้แดง', g: 2, r: 5 },
  { id: 'brick', name: 'อิฐแดง', g: 2, r: 6 },
  { id: 'tile-yellow', name: 'กระเบื้องเหลือง', g: 0, r: 3 },
  { id: 'check-pink', name: 'หมากรุกชมพู', g: 2, r: 0 },
  { id: 'tile-blue', name: 'ตารางฟ้า', g: 0, r: 0 },
];
export const WALLS = [
  { id: 'cream', name: 'ครีม', g: 0, r: 3 },
  { id: 'grey', name: 'เทา', g: 0, r: 2 },
  { id: 'wood', name: 'ไม้', g: 1, r: 0 },
  { id: 'coral', name: 'ส้มอิฐ', g: 2, r: 0 },
  { id: 'sky', name: 'ฟ้า', g: 2, r: 4 },
  { id: 'maroon', name: 'แดงเข้ม', g: 2, r: 1 },
  { id: 'purple', name: 'ม่วง', g: 2, r: 2 },
  { id: 'slate', name: 'เทาน้ำเงิน', g: 2, r: 3 },
  { id: 'tan', name: 'ครีมเข้ม (ขอบไม้)', g: 0, r: 11 },
];

// Ground floors from the LimeZu "Modern Exteriors" pack, one 16 px tile each, checked by eye to repeat without a seam.
// `auto` = the fully surrounded tile of that terrain block in Autotiles_16x16/Godot_Autotiles_16x16.png (blocks are
// 64 px tall); `city` = a tile of 2_City_Terrains_16x16.png. They follow FLOORS in the catalog, so their ids must stay
// in this order: rooms are saved with the index.
export const GROUND_FLOORS = [
  { id: 'grass', name: 'หญ้า', auto: 11 },
  { id: 'dirt', name: 'ดิน', auto: 0 },
  { id: 'clay', name: 'ดินส้ม', auto: 1 },
  { id: 'gravel', name: 'ดินเทา', auto: 3 },
  { id: 'ripple-sand', name: 'ทรายลายคลื่น', auto: 6 },
  { id: 'deep-water', name: 'น้ำลึก', auto: 15 },
  { id: 'pool', name: 'สระน้ำ', auto: 17 },
  { id: 'terracotta', name: 'ลานอิฐส้ม', auto: 10 },
  { id: 'paving-white', name: 'ทางเท้าขาว', city: [144, 0] },
  { id: 'paving-grey', name: 'ทางเท้าเทา', city: [624, 0] },
  { id: 'paving-beige', name: 'ทางเท้าเบจ', city: [144, 368] },
  { id: 'paving-blue', name: 'ทางเท้าฟ้าเทา', city: [624, 368] },
  { id: 'asphalt', name: 'ยางมะตอย', city: [0, 64] },
];

// Floors and walls of the space theme, from the same two "Room Builder" sheets. They come after GROUND_FLOORS in the
// catalog and under them in the atlas, for the same reason: saved rooms hold the index.
export const SPACE_FLOORS = [
  { id: 'lz-dark-grid', name: 'ตารางเข้ม', g: 2, r: 13 },
  { id: 'lz-navy', name: 'กรมท่า', g: 2, r: 14 },
  { id: 'lz-panel', name: 'แผ่นยานสีอ่อน', g: 2, r: 15 },
  { id: 'lz-circuit', name: 'ลายวงจร', g: 2, r: 10 },
  { id: 'lz-purple', name: 'ม่วงเข้ม', g: 2, r: 8 },
  { id: 'lz-steel', name: 'เหล็ก', g: 0, r: 17 },
];
export const SPACE_WALLS = [
  { id: 'lz-metal', name: 'เหล็กยาน', g: 1, r: 15 },
  { id: 'lz-check-blue', name: 'กระเบื้องฟ้าอ่อน', g: 2, r: 8 },
];
