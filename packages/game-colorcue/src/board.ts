/**
 * The colour board: 32 columns of hue by 18 rows of lightness, the last column grey. The colours are computed
 * here (OKLCH, with the chroma pulled in until the colour fits sRGB), so there is no picture to ship and the
 * server only ever deals in cells.
 */
export const COLS = 32;
export const ROWS = 18;
const GREY = COLS - 1;
/** Row names, top to bottom. */
export const ROW_LETTERS = [...'กขคงจชดตนบปผมยรลวส'];

export interface ColorCell {
  c: number;
  r: number;
}

export const inBoard = ({ c, r }: ColorCell): boolean =>
  Number.isInteger(c) && Number.isInteger(r) && c >= 0 && c < COLS && r >= 0 && r < ROWS;
export const sameCell = (a: ColorCell, b: ColorCell): boolean => a.c === b.c && a.r === b.r;
/** "ก 1" … "ส 32". */
export const cellName = ({ c, r }: ColorCell): string => `${ROW_LETTERS[r]} ${c + 1}`;

/** OKLCH to linear sRGB. */
function linear(L: number, C: number, h: number): [number, number, number] {
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const hex = (x: number): string => {
  const v = Math.min(1, Math.max(0, x));
  const gamma = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(gamma * 255)
    .toString(16)
    .padStart(2, '0');
};

export function cellColor({ c, r }: ColorCell): string {
  const L = 0.945 - 0.0405 * r;
  const h = ((8 + (c * 360) / GREY) * Math.PI) / 180;
  let chroma = c === GREY ? 0 : 0.2;
  let rgb = linear(L, chroma, h);
  while (chroma > 0 && !rgb.every((v) => v >= -0.0005 && v <= 1.0005)) {
    chroma = Math.max(0, chroma - 0.004);
    rgb = linear(L, chroma, h);
  }
  return `#${rgb.map(hex).join('')}`;
}
