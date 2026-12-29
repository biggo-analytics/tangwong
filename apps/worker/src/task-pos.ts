/* Fractional index of the task boards: base 62, sorts as plain text, so SQLite's BINARY order is the order. */

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** A key longer than this is spread out again (one list, one transaction). */
export const POS_REBALANCE = 48;

/** A key strictly between `a` ('' = before everything) and `b` (null = after everything). Keys never end in '0'. */
export function between(a: string, b: string | null): string {
  if (b !== null && a >= b) throw new Error('between: a must sort before b');
  if (b) {
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + between(a.slice(n), b.slice(n));
  }
  const da = a ? DIGITS.indexOf(a[0]!) : 0;
  const db = b ? DIGITS.indexOf(b[0]!) : DIGITS.length;
  if (db - da > 1) return DIGITS[Math.round(0.5 * (da + db))]!;
  if (b && b.length > 1) return b.slice(0, 1);
  return DIGITS[da]! + between(a.slice(1), null);
}

/** `n` evenly spread keys of one width (used to spread a crowded list again). */
export function spread(n: number): string[] {
  const width = 3;
  const space = 62 ** width;
  const step = Math.max(2, Math.floor(space / (n + 1)));
  return Array.from({ length: n }, (_, i) => {
    let value = (i + 1) * step;
    if (value % 62 === 0) value += 1;
    let s = '';
    for (let w = 0; w < width; w++) {
      s = DIGITS[value % 62]! + s;
      value = Math.floor(value / 62);
    }
    return s;
  });
}
