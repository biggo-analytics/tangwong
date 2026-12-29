import type { TkSprint } from '@tangwong/protocol';
import { dayOf, daysBetween, dueAt, plusDays, sprintStat, velocity } from '@tangwong/protocol/task-logic';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Icon } from '../../common';
import {
  type Board,
  type Card,
  colName,
  DAY,
  dueState,
  type Filter,
  filterCount,
  fmt,
  memberIds,
  nameOf,
  sprintNow,
  tk,
} from '../data';
import { Av, ui } from '../parts';
import { behind, burndown, finished, later, monday, ticks } from './dates';
import { colColor, look, mayEdit, Row, Seg, setLook, tinted, today, useSize, type ViewProps } from './kit';

const num = (n: number) => String(Math.round(n * 10) / 10);
const UNIT = { pts: 'แต้ม', cards: 'การ์ด' };

/** A box of the summary with a title, a sentence that says what the picture shows, and the numbers as a table. */
function Box(p: {
  title: string;
  says?: ComponentChildren;
  tools?: ComponentChildren;
  wide?: boolean;
  table?: { head: string[]; rows: (string | number)[][] };
  children: ComponentChildren;
}) {
  return (
    <section class={`tkv-box${p.wide ? ' wide' : ''}`} aria-label={p.title}>
      <div class="tkv-boxh">
        <h4>{p.title}</h4>
        {p.tools}
      </div>
      {p.says && <p class="tkv-says">{p.says}</p>}
      {p.children}
      {p.table && p.table.rows.length > 0 && (
        <details class="tkv-data">
          <summary>ดูเป็นตาราง</summary>
          <div>
            <table>
              <thead>
                <tr>
                  {p.table.head.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.table.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

/**
 * Reads the values off a chart. The pointer picks the nearest mark; for the keyboard a slider lies over the chart
 * unseen, so the arrow keys walk over the marks and a screen reader says each one.
 */
function Scrub(p: {
  n: number;
  label: string;
  /** The place of mark `i`, and the mark nearest to a place. */
  x: (i: number) => number;
  near: (x: number) => number;
  text: (i: number) => string;
  tip: (i: number) => ComponentChildren;
  at: number | null;
  onAt: (i: number | null) => void;
  start: number;
  w: number;
  children: ComponentChildren;
}) {
  const { at } = p;
  const pick = (e: PointerEvent & { currentTarget: HTMLElement }) =>
    p.onAt(Math.min(Math.max(p.near(e.clientX - e.currentTarget.getBoundingClientRect().left), 0), p.n - 1));
  return (
    <div class="tkv-plot" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => p.onAt(null)}>
      {p.children}
      <input
        type="range"
        min={0}
        max={p.n - 1}
        value={at ?? p.start}
        aria-label={p.label}
        aria-valuetext={p.text(at ?? p.start)}
        onFocus={() => p.onAt(p.start)}
        onBlur={() => p.onAt(null)}
        onInput={(e) => p.onAt(Number(e.currentTarget.value))}
      />
      {at !== null && (
        <div class={`tkv-tip${p.x(at) > p.w / 2 ? ' left' : ''}`} style={{ left: `${p.x(at)}px` }} aria-hidden="true">
          {p.tip(at)}
        </div>
      )}
    </div>
  );
}

const H = 190;
const M = { l: 30, r: 14, t: 16, b: 24 };
/** Lines across at round numbers, with the numbers on the left. */
function Grid({ w, marks, y }: { w: number; marks: number[]; y: (v: number) => number }) {
  return (
    <>
      {marks.map((v) => (
        <g key={v}>
          <line class="tkv-grid" x1={M.l} x2={w - M.r} y1={y(v)} y2={y(v)} />
          <text class="tkv-axis" x={M.l - 6} y={y(v) + 4} text-anchor="end">
            {num(v)}
          </text>
        </g>
      ))}
    </>
  );
}

/** What is left of the running sprint at the end of each day, beside the plan. */
function Burndown({
  s,
  cards,
  past,
  unit: want,
}: {
  s: TkSprint;
  cards: Card[];
  past: [number, number][];
  unit: 'pts' | 'cards';
}) {
  const [box, { w }] = useSize<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const now = today();
  const all = [
    ...cards.map((k) => ({ pts: k.pts, doneAt: k.done ? (k.doneAt ?? Date.now()) : null })),
    ...past.map(([pts, doneAt]) => ({ pts, doneAt })),
  ];
  // nobody gave points: count the cards
  const pointed = all.some((k) => k.pts);
  const unit = pointed ? want : 'cards';
  const c = burndown(sprintStat(all, s.start, later(now, s.start)), s, unit);
  const last = c.left.length - 1;
  const n = c.days.length;
  const marks = ticks(c.total);
  const top = marks.at(-1) as number;
  const x = (i: number) => M.l + (i * (w - M.l - M.r)) / Math.max(n - 1, 1);
  const y = (v: number) => M.t + (1 - v / top) * (H - M.t - M.b);
  const path = (v: number[]) => v.map((q, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q).toFixed(1)}`).join('');
  const line = path(c.left);
  const step = Math.max(Math.ceil(52 / Math.max(x(1) - x(0), 1)), 1);
  const u = UNIT[unit];
  const by = behind(c);
  const name = (i: number) => (i ? (c.days[i] === now ? 'วันนี้' : fmt(c.days[i] as string)) : 'ตอนเริ่ม');
  const says = (i: number) =>
    `${name(i)} ${i <= last ? `เหลือ ${num(c.left[i] as number)} ${u} ` : ''}ตามแผน ${num(c.plan[i] as number)} ${u}`;
  const left = c.left[last] ?? 0;
  return (
    <Box
      title="งานที่เหลือใน Sprint"
      wide
      tools={
        pointed && (
          <Seg
            label="หน่วยของกราฟ"
            value={unit}
            options={[
              ['pts', 'แต้ม'],
              ['cards', 'การ์ด'],
            ]}
            onPick={(v) => setLook({ unit: v })}
          />
        )
      }
      says={
        c.total === 0 ? (
          'ยังไม่มีการ์ดใน Sprint นี้'
        ) : (
          <>
            เหลือ{' '}
            <b>
              {num(left)} จาก {num(c.total)} {u}
            </b>{' '}
            {left === 0
              ? 'ครบแล้ว'
              : by > 0
                ? `ช้ากว่าแผน ${num(by)} ${u}`
                : by < 0
                  ? `เร็วกว่าแผน ${num(-by)} ${u}`
                  : 'เป็นไปตามแผน'}
          </>
        )
      }
      table={{
        head: ['วัน', `เหลือ (${u})`, 'ตามแผน'],
        rows: c.days.map((_, i) => [name(i), i <= last ? num(c.left[i] as number) : '-', num(c.plan[i] as number)]),
      }}
    >
      <div class="tkv-legend">
        <span>
          <i class="line" />
          เหลือจริง
        </span>
        <span>
          <i class="dash" />
          ตามแผน
        </span>
      </div>
      <div ref={box} class="tkv-chart">
        {w > 0 && c.total > 0 && (
          <Scrub
            n={n}
            label="เลือกวันบนกราฟงานที่เหลือ"
            x={x}
            near={(px) => Math.round(((px - M.l) / (w - M.l - M.r)) * (n - 1))}
            text={says}
            at={at}
            onAt={setAt}
            start={last}
            w={w}
            tip={(i) => (
              <>
                <b>{name(i)}</b>
                {i <= last && (
                  <span>
                    <i class="line" /> <b>{num(c.left[i] as number)}</b> เหลือจริง
                  </span>
                )}
                <span>
                  <i class="dash" /> <b>{num(c.plan[i] as number)}</b> ตามแผน
                </span>
              </>
            )}
          >
            <svg width={w} height={H} role="img" aria-label={`${s.name}: ${says(last)}`}>
              <Grid w={w} marks={marks} y={y} />
              {c.days.map(
                (d, i) =>
                  i > 0 &&
                  ((i - 1) % step === 0 ? n - 1 - i >= step * 0.7 || i === n - 1 : i === n - 1) && (
                    <text key={d} class="tkv-axis" x={x(i)} y={H - 6} text-anchor={i === n - 1 ? 'end' : 'middle'}>
                      {fmt(d)}
                    </text>
                  ),
              )}
              <path class="tkv-wash" d={`${line}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z`} />
              <path class="tkv-plan" d={path(c.plan)} />
              {at !== null && <line class="tkv-cross" x1={x(at)} x2={x(at)} y1={M.t} y2={y(0)} />}
              <path class="tkv-real" d={line} />
              <circle class="tkv-dotm" cx={x(last)} cy={y(left)} r="5" />
              {at !== null && at <= last && at !== last && (
                <circle class="tkv-dotm" cx={x(at)} cy={y(c.left[at] as number)} r="4" />
              )}
              {at === null && (
                <text
                  class="tkv-val"
                  x={x(last) + (x(last) > w - 60 ? -9 : 9)}
                  y={Math.max(y(left) - 9, 12)}
                  text-anchor={x(last) > w - 60 ? 'end' : 'start'}
                >
                  {num(left)}
                </text>
              )}
            </svg>
          </Scrub>
        )}
      </div>
    </Box>
  );
}

type Col = { key: string | number; name: string; long: string; v: number; note: string };
/** "Sprint 12" as "S12" where there is no room for it. */
const short = (name: string, room: number) => {
  const s = room < name.length * 8 ? name.replace(/^Sprint /, 'S') : name;
  return s.length * 7 > Math.max(room, 54) ? `${s.slice(0, Math.max(Math.floor(room / 7) - 1, 3))}…` : s;
};
/** Columns of one thing over time, with the average as a line across. */
function Columns(p: { cols: Col[]; unit: string; label: string; mean?: number | undefined }) {
  const [box, { w }] = useSize<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const n = p.cols.length;
  const marks = ticks(Math.max(...p.cols.map((c) => c.v), p.mean ?? 0));
  const top = marks.at(-1) as number;
  // the name of the average line has its own room on the right
  const right = p.mean ? 68 : M.r;
  const band = (w - M.l - right) / Math.max(n, 1);
  const x = (i: number) => M.l + band * (i + 0.5);
  const y = (v: number) => M.t + (1 - v / top) * (H - M.t - M.b);
  const half = Math.min(24, band * 0.6) / 2;
  const every = Math.max(Math.ceil(54 / Math.max(band, 1)), 1);
  return (
    <div ref={box} class="tkv-chart">
      {w > 0 && (
        <Scrub
          n={n}
          label={p.label}
          x={x}
          near={(px) => Math.floor((px - M.l) / band)}
          text={(i) => `${p.cols[i]?.long} ${num(p.cols[i]?.v ?? 0)} ${p.unit} ${p.cols[i]?.note ?? ''}`}
          at={at}
          onAt={setAt}
          start={n - 1}
          w={w}
          tip={(i) => (
            <>
              <b>{p.cols[i]?.long}</b>
              <span>
                <b>{num(p.cols[i]?.v ?? 0)}</b> {p.unit}
              </span>
              {p.cols[i]?.note && <span>{p.cols[i]?.note}</span>}
            </>
          )}
        >
          <svg
            width={w}
            height={H}
            role="img"
            aria-label={p.cols.map((c) => `${c.long} ${num(c.v)} ${p.unit}`).join(', ')}
          >
            <Grid w={w - right + M.r} marks={marks} y={y} />
            {p.cols.map((c, i) => {
              const h = y(0) - y(c.v);
              const r = Math.min(4, h);
              const l = x(i) - half;
              return (
                <g key={c.key} class={at === i ? 'on' : ''}>
                  {h > 0 && (
                    <path
                      class="tkv-colm"
                      d={`M${l} ${y(0)}V${y(c.v) + r}q0 ${-r} ${r} ${-r}h${half * 2 - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z`}
                    />
                  )}
                  <text class="tkv-val" x={x(i)} y={y(c.v) - 5} text-anchor="middle">
                    {num(c.v)}
                  </text>
                  {(n - 1 - i) % every === 0 && (
                    <text class="tkv-axis" x={x(i)} y={H - 6} text-anchor="middle">
                      {short(c.name, band * every)}
                    </text>
                  )}
                </g>
              );
            })}
            {!!p.mean && (
              <>
                <line class="tkv-plan" x1={M.l} x2={w - right} y1={y(p.mean)} y2={y(p.mean)} />
                <text class="tkv-axis" x={w - right + 5} y={y(p.mean) + 4}>
                  เฉลี่ย {num(p.mean)}
                </text>
              </>
            )}
          </svg>
        </Scrub>
      )}
    </div>
  );
}

type Meter = {
  key: string;
  name: string;
  lead?: ComponentChildren;
  n: number;
  late: number;
  pts: number;
  lim?: number;
};
/** Open cards by column, person or label: a bar and its number, the late ones in red at its end. */
function Meters({ title, rows, unit }: { title: string; rows: Meter[]; unit: string }) {
  const max = Math.max(...rows.map((r) => Math.max(r.n, r.lim ?? 0)), 1);
  const late = rows.some((r) => r.late > 0);
  return (
    <Box
      title={title}
      table={{
        head: [unit, 'ค้างอยู่', 'เลยกำหนด', 'แต้ม', ...(rows.some((r) => r.lim) ? ['ไม่ควรเกิน'] : [])],
        rows: rows.map((r) => [r.name, r.n, r.late, num(r.pts), ...(rows.some((x) => x.lim) ? [r.lim || '-'] : [])]),
      }}
    >
      {late && (
        <div class="tkv-legend">
          <span>
            <i />
            ค้างอยู่
          </span>
          <span>
            <i class="late" />
            เลยกำหนด
          </span>
        </div>
      )}
      {!rows.length && <p class="tkv-none">ไม่มีงานค้าง</p>}
      <ul class="tkv-meters">
        {rows.map((r) => {
          const over = !!r.lim && r.n > r.lim;
          return (
            <li key={r.key} title={`${r.name}: ค้าง ${r.n} ใบ เลยกำหนด ${r.late} ใบ ${num(r.pts)} แต้ม`}>
              <span class="tkv-mname">
                {r.lead}
                <span>{r.name}</span>
              </span>
              <span class="tkv-mbar" aria-hidden="true">
                {r.n > r.late && <i style={{ width: `${((r.n - r.late) / max) * 100}%` }} />}
                {r.late > 0 && <i class="late" style={{ width: `${(r.late / max) * 100}%` }} />}
                {!!r.lim && <em style={{ left: `${(r.lim / max) * 100}%` }} />}
              </span>
              <span class={`tkv-mnum${over ? ' over' : ''}`}>
                <b>{r.n}</b>
                {r.lim ? `/${r.lim}` : ''}
                {over && <small>เกิน</small>}
              </span>
            </li>
          );
        })}
      </ul>
    </Box>
  );
}

function Tile(p: { label: string; value: string | number; sub?: string | undefined; tone?: 'bad' | 'good' | '' }) {
  return (
    <div class={`tkv-tile ${p.tone ?? ''}`}>
      <span>
        {p.tone === 'bad' && <Icon name="clock" />}
        {p.label}
      </span>
      <b>{p.value}</b>
      {p.sub && <small>{p.sub}</small>}
    </div>
  );
}

const plan = (s: TkSprint, step: 'plan' | 'end') => {
  ui.dialog.value = { kind: 'sprint', id: s.id, step };
};
/** The sprint on top of the summary: how far it is, and the buttons to plan, start and finish one. */
function SprintBox({ b, now }: { b: Board; now: string }) {
  const s = sprintNow(b);
  const edit = mayEdit(b);
  if (!s)
    return (
      <section class="tkv-box wide tkv-sp" aria-label="Sprint">
        <div class="tkv-spt">
          <h4>ยังไม่มี Sprint ที่วางไว้</h4>
          <p class="tkv-says">แบ่งงานเป็นรอบสั้นๆ แล้วดูว่าทีมทำได้เท่าไรในแต่ละรอบ</p>
        </div>
        {edit && (
          <button
            type="button"
            class="btn primary"
            onClick={() => tk().send({ t: 'tk.sprint.add', board: Number(b.id) })}
          >
            <Icon name="plus" /> เพิ่ม Sprint
          </button>
        )}
      </section>
    );
  const cards = b.cards.filter((k) => k.sprint === s.id);
  const done = cards.filter((k) => k.done).length + (s.past?.length ?? 0);
  const all = cards.length + (s.past?.length ?? 0);
  const on = s.state === 'on';
  const left = s.end ? daysBetween(now, s.end) : null;
  const when = !on
    ? 'ยังไม่เริ่ม'
    : left === null
      ? ''
      : left > 0
        ? `เหลืออีก ${left} วัน`
        : left === 0
          ? 'วันสุดท้าย'
          : `เลยวันจบมา ${-left} วัน`;
  return (
    <section class="tkv-box wide tkv-sp" aria-label={s.name}>
      <div class="tkv-spt">
        <h4>
          {s.name}
          {when && <span class={`tk-chip sm due ${on && left !== null && left < 0 ? 'late' : ''}`}>{when}</span>}
        </h4>
        <p class="tkv-says">
          {s.start && s.end && `${fmt(s.start)} – ${fmt(s.end)} · `}
          {on
            ? `เสร็จ ${done} จาก ${all} การ์ด`
            : `วางไว้ ${all} การ์ด ${num(cards.reduce((n, k) => n + (k.pts ?? 0), 0))} แต้ม`}
        </p>
        {s.goal && <p class="tkv-goal">{s.goal}</p>}
        {on && all > 0 && (
          <div class="tkv-prog" aria-hidden="true">
            <i style={{ width: `${(done / all) * 100}%` }} />
          </div>
        )}
      </div>
      {edit && (
        <div class="tk-row">
          <button type="button" class={`btn${on ? '' : ' primary'}`} onClick={() => plan(s, 'plan')}>
            <Icon name={on ? 'pencil' : 'flag'} /> {on ? 'แก้แผน' : 'วางแผนและเริ่ม'}
          </button>
          {on && (
            <button type="button" class="btn primary" onClick={() => plan(s, 'end')}>
              <Icon name="flag" /> จบ Sprint
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Cards finished in each of the last weeks, for a board that does not work in sprints. */
function Weekly({ cards, now }: { cards: Card[]; now: string }) {
  const weeks = Array.from({ length: 8 }, (_, i) => plusDays(monday(now), (i - 7) * 7));
  const cols = weeks.map((w, i) => ({
    key: w,
    name: fmt(w),
    long: i === 7 ? 'สัปดาห์นี้' : `สัปดาห์ ${fmt(w)}`,
    v: cards.filter((k) => k.done && k.doneAt && monday(dayOf(k.doneAt)) === w).length,
    note: '',
  }));
  const sum = cols.reduce((n, c) => n + c.v, 0);
  return (
    <Box
      title="งานที่เสร็จในแต่ละสัปดาห์"
      wide
      says={sum ? `8 สัปดาห์ล่าสุดเสร็จ ${sum} การ์ด (ไม่นับการ์ดในคลัง)` : 'ยังไม่มีการ์ดที่ทำเสร็จใน 8 สัปดาห์นี้'}
      table={{ head: ['สัปดาห์ที่เริ่ม', 'เสร็จ (การ์ด)'], rows: cols.map((c) => [c.name, c.v]) }}
    >
      {sum > 0 && <Columns cols={cols} unit="การ์ด" label="เลือกสัปดาห์บนกราฟงานที่เสร็จ" />}
    </Box>
  );
}

function Speed({ b, unit: want }: { b: Board; unit: 'pts' | 'cards' }) {
  const list = finished(b.sprints);
  const unit = list.some((s) => s.stat.pts) ? want : 'cards';
  const mean = velocity(b.sprints)?.[unit];
  const u = UNIT[unit];
  const cols = list.map((s) => ({
    key: s.id,
    name: s.name,
    long: s.name,
    v: unit === 'pts' ? s.stat.donePts : s.stat.done,
    note: `วางไว้ ${num(unit === 'pts' ? s.stat.pts : s.stat.cards)} ${u}`,
  }));
  return (
    <Box
      title="ความเร็วของทีม"
      says={
        mean === undefined ? (
          'จบ Sprint แรกแล้วจะเห็นว่าทีมทำได้เท่าไรต่อรอบ'
        ) : (
          <>
            ทำได้เฉลี่ย{' '}
            <b>
              {num(mean)} {u}
            </b>{' '}
            ต่อ Sprint{list.length > 1 ? ` (${Math.min(list.length, 3)} รอบล่าสุด)` : ''}
          </>
        )
      }
      table={{
        head: ['Sprint', `ทำได้ (${u})`, 'วางไว้'],
        rows: list.map((s, i) => [s.name, num(cols[i]?.v ?? 0), num(unit === 'pts' ? s.stat.pts : s.stat.cards)]),
      }}
    >
      {cols.length > 0 && <Columns cols={cols} unit={u} mean={mean} label="เลือก Sprint บนกราฟความเร็ว" />}
    </Box>
  );
}

export function Dashboard({ b, cards, f }: ViewProps & { f: Filter }) {
  const now = today();
  const { unit } = look.value;
  const open = cards.filter((k) => !k.done);
  const late = open.filter((k) => dueState(k) === 'late').sort((x, y) => (x.due < y.due ? -1 : 1));
  const soon = open.filter((k) => {
    const t = (dueAt(k.due, k.dueTime) ?? 0) - Date.now();
    return t >= 0 && t < 7 * DAY;
  });
  const doneN = cards.length - open.length;
  const running = b.agile ? b.sprints.find((s) => s.state === 'on') : undefined;
  const inIt = running ? cards.filter((k) => k.sprint === running.id) : [];
  // the finished cards in the archive are only numbers: with a filter on, nobody can tell whose they were
  const past = filterCount(f) ? [] : (running?.past ?? []);
  const sum = (list: Card[]) => list.reduce((n, k) => n + (k.pts ?? 0), 0);
  const todo = inIt.filter((k) => !k.done);
  const points = sum(inIt) + past.reduce((n, [p]) => n + p, 0);
  const meter = (list: Card[]) => ({
    n: list.length,
    late: list.filter((k) => late.includes(k)).length,
    pts: sum(list),
  });
  const most = (a: Meter, z: Meter) => z.n - a.n;
  const byCol: Meter[] = b.cols
    .filter((c) => c.kind !== 'done')
    .map((c) => ({
      key: c.id,
      name: c.name,
      lead: <i class="tkv-key" style={tinted(colColor(b, c.id))} />,
      lim: c.lim,
      ...meter(open.filter((k) => k.col === c.id)),
    }));
  const byWho: Meter[] = [
    ...[...new Set([...memberIds(b), ...open.flatMap((k) => k.who)])].map((u) => ({
      key: u,
      name: nameOf(u),
      lead: <Av name={u} size="sm" />,
      ...meter(open.filter((k) => k.who.includes(u))),
    })),
    { key: '-', name: 'ยังไม่มีคนรับผิดชอบ', ...meter(open.filter((k) => !k.who.length)) },
  ]
    .filter((r) => r.n > 0)
    .sort(most);
  const byLabel: Meter[] = [
    ...b.labels.map((l) => ({
      key: l.id,
      name: l.name || 'ป้ายไม่มีชื่อ',
      lead: <i class="tkv-key" style={tinted(l.color)} />,
      ...meter(open.filter((k) => k.lbs.includes(l.id))),
    })),
    { key: '-', name: 'ไม่มีป้าย', ...meter(open.filter((k) => !k.lbs.length)) },
  ]
    .filter((r) => r.n > 0)
    .sort(most);
  return (
    <div class="tkv tkv-dash">
      {b.agile && <SprintBox b={b} now={now} />}
      <div class="tkv-tiles">
        <Tile label="ยังไม่เสร็จ" value={open.length} sub={sum(open) ? `${num(sum(open))} แต้ม` : undefined} />
        <Tile
          label="เสร็จแล้ว"
          value={doneN}
          sub={cards.length ? `${Math.round((doneN / cards.length) * 100)}% ของบอร์ด` : undefined}
        />
        <Tile
          label="เลยกำหนด"
          value={late.length}
          tone={late.length ? 'bad' : ''}
          sub={late[0] ? `นานสุด ${daysBetween(late[0].due, now)} วัน` : 'ไม่มีงานช้า'}
        />
        <Tile
          label="ครบใน 7 วัน"
          value={soon.length}
          sub={soon.length ? `ใบแรก ${fmt(soon.map((k) => k.due).sort()[0] as string)}` : undefined}
        />
        {running && (
          <Tile
            label={points ? 'แต้มที่เหลือใน Sprint' : 'การ์ดที่เหลือใน Sprint'}
            value={num(points ? sum(todo) : todo.length)}
            sub={`จาก ${num(points || inIt.length + past.length)} ${points ? 'แต้ม' : 'การ์ด'}`}
          />
        )}
      </div>
      {running ? (
        <Burndown s={running} cards={inIt} past={past} unit={unit} />
      ) : (
        !b.agile && <Weekly cards={cards} now={now} />
      )}
      {b.agile && <Speed b={b} unit={unit} />}
      <Meters title="งานค้างในแต่ละคอลัมน์" unit="คอลัมน์" rows={byCol} />
      <Meters title="งานค้างของแต่ละคน" unit="คน" rows={byWho} />
      <Meters title="งานค้างตามป้าย" unit="ป้าย" rows={byLabel} />
      <Box title="งานที่เลยกำหนด" wide>
        {late.length ? (
          <div class="tkv-late">
            {late.map((k) => (
              <Row
                key={k.id}
                b={b}
                k={k}
                sub={
                  <>
                    <span class="tkv-red">
                      เลย {Math.max(daysBetween(k.due, now), 0) || 'วันนี้'}
                      {daysBetween(k.due, now) > 0 && ' วัน'}
                    </span>{' '}
                    · {colName(b, k.col)}
                  </>
                }
              />
            ))}
          </div>
        ) : (
          <p class="tkv-none">ไม่มีงานที่เลยกำหนด</p>
        )}
      </Box>
    </div>
  );
}
