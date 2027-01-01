import { signal } from '@preact/signals';
import { daysBetween, plusDays } from '@tangwong/protocol/task-logic';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useView } from '../../calendar/data';
import { Icon } from '../../common';
import { type Board, type Card, colName, fmt, home, mayEditCard, memberIds, tk } from '../data';
import { Avs } from '../parts';
import {
  dayNumber,
  firstOfMonth,
  foldWeek,
  longDay,
  monthGrid,
  monthTitle,
  type Placed,
  packWeek,
  type Span,
  shifted,
  spanOf,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  weekday,
  weekOf,
} from './dates';
import { drag, under, useCarry } from './drag';
import {
  arrowMoves,
  cardLabel,
  DateMenu,
  datesOf,
  look,
  Mark,
  mayEdit,
  openCard,
  putDates,
  Row,
  Seg,
  Sign,
  setLook,
  TintSeg,
  tint,
  tinted,
  today,
  useGhost,
  useHeld,
  useSize,
  useStay,
  type ViewProps,
} from './kit';
import { type DayOff, isFree, offDays } from './off';

/** A day of the month (or week) on screen; '' = today. It stays while I look at another view. */
const at = signal('');

/** Where a new card goes unless another column is picked: the first one people work in. */
const firstCol = (b: Board) => (b.cols.find((c) => c.kind !== 'backlog' && c.kind !== 'done') ?? b.cols[0])?.id ?? '';
/** The column picked last, so a run of cards for one column does not ask again. */
const addTo = signal<Record<string, string>>({});

function AddCard({ b, day, focus }: { b: Board; day: string; focus?: boolean }) {
  const [title, setTitle] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) box.current?.focus({ preventScroll: true });
  }, [day, focus]);
  const last = addTo.value[b.id];
  const col = b.cols.some((c) => c.id === last) ? (last as string) : firstCol(b);
  if (!col) return null;
  return (
    <form
      class="tkv-add"
      onSubmit={(e) => {
        e.preventDefault();
        const t = title.trim();
        if (!t) return box.current?.focus();
        tk().addCard(Number(col), t, undefined, undefined, { due: day });
        setTitle('');
      }}
    >
      <input
        ref={box}
        class="tk-in"
        maxLength={200}
        placeholder={`งานที่ครบ ${fmt(day)}`}
        aria-label={`ชื่อการ์ดใหม่ ครบ ${fmt(day)}`}
        value={title}
        onInput={(e) => setTitle(e.currentTarget.value)}
      />
      <select
        class="tk-in sm"
        aria-label="ใส่ในคอลัมน์"
        value={col}
        onChange={(e) => (addTo.value = { ...addTo.value, [b.id]: e.currentTarget.value })}
      >
        {b.cols.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <button type="submit" class="btn primary sm" disabled={!title.trim()}>
        เพิ่ม
      </button>
    </form>
  );
}

type Dated = { item: Card; span: Span; rank: number };
const onDay = (dated: Dated[], day: string) => dated.filter((x) => x.span.from <= day && x.span.to >= day);
const daySub = (b: Board, { item: k, span }: Dated, day: string) =>
  [
    span.from === span.to ? '' : `วันที่ ${daysBetween(span.from, day) + 1} จาก ${daysBetween(span.from, span.to) + 1}`,
    span.to === day ? k.dueTime : '',
    colName(b, k.col),
  ]
    .filter(Boolean)
    .join(' · ');

/** What is off on a day: the holiday, and who of the board is on leave. */
function Off({ off }: { off: DayOff | undefined }) {
  return off ? (
    <p class="tkv-off">
      {off.name && <b>{off.name}</b>}
      {off.away.map((x) => (
        <span key={x}>{x}</span>
      ))}
    </p>
  ) : null;
}

type Grab = (e: PointerEvent, k: Card, day?: string) => void;
/** What is on one day. */
function DayCards(p: { b: Board; day: string; dated: Dated[]; onGrab?: Grab | undefined }) {
  const list = onDay(p.dated, p.day);
  return (
    <>
      {list.map((x) => (
        <Row
          key={x.item.id}
          b={p.b}
          k={x.item}
          sub={daySub(p.b, x, p.day)}
          onGrab={p.onGrab && ((e, k) => p.onGrab?.(e, k, p.day))}
          tail={mayEditCard(p.b, x.item) && <DateMenu b={p.b} k={x.item} />}
        />
      ))}
      {!list.length && <p class="tkv-none">ไม่มีการ์ดในวันนี้</p>}
    </>
  );
}

/** A day in the list on a phone. The form for a new card opens from the + beside its name, so a week stays calm. */
function DayList(p: {
  b: Board;
  day: string;
  dated: Dated[];
  mark: string | undefined;
  off: DayOff | undefined;
  onGrab?: Grab | undefined;
}) {
  const [add, setAdd] = useState(false);
  const { day } = p;
  const now = today();
  return (
    <section id={`tkv-${day}`} class="tkv-dayl" aria-label={longDay(day, now)}>
      <h4 class={day === now ? 'today' : ''}>
        {longDay(day, now)}
        {p.mark && <small>{p.mark}</small>}
        {mayEdit(p.b) && (
          <button
            type="button"
            class="tk-ib"
            aria-label={`เพิ่มการ์ดที่ครบ ${fmt(day)}`}
            aria-expanded={add}
            onClick={() => setAdd(!add)}
          >
            <Icon name="plus" />
          </button>
        )}
      </h4>
      <Off off={p.off} />
      {add && <AddCard b={p.b} day={day} focus />}
      <DayCards b={p.b} day={day} dated={p.dated} onGrab={p.onGrab} />
    </section>
  );
}

/** The window of one day over the calendar, beside the day it belongs to. */
function DayWindow(p: {
  b: Board;
  day: string;
  dated: Dated[];
  off: DayOff | undefined;
  add: boolean;
  wrap: HTMLElement | null;
  onClose: (back: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(p.onClose);
  close.current = p.onClose;
  const n = onDay(p.dated, p.day).length;
  useLayoutEffect(() => {
    const el = box.current;
    const cell = p.wrap?.querySelector(`[data-day="${p.day}"]`)?.getBoundingClientRect();
    if (!el || !cell || !p.wrap) return;
    const w = p.wrap.getBoundingClientRect();
    const fit = (v: number, room: number) => Math.max(Math.min(v, room - 8), 8);
    el.style.left = `${fit(cell.left - w.left - 6, w.width - el.offsetWidth)}px`;
    el.style.top = `${fit(cell.top - w.top + 28, w.height - el.offsetHeight)}px`;
  }, [p.day, p.wrap, n]);
  useEffect(() => {
    if (!p.add) box.current?.querySelector<HTMLElement>('.tkv-rowb, .tk-ib')?.focus({ preventScroll: true });
    const down = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) close.current(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      close.current(true);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [p.day, p.add]);
  return (
    <div class="tkv-pop" ref={box} role="dialog" aria-label={longDay(p.day, today())}>
      <div class="tkv-poph">
        <b>{longDay(p.day, today())}</b>
        <button type="button" class="tk-ib" aria-label="ปิดรายการของวัน" onClick={() => p.onClose(true)}>
          <Icon name="close" />
        </button>
      </div>
      <div class="tkv-popb">
        <Off off={p.off} />
        <DayCards b={p.b} day={p.day} dated={p.dated} />
      </div>
      {mayEdit(p.b) && <AddCard b={p.b} day={p.day} focus={p.add} />}
    </div>
  );
}

/** Cards without a date: dragged to a day, or given one from the menu. A card dropped here loses its dates. */
function Tray(p: {
  b: Board;
  cards: Card[];
  over: boolean;
  day?: string;
  onGrab?: Grab | undefined;
  onHide?: () => void;
}) {
  const edit = mayEdit(p.b);
  return (
    <aside class={`tkv-tray${p.over ? ' over' : ''}`} data-tray aria-label="การ์ดที่ยังไม่มีวันที่">
      <div class="tkv-trayh">
        <b>ยังไม่มีวันที่</b>
        <span class="tkv-n">{p.cards.length}</span>
        {p.onHide && (
          <button type="button" class="tk-ib" aria-label="ซ่อนการ์ดที่ยังไม่มีวันที่" onClick={p.onHide}>
            <Icon name="close" />
          </button>
        )}
      </div>
      <div class="tkv-trayb">
        {p.cards.map((k) => (
          <Row
            key={k.id}
            b={p.b}
            k={k}
            onGrab={p.onGrab}
            tail={mayEditCard(p.b, k) && <DateMenu b={p.b} k={k} day={p.day} />}
          />
        ))}
        {(edit || !p.cards.length) && (
          <p class="tkv-none">
            {p.over ? 'วางที่นี่เพื่อเอาวันที่ออก' : p.cards.length ? 'ลากไปวางในวันที่ต้องเสร็จ' : 'การ์ดทุกใบมีวันที่แล้ว'}
          </p>
        )}
      </div>
    </aside>
  );
}

/** The bars of a week. A bar drawn over a day still lets the day behind it be pressed beside it. */
function Bar(p: {
  b: Board;
  x: Placed<Card>;
  row: number;
  big: boolean;
  dim: boolean;
  onGrab?: Grab | undefined;
  onKeys?: ((e: KeyboardEvent, k: Card) => void) | undefined;
  first: string;
}) {
  const { b, x } = p;
  const k = x.item;
  const mine = mayEditCard(b, k);
  return (
    <button
      type="button"
      class={`tkv-bar${k.done ? ' done' : ''}${x.head ? '' : ' cut-l'}${x.tail ? '' : ' cut-r'}${p.dim ? ' dim' : ''}`}
      style={{ ...tinted(tint(b, k)), gridColumn: `${x.a + 1} / ${x.z + 2}`, gridRow: p.row }}
      title={k.title}
      aria-label={cardLabel(b, k, datesOf(k))}
      aria-describedby={p.onKeys && mine ? 'tkv-keys' : undefined}
      data-k={k.id}
      onClick={() => openCard(k)}
      onKeyDown={mine ? (e) => p.onKeys?.(e, k) : undefined}
      onPointerDown={
        p.onGrab && mine
          ? (e) => {
              // the day under the pointer is the one that is carried, so a long bar does not jump
              const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
              const col = Math.min(Math.max(Math.floor(((e.clientX - r.left) / r.width) * 7), x.a), x.z);
              p.onGrab?.(e, k, plusDays(p.first, col));
            }
          : undefined
      }
    >
      <span class="tkv-bart">
        <Sign k={k} d={datesOf(k)} />
        <Mark k={k} />
        {k.dueTime && x.tail && <time>{k.dueTime}</time>}
        <span>{k.title}</span>
      </span>
      {p.big && (
        <span class="tkv-barm">
          {colName(b, k.col)}
          {k.pts !== undefined && ` · ${k.pts} แต้ม`}
          <Avs names={k.who.slice(0, 3)} />
        </span>
      )}
    </button>
  );
}

export function Calendar({ b, cards, narrow }: ViewProps) {
  const now = today();
  const day = at.value || now;
  const mode = look.value.cal;
  const edit = mayEdit(b);
  const month = mode === 'month';
  const weeks = month ? monthGrid(day) : [weekOf(day)];
  /** The card that I moved last: it stays in sight on a full day. */
  const [lead, setLead] = useState('');
  // what is finished gives way to what is not, and the cards of a day follow the hours
  const dated: Dated[] = [...cards]
    .sort((x, y) => Number(x.done) - Number(y.done) || (x.dueTime ?? '').localeCompare(y.dueTime ?? ''))
    .flatMap((item) => {
      const span = spanOf(datesOf(item));
      return span ? [{ item, span, rank: item.id === lead ? 0 : item.done ? 2 : 1 }] : [];
    });
  const loose = cards.filter((k) => !k.done && !spanOf(datesOf(k)));
  useHeld(cards);
  const days = weeks.flat();
  const { view } = useView(home(), days[0] as string, days.at(-1) as string);
  const off = offDays(view?.rows ?? [], days, memberIds(b));

  const wrap = useRef<HTMLDivElement>(null);
  const [grid, size] = useSize<HTMLDivElement>(narrow);
  useCarry(wrap, narrow);
  const stay = useStay(wrap);
  const [pop, setPop] = useState<{ day: string; add: boolean } | null>(null);
  const [pick, setPick] = useState('');
  /** The days a dragged card would take if it was let go now; 'tray' = none. */
  const [aim, setAim] = useState<Span | 'tray' | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const ghost = useGhost();

  // one day of the grid is in the tab order; the arrow keys walk from it
  const shown = (d: string) => weeks.some((w) => w.includes(d));
  const inMonth = (d: string) => !month || d.slice(0, 7) === day.slice(0, 7);
  const cur = pick && shown(pick) ? pick : shown(now) && inMonth(now) ? now : day;
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    wrap.current?.querySelector<HTMLElement>(`[data-day="${cur}"]`)?.focus();
  });
  // a window too low for the whole month begins at the week of today
  useLayoutEffect(() => {
    if (month && !at.value) grid.current?.querySelector('.today')?.scrollIntoView?.({ block: 'nearest' });
  }, [month, at.value, size.h > 0]);
  const go = (n: number) => {
    const to = month ? firstOfMonth(day, n) : plusDays(day, 7 * n);
    at.value = to.slice(0, 7) === now.slice(0, 7) && month ? '' : to;
    setPop(null);
  };
  const walk = (e: KeyboardEvent, d: string) => {
    const w = weekday(d);
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -w, End: 6 - w }[e.key];
    const to =
      n !== undefined
        ? plusDays(d, n)
        : e.key === 'PageUp'
          ? firstOfMonth(d, -1)
          : e.key === 'PageDown'
            ? firstOfMonth(d, 1)
            : '';
    if (!to || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (!shown(to)) at.value = to;
    setPick(to);
    refocus.current = true;
  };

  const keys = edit
    ? (e: KeyboardEvent, k: Card) => {
        if (!arrowMoves(e, k, 7)) return;
        setLead(k.id);
        // the calendar goes along with a card that leaves it
        const to = spanOf(datesOf(k))?.to;
        if (to && !shown(to)) at.value = to;
      }
    : undefined;
  const grab: Grab | undefined = edit
    ? (e, k, from) => {
        const span = spanOf(datesOf(k));
        const target = (x: number, y: number) => {
          if (under(x, y, 'tray')) return 'tray' as const;
          const w = under(x, y, 'week');
          if (!w) return null;
          const r = w.getBoundingClientRect();
          const i = Math.min(Math.max(Math.floor(((x - r.left) / r.width) * 7), 0), 6);
          return plusDays(w.dataset.week as string, i);
        };
        /** Its dates when it is let go over this day: a card without any gets a due day. */
        const datesAt = (to: string) =>
          span && from ? shifted(datesOf(k), 'move', daysBetween(from, to)) : { start: '', due: to };
        let was: string | null = null;
        drag(
          e,
          {
            start: () => {
              setPop(null);
              setHeld(k.id);
              ghost.show(k.title, tint(b, k));
            },
            move: (x, y) => {
              ghost.move(x, y);
              const to = target(x, y);
              if (to === was) return;
              was = to;
              setAim(to === null || to === 'tray' ? to : spanOf(datesAt(to)));
            },
            drop: (x, y) => {
              const to = target(x, y);
              if (to === 'tray') putDates(k, { start: '', due: '' });
              else if (to) {
                setLead(k.id);
                putDates(k, datesAt(to));
              }
            },
            stop: () => {
              ghost.hide();
              setAim(null);
              setHeld(null);
            },
          },
          grid.current,
        );
      }
    : undefined;

  const aimed = (d: string) => aim !== null && aim !== 'tray' && aim.from <= d && aim.to >= d;
  // the first and the last day of a sprint say so
  const marks = new Map<string, string>();
  for (const s of b.agile ? b.sprints : []) {
    if (s.start) marks.set(s.start, `เริ่ม ${s.name}`);
    if (s.end) marks.set(s.end, `จบ ${s.name}`);
  }
  const running = b.agile ? b.sprints.find((s) => s.state === 'on') : undefined;
  const inSprint = (d: string) => !!running && running.start <= d && running.end >= d;
  const dayClass = (d: string) =>
    [
      'tkv-day',
      d === now && 'today',
      !inMonth(d) && 'out',
      isFree(d, view?.week) && 'end',
      off.get(d)?.name && 'hol',
      inSprint(d) && 'run',
      aimed(d) && 'aim',
    ]
      .filter(Boolean)
      .join(' ');
  const dayLabel = (d: string) => {
    const n = onDay(dated, d).length;
    const { name, away = [] } = off.get(d) ?? {};
    return [longDay(d, now), d === now && 'วันนี้', name, marks.get(d), n ? `${n} การ์ด` : 'ไม่มีการ์ด', ...away]
      .filter(Boolean)
      .join(', ');
  };

  const bar = (
    <div class="tkv-tools">
      <div class="tkv-nav">
        <button type="button" class="tk-ib flip" aria-label={month ? 'เดือนก่อน' : 'สัปดาห์ก่อน'} onClick={() => go(-1)}>
          <Icon name="chev" />
        </button>
        <button
          type="button"
          class="tk-chip"
          onClick={() => {
            at.value = '';
            setPick(now);
          }}
        >
          วันนี้
        </button>
        <button type="button" class="tk-ib" aria-label={month ? 'เดือนถัดไป' : 'สัปดาห์ถัดไป'} onClick={() => go(1)}>
          <Icon name="chev" />
        </button>
        <h3 aria-live="polite">
          {month ? monthTitle(day) : `${fmt(weeks[0]?.[0] as string)} – ${fmt(weeks[0]?.[6] as string)}`}
        </h3>
      </div>
      <span class="tk-sp" />
      {!narrow && <TintSeg />}
      <Seg
        label="ช่วงของปฏิทิน"
        value={mode}
        options={[
          ['month', 'เดือน'],
          ['week', 'สัปดาห์'],
        ]}
        onPick={(cal) => {
          setLook({ cal });
          setPop(null);
        }}
      />
      {!narrow && !look.value.tray && (
        <button type="button" class="tk-chip" onClick={() => setLook({ tray: true })}>
          ยังไม่มีวันที่ {loose.length}
        </button>
      )}
    </div>
  );

  if (narrow)
    return (
      <div class="tkv tkv-small" ref={wrap} onFocusIn={stay}>
        {bar}
        <div class="tkv-dots">
          <div class="tkv-wd" aria-hidden="true">
            {WEEKDAYS_SHORT.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          {weeks.map((w) => (
            <div key={w[0]} class="tkv-dotw" data-week={w[0]}>
              {w.map((d) => (
                <button
                  key={d}
                  type="button"
                  class={dayClass(d)}
                  data-day={d}
                  tabIndex={d === cur ? 0 : -1}
                  aria-pressed={d === cur}
                  aria-label={dayLabel(d)}
                  onKeyDown={(e) => walk(e, d)}
                  onClick={() => {
                    setPick(d);
                    if (!inMonth(d)) at.value = d;
                    if (!month) document.getElementById(`tkv-${d}`)?.scrollIntoView({ block: 'start' });
                  }}
                >
                  <span class="tkv-num">{dayNumber(d)}</span>
                  <span class="tkv-dot3" aria-hidden="true">
                    {onDay(dated, d)
                      .slice(0, 3)
                      .map((x) => (
                        <i key={x.item.id} class={x.item.done ? 'done' : ''} style={tinted(tint(b, x.item))} />
                      ))}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
        {(month ? [cur] : (weeks[0] as string[])).map((d) => (
          <DayList key={d} b={b} day={d} dated={dated} mark={marks.get(d)} off={off.get(d)} onGrab={grab} />
        ))}
        <Tray b={b} cards={loose} over={aim === 'tray'} day={cur} onGrab={grab} />
      </div>
    );

  // how many bars fit in a week, under the number of the day; a finger gets taller ones
  const lane = matchMedia('(pointer: coarse)').matches ? 32 : 24;
  const room = Math.max(Math.floor((Math.max((size.h - 29) / weeks.length, 34 + 3 * lane) - 34) / lane), 2);
  return (
    <div class="tkv" ref={wrap} onFocusIn={stay}>
      {bar}
      <div class="tkv-split">
        <div
          class={`tkv-weeks${month ? '' : ' big'}${edit ? ' edit' : ''}`}
          ref={grid}
          style={{ '--lane': `${lane}px` }}
        >
          <div class="tkv-wd" aria-hidden="true">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          {weeks.map((w) => {
            const placed = packWeek(dated, w);
            const {
              shown: lanes,
              more,
              bars,
            } = month ? foldWeek(placed, room) : { shown: placed.length, more: [] as number[], bars: placed };
            return (
              <div key={w[0]} class="tkv-week" data-week={w[0]}>
                {w.map((d, i) => (
                  <button
                    key={d}
                    type="button"
                    class={dayClass(d)}
                    style={{ '--i': i }}
                    data-day={d}
                    tabIndex={d === cur ? 0 : -1}
                    aria-label={dayLabel(d)}
                    aria-haspopup="dialog"
                    onKeyDown={(e) => walk(e, d)}
                    onClick={() => {
                      setPick(d);
                      setPop({ day: d, add: edit });
                    }}
                  >
                    <span class="tkv-dayh">
                      <span class="tkv-num">
                        {dayNumber(d)}
                        {(dayNumber(d) === 1 || (month && d === weeks[0]?.[0])) && ` ${fmt(d).split(' ')[1]}`}
                      </span>
                      {off.get(d)?.name && <small class="hol">{off.get(d)?.name}</small>}
                      {marks.has(d) && <small>{marks.get(d)}</small>}
                      {!!off.get(d)?.away.length && (
                        <i class="tkv-away" title={off.get(d)?.away.join(', ')}>
                          <Icon name="coffee" />
                          {off.get(d)?.away.length}
                        </i>
                      )}
                    </span>
                  </button>
                ))}
                {bars.map((x) => (
                  <Bar
                    key={x.item.id}
                    b={b}
                    x={x}
                    row={x.lane + 2}
                    big={!month}
                    dim={held === x.item.id}
                    first={w[0] as string}
                    onGrab={grab}
                    onKeys={keys}
                  />
                ))}
                {more.map(
                  (n, i) =>
                    n > 0 && (
                      <button
                        key={w[i]}
                        type="button"
                        class="tkv-plus"
                        style={{ gridColumn: i + 1, gridRow: lanes + 2 }}
                        aria-label={`ดูอีก ${n} การ์ดของ ${longDay(w[i] as string, now)}`}
                        onClick={() => setPop({ day: w[i] as string, add: false })}
                      >
                        +{n} การ์ด
                      </button>
                    ),
                )}
              </div>
            );
          })}
        </div>
        {look.value.tray && (
          <Tray b={b} cards={loose} over={aim === 'tray'} onGrab={grab} onHide={() => setLook({ tray: false })} />
        )}
      </div>
      {pop && (
        <DayWindow
          b={b}
          day={pop.day}
          add={pop.add}
          dated={dated}
          off={off.get(pop.day)}
          wrap={wrap.current}
          onClose={(back) => {
            setPop(null);
            if (back) wrap.current?.querySelector<HTMLElement>(`[data-day="${pop.day}"]`)?.focus();
          }}
        />
      )}
    </div>
  );
}
