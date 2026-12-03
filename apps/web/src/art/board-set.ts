// Board-game sets: a LimeZu `table-wood` (46 x 39, native size) with a game board drawn on its top and a side chair
// on each side, placed in the house as one piece of furniture (docs: decor-tools-pilot.html "ส่วน 4 (รอบ 5)").
// This file holds what is special about a set: the picture (idle, or live from the table's position string) and where
// the two seats are. Placing, moving and deleting are ordinary decor; the table behind a set is the house's.
import type { ChessPair, ChessSq, MakrukSq } from '@tangwong/games';
import {
  blit,
  boardSquare,
  CREAM,
  glyph,
  O_COLOR,
  OUTLINE,
  PLAIN_SQ,
  type Put,
  piece,
  RED,
  rngOf,
  setupArt,
  woodCell,
  X_COLOR,
} from '../games/board/pixel';
import { kindOf, loadChessSprites, PAIR_SETS, type SetName, spriteImg } from '../games/chess/art';
import { mkKindOf, mkSideOf, pieceSprite } from '../games/makruk/art';
import { type SeatFace, type SeatPose, seatPose } from '../world/seat';

export type SetGame = 'xo' | 'hos' | 'chess' | 'makruk';

/** Where things are inside a set, in art px (x from the left edge of the picture, y from its top). */
export const SET = {
  /** The picture: chair 13 + 1 + table 46 + 1 + chair 13. */
  w: 74,
  /** Room above the table for pieces that stand taller than a square (chess). */
  head: 3,
  /** Picture height: the table's 39 and the head. */
  h: 42,
  tableW: 46,
  tableH: 39,
  tableX: 14,
  /** The table's top surface starts this many rows down the table picture. */
  tableTop: 1,
  chairW: 13,
  chairH: 21,
  chairLeftX: 0,
  chairRightX: 61,
  /** The chairs' top is this many rows under the table picture's top (the cushion lines up with the board). */
  chairTop: 4,
  boardX: 21,
  board: 32,
} as const;

/** What blocks walking, as `feet` rectangles [dx, up, w, h]: the bottom 6 rows of the table and of each chair. */
const CHAIR_LIFT = SET.tableH - SET.chairTop - SET.chairH;
export const SET_FEET: [number, number, number, number][] = [
  [SET.tableX, 6, SET.tableW, 6],
  [SET.chairLeftX, CHAIR_LIFT + 6, SET.chairW, 6],
  [SET.chairRightX, CHAIR_LIFT + 6, SET.chairW, 6],
];

/** The catalog entries of the board sets (decor.ts turns them into items). */
export const BOARD_SETS: readonly { id: string; game: SetGame; th: string; en: string }[] = [
  { id: 'board-xo', game: 'xo', th: 'โต๊ะโอเอ็กซ์ (2 ที่นั่ง)', en: 'XO table set' },
  { id: 'board-hos', game: 'hos', th: 'โต๊ะหมากฮอส (2 ที่นั่ง)', en: 'Thai checkers table set' },
  { id: 'board-chess', game: 'chess', th: 'โต๊ะหมากรุกสากล (2 ที่นั่ง)', en: 'Chess table set' },
  { id: 'board-makruk', game: 'makruk', th: 'โต๊ะหมากรุกไทย (2 ที่นั่ง)', en: 'Thai chess table set' },
];
/** The catalog id of the หาสายลับ set (art/spy-set.ts): a set too, with eight seats. */
export const SPY_SET_ID = 'spy-set';
export const setGameOf = (item: string): SetGame | 'spy' | undefined =>
  item === SPY_SET_ID ? 'spy' : BOARD_SETS.find((s) => s.id === item)?.game;
export const SET_NAME: Record<SetGame | 'spy', string> = {
  xo: 'โอเอ็กซ์',
  hos: 'หมากฮอส',
  chess: 'หมากรุกสากล',
  makruk: 'หมากรุกไทย',
  spy: 'หาสายลับ',
};

// ---------------------------------------------------------------- seats
/** One of a set's two chairs: where a sitter stands, how they face, and the chair's box on the map. */
export interface SetSeat extends SeatPose {
  /** The seat number at the table (0 or 1): the left chair is 0 unless the set is mirrored. */
  seat: 0 | 1;
  side: 'left' | 'right';
  /** The chair's picture box on the map: [x, y (top), w, h]. */
  box: [number, number, number, number];
}
/**
 * The two seats of a set placed with its bottom-left corner at (x, y). The chairs sit 14 rows above the table's
 * bottom edge; the left one faces right, the right one faces left. Mirroring the set (`flip`) swaps which table seat
 * each chair is, nothing else (the picture is symmetric).
 */
export function setSeats(p: { x: number; y: number; flip?: boolean }): [SetSeat, SetSeat] {
  const base = p.y - CHAIR_LIFT;
  const make = (side: 'left' | 'right'): SetSeat => {
    const x = p.x + (side === 'left' ? SET.chairLeftX : SET.chairRightX);
    const face: SeatFace = side === 'left' ? 'right' : 'left';
    const pose = seatPose({ x, y: base }, { w: SET.chairW, h: SET.chairH }, face);
    const first = side === 'left';
    return {
      ...pose,
      side,
      seat: (first !== !!p.flip ? 0 : 1) as 0 | 1,
      box: [x, base - SET.chairH, SET.chairW, SET.chairH],
    };
  };
  return [make('left'), make('right')];
}
/** The chair of a table seat (0 or 1) on a set. */
export const setSeat = (p: { x: number; y: number; flip?: boolean }, seat: 0 | 1): SetSeat =>
  setSeats(p).find((s) => s.seat === seat)!;

// ---------------------------------------------------------------- positions
/** What is on one square, read from a table's position string. */
export type Mark =
  | { kind: 'X' | 'O' }
  | { kind: 'man'; side: 0 | 1; king: boolean }
  | { kind: 'chess'; sq: ChessSq }
  | { kind: 'makruk'; sq: MakrukSq };

/**
 * The squares of a position string, row by row: xo 9 characters (0 empty, 1 X, 2 O), hos 64 (0 empty, 1 cream man,
 * 2 red man, 3 cream king, 4 red king), chess and makruk 64 ('.' empty, else the piece letter). A string of the wrong
 * length (or none) is an empty board.
 */
export function marksOf(game: SetGame, pos: string | null | undefined): (Mark | null)[] {
  const n = game === 'xo' ? 9 : 64;
  const out: (Mark | null)[] = Array.from({ length: n }, () => null);
  if (!pos || pos.length !== n) return out;
  for (let i = 0; i < n; i++) {
    const c = pos[i]!;
    if (game === 'xo') out[i] = c === '1' ? { kind: 'X' } : c === '2' ? { kind: 'O' } : null;
    else if (game === 'hos') {
      const v = Number(c);
      out[i] = v >= 1 && v <= 4 ? { kind: 'man', side: ((v - 1) % 2) as 0 | 1, king: v > 2 } : null;
    } else if (game === 'makruk') out[i] = /[kmsnrpfKMSNRPF]/.test(c) ? { kind: 'makruk', sq: c as MakrukSq } : null;
    else out[i] = c !== '.' && /[pnbrqkPNBRQK]/.test(c) ? { kind: 'chess', sq: c as ChessSq } : null;
  }
  return out;
}

// ---------------------------------------------------------------- the boards (32 x 32, 4 px squares)
const CELL = 4;

function hosBoard(marks: (Mark | null)[]): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  const put = setupArt(cv, 32, 32, 1);
  const rnd = rngOf(9);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      boardSquare(put, c * CELL, r * CELL, CELL, (r + c) % 2 === 1, rnd, {});
      const m = marks[r * 8 + c];
      if (m?.kind !== 'man') continue;
      const s = piece(3, m.side === 0 ? CREAM : RED, false);
      const x = c * CELL + Math.floor((CELL - s.width) / 2);
      const y = r * CELL + Math.floor((CELL - s.height) / 2);
      blit(put, s, x, y, 'rgba(52,50,70,0.4)');
      // a king: a gold mark on the disc (the real tower sprite does not survive this size)
      if (m.king) put(c * CELL + 1, y, '#ffd447');
    }
  return cv;
}

/** XO: the game's wooden cells at 11 px (31 px wide), a 1 px outline around makes 32. */
function xoBoard(marks: (Mark | null)[]): HTMLCanvasElement {
  const cell = 11;
  const B = 3 * (cell - 1) + 1;
  const inner = document.createElement('canvas');
  const put = setupArt(inner, B, B, 1);
  const rnd = rngOf(5);
  for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(x, y, OUTLINE);
  const gs = Math.round(cell * 0.56);
  marks.forEach((m, i) => {
    const x0 = (i % 3) * (cell - 1);
    const y0 = Math.floor(i / 3) * (cell - 1);
    woodCell(put, x0, y0, cell, rnd, false);
    if (m && (m.kind === 'X' || m.kind === 'O')) {
      const g = glyph(m.kind, m.kind === 'X' ? X_COLOR : O_COLOR, gs);
      const off = Math.floor((cell - g.width) / 2);
      blit(put, g, x0 + off, y0 + off, 'rgba(52,50,70,0.4)');
    }
  });
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 32;
  const g = cv.getContext('2d')!;
  g.fillStyle = OUTLINE;
  g.fillRect(0, 0, 32, 32);
  g.drawImage(inner, 0, 0);
  return cv;
}

const DARK_PX = '#343246';
/** Shrink a real sprite by block: mostly empty = clear, mostly dark = outline, else the commonest colour (pixel clean). */
export function shrinkSprite(img: CanvasImageSource & { width: number; height: number }, f: number): HTMLCanvasElement {
  const w = Math.max(1, Math.round(img.width / f));
  const h = Math.max(1, Math.round(img.height / f));
  const src = document.createElement('canvas');
  src.width = img.width;
  src.height = img.height;
  const sg = src.getContext('2d', { willReadFrequently: true })!;
  sg.drawImage(img, 0, 0);
  const d = sg.getImageData(0, 0, img.width, img.height).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const og = out.getContext('2d')!;
  for (let oy = 0; oy < h; oy++)
    for (let ox = 0; ox < w; ox++) {
      const x0 = Math.floor(ox * f);
      const x1 = Math.max(x0 + 1, Math.floor((ox + 1) * f));
      const y0 = Math.floor(oy * f);
      const y1 = Math.max(y0 + 1, Math.floor((oy + 1) * f));
      let n = 0;
      let op = 0;
      let dark = 0;
      const cnt = new Map<string, number>();
      for (let y = y0; y < y1 && y < img.height; y++)
        for (let x = x0; x < x1 && x < img.width; x++) {
          n++;
          const i = (y * img.width + x) * 4;
          if (d[i + 3]! < 128) continue;
          op++;
          const lum = d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11;
          if (lum < 66) dark++;
          else {
            const k = `${d[i]},${d[i + 1]},${d[i + 2]}`;
            cnt.set(k, (cnt.get(k) ?? 0) + 1);
          }
        }
      if (n === 0 || op / n < 0.4) continue;
      if (dark / op >= 0.6 || !cnt.size) og.fillStyle = DARK_PX;
      else og.fillStyle = `rgb(${[...cnt.entries()].sort((a, b) => b[1] - a[1])[0]![0]})`;
      og.fillRect(ox, oy, 1, 1);
    }
  return out;
}

/** The chess pieces are shrunk 5 times (28 px tall becomes 6): the biggest that still fits four to a column. */
const CHESS_SHRINK = 5;
const shrunk = new Map<string, HTMLCanvasElement>();
let chessReady = false;
/** Called by the first live chess board: the piece pictures load once, and boards drawn before that are not kept. */
function ensureChessSprites() {
  if (chessReady) return;
  void loadChessSprites().then(() => {
    chessReady = true;
    cache.clear();
  });
}
function chessSprite(set: SetName, sq: ChessSq): HTMLCanvasElement | null {
  const kind = kindOf(sq);
  const key = `${set}|${kind}`;
  let s = shrunk.get(key);
  if (!s) {
    const img = spriteImg(set, kind);
    if (!img) return null;
    s = shrinkSprite(img, CHESS_SHRINK);
    shrunk.set(key, s);
  }
  return s;
}
function chessBoard(marks: (Mark | null)[], pair: ChessPair): HTMLCanvasElement {
  const sets = PAIR_SETS[pair] ?? PAIR_SETS.wb;
  const live = marks.some(Boolean);
  const heights = (['P', 'N', 'B', 'R', 'Q', 'K'] as const).map(
    (k) => chessSprite(sets[0], k)?.height ?? Math.round(28 / CHESS_SHRINK),
  );
  const lift = live ? Math.min(SET.head, Math.max(0, Math.max(...heights) - CELL)) : 0;
  const cv = document.createElement('canvas');
  const put = setupArt(cv, 32, 32 + lift, 1);
  const rnd = rngOf(9);
  const P2: Put = (x, y, c) => put(x, y + lift, c);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) boardSquare(P2, c * CELL, r * CELL, CELL, (r + c) % 2 === 1, rnd, {});
  const g = cv.getContext('2d')!;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const m = marks[r * 8 + c];
      if (m?.kind !== 'chess') continue;
      const s = chessSprite(m.sq === m.sq.toUpperCase() ? sets[0] : sets[1], m.sq);
      if (s) g.drawImage(s, c * CELL + Math.floor((CELL - s.width) / 2), lift + r * CELL + CELL - s.height);
    }
  return cv;
}

/** The หมากรุกไทย pieces are drawn in code (no pictures to load), shrunk 5 times like the chess ones. */
const MAKRUK_SHRINK = 5;
function makrukSprite(sq: MakrukSq): HTMLCanvasElement {
  const key = `mk|${sq}`;
  let s = shrunk.get(key);
  if (!s) {
    s = shrinkSprite(pieceSprite(mkKindOf(sq), mkSideOf(sq)), MAKRUK_SHRINK);
    shrunk.set(key, s);
  }
  return s;
}
/** หมากรุกไทย: one plain wood (the Thai board has no checker pattern), the tall pieces standing over the row above. */
function makrukBoard(marks: (Mark | null)[]): HTMLCanvasElement {
  const live = marks.some(Boolean);
  const lift = live ? Math.min(SET.head, Math.max(0, makrukSprite('K').height - CELL)) : 0;
  const cv = document.createElement('canvas');
  const put = setupArt(cv, 32, 32 + lift, 1);
  const rnd = rngOf(11);
  const P2: Put = (x, y, c) => put(x, y + lift, c);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) boardSquare(P2, c * CELL, r * CELL, CELL, PLAIN_SQ, rnd, {});
  const g = cv.getContext('2d')!;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const m = marks[r * 8 + c];
      if (m?.kind !== 'makruk') continue;
      const s = makrukSprite(m.sq);
      g.drawImage(s, c * CELL + Math.floor((CELL - s.width) / 2), lift + r * CELL + CELL - s.height);
    }
  return cv;
}

// ---------------------------------------------------------------- the whole set
/** The atlas pictures a set is made of: the table and one side chair (facing right), as found in decor.json. */
export interface SetPics {
  table: { x: number; y: number; w: number; h: number };
  chair: { x: number; y: number; w: number; h: number };
}

const cache = new Map<string, HTMLCanvasElement>();
const CACHE_MAX = 48;

/** The board alone (32 px wide, plus room above for tall pieces), for a position string or an empty board. */
export function boardCanvas(game: SetGame, pos?: string | null, pair: ChessPair = 'wb'): HTMLCanvasElement {
  const marks = marksOf(game, pos);
  if (game === 'xo') return xoBoard(marks);
  if (game === 'hos') return hosBoard(marks);
  if (game === 'makruk') return makrukBoard(marks);
  if (marks.some(Boolean)) ensureChessSprites();
  return chessBoard(marks, pair);
}

/**
 * The picture of a set: chairs, table, and the board on the table. `pos` is the table's position string while a
 * game runs (null = empty board). Pictures are cached by position; a chess board drawn before its piece pictures
 * loaded is drawn again later.
 */
export function setCanvas(
  game: SetGame,
  atlas: CanvasImageSource,
  pics: SetPics,
  pos?: string | null,
  pair: ChessPair = 'wb',
): HTMLCanvasElement {
  const key = `${game}|${pos ?? ''}|${game === 'chess' ? pair : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const board = boardCanvas(game, pos, pair);
  const lift = board.height - SET.board;
  const c = document.createElement('canvas');
  c.width = SET.w;
  c.height = SET.h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const { table, chair } = pics;
  const chairBase = SET.h - (SET.tableH - SET.chairTop - SET.chairH);
  const chairY = chairBase - SET.chairH;
  g.drawImage(atlas, chair.x, chair.y, chair.w, chair.h, SET.chairLeftX, chairY, chair.w, chair.h);
  // the right chair is the same picture mirrored
  g.save();
  g.translate(SET.chairRightX + chair.w, chairY);
  g.scale(-1, 1);
  g.drawImage(atlas, chair.x, chair.y, chair.w, chair.h, 0, 0, chair.w, chair.h);
  g.restore();
  g.drawImage(atlas, table.x, table.y, table.w, table.h, SET.tableX, SET.h - SET.tableH, table.w, table.h);
  g.drawImage(board, SET.boardX, SET.h - SET.tableH + SET.tableTop - lift);
  // a chess board without its pieces' pictures yet is not kept: the next frame draws it again
  const incomplete = game === 'chess' && !!pos && !chessReady;
  if (!incomplete) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, c);
  }
  return c;
}

// ---------------------------------------------------------------- the tag over a set
/** At most 10 letters (graphemes, so a Thai vowel or tone mark is never cut off its letter). */
const short = (name: string) => {
  const letters = [...new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(name)].map((x) => x.segment);
  return letters.length > 10 ? `${letters.slice(0, 9).join('')}…` : name;
};
/**
 * What the small tag over a set says, from its table: "กำลังเล่น · A กับ B" (with more than two players "A กับ B +N คน"),
 * "รอคู่ (1/2)" while one waits (a set of more seats: "รอเพื่อน (3/8)"), "พร้อมเล่น" when both are seated and the game has
 * not started. Nothing when nobody is there.
 */
export function setTag(t: { live: boolean; players: { name: string }[]; seats: number } | undefined): string | null {
  if (!t || !t.players.length) return null;
  const names = t.players.map((p) => short(p.name));
  const who = names.slice(0, 2).join(' กับ ') + (names.length > 2 ? ` +${names.length - 2} คน` : '');
  if (t.live) return `กำลังเล่น · ${who}`;
  if (t.players.length >= t.seats) return `พร้อมเล่น · ${who}`;
  return t.seats > 2 ? `รอเพื่อน (${t.players.length}/${t.seats})` : `รอคู่ (${t.players.length}/${t.seats})`;
}
