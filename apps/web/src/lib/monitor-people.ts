import type { MonitorPeople, MonitorPerson } from '@tangwong/protocol';
import { hm, num, type Point, size, slot } from './monitor-status';

export { hm, size };

/** What the people view shows, from the per-person values the houses keep (ADR 0028). */
type Values = Record<string, number>;
const DAY = 86_400_000;

export const FEATURE_NAMES: Record<string, string> = {
  chat: 'แชท',
  dm: 'ข้อความส่วนตัว',
  channel: 'สร้างห้องแชท',
  say: 'ข้อความเหนือหัว',
  note: 'โน้ต',
  event: 'นัดหมาย',
  rsvp: 'ตอบนัด',
  board: 'บอร์ด',
  decor: 'แต่งบ้าน',
  build: 'สร้างห้อง',
  music: 'เพิ่มเพลง',
  meeting: 'เริ่มประชุม',
  'meeting-chat': 'แชทในประชุม',
  meetroom: 'เข้าห้องประชุม',
  hand: 'ยกมือ',
  agenda: 'วาระประชุม',
  desk: 'นั่งโต๊ะทำงาน',
  room: 'จองห้อง',
  knock: 'เคาะประตู',
  poke: 'เรียก',
  emote: 'อีโมต',
  throw: 'ปาของ',
  whiteboard: 'ไวท์บอร์ด',
  group: 'ชวนคุยเป็นวง',
  react: 'รีแอ็กชัน',
  pin: 'ปักหมุด',
  save: 'บันทึกข้อความ',
  search: 'ค้นหาข้อความ',
  drawguess: 'วาดภาพทายคำ',
  file: 'แชร์ไฟล์',
};
export const ZONE_NAMES: Record<string, string> = {
  yard: 'ลานบ้าน',
  common: 'ส่วนกลาง',
  meeting: 'ห้องประชุม',
  private: 'ห้องส่วนตัว',
};
export const PATHS = [
  ['p2p', 'ส่งตรง'],
  ['turn', 'ผ่าน TURN'],
  ['sfu', 'ผ่าน SFU'],
] as const;
export const KINDS = [
  ['audio', 'เสียง'],
  ['video', 'วิดีโอ'],
  ['screen', 'แชร์จอ'],
] as const;

/** The sum of every value whose key starts with `prefix`. */
export const sum = (values: Values, prefix: string) =>
  Object.entries(values).reduce((n, [k, v]) => (k.startsWith(prefix) ? n + v : n), 0);

/** The values under `prefix`, without it, largest first. */
export function ranked(values: Values, prefix: string): [string, number][] {
  return Object.entries(values)
    .filter(([k, v]) => k.startsWith(prefix) && v > 0)
    .map(([k, v]) => [k.slice(prefix.length), v] as [string, number])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Traffic by path and kind, [up, down]. */
export function traffic(values: Values, path?: string) {
  const out: Record<string, [number, number]> = {};
  for (const [k, v] of Object.entries(values)) {
    const m = /^n\.(\w+)\.(\w+)\.([ud])$/.exec(k);
    if (!m || (path && m[1] !== path)) continue;
    const pair = out[m[2]!] ?? [0, 0];
    pair[m[3] === 'u' ? 0 : 1] += v;
    out[m[2]!] = pair;
  }
  return out;
}

export interface PeopleMeasure {
  key: string;
  label: string;
  unit: 'count' | 'sec' | 'bytes';
  of: (d: { people: number; values: Values }) => number;
  /** Stacked parts with their names. */
  parts?: { names: string[]; of: (v: Values) => number[] };
}
const byPath = (v: Values) => PATHS.map(([p]) => sum(v, `n.${p}.`));
export const PEOPLE_MEASURES: PeopleMeasure[] = [
  { key: 'people', label: 'คนที่เข้ามา', unit: 'count', of: (d) => d.people },
  { key: 'online', label: 'เวลาอยู่ในบ้าน', unit: 'sec', of: (d) => d.values.online ?? 0 },
  { key: 'visits', label: 'ครั้งที่เข้าบ้าน', unit: 'count', of: (d) => d.values.visits ?? 0 },
  { key: 'talk', label: 'เวลาคุยในวงหรือสาย', unit: 'sec', of: (d) => d.values.talk ?? 0 },
  { key: 'mic', label: 'เวลาเปิดไมค์', unit: 'sec', of: (d) => d.values.mic ?? 0 },
  { key: 'cam', label: 'เวลาเปิดกล้อง', unit: 'sec', of: (d) => d.values.cam ?? 0 },
  { key: 'share', label: 'เวลาแชร์จอ', unit: 'sec', of: (d) => d.values.share ?? 0 },
  {
    key: 'net',
    label: 'Traffic เสียง วิดีโอ และจอ',
    unit: 'bytes',
    of: (d) => sum(d.values, 'n.'),
    parts: { names: PATHS.map(([, n]) => n), of: byPath },
  },
  { key: 'features', label: 'การใช้ฟีเจอร์', unit: 'count', of: (d) => sum(d.values, 'f.') },
  { key: 'games', label: 'รอบเกมที่เล่น', unit: 'count', of: (d) => sum(d.values, 'g.') },
];

export function showPeople(m: Pick<PeopleMeasure, 'unit'>, v: number | undefined) {
  if (v === undefined) return 'ไม่มีข้อมูล';
  return m.unit === 'sec' ? hm(v) : m.unit === 'bytes' ? size(v) : num(v);
}

/**
 * One point per Thai day of the range. Days before the first one with anything kept are gaps (nothing was recorded
 * then), not zero; a day after it with no activity is zero.
 */
export function peopleDays(data: MonitorPeople, m: PeopleMeasure, now: number): Point[] {
  const by = new Map(data.daily.map((d) => [d.day, d]));
  const first = data.daily[0]?.day;
  const today = slot(now);
  const out: Point[] = [];
  for (let at = slot(data.from); at <= today; at += DAY) {
    const d = by.get(at);
    if (first === undefined || at < first) {
      out.push({ at });
      continue;
    }
    const row = d ?? { people: 0, values: {} };
    out.push({ at, value: m.of(row), ...(m.parts ? { parts: m.parts.of(row.values) } : {}) });
  }
  return out;
}

/** Who joined during the range, and how many of them came back on a later day. */
export function newcomers(people: MonitorPerson[], from: number) {
  const fresh = people.filter((p) => p.joined !== undefined && p.joined >= from);
  const back = fresh.filter((p) => p.days.some((d) => d > slot(p.joined!)));
  return { fresh: fresh.length, back: back.length };
}

/** Visits by Thai hour of day, 0–23. */
export function hours(values: Values) {
  return Array.from({ length: 24 }, (_, h) => values[`hr.${h}`] ?? 0);
}

/** All people's values together. */
export function total(people: MonitorPerson[]) {
  const out: Values = {};
  for (const p of people) for (const [k, v] of Object.entries(p.values)) out[k] = (out[k] ?? 0) + v;
  return out;
}

/** How many people used each feature, by feature key. */
export function users(people: MonitorPerson[], prefix: string) {
  const out = new Map<string, number>();
  for (const p of people)
    for (const [k, v] of Object.entries(p.values))
      if (k.startsWith(prefix) && v > 0) out.set(k.slice(prefix.length), (out.get(k.slice(prefix.length)) ?? 0) + 1);
  return out;
}

export const SORTS = [
  ['online', 'เวลาอยู่ในบ้าน'],
  ['days', 'วันที่เข้า'],
  ['visits', 'ครั้งที่เข้า'],
  ['talk', 'เวลาคุย'],
  ['net', 'Traffic'],
  ['features', 'การใช้ฟีเจอร์'],
  ['name', 'ชื่อ'],
] as const;
export type SortKey = (typeof SORTS)[number][0];

export function sortPeople(list: MonitorPerson[], key: SortKey, query = '') {
  const q = query.trim().toLowerCase();
  const of = (p: MonitorPerson) =>
    key === 'days'
      ? p.days.length
      : key === 'net'
        ? sum(p.values, 'n.')
        : key === 'features'
          ? sum(p.values, 'f.')
          : (p.values[key] ?? 0);
  return list
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.houses.some((h) => h.toLowerCase().includes(q)))
    .sort((a, b) => (key === 'name' ? 0 : of(b) - of(a)) || a.name.localeCompare(b.name, 'th'));
}
