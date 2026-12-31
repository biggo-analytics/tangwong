/**
 * The categories of draw & guess words the host can choose from, with their names: the small part the screens import. The words
 * themselves are in words/ and stay with the rules (the house), so they are not in the app. A test keeps the two in step.
 */
export const DG_LEVELS = ['easy', 'medium', 'hard', 'mix'] as const;
export type DgLevel = (typeof DG_LEVELS)[number];

export const DG_LEVEL_NAMES: Record<DgLevel, string> = {
  easy: 'ง่าย',
  medium: 'ปานกลาง',
  hard: 'ยาก',
  mix: 'ผสม',
};

export const DG_CATEGORY_LIST: readonly { id: string; th: string }[] = [
  { id: 'animals', th: 'สัตว์' },
  { id: 'food', th: 'อาหารและขนม' },
  { id: 'fruitveg', th: 'ผักและผลไม้' },
  { id: 'jobs', th: 'อาชีพ' },
  { id: 'sports', th: 'กีฬา' },
  { id: 'thailand', th: 'สถานที่ในไทย' },
  { id: 'home', th: 'ของใช้ในบ้าน' },
  { id: 'vehicles', th: 'ยานพาหนะ' },
  { id: 'actions', th: 'การกระทำ' },
  { id: 'shows', th: 'หนังและการ์ตูน' },
  { id: 'thaithings', th: 'ของไทย ๆ' },
  { id: 'nature', th: 'ธรรมชาติ' },
  { id: 'school', th: 'โรงเรียน' },
  { id: 'office', th: 'ออฟฟิศ' },
  { id: 'body', th: 'ร่างกาย' },
  { id: 'clothes', th: 'เสื้อผ้าและของแต่งตัว' },
  { id: 'music', th: 'ดนตรี' },
  { id: 'festivals', th: 'เทศกาลและงานรื่นเริง' },
  { id: 'feelings', th: 'อารมณ์และความรู้สึก' },
  { id: 'objects', th: 'สิ่งของทั่วไป' },
];
