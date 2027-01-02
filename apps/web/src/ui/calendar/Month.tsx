import type { CalEntry } from '@tangwong/protocol';
import { calClock, calDay, calPlus } from '@tangwong/protocol/calendar-words';
import { daysBetween } from '@tangwong/protocol/task-logic';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  dayNumber,
  firstOfMonth,
  foldWeek,
  longDay,
  monthGrid,
  type Placed,
  packWeek,
  WEEKDAYS,
  WEEKDAYS_NARROW,
  weekday,
} from '../tasks/views/dates';
import { drag, under, useCarry } from '../tasks/views/drag';
import { type OnEntry, Row, Sign, stateOf } from './Bits';
import type { Spot } from './data';
import { endOf, keyOf, labelOf, layerOf, touches } from './look';
import { type Anchor, anchorOf, useSize } from './Pop';

export interface GridProps {
  rows: CalEntry[];
  day: string;
  now: string;
  /** Holidays by their day, and the weekdays that the house works. */
  off: ReadonlyMap<string, string>;
  week: readonly number[];
  onDay: (day: string) => void;
  onEntry: OnEntry;
  /** Entries that may be carried to another day or time. */
  mayMove: (e: CalEntry) => boolean;
  onMove: (e: CalEntry, to: Spot) => void;
}

/** Whole days first, then by the clock. The standup of every day is the first to make room. */
const rankOf = (e: CalEntry) =>
  e.k === 'holiday' ? 0 : e.t1 === undefined ? 1 : (e.k === 'daily' ? 3 : 2) + e.t1 / 1440;
export const spansOf = (rows: readonly CalEntry[]) =>
  rows.map((item) => ({ item, span: { from: item.day, to: endOf(item) }, rank: rankOf(item) }));
export const isOff = (day: string, { off, week }: Pick<GridProps, 'off' | 'week'>) =>
  off.has(day) || !week.includes((weekday(day) + 1) % 7);
/** The class of a day that the house does not work. A holiday has its own colour. */
export const offClass = (day: string, p: Pick<GridProps, 'off' | 'week'>) =>
  p.off.has(day) ? ' off hol' : isOff(day, p) ? ' off' : '';

/** The arrow keys walk through the days of a month; the day they reach is in view and has the focus. */
function useWalk(day: string, onDay: (day: string) => void) {
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef(false);
  useLayoutEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    box.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus();
  }, [day]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !(e.target as HTMLElement).dataset.day) return;
    const w = weekday(day);
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -w, End: 6 - w }[e.key];
    const month = { PageUp: -1, PageDown: 1 }[e.key];
    const to = by !== undefined ? calPlus(day, by) : month ? firstOfMonth(day, month) : '';
    if (!to) return;
    e.preventDefault();
    follow.current = to !== day;
    onDay(to);
  };
  return { box, onKeyDown };
}

function Bar(p: {
  x: Placed<CalEntry>;
  held: boolean;
  onEntry: OnEntry;
  onGrab?: ((e: PointerEvent) => void) | undefined;
}) {
  const e = p.x.item;
  const timed = e.t1 !== undefined;
  return (
    <button
      type="button"
      class={`cal-bar ${timed ? 'timed' : 'whole'}${p.x.head ? '' : ' cut-l'}${p.x.tail ? '' : ' cut-r'}${p.held ? ' held' : ''} ${stateOf(e)}`}
      data-l={layerOf(e)}
      data-key={keyOf(e)}
      style={{ gridColumn: `${p.x.a + 1} / ${p.x.z + 2}`, gridRow: p.x.lane + 2 }}
      title={e.title}
      aria-label={labelOf(e)}
      onClick={(ev) => p.onEntry(e, anchorOf(ev.currentTarget))}
      onPointerDown={p.onGrab}
    >
      {timed && <i class="cal-dot" />}
      <Sign e={e} />
      {timed && <time>{calClock(e.t1!)}</time>}
      <span>{e.title}</span>
    </button>
  );
}

/** A month: every entry is a line in its week, and "+N" opens the day with the rest. */
export function Month(p: GridProps & { onOpenDay: (day: string, at: Anchor) => void }) {
  const { day, now, rows } = p;
  const [high, setHigh] = useState(0);
  const pane = useSize<HTMLDivElement>((_, h) => setHigh(h));
  const { box, onKeyDown } = useWalk(day, p.onDay);
  const [held, setHeld] = useState('');
  const [aim, setAim] = useState('');
  const weeks = monthGrid(day);
  const spans = spansOf(rows);
  // a finger needs taller lines
  const lane = matchMedia('(pointer: coarse)').matches ? 30 : 23;
  const lanes = Math.max(2, Math.floor((Math.max((high - 30) / weeks.length, 34 + 3 * lane) - 34) / lane));

  useCarry(pane);
  const grab = (e: CalEntry) => (ev: PointerEvent) => {
    /** The day under the pointer. */
    const over = (x: number, y: number) => {
      const row = under(x, y, 'week');
      if (!row) return '';
      const r = row.getBoundingClientRect();
      return calPlus(row.dataset.week!, Math.min(6, Math.max(0, Math.floor(((x - r.left) / r.width) * 7))));
    };
    // a long entry is held where it was taken, so it does not jump
    const start = over(ev.clientX, ev.clientY);
    let to = '';
    drag(
      ev,
      {
        start: () => setHeld(keyOf(e)),
        move: (x, y) => {
          to = over(x, y);
          setAim(to);
        },
        drop: () => {
          const by = to ? daysBetween(start, to) : 0;
          if (by) p.onMove(e, { day: calPlus(e.day, by) });
        },
        stop: () => {
          setHeld('');
          setAim('');
        },
      },
      pane.current,
    );
  };

  return (
    <div class="cal-weeks" ref={pane} style={{ '--lane': `${lane}px` }}>
      <div class="cal-wd" aria-hidden="true">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the days inside are the controls, this follows their arrow keys */}
      <div class="cal-grid" ref={box} onKeyDown={onKeyDown}>
        {weeks.map((week) => {
          const { shown, more, bars } = foldWeek(packWeek(spans, week), lanes);
          return (
            <div class="cal-week" key={week[0]} data-week={week[0]}>
              {week.map((d, i) => {
                const n = rows.filter((e) => touches(e, d)).length;
                const name = p.off.get(d);
                return (
                  <button
                    type="button"
                    key={d}
                    class={`cal-cell${d === now ? ' today' : ''}${d.slice(0, 7) === day.slice(0, 7) ? '' : ' out'}${offClass(d, p)}${d === aim ? ' aim' : ''}`}
                    style={{ '--i': i }}
                    data-day={d}
                    tabIndex={d === day ? 0 : -1}
                    aria-label={[longDay(d, now), d === now && 'วันนี้', name, n ? `${n} รายการ` : 'ว่าง']
                      .filter(Boolean)
                      .join(', ')}
                    aria-haspopup="dialog"
                    onClick={(ev) => p.onOpenDay(d, anchorOf(ev.currentTarget))}
                  >
                    <span class="cal-num">{dayNumber(d) === 1 ? calDay(d) : dayNumber(d)}</span>
                  </button>
                );
              })}
              {bars.map((x) => (
                <Bar
                  key={`${keyOf(x.item)} ${x.a}`}
                  x={x}
                  held={held === keyOf(x.item)}
                  onEntry={p.onEntry}
                  onGrab={p.mayMove(x.item) ? grab(x.item) : undefined}
                />
              ))}
              {more.map(
                (n, i) =>
                  n > 0 && (
                    <button
                      type="button"
                      key={week[i]}
                      class="cal-more"
                      style={{ gridColumn: i + 1, gridRow: shown + 2 }}
                      aria-label={`ดูอีก ${n} รายการของ ${longDay(week[i]!, now)}`}
                      onClick={(ev) => p.onOpenDay(week[i]!, anchorOf(ev.currentTarget))}
                    >
                      +{n}
                    </button>
                  ),
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A quick stroke to the side turns the page. It is watched on the days alone, so what is under them can be scrolled. */
function useSwipe(turn: (by: 1 | -1) => void) {
  const from = useRef<{ x: number; y: number; at: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches.length === 1 ? e.touches[0]! : null;
      from.current = t && { x: t.clientX, y: t.clientY, at: e.timeStamp };
    },
    onTouchEnd: (e: TouchEvent) => {
      const [a, t] = [from.current, e.changedTouches[0]];
      from.current = null;
      if (!a || !t || e.timeStamp - a.at > 600) return;
      const [dx, dy] = [t.clientX - a.x, t.clientY - a.y];
      if (Math.abs(dx) < 50 || Math.abs(dx) < 2 * Math.abs(dy)) return;
      e.preventDefault();
      turn(dx < 0 ? 1 : -1);
    },
  };
}

/** What can be made on a day: an appointment, and leave in a house that uses the form. */
interface Makes {
  onAdd?: ((at: Spot) => void) | undefined;
  onLeave?: ((at: Spot) => void) | undefined;
}

/** A month on a narrow page, or one week of it: a dot for each kind of entry. With `list` the day that is picked is under it. */
export function Dots(p: GridProps & Makes & { weeks?: string[][]; list?: boolean }) {
  const { day, now, rows } = p;
  const { box, onKeyDown } = useWalk(day, p.onDay);
  const swipe = useSwipe((by) => p.onDay(p.weeks ? calPlus(day, 7 * by) : firstOfMonth(day, by)));
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the days inside are the controls, this follows their arrow keys */}
      <div class="cal-dots" ref={box} onKeyDown={onKeyDown} {...swipe}>
        <div class="cal-wd" aria-hidden="true">
          {WEEKDAYS_NARROW.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        {(p.weeks ?? monthGrid(day)).map((week) => (
          <div class="cal-dotw" key={week[0]}>
            {week.map((d) => {
              const kinds = [...new Set(rows.filter((e) => touches(e, d) && e.k !== 'holiday').map(layerOf))];
              const out = !p.weeks && d.slice(0, 7) !== day.slice(0, 7);
              return (
                <button
                  type="button"
                  key={d}
                  class={`cal-dday${d === now ? ' today' : ''}${out ? ' out' : ''}${offClass(d, p)}`}
                  data-day={d}
                  tabIndex={d === day ? 0 : -1}
                  aria-pressed={d === day}
                  aria-label={[longDay(d, now), d === now && 'วันนี้', p.off.get(d), kinds.length ? 'มีรายการ' : 'ว่าง']
                    .filter(Boolean)
                    .join(', ')}
                  onClick={() => p.onDay(d)}
                >
                  <span class="cal-num">{dayNumber(d)}</span>
                  <span class="cal-dot3" aria-hidden="true">
                    {kinds.slice(0, 4).map((layer) => (
                      <i key={layer} data-l={layer} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {p.list && (
        <>
          <Holidays {...p} />
          <DayList
            day={day}
            now={now}
            rows={rows.filter((e) => touches(e, day))}
            onEntry={p.onEntry}
            onAdd={p.onAdd}
            onLeave={p.onLeave}
          />
        </>
      )}
    </>
  );
}

/** The holidays of a month by name, where its days have no room for one. */
function Holidays({ off, day, onDay }: GridProps) {
  const days = [...off].filter(([d]) => d.slice(0, 7) === day.slice(0, 7));
  if (!days.length) return null;
  return (
    <div class="cal-hols">
      <Icon name="sun" />
      {days.map(([d, name]) => (
        <button type="button" key={d} aria-pressed={d === day} onClick={() => onDay(d)}>
          <b>{calDay(d)}</b> {name}
        </button>
      ))}
    </div>
  );
}

/** All of one day as a list. */
export function DayList(p: Makes & { day: string; now: string; rows: CalEntry[]; onEntry: OnEntry }) {
  const { onAdd, onLeave } = p;
  return (
    <section class="cal-dayl" aria-label={longDay(p.day, p.now)}>
      <h3 class={p.day === p.now ? 'today' : ''}>
        {longDay(p.day, p.now)}
        {p.day === p.now && <small>วันนี้</small>}
      </h3>
      {p.rows.length ? (
        <ul>
          {p.rows.map((e) => (
            <Row key={keyOf(e)} e={e} day={p.day} onOpen={p.onEntry} />
          ))}
        </ul>
      ) : (
        <p class="muted">{p.day === p.now ? 'วันนี้ว่าง' : 'ว่างทั้งวัน'}</p>
      )}
      {onAdd && (
        <div class="cal-make">
          <button type="button" class="btn sm" onClick={() => onAdd({ day: p.day })}>
            <Icon name="plus" />
            เพิ่มในวันนี้
          </button>
          {onLeave && (
            <button type="button" class="btn sm" onClick={() => onLeave({ day: p.day })}>
              <Icon name="coffee" />
              ขอลา
            </button>
          )}
        </div>
      )}
    </section>
  );
}
