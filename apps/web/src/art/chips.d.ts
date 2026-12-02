/** Chip colours: white, red, blue, green, black (dark purple) and gold. */
export type ChipColor = 'w' | 'r' | 'b' | 'g' | 'k' | 'y';
/** Pixel size of a stack of n chips, in art pixels (outline included). */
export function chipStackSize(n: number): { w: number; h: number };
/** Data URL of a stack of flat round chips; `cols` lists the chips from the top down. Empty when no canvas. */
export function chipStackURL(cols: readonly ChipColor[]): string;
/** Data URL of one flat chip lying on the felt. */
export function chipURL(col: ChipColor): string;
/** What each colour is worth, biggest first. */
export const CHIP_VALUES: readonly { c: ChipColor; v: number; name: string }[];
/** An amount as stacks of one colour each (fewest chips), capped for drawing. */
export function chipStacksFor(amount: number, maxPerStack?: number, maxStacks?: number): { c: ChipColor; n: number }[];
/** Size in art pixels of a small stack of n chips. */
export function smallStackSize(n: number): { w: number; h: number };
/** Data URL of a small stack of n chips of one colour (half a card wide). */
export function smallStackURL(col: ChipColor, n: number): string;
