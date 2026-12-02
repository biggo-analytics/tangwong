import type { ChessPair, ChessPromo, ChessSq } from '@tangwong/games';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Fit } from '../board/BoardStage';
import { boardSquare, DARK_SQ, LIGHT_SQ, OUTLINE, type Put, rngOf, type SquareMark, setupArt } from '../board/pixel';
import { Sil } from '../board/Sil';
import { kindOf, loadChessSprites, PAIR_SETS, SET_NAME, type SetName, SPRITE_H, spriteImg } from './art';

/** Art pixels per square for this much room (a 1 px outline goes round the board). 20 fits the 28 px pieces best. */
export const chessCell = (maxArt: number) => Math.max(14, Math.min(20, Math.floor((maxArt - 2) / 8)));
/** Art pixels the tallest piece stands above its own square. */
export const chessLift = (cell: number) => Math.max(0, SPRITE_H - cell);
/** What the board wants from the stage: room for square 20 and the 8 px that pieces stand above row 8. */
export const CHESS_WANT = {
  min: 8 * 20 + 2,
  lift: chessLift(20),
  alt: { min: 8 * 18 + 2, lift: chessLift(18) },
} as const;

export interface ChessBoardProps {
  board: ChessSq[];
  fit: Fit;
  /** The black side sees the board turned round. */
  flip: boolean;
  pair: ChessPair;
  /** From and to of the last move. */
  last: [number, number] | null;
  /** The square of the king in check, or -1. */
  check: number;
  /** The picked piece. */
  sel: number | null;
  /** Where it can go, and whether that takes a piece. */
  targets: { to: number; cap: boolean }[];
  /** Squares can be tapped (your turn). */
  enabled: boolean;
  /** A pawn waiting for the choice of promotion piece. */
  promo: { to: number; white: boolean } | null;
  onSquare: (i: number) => void;
  onPromo: (p: ChessPromo | null) => void;
}

const NAME = { P: 'เบี้ย', N: 'ม้า', B: 'บิชอป', R: 'เรือ', Q: 'ราชินี', K: 'ราชา' } as const;
const PROMOS: readonly ChessPromo[] = ['Q', 'R', 'B', 'N'];

/* tiny 3x5 pixel letters for the board edge: a-h and 1-8 */
const GLYPH: Record<string, string[]> = {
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
function letter(p: Put, ch: string, x0: number, y0: number, col: string) {
  GLYPH[ch]?.forEach((line, y) => {
    for (let x = 0; x < 3; x++) if (line[x] === '#') p(x0 + x, y0 + y, col);
  });
}

/** A dark outline round the pixels of a glyph, so it reads on top of a piece. */
function glyphOutline(p: Put, ch: string, x0: number, y0: number) {
  GLYPH[ch]?.forEach((line, y) => {
    for (let x = 0; x < 3; x++)
      if (line[x] === '#')
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) p(x0 + x + dx, y0 + y + dy, OUTLINE);
  });
}

/** A rounded yellow dot for a quiet legal move. */
function moveDot(p: Put, x0: number, y0: number, s: number) {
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
function capRing(p: Put, x0: number, y0: number, s: number) {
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

/**
 * The chess board, drawn as pixel art on one canvas: the same bevelled wood squares as the ฮอส board, a–h and 1–8 in
 * the corner squares, the piece pictures standing 3/4 view (taller than a square, so each row is drawn over the row above),
 * tinted last move, yellow dots for moves and red rings for captures, a red square for a king in check, and the
 * promotion picker over a flat 45% dim. An invisible button on every square carries the clicks and the labels.
 */
export function ChessBoard(p: ChessBoardProps) {
  const cell = chessCell(p.fit.maxArt);
  const K = p.fit.K;
  const B = 8 * cell + 2;
  const lift = chessLift(cell);
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void loadChessSprites().then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  const logical = (d: number) => (p.flip ? 63 - d : d);
  const display = (i: number) => (p.flip ? 63 - i : i);
  const sets = PAIR_SETS[p.pair];
  const setOf = (v: ChessSq): SetName => (v === v.toUpperCase() ? sets[0] : sets[1]);
  // the promotion strip: four squares from the edge square inwards, in the column of the pawn
  const strip = p.promo
    ? (() => {
        const d = display(p.promo.to);
        const c = d & 7;
        const down = d >> 3 === 0;
        return PROMOS.map((pr, k) => ({ pr, d: (down ? k : 7 - k) * 8 + c }));
      })()
    : null;
  const key = [
    p.board.join(''),
    p.flip,
    p.pair,
    p.last?.join() ?? '',
    p.check,
    p.sel ?? '',
    p.targets.map((t) => `${t.to}${t.cap}`).join(),
    p.promo ? `${p.promo.to}${p.promo.white}` : '',
    ready,
  ].join('|');
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const raw = setupArt(cv, B, B + lift, K);
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const put: Put = (x, y, c) => raw(x, y + lift, c);
    const rnd = rngOf(9);
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(x, y, OUTLINE);
    const org = (d: number): [number, number] => [1 + (d & 7) * cell, 1 + (d >> 3) * cell];
    const piece = (v: ChessSq, x0: number, y0: number) => {
      const img = spriteImg(setOf(v), kindOf(v));
      if (img) g.drawImage(img, x0 + Math.floor((cell - img.width) / 2), y0 + lift + cell - img.height);
    };
    const sq = (d: number, o: Partial<SquareMark> = {}) => {
      const i = logical(d);
      const dark = ((d >> 3) + (d & 7)) % 2 === 1;
      const [x0, y0] = org(d);
      const t = p.targets.find((x) => x.to === i);
      boardSquare(put, x0, y0, cell, dark, rnd, {
        sel: p.sel === i,
        last: !!p.last && (p.last[0] === i || p.last[1] === i),
        chk: p.check === i,
        ...o,
      });
      return { x0, y0, i, dark, t };
    };
    // a–h along the bottom row and 1–8 down the left column, in the corner squares; over a piece they get a dark outline
    const label = (d: number, over: boolean) => {
      const i = logical(d);
      const [x0, y0] = org(d);
      const dark = ((d >> 3) + (d & 7)) % 2 === 1;
      const lc = over ? '#fff3d6' : dark ? LIGHT_SQ[0] : DARK_SQ[0];
      const items: [string, number, number][] = [];
      if ((d & 7) === 0) items.push([String(8 - (i >> 3)), x0 + 2, y0 + 2]);
      if (d >> 3 === 7) items.push(['abcdefgh'[i & 7]!, x0 + cell - 5, y0 + cell - 7]);
      for (const [ch, x, y] of items) {
        if (over) glyphOutline(put, ch, x, y);
        letter(put, ch, x, y, lc);
      }
    };
    for (let d = 0; d < 64; d++) {
      const { x0, y0, i, t } = sq(d);
      if (!p.board[i]) label(d, false);
      if (t && !t.cap && !p.board[i]) moveDot(put, x0, y0, cell);
    }
    // row by row from the top: a piece stands over the bottom of the row above it
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const d = r * 8 + c;
        const i = logical(d);
        const v = p.board[i]!;
        const [x0, y0] = org(d);
        if (v) piece(v, x0, y0);
        const t = p.targets.find((x) => x.to === i);
        if (t?.cap) capRing(put, x0, y0, cell);
      }
    }
    for (let d = 0; d < 64; d++) if (p.board[logical(d)]) label(d, true);
    if (p.promo && strip) {
      // the whole board (pieces and all) is dimmed by a flat 45% #343246, then the strip opens on top
      const img = g.getImageData(0, 0, B, B + lift);
      const [or, og, ob] = [0x34, 0x32, 0x46];
      for (let k = 0; k < img.data.length; k += 4) {
        if (!img.data[k + 3]) continue;
        img.data[k] = Math.round(img.data[k]! + (or - img.data[k]!) * 0.45);
        img.data[k + 1] = Math.round(img.data[k + 1]! + (og - img.data[k + 1]!) * 0.45);
        img.data[k + 2] = Math.round(img.data[k + 2]! + (ob - img.data[k + 2]!) * 0.45);
      }
      g.putImageData(img, 0, 0);
      const ds = strip.map((s) => s.d).sort((a, b) => a - b);
      const [x0] = org(ds[0]!);
      const yTop = org(ds[0]!)[1];
      const yBot = org(ds[3]!)[1] + cell;
      for (let y = yTop - 1; y <= yBot; y++) {
        put(x0 - 1, y, OUTLINE);
        put(x0 + cell, y, OUTLINE);
      }
      for (let x = x0 - 1; x <= x0 + cell; x++) {
        put(x, yTop - 1, OUTLINE);
        put(x, yBot, OUTLINE);
      }
      for (const d of ds) boardSquare(put, ...org(d), cell, false, rnd, { sel: d === strip[0]!.d });
      for (const d of ds) {
        const s = strip.find((x) => x.d === d)!;
        piece(p.promo.white ? s.pr : (s.pr.toLowerCase() as ChessSq), ...org(d));
      }
    }
  }, [key, cell, K]);

  const fileOf = (i: number) => 'abcdefgh'[i & 7]!;
  const squareName = (i: number) => `${fileOf(i)}${8 - (i >> 3)}`;
  const buttons = [];
  for (let d = 0; d < 64; d++) {
    const r = d >> 3;
    const c = d & 7;
    const i = logical(d);
    const v = p.board[i]!;
    // a piece is taller than its square: its button reaches up over what it covers
    const up = v ? lift : 0;
    const img = v ? spriteImg(setOf(v), kindOf(v)) : undefined;
    buttons.push(
      <button
        type="button"
        key={d}
        class="ch-sq"
        data-sq={i}
        data-n={squareName(i)}
        data-p={v}
        aria-label={`${squareName(i)}${v ? ` ${NAME[kindOf(v)]}${SET_NAME[setOf(v)]}` : ''}`}
        disabled={!p.enabled || !!p.promo}
        style={{
          left: `${(1 + c * cell) * K}px`,
          top: `${(1 + r * cell - up) * K}px`,
          width: `${cell * K}px`,
          height: `${(cell + up) * K}px`,
        }}
        onClick={() => p.onSquare(i)}
      >
        {/* the hover outline follows the piece's own picture, not this button, which is stretched over the row above */}
        {img && (
          <Sil
            src={img}
            w={img.width}
            h={img.height}
            x={Math.floor((cell - img.width) / 2)}
            y={cell - img.height + up}
            K={K}
          />
        )}
      </button>,
    );
  }
  return (
    <fieldset
      class="bk-grid ch-frame"
      aria-label="กระดานหมากรุกสากล"
      style={{ width: `${B * K}px`, height: `${B * K}px` }}
    >
      <canvas ref={ref} class="ch-cv" style={{ top: `${-lift * K}px` }} />
      <div class="bk-hit">{buttons}</div>
      {p.promo && strip && (
        <div class="bk-hit ch-promo">
          <button type="button" class="ch-cancel" aria-label="ยกเลิกการเลื่อนขั้น" onClick={() => p.onPromo(null)} />
          {strip.map((s) => (
            <button
              type="button"
              key={s.pr}
              class="ch-pro"
              data-promo={s.pr}
              aria-label={`เลื่อนขั้นเป็น${NAME[s.pr]}`}
              style={{
                left: `${(1 + (s.d & 7) * cell) * K}px`,
                top: `${(1 + (s.d >> 3) * cell) * K}px`,
                width: `${cell * K}px`,
                height: `${cell * K}px`,
              }}
              onClick={() => p.onPromo(s.pr)}
            />
          ))}
        </div>
      )}
    </fieldset>
  );
}
