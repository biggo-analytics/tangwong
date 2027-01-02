/** Chip colours: white, red, blue, green, black (dark purple) and gold. */
export type ChipColor = 'w' | 'r' | 'b' | 'g' | 'k' | 'y';
/** What each colour is worth, biggest first. */
export const CHIP_VALUES: readonly { c: ChipColor; v: number; name: string }[];
/** An amount as stacks of one colour each (fewest chips), capped for drawing. */
export function chipStacksFor(amount: number, maxPerStack?: number, maxStacks?: number): { c: ChipColor; n: number }[];
/** Size in art pixels of a small stack of n chips. */
export function smallStackSize(n: number): { w: number; h: number };
/** Data URL of a small stack of n chips of one colour (half a card wide). */
export function smallStackURL(col: ChipColor, n: number): string;
