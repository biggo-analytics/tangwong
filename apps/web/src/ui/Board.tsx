import type { Member, Stroke } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BASIC_COLORS, ERASER_WIDTH, PALETTE, type Pen } from '../lib/draw-pen';
import type { HouseSession } from '../lib/house';
import { Notes } from './BoardCards';
import { Icon, Modal } from './common';
import { FilesPane } from './Files';

export { Notes };

function drawStroke(g: CanvasRenderingContext2D, s: Stroke) {
  const w = g.canvas.width;
  const h = g.canvas.height;
  g.save();
  g.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
  g.strokeStyle = PALETTE[s.c] ?? PALETTE[0];
  g.lineWidth = s.w * (w / 1280);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i + 1 < s.p.length; i += 2) {
    const x = (s.p[i]! / 1000) * w;
    const y = (s.p[i + 1]! / 1000) * h;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  if (s.p.length === 2) g.lineTo((s.p[0]! / 1000) * w + 0.1, (s.p[1]! / 1000) * h);
  g.stroke();
  g.restore();
}

export type { Pen };

/**
 * Shared drawing surface: replays `strokes()`, listens for remote strokes and, when `enabled`,
 * turns pointer input into normalised strokes sent in chunks of up to 300 points.
 */
export function useSketch(
  ref: { current: HTMLCanvasElement | null },
  o: {
    strokes: () => Stroke[];
    listen: (fn: (s: Stroke | null) => void) => () => void;
    send: (s: Stroke) => void;
    enabled: boolean;
    pen: Pen;
  },
) {
  // Bind before the first paint of a turn. Replacing the listeners on a colour change
  // can lose the pointerdown of a stroke that is still in progress.
  const selected = useRef(o.pen);
  useLayoutEffect(() => {
    selected.current = o.pen;
  }, [o.pen]);
  useLayoutEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    let cur: number[] | null = null;
    let pen = selected.current;
    const redraw = () => {
      cur = null;
      g.clearRect(0, 0, cv.width, cv.height);
      for (const s of o.strokes()) drawStroke(g, s);
    };
    redraw();
    const unlisten = o.listen((s) => (s ? drawStroke(g, s) : redraw()));
    if (!o.enabled) return unlisten;
    const pt = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return [
        Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 1000),
        Math.round(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * 1000),
      ] as const;
    };
    const flush = (final: boolean) => {
      if (!cur || cur.length < 2) return;
      const { color, width, erase } = pen;
      const s: Stroke = { c: color, w: erase ? ERASER_WIDTH : width, e: erase, p: cur.slice(0, 400) };
      o.send(s);
      // continue a long line as a new stroke that starts where this one ended
      cur = final ? null : cur.slice(-2);
    };
    const down = (e: PointerEvent) => {
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {
        // synthetic pointers cannot be captured
      }
      // All segments of a drag share the tool selected at pointerdown.
      pen = selected.current;
      cur = [...pt(e)];
    };
    const move = (e: PointerEvent) => {
      if (!cur) return;
      const [x, y] = pt(e);
      const lx = cur[cur.length - 2]!;
      const ly = cur[cur.length - 1]!;
      if (Math.abs(x - lx) + Math.abs(y - ly) < 3) return;
      cur.push(x, y);
      const { color, width, erase } = pen;
      drawStroke(g, { c: color, w: erase ? ERASER_WIDTH : width, e: erase, p: [lx, ly, x, y] });
      if (cur.length >= 300) flush(false);
    };
    const up = () => flush(true);
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('lostpointercapture', up);
    return () => {
      unlisten();
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      cv.removeEventListener('lostpointercapture', up);
    };
  }, [o.enabled]);
}

export function PenTools({
  pen,
  setPen,
  children,
}: {
  pen: Pen;
  setPen: (p: Pen) => void;
  children?: ComponentChildren;
}) {
  return (
    <div class="wbtools">
      {BASIC_COLORS.map((c, i) => (
        <button
          type="button"
          key={c}
          class="sw3"
          style={{ '--c': c }}
          aria-pressed={!pen.erase && pen.color === i}
          aria-label={`สีที่ ${i + 1}`}
          onClick={() => setPen({ ...pen, color: i, erase: false })}
        />
      ))}
      <select
        value={String(pen.width)}
        aria-label="ขนาดปากกา"
        onChange={(e) => setPen({ ...pen, width: Number((e.target as HTMLSelectElement).value) })}
      >
        <option value="2">เส้นเล็ก</option>
        <option value="4">เส้นกลาง</option>
        <option value="9">เส้นใหญ่</option>
      </select>
      <button
        type="button"
        class="btn sm"
        aria-pressed={pen.erase}
        onClick={() => setPen({ ...pen, erase: !pen.erase })}
      >
        <Icon name="eraser" />
        ยางลบ
      </button>
      {children}
    </div>
  );
}

function Whiteboard({ house }: { house: HouseSession }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pen, setPen] = useState<Pen>({ color: 0, width: 4, erase: false });
  useSketch(ref, {
    strokes: () => house.strokes,
    listen: (fn) => {
      const prev = house.onStroke;
      house.onStroke = (s) => {
        prev?.(s);
        fn(s);
      };
      return () => {
        house.onStroke = prev;
      };
    },
    send: (s) => {
      house.send({ t: 'wb.stroke', stroke: s });
      house.strokes.push(s);
    },
    enabled: true,
    pen,
  });
  return (
    <section class="bpane">
      <PenTools pen={pen} setPen={setPen}>
        <button type="button" class="btn sm" onClick={() => house.send({ t: 'wb.clear' })}>
          <Icon name="trash" />
          ล้างกระดาน
        </button>
      </PenTools>
      <div class="wbwrap">
        <canvas ref={ref} width={1280} height={720} aria-label="ไวท์บอร์ด วาดด้วยเมาส์หรือนิ้ว" />
      </div>
      <p class="muted wbnote">ทุกคนในบ้านเห็นภาพตอนวาดและดูย้อนหลังได้</p>
    </section>
  );
}

export type BoardTab = 'notes' | 'wb' | 'files';
const TABS: [BoardTab, string][] = [
  ['notes', 'โน้ตบนบอร์ด'],
  ['wb', 'ไวท์บอร์ด'],
  ['files', 'ไฟล์'],
];

export function BoardModal({
  open,
  house,
  members,
  onClose,
  initial = 'notes',
}: {
  open: boolean;
  house: HouseSession;
  members?: Member[];
  onClose: () => void;
  initial?: BoardTab;
}) {
  const [tab, setTab] = useState<BoardTab>(initial);
  useEffect(() => {
    if (open) setTab(initial);
  }, [open, initial]);
  return (
    <Modal
      panel
      open={open}
      onClose={onClose}
      icon="note"
      title="บอร์ดของบ้าน"
      sub="แปะโน้ต วาดรูป ทายคำ หรือแชร์ไฟล์กับคนในบ้าน"
    >
      <div class="tabs btabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'notes' && <Notes house={house} members={members} />}
      {tab === 'wb' && <Whiteboard house={house} />}
      {tab === 'files' && <FilesPane house={house} />}
    </Modal>
  );
}
