import { BOARD_NOTE_MAX, type Stroke } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { secondsLeft } from '../games/kit/hooks';
import { WatcherFaces } from '../games/kit/Watchers';
import { linkify } from '../lib/chat-links';
import { useCountdown } from '../lib/countdown';
import type { HouseSession } from '../lib/house';
import { me, toast } from '../lib/store';
import { clock, day } from '../lib/util';
import { ConfirmButton, Icon, Modal } from './common';
import { FilesPane } from './Files';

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

export type Pen = { color: number; width: number; erase: boolean };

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
  const { color, width, erase } = o.pen;
  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    const redraw = () => {
      g.clearRect(0, 0, cv.width, cv.height);
      for (const s of o.strokes()) drawStroke(g, s);
    };
    redraw();
    const unlisten = o.listen((s) => (s ? drawStroke(g, s) : redraw()));
    if (!o.enabled) return unlisten;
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
      unlisten();
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
    };
  }, [color, width, erase, o.enabled]);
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
      {PEN_COLORS.map((c, i) => (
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
      <p class="muted wbnote">วาดสด ทุกคนในบ้านเห็นพร้อมกัน และยังอยู่ให้คนที่เข้ามาทีหลังเห็น</p>
    </section>
  );
}

function DrawGuess({ house }: { house: HouseSession }) {
  const self = me.value!;
  const game = house.dg.value;
  const ref = useRef<HTMLCanvasElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const [pen, setPen] = useState<Pen>({ color: 0, width: 4, erase: false });
  const [guess, setGuess] = useState('');
  const [laps, setLaps] = useState(1);
  const drawing = game?.phase === 'draw';
  const amDrawer = drawing && game?.drawer?.uid === self.uid;
  const inGame = !!game?.players.some((p) => p.uid === self.uid && p.here);
  const guessedIt = !!game?.players.find((p) => p.uid === self.uid)?.guessed;
  const staff = house.can('tables');
  const deadline = drawing || game?.phase === 'reveal' ? game?.endsAt : null;
  const left = secondsLeft(deadline, useCountdown(deadline)) ?? 0;
  const log = house.dgLog.value;
  // tell the house this tab has the board open (again after a reconnect), so others see who is watching
  const online = house.status.value === 'open';
  useEffect(() => {
    if (!online) return;
    house.send({ t: 'dg.look', on: true });
    return () => house.send({ t: 'dg.look', on: false });
  }, [house, online]);

  useSketch(ref, {
    strokes: () => house.dgStrokes,
    listen: (fn) => {
      house.onDgStroke = fn;
      return () => {
        house.onDgStroke = undefined;
      };
    },
    send: (s) => {
      house.send({ t: 'dg.stroke', stroke: s });
      house.dgStrokes.push(s);
    },
    enabled: !!amDrawer,
    pen,
  });
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [log.length]);

  const submit = (e: Event) => {
    e.preventDefault();
    const t = guess.trim();
    if (!t) return;
    house.send({ t: 'dg.guess', text: t });
    setGuess('');
  };

  let headline: ComponentChildren = 'กดเข้าวง แล้วเริ่มเกมเมื่อมีเพื่อนอย่างน้อย 2 คน';
  if (game?.phase === 'draw' && amDrawer)
    headline = (
      <span>
        คำของคุณ: <b class="dgword">{game.word}</b>
      </span>
    );
  else if (game?.phase === 'draw')
    headline = (
      <span>
        {game.drawer?.name} กำลังวาด ·{' '}
        {game.word ? (
          <b class="dgword">{game.word}</b>
        ) : (
          <b class="dghint">
            <span class="sr-only">คำมี {game.len} ตัว </span>
            <span aria-hidden="true">
              {game.hint}
              {' _'.repeat(Math.max(0, game.len - (game.hint ? 1 : 0)))}
            </span>
          </b>
        )}
      </span>
    );
  else if (game?.phase === 'reveal')
    headline = (
      <span>
        เฉลย: <b class="dgword">{game.last?.word}</b> · ทายถูก {game.last?.guessed ?? 0} คน
      </span>
    );
  else if (game?.phase === 'over') headline = 'จบเกมแล้ว ดูคะแนนด้านขวา เริ่มใหม่ได้เลย';

  const ranked = [...(game?.players ?? [])].sort((a, b) => b.score - a.score);

  return (
    <section class="bpane">
      <div class="dg">
        <div>
          <div class="dg-top">
            <span aria-live="polite">{headline}</span>
            <WatcherFaces watchers={house.dgWatchers.value} />
            {(drawing || game?.phase === 'reveal') && (
              <span class="dgtime" role="timer" aria-label={`เหลือ ${left} วินาที`}>
                {left}
              </span>
            )}
          </div>
          {amDrawer && (
            <PenTools pen={pen} setPen={setPen}>
              <button type="button" class="btn sm" onClick={() => house.send({ t: 'dg.clear' })}>
                <Icon name="trash" />
                ล้าง
              </button>
              <button type="button" class="btn sm" onClick={() => house.send({ t: 'dg.skip' })}>
                เปลี่ยนคำ
              </button>
            </PenTools>
          )}
          <div class={`wbwrap${amDrawer ? '' : ' readonly'}`}>
            <canvas
              ref={ref}
              width={1280}
              height={720}
              aria-label={amDrawer ? 'กระดานวาด วาดคำของคุณให้เพื่อนทาย' : 'ภาพที่เพื่อนกำลังวาด'}
            />
          </div>
        </div>
        <div class="dg-side">
          <div class="dgscore">
            <b>{game && game.rounds > 0 && game.phase !== 'idle' ? `ตาที่ ${game.round}/${game.rounds}` : 'คนในวง'}</b>
            {ranked.length === 0 && <span class="muted">ยังไม่มีใครเข้าวง</span>}
            {ranked.map((p) => (
              <span key={p.uid} class={p.here ? '' : 'muted'}>
                {p.guessed ? '✓ ' : ''}
                {p.uid === self.uid ? 'คุณ' : p.name}
                {game?.drawer?.uid === p.uid && drawing && (
                  <>
                    {' '}
                    <Icon name="pencil" />
                  </>
                )}{' '}
                · {p.score} แต้ม
              </span>
            ))}
          </div>
          <ol id="dgLog" ref={logRef} aria-live="polite">
            {log.map((l) => (
              <li key={l.id} class={l.ok ? 'ok' : ''}>
                <b>{l.uid === self.uid ? 'คุณ' : l.name}</b>
                {l.ok ? 'ทายถูก!' : l.text}
              </li>
            ))}
          </ol>
          <form id="dgForm" onSubmit={submit}>
            <input
              value={guess}
              maxLength={40}
              placeholder={amDrawer ? 'คุณเป็นคนวาด' : guessedIt ? 'ทายถูกแล้ว รอเพื่อน' : 'พิมพ์คำที่ทาย…'}
              aria-label="คำที่ทาย"
              autoComplete="off"
              disabled={!drawing || amDrawer || guessedIt || !inGame}
              onInput={(e) => setGuess((e.target as HTMLInputElement).value)}
            />
            <button class="btn sm primary" type="submit" disabled={!drawing || amDrawer || guessedIt || !inGame}>
              ทาย
            </button>
          </form>
          <div class="dgctl">
            {inGame ? (
              <button type="button" class="btn sm ghost" onClick={() => house.send({ t: 'dg.leave' })}>
                ออกจากวง
              </button>
            ) : (
              <button type="button" class="btn sm" onClick={() => house.send({ t: 'dg.join' })}>
                เข้าวง
              </button>
            )}
            {inGame && !drawing && game?.phase !== 'reveal' && (
              <>
                <select
                  value={String(laps)}
                  aria-label="จำนวนรอบ"
                  onChange={(e) => setLaps(Number((e.target as HTMLSelectElement).value))}
                >
                  <option value="1">วาดคนละ 1 ครั้ง</option>
                  <option value="2">วาดคนละ 2 ครั้ง</option>
                  <option value="3">วาดคนละ 3 ครั้ง</option>
                </select>
                <button type="button" class="btn sm primary" onClick={() => house.send({ t: 'dg.start', laps })}>
                  เริ่มเกม
                </button>
              </>
            )}
            {(drawing || game?.phase === 'reveal') && (game?.host === self.uid || staff) && (
              <ConfirmButton
                class="btn sm ghost"
                label="จบเกม"
                confirm="จบเลย?"
                onConfirm={() => house.send({ t: 'dg.stop' })}
              />
            )}
          </div>
          <p class="muted wbnote">ทายถูกเร็วได้แต้มมาก คนวาดได้ 5 แต้มต่อคนที่ทายถูก ครึ่งเวลาจะใบ้ตัวแรกให้ (แต้มสนุก ๆ ไม่ใช่ชิป)</p>
        </div>
      </div>
    </section>
  );
}

/** What the server will store for this text: line breaks as \n, trimmed. */
const noteText = (raw: string) => raw.replace(/\r\n?/g, '\n').trim();
/** Show "n/500" from this length on. */
const NOTE_COUNT_FROM = 400;
/** A note with more lines or characters than this folds behind "อ่านต่อ" (the card measures too when it can). */
const NOTE_FOLD_LINES = 8;
const NOTE_FOLD_CHARS = 160;

/** A note's text: line breaks kept, https links clickable (built as elements, never HTML), long notes folded. */
export function NoteText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(() => text.split('\n').length > NOTE_FOLD_LINES || text.length > NOTE_FOLD_CHARS);
  const el = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const p = el.current;
    // a folded card that really overflows is long; one that fits is not (no layout, as in tests, keeps the guess)
    if (p && !open && p.clientHeight > 0) setLong(p.scrollHeight > p.clientHeight + 1);
  }, [text, open]);
  return (
    <>
      <p ref={el} class={long && !open ? 'folded' : undefined}>
        {linkify(text).map((part) =>
          typeof part === 'string' ? (
            part
          ) : part.url.startsWith('https://') ? (
            <a href={part.url} target="_blank" rel="noopener noreferrer">
              {part.url}
            </a>
          ) : (
            part.url
          ),
        )}
      </p>
      {(long || open) && (
        <button type="button" class="nmore" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'ย่อ' : 'อ่านต่อ'}
        </button>
      )}
    </>
  );
}

export function Notes({ house }: { house: HouseSession }) {
  const self = me.value!;
  const [text, setText] = useState('');
  const [color, setColor] = useState(0);
  // The text stays in the box until the server shows the note back to everyone, including me.
  const sent = useRef<{ text: string; after: number } | null>(null);
  const staff = house.can('board');
  const len = noteText(text).length;
  const over = len > BOARD_NOTE_MAX;
  useEffect(() => {
    const s = sent.current;
    if (!s || !house.notes.value.some((n) => n.uid === self.uid && n.id > s.after && n.text === s.text)) return;
    sent.current = null;
    setText((cur) => (noteText(cur) === s.text ? '' : cur));
  }, [house.notes.value, self.uid, house]);
  const add = (e: Event) => {
    e.preventDefault();
    const t = noteText(text);
    if (!t) return toast('เขียนอะไรสักหน่อยก่อนแปะ');
    if (t.length > BOARD_NOTE_MAX)
      return toast(
        `โน้ตยาวไป ${t.length} ตัวอักษร แปะได้ไม่เกิน ${BOARD_NOTE_MAX} ตัว ตัดออกอีก ${t.length - BOARD_NOTE_MAX} ตัว`,
      );
    if (house.status.value !== 'open') return toast('ยังไม่ได้เชื่อมต่อ ข้อความของคุณยังอยู่ ลองกดแปะอีกครั้ง');
    sent.current = { text: t, after: Math.max(0, ...house.notes.value.map((n) => n.id)) };
    house.send({ t: 'note.add', text: t, color });
  };
  return (
    <section class="bpane">
      <form class="noteform" onSubmit={add}>
        <div class="ntext">
          <textarea
            aria-label="ข้อความบนบอร์ด"
            value={text}
            rows={3}
            aria-invalid={over}
            placeholder="เขียนโน้ตแปะบอร์ด เช่น พรุ่งนี้ใครว่างตั้งวงบ้าง (ขึ้นบรรทัดใหม่ได้)"
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          />
          {len >= NOTE_COUNT_FROM && (
            <small class={over ? 'ncount over' : 'ncount'} role="status">
              {len}/{BOARD_NOTE_MAX}
              {over && ` ยาวเกิน ${len - BOARD_NOTE_MAX} ตัว ตัดออกก่อนแปะ`}
            </small>
          )}
        </div>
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
            <NoteText text={n.text} />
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

export type BoardTab = 'notes' | 'wb' | 'dg' | 'files';
const TABS: [BoardTab, string][] = [
  ['notes', 'โน้ตบนบอร์ด'],
  ['wb', 'ไวท์บอร์ด'],
  ['dg', 'วาดทายคำ'],
  ['files', 'ไฟล์'],
];

export function BoardModal({
  open,
  house,
  onClose,
  initial = 'notes',
}: {
  open: boolean;
  house: HouseSession;
  onClose: () => void;
  initial?: BoardTab;
}) {
  const [tab, setTab] = useState<BoardTab>(initial);
  useEffect(() => {
    if (open) setTab(initial);
  }, [open, initial]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="note"
      title="บอร์ดใต้ถุน"
      sub="แปะโน้ต วาดเล่นด้วยกัน เล่นวาดทายคำ หรือแชร์ไฟล์ให้ทั้งบ้าน"
    >
      <div class="tabs btabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'notes' && <Notes house={house} />}
      {tab === 'wb' && <Whiteboard house={house} />}
      {tab === 'dg' && <DrawGuess house={house} />}
      {tab === 'files' && <FilesPane house={house} />}
    </Modal>
  );
}
