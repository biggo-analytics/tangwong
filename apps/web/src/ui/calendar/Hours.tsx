import type { CalCfg, CalEntry } from '@tangwong/protocol';
import { CAL_MINS_MAX } from '@tangwong/protocol/calendar';
import { calClock, calHours, calPlus } from '@tangwong/protocol/calendar-words';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../common';
import { dayNumber, foldWeek, longDay, packWeek, WEEKDAYS_SHORT, weekday, weekOf } from '../tasks/views/dates';
import { drag, useCarry } from '../tasks/views/drag';
import type { Agenda } from './agenda';
import { type OnEntry, Sign, stateOf } from './Bits';
import type { Spot } from './data';
import { isDue, keyOf, labelOf, layerOf } from './look';
import { type GridProps, isOff, spansOf } from './Month';
import { anchorOf } from './Pop';

/** Pixels of an hour, and the minutes that the smallest box covers with its one line of text. */
const HOUR = 48;
const LEAST = 28;
/** Times snap to this when an entry is carried, and to half an hour where a new one begins. */
const SNAP = 15;
const NEW_MINS = 60;
/** Lines of whole days before the rest folds away. */
const WHOLE_MAX = 3;
/** Pixels of a line of text in a box, and what the box keeps free over and under its text. */
const LINE = 16.5;
const PAD = 5;
const HOURS = Array.from({ length: 23 }, (_, i) => i + 1);

/** What an entry takes of one day: it may have begun the day before, or go on into the next. */
interface Part {
  e: CalEntry;
  from: number;
  to: number;
  head: boolean;
  tail: boolean;
}
export function partsOf(rows: readonly CalEntry[], day: string): Part[] {
  const before = calPlus(day, -1);
  return rows.flatMap((e): Part[] => {
    if (e.t1 === undefined || isDue(e)) return [];
    const end = e.t1 + (e.mins ?? 0);
    if (e.day === day) return [{ e, from: e.t1, to: Math.min(1440, end), head: true, tail: end <= 1440 }];
    return e.day === before && end > 1440 ? [{ e, from: 0, to: end - 1440, head: false, tail: true }] : [];
  });
}

const box = (from: number, mins: number) => ({
  top: `${(from / 60) * HOUR}px`,
  height: `${(Math.max(mins, LEAST) / 60) * HOUR - 2}px`,
});

function Whole(p: { rows: CalEntry[]; days: string[]; onEntry: OnEntry }) {
  const [open, setOpen] = useState(false);
  const week = weekOf(p.days[0]!);
  const one = p.days.length === 1;
  const placed = packWeek(spansOf(p.rows), week).filter((x) => !one || week.slice(x.a, x.z + 1).includes(p.days[0]!));
  // one day alone: each of its entries on a line of its own
  const lines = one ? placed.map((x, lane) => ({ ...x, a: 0, z: 0, lane })) : placed;
  const { more, bars, shown } = foldWeek(lines, open ? 99 : one ? 2 * WHOLE_MAX : WHOLE_MAX);
  const folded = more.some((n) => n > 0);
  if (!lines.length) return null;
  return (
    <div class="cal-whole">
      <span class="cal-gut">
        {(folded || open) && (
          <button
            type="button"
            class={`icon-btn cal-fold${open ? ' open' : ''}`}
            aria-expanded={open}
            aria-label={open ? 'ย่อรายการทั้งวัน' : 'แสดงรายการทั้งวันทั้งหมด'}
            onClick={() => setOpen(!open)}
          >
            <Icon name="down" />
          </button>
        )}
      </span>
      <div class="cal-wholeb">
        {bars.map((x) => (
          <button
            type="button"
            key={`${keyOf(x.item)} ${x.a}`}
            class={`cal-bar whole${x.head ? '' : ' cut-l'}${x.tail ? '' : ' cut-r'} ${stateOf(x.item)}`}
            data-l={layerOf(x.item)}
            data-key={keyOf(x.item)}
            style={{ gridColumn: `${x.a + 1} / ${x.z + 2}`, gridRow: x.lane + 1 }}
            title={x.item.title}
            aria-label={labelOf(x.item)}
            onClick={(ev) => p.onEntry(x.item, anchorOf(ev.currentTarget))}
          >
            <Sign e={x.item} />
            {x.item.t1 !== undefined && <time>{calClock(x.item.t1)}</time>}
            <span>{x.item.title}</span>
          </button>
        ))}
        {folded &&
          more.slice(0, p.days.length).map(
            (n, i) =>
              n > 0 && (
                <button
                  type="button"
                  key={p.days[i]}
                  class="cal-more"
                  style={{ gridColumn: i + 1, gridRow: shown + 1 }}
                  aria-label={`ดูอีก ${n} รายการของ ${longDay(p.days[i]!)}`}
                  onClick={() => setOpen(true)}
                >
                  +{n}
                </button>
              ),
          )}
      </div>
    </div>
  );
}

/** One day or one week by the hour. */
export function Hours(
  p: GridProps & {
    days: string[];
    cfg: CalCfg;
    agenda: Agenda;
    /** The minute of the day it is now. */
    minute: number;
    /** Somebody pressed a free time. */
    onFree: (to: Required<Spot>) => void;
  },
) {
  const { days, rows, now } = p;
  const pane = useRef<HTMLDivElement>(null);
  const cols = useRef<HTMLDivElement>(null);
  useCarry(pane);
  /** Where a new or a carried entry would be. */
  const [aim, setAim] = useState<(Required<Spot> & { key: string }) | null>(null);
  const parts = useMemo(
    () =>
      days.map((d) => {
        const list = partsOf(rows, d);
        const places = p.agenda.columns(
          list.map((x) => [x.from, x.to]),
          LEAST,
        );
        return list.map((x, i) => ({ ...x, place: places[i]! }));
      }),
    [rows, days.join(), p.agenda],
  );
  // the first look is at the hours of the house, or at now when that is later
  const start = days.includes(now)
    ? Math.max(p.cfg.open - 30, Math.min(p.minute - 120, p.cfg.close - 240))
    : p.cfg.open - 30;
  useLayoutEffect(() => {
    if (pane.current) pane.current.scrollTop = (Math.max(0, start) / 60) * HOUR;
  }, []);

  /** The day and the minute under the pointer. */
  const at = (x: number, y: number) => {
    const r = cols.current!.getBoundingClientRect();
    const i = Math.min(days.length - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * days.length)));
    return { day: days[i]!, minute: Math.min(1440, Math.max(0, ((y - r.top) / HOUR) * 60)) };
  };
  const snap = (minute: number, by = SNAP) => Math.round(minute / by) * by;

  /** Carry an entry to another time, or pull its end. */
  const grab = (e: CalEntry, end: boolean) => (ev: PointerEvent) => {
    ev.stopPropagation();
    const key = keyOf(e);
    const mins = e.mins ?? 0;
    const from = at(ev.clientX, ev.clientY);
    // what began the day before is held at its place in this one
    const held = from.minute - e.t1! + (from.day === e.day ? 0 : 1440);
    let to: Required<Spot> | null = null;
    drag(
      ev,
      {
        start: () => undefined,
        move: (x, y) => {
          const { day, minute } = at(x, y);
          if (end) {
            const length = snap(minute + (day > e.day ? 1440 : 0) - e.t1!);
            to = { day: e.day, t1: e.t1!, mins: Math.min(CAL_MINS_MAX, Math.max(SNAP, length)) };
          } else {
            const t1 = snap(minute - held);
            to = t1 < 0 ? { day: calPlus(day, -1), t1: t1 + 1440, mins } : { day, t1: Math.min(1440 - SNAP, t1), mins };
          }
          setAim({ ...to, key });
        },
        drop: () => {
          if (to && (to.day !== e.day || to.t1 !== e.t1 || to.mins !== mins)) p.onMove(e, to);
        },
        stop: () => setAim(null),
      },
      pane.current,
    );
  };
  /** Draw a new entry over a free time with a mouse; a press alone makes one of an hour. */
  const draw = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse') return;
    const from = at(ev.clientX, ev.clientY);
    let to: Required<Spot> | null = null;
    drag(
      ev,
      {
        start: () => undefined,
        move: (_, y) => {
          const minute = at(ev.clientX, y).minute;
          const a = Math.floor(Math.min(from.minute, minute) / SNAP) * SNAP;
          const z = Math.ceil(Math.max(from.minute, minute) / SNAP) * SNAP;
          to = { day: from.day, t1: Math.min(a, 1440 - SNAP), mins: Math.max(SNAP, z - a) };
          setAim({ ...to, key: 'new' });
        },
        drop: () => to && p.onFree(to),
        stop: () => setAim(null),
      },
      pane.current,
    );
  };

  return (
    <div class="cal-hours" ref={pane} style={{ '--n': days.length, '--hour': `${HOUR}px` }}>
      <div class="cal-hhead">
        {days.length > 1 && (
          <div class="cal-hdays">
            <span class="cal-gut" />
            {days.map((d) => (
              <button
                type="button"
                key={d}
                class={`${d === now ? 'today' : ''}${isOff(d, p) ? ' off' : ''}`}
                aria-label={[longDay(d, now), d === now && 'วันนี้', p.off.get(d)].filter(Boolean).join(', ')}
                onClick={() => p.onDay(d)}
              >
                {WEEKDAYS_SHORT[weekday(d)]}
                <b class="cal-num">{dayNumber(d)}</b>
              </button>
            ))}
          </div>
        )}
        <Whole rows={rows.filter((e) => e.t1 === undefined || isDue(e))} days={days} onEntry={p.onEntry} />
      </div>
      <div class="cal-hbody">
        <div class="cal-gut" aria-hidden="true">
          {HOURS.map((h) => (
            <span key={h} style={{ top: `${h * HOUR}px` }}>
              {calClock(h * 60)}
            </span>
          ))}
        </div>
        <div class="cal-cols" ref={cols}>
          {days.map((d, i) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for a mouse or a finger, the button for a new entry does the same
            // biome-ignore lint/a11y/useKeyWithClickEvents: as above
            <div
              key={d}
              class={`cal-col${isOff(d, p) ? ' off' : ''}`}
              data-day={d}
              onPointerDown={draw}
              onClick={(ev) => {
                const { minute } = at(ev.clientX, ev.clientY);
                p.onFree({ day: d, t1: Math.min(1410, Math.floor(minute / 30) * 30), mins: NEW_MINS });
              }}
            >
              {!isOff(d, p) && (
                <i
                  class="cal-open"
                  style={{ top: box(p.cfg.open, 0).top, height: `${((p.cfg.close - p.cfg.open) / 60) * HOUR}px` }}
                />
              )}
              {parts[i]!.map(({ e, from, to, head, tail, place }) => {
                const mine = p.mayMove(e);
                const short = to - from < 45;
                return (
                  <button
                    type="button"
                    key={`${keyOf(e)} ${from}`}
                    class={`cal-box${short ? ' short' : ''}${head ? '' : ' cut-t'}${tail ? '' : ' cut-b'}${aim?.key === keyOf(e) ? ' held' : ''} ${stateOf(e)}`}
                    data-l={layerOf(e)}
                    data-key={keyOf(e)}
                    style={{
                      ...box(from, to - from),
                      '--lines': Math.max(1, Math.floor((((to - from) / 60) * HOUR - 2 - PAD) / LINE)),
                      left: `${(place.at / place.of) * 100}%`,
                      width: `calc(${(place.wide / place.of) * 100}% - 3px)`,
                    }}
                    title={e.title}
                    aria-label={labelOf(e)}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      p.onEntry(e, anchorOf(ev.currentTarget));
                    }}
                    onPointerDown={mine ? grab(e, false) : (ev) => ev.stopPropagation()}
                  >
                    <b>
                      <Sign e={e} />
                      <span>{e.title}</span>
                    </b>
                    <small>
                      {short ? calClock(e.t1!) : calHours(e.t1!, e.mins ?? 0).replace(' น.', '')}
                      {e.place && !short && ` · ${e.place}`}
                    </small>
                    {mine && tail && <i class="cal-pull" onPointerDown={grab(e, true)} />}
                  </button>
                );
              })}
              {aim?.day === d && (
                <div
                  class="cal-box aim"
                  style={{ ...box(aim.t1, Math.min(aim.mins, 1440 - aim.t1)), left: 0, width: 'calc(100% - 3px)' }}
                >
                  <b>{calHours(aim.t1, aim.mins)}</b>
                </div>
              )}
              {d === now && <i class="cal-now" style={{ top: `${(p.minute / 60) * HOUR}px` }} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
