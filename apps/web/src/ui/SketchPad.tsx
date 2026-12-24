import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './common';

const W = 640;
const H = 400;
const COLORS = ['#252A47', '#E5484D', '#2D4BA0', '#2F9D57', '#E7B12F'];
const WIDTHS = [3, 7];
type Stroke = { c: string; w: number; p: [number, number][] };

/** A small drawing pad: pen colour and width, undo, clear. "เสร็จ" hands back a PNG of the drawing on white. */
export function SketchPad({ onDone, onCancel }: { onDone: (png: Blob) => void; onCancel: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const live = useRef<Stroke | null>(null);
  const [color, setColor] = useState(COLORS[0]!);
  const [width, setWidth] = useState(WIDTHS[0]!);
  const [count, setCount] = useState(0);

  const paint = () => {
    const g = cv.current?.getContext('2d');
    if (!g) return;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const s of [...strokes.current, ...(live.current ? [live.current] : [])]) {
      g.strokeStyle = s.c;
      g.lineWidth = s.w;
      g.beginPath();
      for (const [i, [x, y]] of s.p.entries()) {
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      if (s.p.length === 1) g.lineTo(s.p[0]![0] + 0.1, s.p[0]![1]);
      g.stroke();
    }
  };
  useEffect(paint, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [onCancel]);

  const at = (e: PointerEvent): [number, number] => {
    const r = cv.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const down = (e: PointerEvent) => {
    cv.current?.setPointerCapture(e.pointerId);
    live.current = { c: color, w: width, p: [at(e)] };
    paint();
  };
  const move = (e: PointerEvent) => {
    if (!live.current) return;
    live.current.p.push(at(e));
    paint();
  };
  const up = () => {
    if (!live.current) return;
    strokes.current.push(live.current);
    live.current = null;
    setCount(strokes.current.length);
    paint();
  };
  const done = () => {
    if (!strokes.current.length) return onCancel();
    cv.current?.toBlob((b) => (b ? onDone(b) : onCancel()), 'image/png');
  };
  return (
    <div class="sk">
      <canvas
        ref={cv}
        width={W}
        height={H}
        aria-label="พื้นที่วาด"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <div class="sk-bar">
        {COLORS.map((c) => (
          <button
            type="button"
            key={c}
            class="sk-dot"
            style={{ '--c': c }}
            aria-pressed={color === c}
            aria-label={`สีปากกา ${c}`}
            onClick={() => setColor(c)}
          />
        ))}
        {WIDTHS.map((w) => (
          <button
            type="button"
            key={w}
            class="sk-w"
            aria-pressed={width === w}
            aria-label={w === WIDTHS[0] ? 'เส้นบาง' : 'เส้นหนา'}
            onClick={() => setWidth(w)}
          >
            <i style={{ height: `${w}px` }} />
          </button>
        ))}
        <button
          type="button"
          class="btn sm ghost"
          disabled={!count}
          onClick={() => {
            strokes.current.pop();
            setCount(strokes.current.length);
            paint();
          }}
        >
          <Icon name="back" /> ย้อนกลับ
        </button>
        <button
          type="button"
          class="btn sm ghost"
          disabled={!count}
          onClick={() => {
            strokes.current = [];
            setCount(0);
            paint();
          }}
        >
          <Icon name="eraser" /> ล้างทั้งหมด
        </button>
        <span class="sk-end">
          <button type="button" class="btn sm ghost" onClick={onCancel}>
            ยกเลิก
          </button>
          <button type="button" class="btn sm primary" onClick={done}>
            เสร็จ ใส่ในโน้ต
          </button>
        </span>
      </div>
    </div>
  );
}
