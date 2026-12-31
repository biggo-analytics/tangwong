/** What the fridge holds, in the order of its menu (ids are the icon ids of art/held.ts), and the arrow-key walk through that menu. */
export const FRIDGE: readonly { id: string; th: string }[] = [
  { id: 'beer', th: 'เบียร์' },
  { id: 'corn', th: 'ข้าวโพด' },
  { id: 'carrot', th: 'แครอต' },
  { id: 'tomato', th: 'มะเขือเทศ' },
  { id: 'apple', th: 'แอปเปิล' },
  { id: 'banana', th: 'กล้วย' },
  { id: 'orange', th: 'ส้ม' },
  { id: 'strawberry', th: 'สตรอว์เบอร์รี' },
];
/** The menu is two columns wide. */
export const FRIDGE_COLS = 2;

/** The row the arrow key `key` moves to from `i` (it stays put at an edge). */
export function fridgeMove(i: number, key: string, n = FRIDGE.length): number {
  const next =
    key === 'ArrowLeft'
      ? i - 1
      : key === 'ArrowRight'
        ? i + 1
        : key === 'ArrowUp'
          ? i - FRIDGE_COLS
          : key === 'ArrowDown'
            ? i + FRIDGE_COLS
            : i;
  return next < 0 || next >= n ? i : next;
}
