import { daysBetween, dueAt, plusDays } from '@tangwong/protocol/task-logic';
import { memo } from 'preact/compat';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../../common';
import { type Board, type Card, colColor, fmt, labelOf, mayEditCard, memberIds, nameOf } from '../data';
import { Av } from '../parts';
import {
  barBox,
  dayNumber,
  earlier,
  type Grip,
  isWeekend,
  lengthOf,
  MONTHS,
  shifted,
  spanOf,
  timeRange,
  WEEKDAYS_SHORT,
  weekday,
  ZOOM,
} from './dates';
import { drag, useCarry } from './drag';
import {
  arrowMoves,
  cardLabel,
  DateMenu,
  datesOf,
  datesText,
  look,
  Mark,
  mayEdit,
  openCard,
  putDates,
  Seg,
  Sign,
  setLook,
  TintSeg,
  tint,
  tinted,
  today,
  useHeld,
  useStay,
  type ViewProps,
} from './kit';

type Group = { id: string; name: string; color?: string; who?: string; cards: Card[] };
/** The rows by column, person or label. A card of two people (or labels) is under both. */
function groupsOf(b: Board, cards: Card[], by: 'col' | 'who' | 'label'): Group[] {
  const some = (g: Group) => g.cards.length > 0;
  if (by === 'col')
    return b.cols
      .map((c) => ({ id: c.id, name: c.name, color: colColor(c), cards: cards.filter((k) => k.col === c.id) }))
      .filter(some);
  if (by === 'who') {
    const ids = [...new Set([...memberIds(b), ...cards.flatMap((k) => k.who)])];
    return [
      ...ids.map((u) => ({ id: u, name: nameOf(u), who: u, cards: cards.filter((k) => k.who.includes(u)) })),
      { id: '-', name: 'ยังไม่มีคนรับผิดชอบ', cards: cards.filter((k) => !k.who.length) },
    ].filter(some);
  }
  return [
    ...b.labels.map((l) => ({
      id: l.id,
      name: l.name || 'ป้ายไม่มีชื่อ',
      color: l.color,
      cards: cards.filter((k) => k.lbs.includes(l.id)),
    })),
    // (the labels of a mirror are another board's)
    { id: '-', name: 'ไม่มีป้าย', cards: cards.filter((k) => !k.lbs.some((id) => labelOf(b, id))) },
  ].filter(some);
}

type Pull = { id: string; grip: Grip; n: number };
/** One card: its name on the left and its bar. Drawn again only when something of its own changed. */
const Line = memo(function Line(p: {
  b: Board;
  k: Card;
  start: string;
  due: string;
  color: string;
  px: number;
  from: string;
  days: number;
  edit: boolean;
  /** The bar is out of sight on this side of the window. */
  side: '' | 'l' | 'r';
  live: boolean;
  onGrab: (e: PointerEvent, k: Card) => void;
  onFind: (k: Card) => void;
}) {
  const { k } = p;
  const d = { start: p.start, due: p.due };
  const span = spanOf(d);
  if (!span) return null;
  const box = barBox(span, p.from, p.px, p.days);
  const n = lengthOf(span);
  // a bar of a few pixels can only be moved: its ends would leave no room to take hold of it
  const grips = p.edit && box.width > 22;
  return (
    <div class={`tkv-line${p.live ? ' live' : ''}`}>
      <button type="button" class="tkv-name" tabIndex={-1} title={k.title} onClick={() => openCard(k)}>
        <Sign k={k} d={d} />
        <Mark k={k} />
        <span>{k.title}</span>
      </button>
      {p.side && (
        <button type="button" class={`tkv-far ${p.side}`} tabIndex={-1} onClick={() => p.onFind(k)}>
          {p.side === 'l' && '‹ '}
          {datesText(d)}
          {p.side === 'r' && ' ›'}
        </button>
      )}
      <button
        type="button"
        class={`tkv-tb${k.done ? ' done' : ''}${box.width < 44 ? ' tiny' : ''}`}
        style={{ ...tinted(p.color), left: `${box.left}px`, width: `${box.width}px` }}
        data-k={k.id}
        aria-label={cardLabel(p.b, k, d)}
        aria-describedby={p.edit ? 'tkv-keys' : undefined}
        onClick={() => openCard(k)}
        onKeyDown={(e) => {
          if (p.edit && arrowMoves(e, k)) return;
          const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const all = [...(e.currentTarget.closest('.tkv-tl')?.querySelectorAll<HTMLElement>('.tkv-tb') ?? [])];
          all[all.indexOf(e.currentTarget) + step]?.focus();
        }}
        onPointerDown={p.edit ? (e) => p.onGrab(e, k) : undefined}
      >
        {grips && <i class="tkv-h l" data-grip="start" />}
        <span class="tkv-tbt">{k.title}</span>
        {grips && <i class="tkv-h r" data-grip="end" />}
      </button>
      <span class="tkv-when" style={{ left: `${box.left + box.width + 8}px` }} aria-hidden="true">
        {datesText(d)}
        {n > 1 && ` · ${n} วัน`}
      </span>
    </div>
  );
});

/** The days over the rows: months, then days (weeks when a day is too narrow), and the sprints. */
function Scale(p: { b: Board; from: string; days: number; px: number; win: [number, number]; now: string }) {
  const { from, px } = p;
  const [a, z] = p.win;
  const months: { at: string; i: number; n: number }[] = [];
  const cells: { at: string; i: number }[] = [];
  for (let i = 0; i < p.days; i++) {
    const at = plusDays(from, i);
    const last = months.at(-1);
    if (last && last.at.slice(0, 7) === at.slice(0, 7)) last.n++;
    else months.push({ at, i, n: 1 });
    if (i >= a && i <= z && (px > 20 || weekday(at) === 0)) cells.push({ at, i });
  }
  const sprints = p.b.agile ? p.b.sprints.filter((s) => s.start && s.end) : [];
  return (
    <div class="tkv-scale" aria-hidden="true">
      <div class="tkv-months">
        {months.map((m) => (
          <span key={m.at} style={{ left: `${m.i * px}px`, width: `${m.n * px}px` }}>
            <b>
              {m.n * px > 90
                ? `${MONTHS[Number(m.at.slice(5, 7)) - 1]} ${Number(m.at.slice(0, 4)) + 543}`
                : m.n * px > 40
                  ? fmt(m.at).split(' ')[1]
                  : ''}
            </b>
          </span>
        ))}
      </div>
      <div class="tkv-days">
        {cells.map(({ at, i }) => (
          <span
            key={at}
            class={at === p.now ? 'today' : px > 20 && isWeekend(at) ? 'end' : ''}
            style={{ left: `${i * px}px`, width: `${px > 20 ? px : px * 7}px` }}
          >
            {px > 40 && <small>{WEEKDAYS_SHORT[weekday(at)]}</small>}
            <em>{dayNumber(at)}</em>
          </span>
        ))}
      </div>
      {sprints.length > 0 && (
        <div class="tkv-sprints">
          {sprints.map((s) => {
            const box = barBox({ from: s.start, to: s.end }, from, px, p.days);
            return (
              <span
                key={s.id}
                class={s.state}
                style={{ left: `${box.left}px`, width: `${box.width}px` }}
                title={s.name}
              >
                <b>{s.name}</b>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

const ROOM = { week: 28, month: 56, quarter: 120 } as const;
export function Timeline({ b, cards, narrow }: ViewProps) {
  const now = today();
  const { zoom, by } = look.value;
  const px = ZOOM[zoom];
  const edit = mayEdit(b);
  useHeld(cards);
  const box = useRef<HTMLDivElement>(null);
  useCarry(box);
  const stay = useStay(box);
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [loose, setLoose] = useState<Record<string, boolean>>({});
  /** The first and the last day in sight, a little more on both sides, in steps of some days. */
  const [win, setWin] = useState<[number, number]>([0, 80]);
  const [pull, setPull] = useState<Pull | null>(null);

  const spans = cards.flatMap((k) => spanOf(datesOf(k)) ?? []);
  const sprints = b.agile ? b.sprints.filter((s) => s.start && s.end) : [];
  const want = timeRange([...spans, ...sprints.map((s) => ({ from: s.start, to: s.end }))], now, ROOM[zoom]);
  // the range may grow while I look at it, but the days under my eyes stay where they are
  const kept = useRef(want);
  if (want.from < kept.current.from || kept.current.days < daysBetween(kept.current.from, want.from) + want.days) {
    const from = earlier(want.from, kept.current.from);
    const end = Math.max(
      daysBetween(from, want.from) + want.days,
      daysBetween(from, kept.current.from) + kept.current.days,
    );
    kept.current = { from, days: end };
  }
  const { from, days } = kept.current;
  const names = narrow ? 112 : 232;

  const see = () => {
    const el = box.current;
    if (!el) return;
    const a = Math.floor(el.scrollLeft / px);
    const z = Math.ceil((el.scrollLeft + el.clientWidth - names) / px);
    const step = zoom === 'quarter' ? 14 : 7;
    const next: [number, number] = [Math.floor(a / step) * step, Math.ceil(z / step) * step];
    setWin((w) => (w[0] === next[0] && w[1] === next[1] ? w : next));
  };
  const find = (day: string, part = 0.3, smooth = false) => {
    const el = box.current;
    if (!el) return;
    const left = daysBetween(from, day) * px - (el.clientWidth - names) * part;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left, behavior: smooth && !still ? 'smooth' : 'instant' });
    see();
  };
  // today stands a third from the left when the view opens or its scale changes
  const first = useRef(from);
  useLayoutEffect(() => find(now), [b.id, zoom, narrow]);
  useLayoutEffect(() => {
    const grew = daysBetween(from, first.current);
    first.current = from;
    if (grew > 0 && box.current) box.current.scrollLeft += grew * px;
  }, [from]);

  // the rows keep their places while bars are moved: they are put in order of date when the view opens
  const rank = useMemo(() => {
    const at = (k: Card) => spanOf(k)?.from ?? '9';
    const sorted = [...cards].sort((x, y) => (at(x) < at(y) ? -1 : at(x) > at(y) ? 1 : 0));
    return new Map(sorted.map((k, i) => [k.id, i]));
  }, [b.id, by, b.loaded]);
  const place = (k: Card) => rank.get(k.id) ?? 1e6 + Number(k.id);
  const groups = groupsOf(b, cards, by);

  const grab = useRef((_e: PointerEvent, _k: Card) => {});
  grab.current = (e, k) => {
    const el = box.current;
    if (!el) return;
    const grip = ((e.target as HTMLElement).dataset.grip ?? 'move') as Grip;
    const x0 = e.clientX + el.scrollLeft;
    let n = 0;
    drag(
      e,
      {
        start: () => setPull({ id: k.id, grip, n: 0 }),
        move: (x) => {
          const to = Math.round((x + el.scrollLeft - x0) / px);
          if (to === n) return;
          n = to;
          setPull({ id: k.id, grip, n });
        },
        drop: () => {
          if (n) putDates(k, shifted(datesOf(k), grip, n));
        },
        stop: () => setPull(null),
      },
      el,
    );
  };
  const onGrab = useRef((e: PointerEvent, k: Card) => grab.current(e, k)).current;
  const lookFor = useRef((_k: Card) => {});
  lookFor.current = (k) => {
    const s = spanOf(datesOf(k));
    if (s) find(s.from, 0.2, true);
  };
  const onFind = useRef((k: Card) => lookFor.current(k)).current;

  // a bar moved with the keys stays in sight
  const moved = cards.find((k) => k.id === (document.activeElement as HTMLElement | null)?.dataset?.k);
  const movedTo = moved ? spanOf(datesOf(moved)) : null;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !movedTo || !el.contains(document.activeElement)) return;
    const { left, width } = barBox(movedTo, from, px, days);
    const room = el.clientWidth - names;
    if (left < el.scrollLeft) el.scrollLeft = left - 24;
    else if (left + width > el.scrollLeft + room) el.scrollLeft = Math.min(left - 24, left + width - room + 24);
  }, [movedTo?.from, movedTo?.to]);

  const dayPart = (Date.now() - ((dueAt(now, '00:00') as number) || 0)) / 86_400_000;
  const running = sprints.find((s) => s.state === 'on');
  const band = running && barBox({ from: running.start, to: running.end }, from, px, days);
  return (
    <div class="tkv">
      <div class="tkv-tools">
        <div class="tkv-nav">
          <button type="button" class="tk-chip" onClick={() => find(now, 0.3, true)}>
            วันนี้
          </button>
        </div>
        <Seg
          label="จัดกลุ่มตาม"
          value={by}
          options={[
            ['col', 'คอลัมน์'],
            ['who', 'คน'],
            ['label', 'ป้าย'],
          ]}
          onPick={(v) => setLook({ by: v })}
        />
        <span class="tk-sp" />
        {!narrow && <TintSeg />}
        <Seg
          label="ช่วงเวลาบนไทม์ไลน์"
          value={zoom}
          options={[
            ['week', 'สัปดาห์'],
            ['month', 'เดือน'],
            ['quarter', 'ไตรมาส'],
          ]}
          onPick={(v) => setLook({ zoom: v })}
        />
      </div>
      <div
        class={`tkv-tl ${zoom}`}
        ref={box}
        onScroll={see}
        onFocusIn={stay}
        style={{ '--px': `${px}px`, '--names': `${names}px` }}
      >
        <div class="tkv-in" style={{ width: `${names + days * px}px` }}>
          <div class="tkv-head">
            <div class="tkv-corner">{cards.length} การ์ด</div>
            <Scale b={b} from={from} days={days} px={px} win={win} now={now} />
          </div>
          <div class="tkv-body">
            {band && <i class="tkv-band" style={{ left: `${names + band.left}px`, width: `${band.width}px` }} />}
            {groups.map((g) => {
              const rows = g.cards.filter((k) => spanOf(datesOf(k))).sort((x, y) => place(x) - place(y));
              const none = g.cards.filter((k) => !spanOf(datesOf(k)) && !k.done);
              const key = `${by}${g.id}`;
              return (
                <section key={key} aria-label={g.name}>
                  <h4 class="tkv-gh">
                    <button
                      type="button"
                      aria-expanded={!shut[key]}
                      onClick={() => setShut({ ...shut, [key]: !shut[key] })}
                    >
                      <span class="tkv-caret">
                        <Icon name="chev" />
                      </span>
                      {g.who ? (
                        <Av name={g.who} size="sm" />
                      ) : (
                        <i class="tkv-key" style={tinted(g.color ?? '#5b6472')} />
                      )}
                      <span>{g.name}</span>
                      <span class="tkv-n">{g.cards.length}</span>
                    </button>
                  </h4>
                  {!shut[key] && (
                    <>
                      {rows.map((k) => {
                        const d = pull?.id === k.id ? shifted(datesOf(k), pull.grip, pull.n) : datesOf(k);
                        const s = spanOf(d);
                        const side =
                          !s || pull?.id === k.id
                            ? ''
                            : daysBetween(from, s.to) < win[0]
                              ? 'l'
                              : daysBetween(from, s.from) > win[1]
                                ? 'r'
                                : '';
                        return (
                          <Line
                            key={k.id}
                            b={b}
                            k={k}
                            start={d.start}
                            due={d.due}
                            color={tint(b, k)}
                            px={px}
                            from={from}
                            days={days}
                            edit={edit && mayEditCard(b, k)}
                            side={side}
                            live={pull?.id === k.id}
                            onGrab={onGrab}
                            onFind={onFind}
                          />
                        );
                      })}
                      {none.length > 0 && (
                        <div class="tkv-line none">
                          <button
                            type="button"
                            class="tkv-name"
                            aria-expanded={!!loose[key]}
                            onClick={() => setLoose({ ...loose, [key]: !loose[key] })}
                          >
                            <span class={`tkv-caret${loose[key] ? ' on' : ''}`}>
                              <Icon name="chev" />
                            </span>
                            <span>ยังไม่มีวันที่ {none.length}</span>
                          </button>
                        </div>
                      )}
                      {loose[key] &&
                        none.map((k) => (
                          <div key={k.id} class="tkv-line none">
                            <button type="button" class="tkv-name in" title={k.title} onClick={() => openCard(k)}>
                              <span>{k.title}</span>
                            </button>
                            {edit && mayEditCard(b, k) && (
                              <span class="tkv-give">
                                <DateMenu b={b} k={k} />
                              </span>
                            )}
                          </div>
                        ))}
                    </>
                  )}
                </section>
              );
            })}
            {!groups.length && <p class="tk-empty tkv-stick">ไม่มีการ์ดที่ตรงกับตัวกรอง</p>}
            <i
              class="tkv-now"
              style={{ left: `${names + (daysBetween(from, now) + Math.min(Math.max(dayPart, 0), 1)) * px}px` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
