import { signal } from '@preact/signals';
import { dayOf, daysBetween, plusDays } from '@tangwong/protocol/task-logic';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { UndoStep } from '../../../lib/task-undo';
import { Icon } from '../../common';
import {
  type Board,
  type Card,
  canEdit,
  colColor,
  colName,
  dueState,
  type Filter,
  fmt,
  isLocked,
  isMine,
  labelsOf,
  ME,
  mayEditCard,
  nameOf,
  sprintNow,
  tk,
  visible,
} from '../data';
import { Av, MenuItem, say, ui, wayBack } from '../parts';
import { monday, shifted, spanOf } from './dates';
import { eatClick } from './drag';

export type ViewProps = { b: Board; cards: Card[]; narrow: boolean };
export const today = () => dayOf(Date.now());

/** How I like to look at the views, kept on this device. */
type Look = {
  cal: 'month' | 'week';
  tint: 'col' | 'label';
  tray: boolean;
  zoom: 'week' | 'month' | 'quarter';
  by: 'col' | 'who' | 'label';
  unit: 'pts' | 'cards';
};
const LOOK: Look = { cal: 'month', tint: 'col', tray: true, zoom: 'month', by: 'col', unit: 'pts' };
const readLook = (): Look => {
  try {
    const was = JSON.parse(localStorage.getItem('tk-look') ?? '{}') as Partial<Look>;
    const ok = (k: keyof Look, all: unknown[]) => (all.includes(was[k]) ? { [k]: was[k] } : {});
    return {
      ...LOOK,
      ...ok('cal', ['month', 'week']),
      ...ok('tint', ['col', 'label']),
      ...ok('tray', [true, false]),
      ...ok('zoom', ['week', 'month', 'quarter']),
      ...ok('by', ['col', 'who', 'label']),
      ...ok('unit', ['pts', 'cards']),
    };
  } catch {
    return LOOK;
  }
};
export const look = signal<Look>(readLook());
export const setLook = (v: Partial<Look>) => {
  look.value = { ...look.value, ...v };
  try {
    localStorage.setItem('tk-look', JSON.stringify(look.value));
  } catch {
    // storage may be off: the choice lasts until the page closes
  }
};

/** The cards that pass the filter, as the board's columns count them ("only me" means that I am on the card). */
export function passing(b: Board, f: Filter): Card[] {
  const sprint = sprintNow(b)?.id;
  const onlyMe = f.who.length === 1 && f.who[0] === ME;
  const cols = new Set(b.cols.map((c) => c.id));
  return b.cards.filter((k) => cols.has(k.col) && !isLocked(k) && visible(k, f, sprint) && (!onlyMe || isMine(k)));
}

/** The colour of a card in the views: its column's, or its first label's when the views are coloured by label. */
export const tint = (b: Board, k: Card) =>
  look.value.tint === 'col'
    ? colColor(b.cols.find((c) => c.id === k.col))
    : (labelsOf(b, k)[0]?.color ?? colColor(undefined));
export const tinted = (color: string) => ({ '--c': color });

/** Said to people who do not see the bars move. */
export const spoken = signal('');

type Dates = { start: string; due: string };
/**
 * A bar that was just moved stays where it was put until the server's answer is here. It is only the last position on
 * the screen: the card itself changes when the server says so, and a refused move goes back.
 */
export const held = signal<Record<string, Dates>>({});
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** What the server was told last and has not answered yet. */
const told = new Map<string, Dates>();
const same = (a: Dates, b: Dates) => a.start === b.start && a.due === b.due;
const letGo = (id: string) => {
  clearTimeout(timers.get(id));
  timers.delete(id);
  told.delete(id);
  const { [id]: _, ...rest } = held.value;
  held.value = rest;
};
export const datesOf = (k: Card): Dates => held.value[k.id] ?? { start: k.start, due: k.due };
/** Give a card other dates. Keys pressed quickly one after the other go out as one change (`wait`). */
function setDates(k: Card, to: Dates, wait = 0): UndoStep | undefined {
  clearTimeout(timers.get(k.id));
  const was = told.get(k.id) ?? k;
  if (same(to, k) && same(to, was)) {
    letGo(k.id);
    return;
  }
  held.value = { ...held.value, [k.id]: to };
  const send = () => {
    const step = tk().editCard(Number(k.id), {
      ...(to.start === was.start ? {} : { start: to.start }),
      ...(to.due === was.due ? {} : { due: to.due }),
    });
    told.set(k.id, to);
    timers.set(
      k.id,
      setTimeout(() => letGo(k.id), 2500),
    );
    return step;
  };
  if (!wait) return send();
  timers.set(k.id, setTimeout(send, wait));
}
/** A card was put on other days by hand, where a slip is easily made: do it, say it, and offer the way back. */
export function putDates(k: Card, to: Dates) {
  if (same(datesOf(k), to)) return;
  const step = setDates(k, to);
  say(
    spanOf(to) ? `วันที่ของ “${k.title}” เป็น ${datesText(to)} แล้ว` : `เอาวันที่ของ “${k.title}” ออกแล้ว`,
    wayBack(step, () => letGo(k.id)),
  );
}
/** The answer is here: what was held is let go, so the next change by anybody shows. */
export function useHeld(cards: Card[]) {
  useLayoutEffect(() => {
    for (const k of cards) {
      const h = held.peek()[k.id];
      if (h && same(h, k) && same(h, told.get(k.id) ?? k)) letGo(k.id);
    }
  }, [cards]);
}
/** The arrow keys on a bar: a day at a time, with Shift only its end. Returns whether the key was one of them. */
export function arrowMoves(e: KeyboardEvent, k: Card, up = 0): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey) return false;
  const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -up, ArrowDown: up }[e.key];
  if (!n) return false;
  e.preventDefault();
  const to = shifted(datesOf(k), e.shiftKey ? 'end' : 'move', n);
  spoken.value = `${k.title}: ${datesText(to)}`;
  setDates(k, to, 420);
  return true;
}

/**
 * Keeps the focus in a view when the button that had it goes: a bar that is drawn anew in another week has it again, and
 * a card that leaves a list hands it to the next one. Returns what the view does on `focusin`.
 */
export function useStay(view: { current: HTMLElement | null }) {
  const had = useRef<HTMLElement | null>(null);
  const at = useRef(0);
  const peers = ({ classList, dataset: { k } }: HTMLElement) => [
    ...(view.current?.querySelectorAll<HTMLElement>(k ? `.${classList[0]}[data-k="${k}"]` : MENUS) ?? []),
  ];
  useLayoutEffect(() => {
    const el = had.current;
    if (!el || el.isConnected || document.activeElement !== document.body) return;
    const all = peers(el);
    (all[Math.min(at.current, all.length - 1)] ?? view.current?.querySelector('button'))?.focus({
      preventScroll: true,
    });
  });
  return (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    had.current = el.matches(`.tkv-bar, ${MENUS}`) ? el : null;
    at.current = peers(el).indexOf(el);
  };
}
const MENUS = '.tk-ib[aria-haspopup]';

/** "5 ม.ค.", "5 – 8 ม.ค." or "30 ม.ค. – 2 ก.พ.". */
export function datesText(k: Dates): string {
  const s = spanOf(k);
  if (!s) return 'ไม่มีวันที่';
  if (s.from === s.to) return fmt(s.to);
  return s.from.slice(0, 7) === s.to.slice(0, 7)
    ? `${Number(s.from.slice(8))} – ${fmt(s.to)}`
    : `${fmt(s.from)} – ${fmt(s.to)}`;
}
export const isLate = (k: Card, d: Dates = k) => dueState({ ...k, due: d.due }) === 'late';
/** The sign before the name of a card that is finished, or late. */
export const Sign = ({ k, d }: { k: Card; d?: Dates }) =>
  k.done ? (
    <Icon name="check" />
  ) : isLate(k, d) ? (
    <i class="tkv-red">
      <Icon name="clock" />
    </i>
  ) : null;
/** The sign of a card that is shown here and lives somewhere else. */
export const Mark = ({ k }: { k: Card }) =>
  k.mirror ? (
    <i class="tkv-mk">
      <Icon name="mirror" />
    </i>
  ) : null;
/** Everything about a card in one line, for its button's name. */
export function cardLabel(b: Board, k: Card, d: Dates = k): string {
  return [
    k.title,
    spanOf(d) && `${datesText(d)}${k.dueTime ? ` ${k.dueTime}` : ''}`,
    colName(b, k.col),
    k.mirror && `การ์ดเงาจาก ${k.mirror.on}`,
    k.who.map(nameOf).join(' '),
    k.done ? 'เสร็จแล้ว' : isLate(k, d) ? 'เลยกำหนด' : '',
  ]
    .filter(Boolean)
    .join(', ');
}
export const openCard = (k: Card) => {
  ui.open.value = k.id;
};

export function Seg<T extends string>(p: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onPick: (v: T) => void;
}) {
  return (
    <fieldset class="tk-seg tkv-seg" aria-label={p.label}>
      {p.options.map(([v, t]) => (
        <button key={v} type="button" aria-pressed={p.value === v} onClick={() => p.onPick(v)}>
          {t}
        </button>
      ))}
    </fieldset>
  );
}
export const TintSeg = () => (
  <Seg
    label="สีของการ์ด"
    value={look.value.tint}
    options={[
      ['col', 'สีคอลัมน์'],
      ['label', 'สีป้าย'],
    ]}
    onPick={(v) => setLook({ tint: v })}
  />
);

/** A card as one row: in the list of a day, among the cards without a date, and in the list of late cards. */
export function Row(p: {
  b: Board;
  k: Card;
  /** The words under the title; its column when left out. */
  sub?: ComponentChildren;
  tail?: ComponentChildren;
  onGrab?: ((e: PointerEvent, k: Card) => void) | undefined;
}) {
  const { b, k } = p;
  return (
    <div class={`tkv-row${k.done ? ' done' : ''}`} style={tinted(tint(b, k))}>
      <button
        type="button"
        class="tkv-rowb"
        data-k={k.id}
        aria-label={cardLabel(b, k)}
        onClick={() => openCard(k)}
        onPointerDown={p.onGrab && mayEditCard(b, k) ? (e) => p.onGrab?.(e, k) : undefined}
      >
        <span class="tkv-rowt">
          <Sign k={k} />
          <Mark k={k} />
          {k.title}
        </span>
        <span class="tkv-rows">{p.sub ?? colName(b, k.col)}</span>
      </button>
      {k.pts !== undefined && <span class="tkv-pts">{k.pts}</span>}
      {k.who.slice(0, 2).map((u) => (
        <Av key={u} name={u} size="sm" />
      ))}
      {p.tail}
    </div>
  );
}

/** The days people pick most, for a card without a date or to move one that has: the way without dragging. */
export function DateMenu({ b, k, day }: { b: Board; k: Card; day?: string | undefined }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const d = datesOf(k);
  const span = spanOf(d);
  const now = today();
  const friday = plusDays(monday(now), 4);
  const sprint = b.agile ? sprintNow(b) : undefined;
  const picks: [string, string][] = [
    ['วันนี้', now],
    ['พรุ่งนี้', plusDays(now, 1)],
    ...(daysBetween(now, friday) > 1 ? [['ศุกร์นี้', friday] as [string, string]] : []),
    ['อีก 1 สัปดาห์', plusDays(now, 7)],
    ...(sprint && sprint.end > now ? [[`วันจบ ${sprint.name}`, sprint.end] as [string, string]] : []),
  ];
  if (day && !picks.some((x) => x[1] === day)) picks.unshift([fmt(day), day]);
  const close = (back = true) => {
    setOpen(false);
    if (back) btn.current?.focus({ preventScroll: true });
  };
  const give = (to: string) => {
    close();
    putDates(k, span ? shifted(d, 'move', daysBetween(span.to, to)) : { start: '', due: to });
  };
  useLayoutEffect(() => {
    const el = pop.current;
    const at = btn.current?.getBoundingClientRect();
    if (!open || !el || !at) return;
    // in the top layer nothing cuts it off or covers it: its row is in a list that scrolls, beside names that stay put
    el.showPopover?.();
    // on a phone it is a sheet at the bottom of the screen, which has its place already
    const sheet = matchMedia('(max-width: 720px)').matches;
    if (!sheet) {
      // without the top layer it is measured from the panel (which blurs what is behind it), so its corner is taken off
      const zero = el.getBoundingClientRect();
      const up = at.bottom + zero.height + 12 > innerHeight && at.top - zero.height > 12;
      el.style.left = `${Math.max(Math.min(at.right - zero.width, innerWidth - zero.width - 8), 8) - zero.left}px`;
      el.style.top = `${Math.max(up ? at.top - zero.height - 4 : Math.min(at.bottom + 4, innerHeight - zero.height - 8), 8) - zero.top}px`;
    }
    el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const away = (e: Event) => {
      if (el.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return;
      if (sheet && e.type === 'pointerdown') eatClick(700);
      close(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        return close();
      }
      const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      const rows = [...el.querySelectorAll<HTMLElement>('button')];
      const i = rows.indexOf(document.activeElement as HTMLElement);
      if (!step || i < 0) return;
      e.preventDefault();
      rows[(i + step + rows.length) % rows.length]?.focus();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('scroll', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('scroll', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const name = `${span ? 'เลื่อนวันของ' : 'ใส่วันที่ให้'} ${k.title}`;
  return (
    <>
      <button
        ref={btn}
        type="button"
        class="tk-ib"
        aria-label={name}
        title={span ? 'เลื่อนวัน' : 'ใส่วันที่'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="calendar" />
      </button>
      {open && (
        <div class="tk-pmenu tkv-menu" ref={pop} popover="manual" role="dialog" aria-label={name}>
          <b aria-hidden="true">{k.title}</b>
          <div role="menu" aria-label={name}>
            {picks.map(([t, to]) => (
              <MenuItem key={t} tail={t !== fmt(to) && <small>{fmt(to)}</small>} onPick={() => give(to)}>
                {t}
              </MenuItem>
            ))}
            {span && (
              <MenuItem
                onPick={() => {
                  close();
                  putDates(k, { start: '', due: '' });
                }}
              >
                เอาวันที่ออก
              </MenuItem>
            )}
          </div>
          <label class="tkv-other">
            วันอื่น
            <input
              class="tk-in sm"
              type="date"
              value={span?.to ?? ''}
              onChange={(e) => {
                const v = e.currentTarget.value;
                if (/^20\d\d-/.test(v) && v !== span?.to) give(v);
              }}
            />
          </label>
        </div>
      )}
    </>
  );
}
export const mayEdit = canEdit;

/** The size of an element, kept up to date. `key` changes when another element takes its place. */
export function useSize<T extends HTMLElement>(key?: unknown) {
  const ref = useRef<T>(null);
  const [size, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      set((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    const see = new ResizeObserver(read);
    see.observe(el);
    return () => see.disconnect();
  }, [key]);
  return [ref, size] as const;
}

/** The little card under the pointer while one is dragged. It is moved past Preact: a drag draws many times a second. */
export function useGhost() {
  const el = useRef<HTMLDivElement | null>(null);
  useEffect(() => () => el.current?.remove(), []);
  return {
    show(text: string, color: string) {
      const g = document.createElement('div');
      g.className = 'tkv-ghost';
      g.textContent = text;
      g.style.setProperty('--c', color);
      document.body.append(g);
      el.current = g;
    },
    move(x: number, y: number) {
      const g = el.current;
      if (g)
        g.style.translate = `${Math.round(Math.min(x + 10, innerWidth - g.offsetWidth - 6))}px ${Math.round(y + 12)}px`;
    },
    hide() {
      el.current?.remove();
      el.current = null;
    },
  };
}
