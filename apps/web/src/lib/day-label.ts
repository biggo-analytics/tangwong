const WEEKDAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** The calendar day of a moment on the person's own clock, as one number (20261223). */
export function dayKey(at: number): number {
  const d = new Date(at);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/** The label of a day divider: "วันนี้", "เมื่อวาน", "อังคาร 22 ธ.ค.", or with the Buddhist Era year when it is not this year. */
export function dayLabel(at: number, now: number = Date.now()): string {
  const key = dayKey(at);
  const today = new Date(now);
  if (key === dayKey(now)) return 'วันนี้';
  if (key === dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime())) return 'เมื่อวาน';
  const d = new Date(at);
  const base = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === today.getFullYear() ? base : `${base} ${d.getFullYear() + 543}`;
}

/** Milliseconds from `now` to the next local midnight. */
export function untilMidnight(now: number = Date.now()): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - now;
}
