import { COLS, type ColorCell, cellColor, type Pin, ROW_LETTERS, ROWS } from '@tangwong/games';

/** Room for the column numbers above the grid and the row letters beside it. */
export const LEFT = 22;
export const TOP = 18;
/** One cell of the scrolling board on a narrow screen, in CSS pixels. */
export const ZOOM_CELL = 40;
const DARK = '#14162a';

let colours: string[][] | null = null;
const colourAt = (c: number, r: number): string => {
  colours ??= Array.from({ length: ROWS }, (_, row) =>
    Array.from({ length: COLS }, (__, col) => cellColor({ c: col, r: row })),
  );
  return colours[r]![c]!;
};

export type BoardKind = 'full' | 'mini' | 'zoom';

export interface Scene {
  /** The four secret choices with the chosen one, while the hinter picks. */
  options: ColorCell[] | null;
  option: number;
  /** Ringed for the hinter, and for everyone at the reveal. */
  secret: ColorCell | null;
  reveal: boolean;
  pins: Pin[];
  /** My seat, and each seat's initial. */
  you: number | null;
  initial(seat: number): string;
  sel: ColorCell | null;
  hover: ColorCell | null;
  /** Row letters and column numbers (a choice on this device). */
  labels: boolean;
  /** The part of the board the scrolling view shows, for the small map's frame. */
  frame: { x: number; y: number; w: number; h: number } | null;
}

export const cellSize = (kind: BoardKind, width: number): number =>
  kind === 'zoom' ? ZOOM_CELL : kind === 'mini' ? width / COLS : (width - LEFT) / COLS;

/** The height the board needs for a width (the scrolling view has a height of its own). */
export const boardHeight = (kind: BoardKind, width: number): number =>
  kind === 'zoom' ? 228 : cellSize(kind, width) * ROWS + (kind === 'full' ? TOP : 0);

export function paintBoard(
  canvas: HTMLCanvasElement,
  kind: BoardKind,
  view: { x: number; y: number },
  scene: Scene,
): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const g = canvas.getContext('2d');
  if (!g || !w || !h) return;
  const ratio = Math.min(4, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  const css = getComputedStyle(canvas);
  const mini = kind === 'mini';
  const s = cellSize(kind, w);
  const ml = mini ? 0 : LEFT;
  const mt = mini ? 0 : TOP;
  const gap = mini ? 0 : s > 30 ? 1 : 0.5;
  const X = (c: number) => ml + (c - view.x) * s;
  const Y = (r: number) => mt + (r - view.y) * s;
  g.clearRect(0, 0, w, h);
  g.save();
  g.beginPath();
  g.rect(ml, mt, w - ml, h - mt);
  g.clip();
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const x = X(c);
      const y = Y(r);
      if (x > w || y > h || x + s < ml || y + s < mt) continue;
      g.fillStyle = colourAt(c, r);
      const side = s - gap + (mini ? 0.4 : 0);
      g.fillRect(x, y, side, side);
    }
  /** A white frame with a dark edge, `n` cells wide, so it shows on any colour. */
  const ring = (c: number, r: number, n: number, width: number) => {
    g.lineWidth = width + 2.5;
    g.strokeStyle = DARK;
    g.strokeRect(X(c), Y(r), n * s - gap, n * s - gap);
    g.lineWidth = width;
    g.strokeStyle = '#fff';
    g.strokeRect(X(c), Y(r), n * s - gap, n * s - gap);
  };
  const { secret, reveal } = scene;
  if (reveal && secret) {
    g.fillStyle = '#14162aa6';
    g.beginPath();
    g.rect(ml, mt, w, h);
    g.rect(X(secret.c - 2), Y(secret.r - 2), 5 * s, 5 * s);
    g.fill('evenodd');
    ring(secret.c - 2, secret.r - 2, 5, mini ? 1 : 1.5);
    if (!mini) ring(secret.c - 1, secret.r - 1, 3, 1.5);
  }
  scene.options?.forEach((o, i) => {
    const on = scene.option === i;
    const e = on ? 0.35 : 0.1;
    ring(o.c - e, o.r - e, 1 + 2 * e, on ? 3 : 1.5);
  });
  if (secret) ring(secret.c - 0.06, secret.r - 0.06, 1.12, mini ? 1.5 : 3);
  if (scene.hover) ring(scene.hover.c, scene.hover.r, 1, 1);
  // a round pin for the first step, a square one for the second; mine are dark
  for (const p of scene.pins) {
    const x = X(p.c) + (s - gap) / 2;
    const y = Y(p.r) + (s - gap) / 2;
    const mine = p.seat === scene.you;
    const radius = mini ? (mine ? 4 : 3.2) : Math.min(14, s * 0.41);
    g.beginPath();
    if (p.n === 1) g.arc(x, y, radius, 0, Math.PI * 2);
    else g.rect(x - radius * 0.94, y - radius * 0.94, radius * 1.88, radius * 1.88);
    g.fillStyle = mine ? DARK : '#fff';
    g.fill();
    g.lineWidth = mini ? 1.2 : mine ? 2 : 1.5;
    g.strokeStyle = mine ? '#fff' : DARK;
    g.stroke();
    if (mini) continue;
    g.fillStyle = mine ? '#fff' : DARK;
    g.font = `600 ${Math.round(radius * 1.3)}px ${css.fontFamily}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText(scene.initial(p.seat), x, y + radius * 0.45);
  }
  if (scene.sel) {
    const e = mini ? 0.5 : 0.12;
    ring(scene.sel.c - e, scene.sel.r - e, 1 + 2 * e, mini ? 1.5 : 3);
  }
  const f = scene.frame;
  if (mini && f) {
    for (const [width, colour] of [
      [3.5, DARK],
      [1.5, '#fff'],
    ] as const) {
      g.lineWidth = width;
      g.strokeStyle = colour;
      g.strokeRect(X(f.x) + 1, Y(f.y) + 1, f.w * s - 2, f.h * s - 2);
    }
  }
  g.restore();
  if (mini || !scene.labels) return;
  const at = scene.sel ?? scene.hover;
  const label = (text: string, x: number, y: number, on: boolean) => {
    g.font = `${on ? 700 : 500} 12px ${css.fontFamily}`;
    g.fillStyle = css.getPropertyValue(on ? '--accent' : '--ink-2').trim();
    g.fillText(text, x, y);
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let c = 0; c < COLS; c++) {
    const x = X(c) + s / 2;
    if (x > ml + 4 && x < w - 4) label(String(c + 1), x, mt / 2 + 1, at?.c === c);
  }
  for (let r = 0; r < ROWS; r++) {
    const y = Y(r) + s / 2;
    if (y > mt + 4 && y < h - 4) label(ROW_LETTERS[r]!, ml / 2, y + 1, at?.r === r);
  }
}
