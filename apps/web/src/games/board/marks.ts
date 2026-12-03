import { OUTLINE, type Put } from './pixel';

/**
 * Marks drawn over a pixel board (chess, หมากรุกไทย): the 3×5 letters of the board edge, the yellow dot of a quiet
 * move and the red ring round a piece that can be taken.
 */
/* tiny 3x5 pixel letters for the board edge: a-h and 1-8 */
export const GLYPH: Record<string, string[]> = {
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['##.', '..#', '.#.', '#..', '###'],
  '3': ['##.', '..#', '.#.', '..#', '##.'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '##.', '..#', '##.'],
  '6': ['.##', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  a: ['...', '##.', '.##', '#.#', '.##'],
  b: ['#..', '#..', '##.', '#.#', '##.'],
  c: ['...', '.##', '#..', '#..', '.##'],
  d: ['..#', '..#', '.##', '#.#', '.##'],
  e: ['...', '.#.', '#.#', '##.', '.##'],
  f: ['.##', '.#.', '###', '.#.', '.#.'],
  g: ['.##', '#.#', '.##', '..#', '##.'],
  h: ['#..', '#..', '##.', '#.#', '#.#'],
};
export function letter(p: Put, ch: string, x0: number, y0: number, col: string) {
  GLYPH[ch]?.forEach((line, y) => {
    for (let x = 0; x < 3; x++) if (line[x] === '#') p(x0 + x, y0 + y, col);
  });
}

/** A dark outline round the pixels of a glyph, so it reads on top of a piece. */
export function glyphOutline(p: Put, ch: string, x0: number, y0: number) {
  GLYPH[ch]?.forEach((line, y) => {
    for (let x = 0; x < 3; x++)
      if (line[x] === '#')
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) p(x0 + x + dx, y0 + y + dy, OUTLINE);
  });
}

/** A rounded yellow dot for a quiet legal move. */
export function moveDot(p: Put, x0: number, y0: number, s: number) {
  const cx = x0 + Math.floor(s / 2) - 2;
  const cy = y0 + Math.floor(s / 2) - 2;
  const inner = (x: number, y: number) =>
    x >= 0 && x < 4 && y >= 0 && y < 4 && !((x === 0 || x === 3) && (y === 0 || y === 3));
  for (let y = -1; y <= 4; y++)
    for (let x = -1; x <= 4; x++) {
      if (inner(x, y)) p(cx + x, cy + y, y === 0 || x === 0 ? '#fff0b8' : '#ffe08a');
      else if (
        (
          [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const
        ).some(([dx, dy]) => inner(x + dx, y + dy))
      )
        p(cx + x, cy + y, OUTLINE);
    }
}

/** A red ring round a piece that can be taken. */
export function capRing(p: Put, x0: number, y0: number, s: number) {
  for (let k = 2; k < s - 2; k++)
    for (const [x, y] of [
      [k, 1],
      [k, s - 2],
      [1, k],
      [s - 2, k],
    ] as const)
      p(x0 + x, y0 + y, '#ff5a4a');
  for (const [x, y] of [
    [2, 2],
    [s - 3, 2],
    [2, s - 3],
    [s - 3, s - 3],
  ] as const)
    p(x0 + x, y0 + y, '#ff5a4a');
}
