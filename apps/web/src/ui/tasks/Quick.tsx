import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../common';
import { type Board, type Card, type Mirror, placeCard, sprintNow, tk, whyShut } from './data';
import { cardLink } from './link';
import { DateMenu, LabelMenu, PointsMenu, WhoMenu } from './menus';
import { MenuItem, say, ui, wayBack } from './parts';

/*
 * The quick menu of a card on the board (its pencil, a right click, or a key): change it without opening it. It floats
 * beside the card; on a phone it comes up from the bottom.
 */

export type QuickStep = 'menu' | 'title' | 'lbs' | 'who' | 'dates' | 'pts' | 'move';
const n = (id: string) => Number(id);
const TITLES: Record<QuickStep, string> = {
  menu: 'แก้ไขด่วน',
  title: 'เปลี่ยนชื่อการ์ด',
  lbs: 'ป้าย',
  who: 'คนรับผิดชอบ',
  dates: 'วันที่',
  pts: 'แต้มงาน',
  move: 'ย้ายไปคอลัมน์',
};

export function copyLink(b: Board, k: Card) {
  const url = cardLink(k.mirror?.board ?? b.id, k.mirror?.card ?? k.id);
  const done = () => say('คัดลอกลิงก์แล้ว สมาชิกบ้านที่มีสิทธิ์ดูบอร์ดจะเปิดการ์ดนี้ได้');
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => say(url));
  else say(url);
}
/** Off the board and into the archive, with a way back in the message. Of a mirror only the place goes. */
export function archive(k: Card) {
  const step = tk().archiveCard(n(k.id), k.title, true, k.mirror ? 'mirror' : 'archive');
  say(k.mirror ? 'เอาการ์ดเงาออกแล้ว การ์ดต้นทางยังอยู่ที่เดิม' : `เก็บ “${k.title}” เข้าคลังแล้ว`, wayBack(step));
}
/** To the board where the card of a mirror is. */
export function toHome(m: Mirror, card = false) {
  ui.board.value = m.board;
  ui.open.value = card ? m.card : null;
}
/** To the end of another column. */
export function toColumn(b: Board, k: Card, col: string) {
  placeCard(b, k.id, col, null, true);
}

function Title({ k, close }: { k: Card; close: () => void }) {
  const [v, setV] = useState(k.title);
  const save = () => {
    const t = v.replace(/\s*\n\s*/g, ' ').trim();
    if (t && t !== k.title) tk().editCard(n(k.id), { title: t });
    close();
  };
  return (
    <form
      class="tk-pform"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <textarea
        class="tk-in"
        rows={3}
        maxLength={200}
        aria-label="ชื่อการ์ด"
        data-first
        value={v}
        onInput={(e) => setV(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
          e.preventDefault();
          save();
        }}
      />
      <div class="tk-pfoot">
        <span class="tk-sp" />
        <button type="submit" class="btn sm primary">
          บันทึก
        </button>
      </div>
    </form>
  );
}

function Rows({ b, k, go, close }: { b: Board; k: Card; go: (s: QuickStep) => void; close: () => void }) {
  const sprint = b.agile ? sprintNow(b) : undefined;
  const row = (icon: string, text: string, key: string, run: () => void, stay = false) => (
    <MenuItem
      icon={<Icon name={icon} />}
      tail={key ? <kbd>{key}</kbd> : undefined}
      onPick={() => {
        if (!stay) close();
        run();
      }}
    >
      {text}
    </MenuItem>
  );
  const open = row('maximize', 'เปิดการ์ด', '↵', () => (ui.open.value = k.id));
  const move = row('swap', 'ย้ายไปคอลัมน์…', '', () => go('move'), true);
  const link = row('link', 'คัดลอกลิงก์', '', () => copyLink(b, k));
  // a mirror has a place here and nothing else: what it says is changed in the card's window
  const m = k.mirror;
  const shut = whyShut(k);
  if (m)
    return (
      <>
        {shut ? <p class="tk-hint">{shut}</p> : open}
        {move}
        {m.card && m.board !== b.id && row('kanban', `ไปที่บอร์ด “${m.on}”`, '', () => toHome(m, !shut))}
        {m.card && link}
        <hr />
        {row('close', 'เอาออกจากบอร์ดนี้', 'C', () => archive(k))}
      </>
    );
  return (
    <>
      {open}
      {row('pencil', 'เปลี่ยนชื่อ', 'T', () => go('title'), true)}
      {row('tag', 'ป้าย', 'L', () => go('lbs'), true)}
      {row('friends', 'คนรับผิดชอบ', 'M', () => go('who'), true)}
      {row('calendar', 'วันที่', 'D', () => go('dates'), true)}
      {row('trophy', 'แต้มงาน', 'P', () => go('pts'), true)}
      <hr />
      {move}
      {sprint &&
        (k.sprint === sprint.id
          ? row('flag', `เอาออกจาก ${sprint.name}`, '', () => tk().editCard(n(k.id), { sprint: null }))
          : row('flag', `ใส่ใน ${sprint.name}`, '', () => tk().editCard(n(k.id), { sprint: sprint.id })))}
      {row('copy', 'ทำสำเนา', '', () => {
        tk().copyCard(n(k.id), {
          with: { desc: true, checks: true, labels: true, who: true, dates: true, files: true, cover: true },
        });
        say('ทำสำเนาการ์ดแล้ว');
      })}
      {row('mirror', 'ทำการ์ดเงาในอีกที่…', '', () => {
        ui.open.value = k.id;
        ui.pick.value = 'mirror';
      })}
      {link}
      <hr />
      {row('pack', 'เก็บเข้าคลัง', 'C', () => archive(k))}
    </>
  );
}

function Box({ b, k, step }: { b: Board; k: Card; step: QuickStep }) {
  const el = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(null);
  const q = ui.quick.value;
  const close = () => {
    ui.quick.value = null;
  };
  const go = (s: QuickStep) => {
    if (ui.quick.value) ui.quick.value = { ...ui.quick.value, step: s, from: 'menu' };
  };
  // before the paint: a key pressed right after it opened is for it already
  useLayoutEffect(() => {
    back.current = document.activeElement;
    const down = (e: Event) => {
      if (!el.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
      const to = back.current as HTMLElement | null;
      if (to?.isConnected && to !== document.body) to.focus({ preventScroll: true });
    };
  }, []);
  // beside where it was asked for, whole on the screen; and the first thing in it is ready for the keyboard
  useLayoutEffect(() => {
    const box = el.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    if (innerWidth > 720 && q) {
      box.style.left = `${Math.max(8, Math.min(q.x, innerWidth - r.width - 8))}px`;
      box.style.top = `${Math.max(8, Math.min(q.y, innerHeight - r.height - 8))}px`;
    }
    const first = box.querySelector<HTMLElement>('[data-first], .tk-pitem2, .tk-pform button, .tk-pform input');
    first?.focus({ preventScroll: true });
    if (first instanceof HTMLTextAreaElement) first.select();
  }, [step]);
  return (
    <div ref={el} class="tk-quickbox" role="dialog" aria-label={`${TITLES[step]}: ${k.title}`} data-step={step}>
      {step !== 'menu' && (
        <div class="tk-qhead">
          {q?.from === 'menu' && (
            <button type="button" class="tk-ib" aria-label="ย้อนกลับ" onClick={() => go('menu')}>
              <Icon name="back" />
            </button>
          )}
          <b>{TITLES[step]}</b>
          <button type="button" class="tk-ib" aria-label="ปิดเมนูด่วน" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {step === 'menu' && <Rows b={b} k={k} go={go} close={close} />}
      {step === 'title' && <Title k={k} close={close} />}
      {step === 'lbs' && <LabelMenu b={b} k={k} />}
      {step === 'who' && <WhoMenu b={b} k={k} />}
      {step === 'dates' && <DateMenu k={k} close={close} />}
      {step === 'pts' && <PointsMenu k={k} close={close} />}
      {step === 'move' && (
        <div class="tk-pscroll">
          {b.cols.map((c) => (
            <MenuItem
              key={c.id}
              checked={c.id === k.col}
              onPick={() => {
                if (c.id !== k.col) toColumn(b, k, c.id);
                close();
              }}
            >
              {c.name}
            </MenuItem>
          ))}
        </div>
      )}
    </div>
  );
}

/** Open the quick menu for a card: at a point, or beside the card. */
export function openQuick(id: string, step: QuickStep = 'menu', at?: { x: number; y: number }) {
  const r = document.querySelector(`[data-card="${CSS.escape(id)}"]`)?.getBoundingClientRect();
  ui.quick.value = { id, step, x: at?.x ?? (r ? r.right - 30 : 80), y: at?.y ?? (r ? r.top + 8 : 80) };
}

export function Quick({ b }: { b: Board }) {
  const q = ui.quick.value;
  const k = q && b.cards.find((x) => x.id === q.id);
  // the card was archived or moved off this board by someone else: its menu goes with it
  useEffect(() => {
    if (q && !k) ui.quick.value = null;
  }, [q, k]);
  return q && k ? <Box key={k.id} b={b} k={k} step={q.step} /> : null;
}
