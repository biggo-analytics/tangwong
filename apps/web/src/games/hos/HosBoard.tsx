import { isKing, owner, type Piece } from '@tangwong/games';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Fit } from '../board/BoardStage';
import {
  blit,
  boardSquare,
  CREAM,
  dashedBox,
  OUTLINE,
  piece,
  RED,
  rngOf,
  type SquareMark,
  setupArt,
} from '../board/pixel';
import { Sil } from '../board/Sil';

/** Art pixels per square for this much room (a 1 px outline goes round the board). */
export const hosCell = (maxArt: number) => Math.max(10, Math.min(14, Math.floor((maxArt - 2) / 8)));

export interface HosBoardProps {
  board: Piece[];
  fit: Fit;
  /** Seat 1 sees the board turned round so their pieces are at the bottom. */
  flip: boolean;
  /** Squares tinted as the last move. */
  last: number[];
  /** The path picked so far (its last square is the chosen piece or the chain's current square). */
  sel: number[];
  /** Where the picked piece can go next, and whether that step captures. */
  targets: { to: number; cap: boolean }[];
  /** Pieces that would be captured by the next step. */
  captured: number[];
  /** Squares with a piece you can pick (all disabled when it is not your turn). */
  enabled: boolean;
  onSquare: (i: number) => void;
}

const WHO = ['ขาว', 'แดง'] as const;

/**
 * The ฮอส board, drawn as pixel art on one canvas: bevelled squares with flecks, flat 3/4 discs, crown-tower
 * kings, a yellow frame on the picked piece, yellow and red target squares, a dashed box on what would be captured.
 * An invisible button on every dark square carries the clicks and the labels.
 */
export function HosBoard(p: HosBoardProps) {
  const cell = hosCell(p.fit.maxArt);
  const K = p.fit.K;
  const B = 8 * cell + 2;
  const ref = useRef<HTMLCanvasElement>(null);
  const logical = (d: number) => (p.flip ? 63 - d : d);
  const key = [
    p.board.join(''),
    p.flip,
    p.last.join(),
    p.sel.join(),
    p.targets.map((t) => `${t.to}${t.cap}`).join(),
    p.captured.join(),
  ].join('|');
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const put = setupArt(cv, B, B, K);
    const rnd = rngOf(9);
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(x, y, OUTLINE);
    const n = cell - 3;
    const picked = p.sel[p.sel.length - 1];
    for (let d = 0; d < 64; d++) {
      const i = logical(d);
      const r = d >> 3;
      const c = d & 7;
      const t = p.targets.find((x) => x.to === i);
      const mark: SquareMark = {
        sel: picked === i,
        trail: p.sel.length > 1 && p.sel.slice(0, -1).includes(i),
        last: p.last.includes(i),
        dot: t ? (t.cap ? 'cap' : 'move') : undefined,
      };
      const x0 = 1 + c * cell;
      const y0 = 1 + r * cell;
      boardSquare(put, x0, y0, cell, (r + c) % 2 === 1, rnd, mark);
      const v = p.board[i]!;
      if (v) {
        const s = piece(n, owner(v) === 0 ? CREAM : RED, isKing(v));
        blit(
          put,
          s,
          x0 + Math.floor((cell - s.width) / 2),
          y0 + Math.floor((cell - s.height) / 2),
          'rgba(52,50,70,0.4)',
        );
        if (p.captured.includes(i)) dashedBox(put, x0, y0, cell);
      }
    }
  }, [key, cell, K]);
  const buttons = [];
  for (let d = 0; d < 64; d++) {
    const r = d >> 3;
    const c = d & 7;
    if ((r + c) % 2 === 0) continue;
    const i = logical(d);
    const v = p.board[i]!;
    const disc = v ? piece(cell - 3, owner(v) === 0 ? CREAM : RED, isKing(v)) : null;
    buttons.push(
      <button
        type="button"
        key={d}
        class="h-sq"
        data-sq={i}
        data-p={v}
        aria-label={`ช่อง แถว ${(i >> 3) + 1} คอลัมน์ ${(i & 7) + 1}${v ? ` ${isKing(v) ? 'ฮอส' : 'หมาก'}${WHO[owner(v)!]}` : ''}`}
        disabled={!p.enabled}
        style={{
          left: `${(1 + c * cell) * K}px`,
          top: `${(1 + r * cell) * K}px`,
          width: `${cell * K}px`,
          height: `${cell * K}px`,
        }}
        onClick={() => p.onSquare(i)}
      >
        {disc ? (
          <Sil
            src={disc}
            w={disc.width}
            h={disc.height}
            x={Math.floor((cell - disc.width) / 2)}
            y={Math.floor((cell - disc.height) / 2)}
            K={K}
          />
        ) : null}
      </button>,
    );
  }
  return (
    <fieldset class="h-frame bk-grid" aria-label="กระดานหมากฮอส" style={{ width: `${B * K}px`, height: `${B * K}px` }}>
      <canvas ref={ref} />
      <div class="bk-hit">{buttons}</div>
    </fieldset>
  );
}
