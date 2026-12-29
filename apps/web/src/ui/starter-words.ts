import type { Starter } from '@tangwong/protocol';

/** What the new-house picker says about each starter plan: [Thai, English] each. A plan joins the picker by getting words here. */
export interface StarterWords {
  name: [string, string];
  /** One short line about the house. */
  sub: [string, string];
  /** What is in it. */
  rooms: [string, string];
}

const OFFICE_ROOMS: [string, string] = [
  'โต๊ะรวม 8 ที่ ห้องส่วนตัว 8 ห้อง ประชุม แพนทรี ห้องน้ำ',
  'A shared 8-desk office, 8 private rooms, a meeting room, a pantry and a bathroom',
];

export const STARTER_WORDS: Record<Starter, StarterWords> = {
  'compact-c': {
    name: ['ออฟฟิศกะทัดรัด', 'Compact office'],
    sub: ['โต๊ะรวมอยู่กลาง ห้องส่วนตัวให้จองซ้ายขวา', 'The shared desks in the middle, private rooms to book on both sides'],
    rooms: OFFICE_ROOMS,
  },
  farmhouse: {
    name: ['บ้านไร่', 'Farmhouse'],
    sub: ['บ้านไม้อบอุ่น มีเตาผิงและห้องนั่งเล่น', 'A warm wooden house with a fireplace and a living room'],
    rooms: [
      'นั่งเล่น ครัว ห้องทำงาน 8 โต๊ะ ประชุม ส่วนตัว ห้องน้ำ',
      'A living room, a kitchen, an 8-desk office, a meeting room, a private room and a bathroom',
    ],
  },
  'office-wing': {
    name: ['ออฟฟิศใหญ่', 'Large office'],
    sub: ['ห้องส่วนตัวล้อมรอบ ทางเดินกว้าง', 'Private rooms all around and wide corridors'],
    rooms: OFFICE_ROOMS,
  },
  'compact-a': {
    name: ['ออฟฟิศทางเดินกลาง', 'Office with a central lane'],
    sub: ['ห้องเรียงเป็นแถว เดินเส้นเดียวถึงทุกห้อง', 'Rooms in rows, one lane to every room'],
    rooms: OFFICE_ROOMS,
  },
  'compact-b': {
    name: ['ออฟฟิศห้องติดกัน', 'Office with joined rooms'],
    sub: ['เปิดประตูถึงกันได้ ไม่มีทางเดินปู', 'Doors through the shared walls, no paved corridors'],
    rooms: OFFICE_ROOMS,
  },
};
