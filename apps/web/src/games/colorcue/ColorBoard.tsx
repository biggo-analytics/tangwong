import { COLS, type ColorCell, ROWS } from '@tangwong/games';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type BoardKind, boardHeight, cellSize, LEFT, paintBoard, type Scene, TOP, ZOOM_CELL } from './paint';

const LABELS: Record<BoardKind, string> = {
  full: 'ตารางสี ใช้ลูกศรเลือกช่อง แล้วกด Enter เพื่อวางหมุด',
  zoom: 'ตารางสี ใช้ลูกศรเลือกช่อง แล้วกด Enter เพื่อวางหมุด',
  mini: 'ตารางสีทั้งหมด',
};
const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));

/** Keep a scrolling view of `w` by `h` cells on the board, centred on `at`. */
export const centred = (at: { c: number; r: number }, w: number, h: number) => ({
  x: clamp(at.c + 0.5 - w / 2, COLS - w),
  y: clamp(at.r + 0.5 - h / 2, ROWS - h),
});

/**
 * The colour board on a canvas: the whole board (`full`, or `mini` as a map), or a part of it that drags (`zoom`).
 * `onPick` gets a tapped cell; `onPan` a new corner of the view (from dragging the zoomed board or the map).
 */
export function ColorBoard(p: {
  kind: BoardKind;
  scene: Scene;
  view?: { x: number; y: number };
  /** Cells the zoomed view shows. */
  span?: { w: number; h: number };
  canPick?: boolean;
  onPick?(cell: ColorCell): void;
  onMove?(dx: number, dy: number): void;
  onEnter?(): void;
  onPan?(view: { x: number; y: number }): void;
  onSpan?(span: { w: number; h: number }): void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<ColorCell | null>(null);
  const drag = useRef<{ x: number; y: number; view: { x: number; y: number }; moved: boolean } | null>(null);
  const view = p.view ?? { x: 0, y: 0 };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    // WebKit reports a resize that changes the observed box in the same frame, so measure in the next one
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);
  const height = width ? boardHeight(p.kind, width) : 0;
  useEffect(() => {
    if (p.kind === 'zoom' && width) p.onSpan?.({ w: (width - LEFT) / ZOOM_CELL, h: (height - TOP) / ZOOM_CELL });
  }, [p.kind, width, height]);
  // every render: the scene is cheap to draw, and the theme may have changed under it
  useEffect(() => {
    if (ref.current) paintBoard(ref.current, p.kind, view, { ...p.scene, hover: p.canPick ? hover : null });
  });

  const spot = (e: PointerEvent): { fx: number; fy: number; cell: ColorCell | null } => {
    const el = ref.current!;
    const box = el.getBoundingClientRect();
    const s = cellSize(p.kind, el.clientWidth);
    const x = ((e.clientX - box.left) * el.clientWidth) / box.width - (p.kind === 'mini' ? 0 : LEFT);
    const y = ((e.clientY - box.top) * el.clientHeight) / box.height - (p.kind === 'mini' ? 0 : TOP);
    const fx = x / s + view.x;
    const fy = y / s + view.y;
    const out = x < 0 || y < 0 || fx >= COLS || fy >= ROWS;
    return { fx, fy, cell: out ? null : { c: Math.floor(fx), r: Math.floor(fy) } };
  };
  const pan = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !p.onPan || !p.span) return;
    if (p.kind === 'mini') {
      const at = spot(e);
      p.onPan(centred({ c: at.fx - 0.5, r: at.fy - 0.5 }, p.span.w, p.span.h));
    } else if (p.kind === 'zoom' && d.moved)
      p.onPan({
        x: clamp(d.view.x - (e.clientX - d.x) / ZOOM_CELL, COLS - p.span.w),
        y: clamp(d.view.y - (e.clientY - d.y) / ZOOM_CELL, ROWS - p.span.h),
      });
  };

  return (
    <canvas
      ref={ref}
      class={`cue-board cue-${p.kind}${p.canPick ? ' can' : ''}`}
      style={p.kind === 'zoom' || !height ? undefined : { height: `${height}px` }}
      role="img"
      aria-label={LABELS[p.kind]}
      tabIndex={p.canPick ? 0 : undefined}
      onPointerDown={(e) => {
        if (e.button) return;
        drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
        e.currentTarget.setPointerCapture?.(e.pointerId);
        if (p.kind === 'mini') pan(e);
      }}
      onPointerMove={(e) => {
        if (p.canPick && p.kind === 'full' && e.pointerType === 'mouse') {
          const { cell } = spot(e);
          if (cell?.c !== hover?.c || cell?.r !== hover?.r) setHover(cell);
        }
        const d = drag.current;
        if (!d) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) d.moved = true;
        pan(e);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d || p.kind === 'mini' || (d.moved && p.kind === 'zoom')) return;
        const { cell } = spot(e);
        if (cell) p.onPick?.(cell);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onPointerLeave={() => setHover(null)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (step) {
          e.preventDefault();
          p.onMove?.(step[0]!, step[1]!);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          p.onEnter?.();
        }
      }}
    />
  );
}
