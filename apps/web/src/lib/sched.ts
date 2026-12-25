/** Times for "send later": the presets, how a time reads, and the value of a date-time box. */

const pad = (n: number) => String(n).padStart(2, '0');
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** 09:00 local time, `days` days after `now`'s day. */
function nineAm(now: Date, days: number): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 9, 0, 0, 0).getTime();
}

export interface SchedPreset {
  id: 'tomorrow' | 'monday';
  label: string;
  at: number;
}

/** "Tomorrow 09:00" and "Monday 09:00" (the next Monday, a week ahead when today is Monday). */
export function schedPresets(now: Date): SchedPreset[] {
  const toMonday = (8 - now.getDay()) % 7 || 7;
  return [
    { id: 'tomorrow', label: 'พรุ่งนี้ 09:00', at: nineAm(now, 1) },
    { id: 'monday', label: 'จันทร์ 09:00', at: nineAm(now, toMonday) },
  ];
}

/** "วันนี้ 14:00", "พรุ่งนี้ 09:00", or "จันทร์ 24 ธ.ค. 09:00". */
export function schedWhen(at: number, now: Date = new Date()): string {
  const d = new Date(at);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const gap = Math.round((day(d) - day(now)) / 86_400_000);
  const clock = hhmm(d);
  if (gap === 0) return `วันนี้ ${clock}`;
  if (gap === 1) return `พรุ่งนี้ ${clock}`;
  return `${THAI_DAYS[d.getDay()]} ${d.getDate()} ${THAI_MONTHS[d.getMonth()]} ${clock}`;
}

/** The value of an `<input type="datetime-local">` for a moment (local time, minutes). */
export function toLocalInput(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hhmm(d)}`;
}

/** The moment an `<input type="datetime-local">` value names, or null when it is empty or not a date. */
export function fromLocalInput(value: string): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(value);
  if (!m) return null;
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).getTime();
  return Number.isFinite(at) ? at : null;
}
