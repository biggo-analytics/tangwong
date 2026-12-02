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
