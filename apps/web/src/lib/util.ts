export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

const timeFmt = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
const dayFmt = new Intl.DateTimeFormat('th-TH', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Bangkok',
});
export const clock = (at: number) => timeFmt.format(at);
export const day = (at: number) => dayFmt.format(at);

/** "อีก 2 ชม." style countdown for schedule cards. */
export function until(at: number, now = Date.now()): string {
  const m = Math.round((at - now) / 60_000);
  if (m < -30) return 'ผ่านไปแล้ว';
  if (m <= 0) return 'ถึงเวลาแล้ว';
  if (m < 60) return `อีก ${m} นาที`;
  if (m < 48 * 60) return `อีก ${Math.round(m / 60)} ชม.`;
  return `อีก ${Math.round(m / 1440)} วัน`;
}

export function randomKey(len = 16): string {
  const a = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(a, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
}

/** Whether the page was opened with `?name`, and take it out of the address, so that a reload does not do it again. */
export function takeParam(name: string): boolean {
  const url = new URL(location.href);
  if (!url.searchParams.has(name)) return false;
  url.searchParams.delete(name);
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  return true;
}

export function storeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function storeSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode or storage disabled: settings simply are not remembered
  }
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
