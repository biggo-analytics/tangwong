import type { Cell } from '@tangwong/games';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { Fit } from '../board/BoardStage';
import { blit, glyph, O_COLOR, OUTLINE, rngOf, setupArt, woodCell, X_COLOR } from '../board/pixel';
import { Sil } from '../board/Sil';

const MARK = ['X', 'O'] as const;

/** Art pixels per cell side for this much room (cells overlap by 1 px, so one 1 px line separates two cells). */
export const oxCell = (maxArt: number) => Math.max(24, Math.min(40, Math.floor((maxArt - 1) / 3) + 1));

/**
 * The OX board, drawn as pixel-art tiles on one canvas, with an invisible button grid on top
 * (the buttons carry the labels and the clicks).
 */
export function OxBoard(p: {
  board: Cell[];
  line: number[] | null;
  /** Cells can be played (your turn). */
  enabled: boolean;
  /** The mark I would place (1 = X, 2 = O): an empty cell shows a faint ghost of it on hover. */
  mark?: 1 | 2;
  fit: Fit;
  onPick: (cell: number) => void;
}) {
  const cell = oxCell(p.fit.maxArt);
  const K = p.fit.K;
  const B = 3 * (cell - 1) + 1;
  const ref = useRef<HTMLCanvasElement>(null);
  const key = `${p.board.join('')}|${p.line?.join(',') ?? ''}`;
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const put = setupArt(cv, B, B, K);
    const rnd = rngOf(5);
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) put(x, y, OUTLINE);
    const gs = Math.round(cell * 0.56);
    p.board.forEach((c, i) => {
      const x0 = (i % 3) * (cell - 1);
      const y0 = Math.floor(i / 3) * (cell - 1);
      woodCell(put, x0, y0, cell, rnd, p.line?.includes(i) ?? false);
      if (c !== 0) {
        const g = glyph(MARK[c - 1]!, c === 1 ? X_COLOR : O_COLOR, gs);
        const off = Math.floor((cell - g.width) / 2);
        blit(put, g, x0 + off, y0 + off, 'rgba(52,50,70,0.4)');
      }
    });
  }, [key, cell, K]);
  // the mark I would place, drawn once (the same glyph as the board's own marks)
  const ghost = useMemo(
    () => (p.mark ? glyph(MARK[p.mark - 1]!, p.mark === 1 ? X_COLOR : O_COLOR, Math.round(cell * 0.56)) : null),
    [p.mark, cell],
  );
  return (
    <fieldset class="x-frame bk-grid" aria-label="กระดานโอเอ็กซ์" style={{ width: `${B * K}px`, height: `${B * K}px` }}>
      <canvas ref={ref} />
      <div class="x-board bk-hit">
        {p.board.map((c, i) => (
          <button
            type="button"
            key={i}
            class="x-cell"
            aria-label={`ช่อง ${i + 1}${c ? ` ${MARK[c - 1]}` : ''}`}
            disabled={!p.enabled || c !== 0}
            style={{
              left: `${(i % 3) * (cell - 1) * K}px`,
              top: `${Math.floor(i / 3) * (cell - 1) * K}px`,
              width: `${cell * K}px`,
              height: `${cell * K}px`,
            }}
            onClick={() => p.onPick(i)}
          >
            {c === 0 && ghost && (
              <Sil
                src={ghost}
                w={ghost.width}
                h={ghost.height}
                x={Math.floor((cell - ghost.width) / 2)}
                y={Math.floor((cell - ghost.height) / 2)}
                K={K}
                ghost
              />
            )}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
