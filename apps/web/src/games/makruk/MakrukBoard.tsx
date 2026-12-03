import type { MakrukSq } from '@tangwong/games';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Fit } from '../board/BoardStage';
import { capRing, glyphOutline, letter, moveDot } from '../board/marks';
import { boardSquare, OUTLINE, PLAIN_SQ, type Put, rngOf, setupArt } from '../board/pixel';
import { Sil } from '../board/Sil';
import { MK_SPRITE_H, mkKindOf, mkSideOf, PIECE_NAME, SIDE_NAME, spriteOf } from './art';

/** Art pixels per square for this much room (a 1 px outline goes round the board). 20 fits the pieces best. */
export const makrukCell = (maxArt: number) => Math.max(14, Math.min(20, Math.floor((maxArt - 2) / 8)));
/** Art pixels the tallest piece (the ขุน) stands above its own square. */
export const makrukLift = (cell: number) => Math.max(0, MK_SPRITE_H - cell + 1);
/** What the board wants from the stage: room for square 20 and what the ขุน stands above row 8. */
export const MAKRUK_WANT = {
  min: 8 * 20 + 2,
  lift: makrukLift(20),
  alt: { min: 8 * 18 + 2, lift: makrukLift(18) },
} as const;

export interface MakrukBoardProps {
  board: MakrukSq[];
  fit: Fit;
  /** The black side sees the board turned round. */
  flip: boolean;
  /** From and to of the last move. */
  last: [number, number] | null;
  /** The square of the ขุน in check, or -1. */
  check: number;
  /** The picked piece. */
  sel: number | null;
  /** Where it can go, and whether that takes a piece. */
  targets: { to: number; cap: boolean }[];
  /** Squares can be tapped (your turn). */
  enabled: boolean;
  onSquare: (i: number) => void;
}

const SHADOW = 'rgba(52,50,70,0.35)';

/**
 * The หมากรุกไทย board, drawn as pixel art on one canvas: one plain wood (the Thai board has no checker pattern), a–h and
 * 1–8 in the edge squares, the code-drawn pieces standing 3/4 view with a soft shadow (taller than a square, so each row
 * is drawn over the row above), tinted last move, yellow dots for moves and red rings for captures, a red square for a
 * ขุน in check. An invisible button on every square carries the clicks and the labels.
 */
export function MakrukBoard(p: MakrukBoardProps) {
  const cell = makrukCell(p.fit.maxArt);
  const K = p.fit.K;
  const B = 8 * cell + 2;
  const lift = makrukLift(cell);
  const ref = useRef<HTMLCanvasElement>(null);
  const logical = (d: number) => (p.flip ? 63 - d : d);
  const key = [
    p.board.join(','),
    p.flip,
    p.last?.join() ?? '',
    p.check,
    p.sel ?? '',
    p.targets.map((t) => `${t.to}${t.cap}`).join(),
  ].join('|');
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const raw = setupArt(cv, B, B + lift, K);
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const put: Put = (x, y, c) => raw(x, y + lift, c);
    const rnd = rngOf(11);
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(x, y, OUTLINE);
    const org = (d: number): [number, number] => [1 + (d & 7) * cell, 1 + (d >> 3) * cell];
    const label = (d: number, over: boolean) => {
      const i = logical(d);
      const [x0, y0] = org(d);
      const lc = over ? '#fff3d6' : PLAIN_SQ[2];
      const items: [string, number, number][] = [];
      if ((d & 7) === 0) items.push([String(8 - (i >> 3)), x0 + 2, y0 + 2]);
      if (d >> 3 === 7) items.push(['abcdefgh'[i & 7]!, x0 + cell - 5, y0 + cell - 7]);
      for (const [ch, x, y] of items) {
        if (over) glyphOutline(put, ch, x, y);
        letter(put, ch, x, y, lc);
      }
    };
    for (let d = 0; d < 64; d++) {
      const i = logical(d);
      const [x0, y0] = org(d);
      boardSquare(put, x0, y0, cell, PLAIN_SQ, rnd, {
        sel: p.sel === i,
        last: !!p.last && (p.last[0] === i || p.last[1] === i),
        chk: p.check === i,
      });
      if (!p.board[i]) label(d, false);
      const t = p.targets.find((x) => x.to === i);
      if (t && !t.cap && !p.board[i]) moveDot(put, x0, y0, cell);
    }
    // row by row from the top: a piece stands over the bottom of the row above it
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const d = r * 8 + c;
        const i = logical(d);
        const v = p.board[i];
        const [x0, y0] = org(d);
        if (v) {
          const s = spriteOf(v);
          const x = x0 + Math.floor((cell - s.width) / 2);
          const y = y0 + lift + cell - s.height - 1;
          g.fillStyle = SHADOW;
          g.fillRect(x + 2, y + s.height - 1, s.width - 2, 2);
          g.drawImage(s, x, y);
        }
        if (p.targets.find((x) => x.to === i)?.cap) capRing(put, x0, y0, cell);
      }
    for (let d = 0; d < 64; d++) if (p.board[logical(d)]) label(d, true);
  }, [key, cell, K]);

  const squareName = (i: number) => `${'abcdefgh'[i & 7]}${8 - (i >> 3)}`;
  const buttons = [];
  for (let d = 0; d < 64; d++) {
    const r = d >> 3;
    const c = d & 7;
    const i = logical(d);
    const v = p.board[i] ?? '';
    // a piece may be taller than its square: its button reaches up over what it covers
    const s = v ? spriteOf(v) : null;
    const up = s ? Math.max(0, s.height + 1 - cell) : 0;
    buttons.push(
      <button
        type="button"
        key={d}
        class="mk-sq"
        data-sq={i}
        data-n={squareName(i)}
        data-p={v}
        aria-label={`${squareName(i)}${v ? ` ${PIECE_NAME[mkKindOf(v)]}${SIDE_NAME[mkSideOf(v)]}` : ''}`}
        disabled={!p.enabled}
        style={{
          left: `${(1 + c * cell) * K}px`,
          top: `${(1 + r * cell - up) * K}px`,
          width: `${cell * K}px`,
          height: `${(cell + up) * K}px`,
        }}
        onClick={() => p.onSquare(i)}
      >
        {/* the hover outline follows the piece's own picture, not this button */}
        {s && (
          <Sil
            src={s}
            w={s.width}
            h={s.height}
            x={Math.floor((cell - s.width) / 2)}
            y={cell + up - s.height - 1}
            K={K}
          />
        )}
      </button>,
    );
  }
  return (
    <fieldset
      class="bk-grid ch-frame mk-frame"
      aria-label="กระดานหมากรุกไทย"
      style={{ width: `${B * K}px`, height: `${B * K}px` }}
    >
      <canvas ref={ref} class="ch-cv" style={{ top: `${-lift * K}px` }} />
      <div class="bk-hit">{buttons}</div>
    </fieldset>
  );
}
