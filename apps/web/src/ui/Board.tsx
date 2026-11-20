import type { Stroke } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { me, toast } from '../lib/store';
import { clock, day } from '../lib/util';
import { Icon, Modal } from './common';

const NOTE_COLORS = ['#FFE58A', '#FFC2CF', '#BFE3FF', '#C9F2C7', '#E3D4FF'];
const NOTE_NAMES = ['เหลือง', 'ชมพู', 'ฟ้า', 'เขียว', 'ม่วง'];
export const PEN_COLORS = ['#252A47', '#E5484D', '#2D4BA0', '#2F9D57', '#E7B12F', '#7A55C0', '#F08A3C', '#FFFFFF'];

function drawStroke(g: CanvasRenderingContext2D, s: Stroke) {
  const w = g.canvas.width;
  const h = g.canvas.height;
  g.save();
  g.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
  g.strokeStyle = PEN_COLORS[s.c] ?? '#252A47';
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

function Whiteboard({ house }: { house: HouseSession }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(4);
  const [erase, setErase] = useState(false);

  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    const redraw = () => {
      g.clearRect(0, 0, cv.width, cv.height);
      for (const s of house.strokes) drawStroke(g, s);
    };
    redraw();
    const prev = house.onStroke;
    house.onStroke = (s) => {
      prev?.(s);
      if (s) drawStroke(g, s);
      else redraw();
    };
    let cur: number[] | null = null;
    const pt = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return [
        Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 1000),
        Math.round(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * 1000),
      ] as const;
    };
    const flush = (final: boolean) => {
      if (!cur || cur.length < 2) return;
      const s: Stroke = { c: color, w: erase ? 24 : width, e: erase, p: cur.slice(0, 400) };
      house.send({ t: 'wb.stroke', stroke: s });
      house.strokes.push(s);
      // continue a long line as a new stroke that starts where this one ended
      cur = final ? null : cur.slice(-2);
    };
    const down = (e: PointerEvent) => {
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {
        // synthetic pointers cannot be captured
      }
      cur = [...pt(e)];
    };
    const move = (e: PointerEvent) => {
      if (!cur) return;
      const [x, y] = pt(e);
      const lx = cur[cur.length - 2]!;
      const ly = cur[cur.length - 1]!;
      if (Math.abs(x - lx) + Math.abs(y - ly) < 3) return;
      cur.push(x, y);
      drawStroke(g, { c: color, w: erase ? 24 : width, e: erase, p: [lx, ly, x, y] });
      if (cur.length >= 300) flush(false);
    };
    const up = () => flush(true);
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    return () => {
      house.onStroke = prev;
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
    };
  }, [color, width, erase]);

  return (
    <section class="bpane">
      <div class="wbtools">
        {PEN_COLORS.map((c, i) => (
          <button
            type="button"
            key={c}
            class="sw3"
            style={{ '--c': c }}
            aria-pressed={!erase && color === i}
            aria-label={`สีที่ ${i + 1}`}
            onClick={() => {
              setColor(i);
              setErase(false);
            }}
          />
        ))}
        <select
          value={String(width)}
          aria-label="ขนาดปากกา"
          onChange={(e) => setWidth(Number((e.target as HTMLSelectElement).value))}
        >
          <option value="2">เส้นเล็ก</option>
          <option value="4">เส้นกลาง</option>
          <option value="9">เส้นใหญ่</option>
        </select>
        <button type="button" class="btn sm" aria-pressed={erase} onClick={() => setErase(!erase)}>
          <Icon name="eraser" />
          ยางลบ
        </button>
        <button type="button" class="btn sm" onClick={() => house.send({ t: 'wb.clear' })}>
          <Icon name="trash" />
          ล้างกระดาน
        </button>
      </div>
      <div class="wbwrap">
        <canvas ref={ref} width={1280} height={720} aria-label="ไวท์บอร์ด วาดด้วยเมาส์หรือนิ้ว" />
      </div>
      <p class="muted wbnote">วาดสด ทุกคนในบ้านเห็นพร้อมกัน และยังอยู่ให้คนที่เข้ามาทีหลังเห็น</p>
    </section>
  );
}

function Notes({ house }: { house: HouseSession }) {
  const self = me.value!;
  const [text, setText] = useState('');
  const [color, setColor] = useState(0);
  const staff = house.role.value !== 'member';
  const add = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return toast('เขียนอะไรสักหน่อยก่อนแปะ');
    house.send({ t: 'note.add', text: t, color });
    setText('');
  };
  return (
    <section class="bpane">
      <form class="noteform" onSubmit={add}>
        <textarea
          value={text}
          maxLength={200}
          rows={2}
          placeholder="เขียนโน้ตแปะบอร์ด เช่น พรุ่งนี้ใครว่างตั้งวงบ้าง"
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        />
        <div class="ncolors">
          {NOTE_COLORS.map((c, i) => (
            <button
              type="button"
              key={c}
              style={{ '--c': c }}
              aria-pressed={color === i}
              aria-label={`สี${NOTE_NAMES[i]}`}
              onClick={() => setColor(i)}
            />
          ))}
        </div>
        <button class="btn primary" type="submit">
          แปะโน้ต
        </button>
      </form>
      <div class="notes">
        {house.notes.value.length === 0 && <p class="muted">บอร์ดยังว่าง แปะโน้ตแรกเลย</p>}
        {house.notes.value.map((n) => (
          <article class="note" key={n.id} style={{ '--c': NOTE_COLORS[n.color] ?? NOTE_COLORS[0] }}>
            <p>{n.text}</p>
            <footer>
              <b>{n.uid === self.uid ? 'คุณ' : n.name}</b>
              <time>
                {day(n.at)} {clock(n.at)}
              </time>
            </footer>
            {(n.uid === self.uid || staff) && (
              <button
                type="button"
                class="ndel"
                aria-label="ลบโน้ต"
                onClick={() => house.send({ t: 'note.del', id: n.id })}
              >
                <Icon name="close" />
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

export function BoardModal({ open, house, onClose }: { open: boolean; house: HouseSession; onClose: () => void }) {
  const [tab, setTab] = useState<'notes' | 'wb'>('notes');
  return (
    <Modal open={open} onClose={onClose} icon="note" title="บอร์ดใต้ถุน" sub="แปะโน้ตให้ทั้งบ้านเห็น หรือวาดเล่นด้วยกันบนไวท์บอร์ด">
      <div class="tabs btabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'notes'} onClick={() => setTab('notes')}>
          โน้ตบนบอร์ด
        </button>
        <button type="button" role="tab" aria-selected={tab === 'wb'} onClick={() => setTab('wb')}>
          ไวท์บอร์ด
        </button>
      </div>
      {tab === 'notes' ? <Notes house={house} /> : <Whiteboard house={house} />}
    </Modal>
  );
}
