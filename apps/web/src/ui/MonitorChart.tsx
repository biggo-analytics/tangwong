import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { Metric, Point } from '../lib/monitor-status';

export interface ChartProps {
  title: string;
  points: Point[];
  top: number;
  /** Axis labels and values. */
  format: (v: number) => string;
  /** The readout's name for a slot. */
  when: (at: number) => string;
  /** A short x-axis label for a slot. */
  tick: (at: number) => string;
  /** A reading guide drawn across the chart. */
  guide?: { value: number; label: string };
  /** Names of stacked parts, in the order of `Point.parts`. */
  legend?: string[];
  /** Classes for the parts, such as status colours, instead of the categorical ones. */
  tones?: string[];
  /** More readout text for a slot, such as a running total. */
  extra?: (p: Point) => string | undefined;
  tools?: ComponentChildren;
  note?: ComponentChildren;
  /** A shorter chart without its own card, inside a panel. */
  small?: boolean;
}

/**
 * Bars over time with an axis. Pointing at or focusing a bar shows its slot in the readout. A slot with nothing
 * recorded is hatched, never drawn as zero, and stacked parts keep the legend's order from the bottom up.
 */
export function Chart(props: ChartProps) {
  const { points, top, format, legend } = props;
  const tone = (i: number) => props.tones?.[i] ?? `is-s${i % 5}`;
  const [focus, select] = useState<number>();
  // Start on the newest slot that has something recorded, so the readout opens on a value.
  const active =
    points.find((p) => p.at === focus) ?? [...points].reverse().find((p) => p.value !== undefined) ?? points.at(-1)!;
  const value = (p: Point) => (p.value === undefined ? 'ไม่มีข้อมูล' : format(p.value));
  const parts = (p: Point) =>
    legend && p.parts
      ? legend
          .map((name, i) => [name, p.parts![i] ?? 0] as const)
          .filter(([, n]) => n > 0)
          .map(([name, n]) => `${name} ${format(n)}`)
          .join(' · ')
      : '';
  const breakdown = parts(active);
  const extra = props.extra?.(active);
  const Title = props.small ? 'h4' : 'h3';
  return (
    <div class={props.small ? 'mon-plot-card is-small' : 'mon-card mon-plot-card'}>
      <div class="mon-group-head">
        <Title>{props.title}</Title>
        {props.tools}
      </div>
      <p class="mon-readout" aria-live="polite">
        {props.when(active.at)} · <b>{value(active)}</b>
        {breakdown && ` · ${breakdown}`}
        {extra && ` · ${extra}`}
      </p>
      <div class="mon-plot">
        <div class="mon-axis" aria-hidden="true">
          <span>{format(top)}</span>
          <span>{format(top / 2)}</span>
          <span>{format(0)}</span>
        </div>
        <div class="mon-chart">
          {props.guide && props.guide.value <= top && (
            <span class="mon-guide" style={{ bottom: `${(100 * props.guide.value) / top}%` }} aria-hidden="true">
              <small>{props.guide.label}</small>
            </span>
          )}
          {points.map((p) => (
            <button
              type="button"
              key={p.at}
              class={p.value === undefined ? 'is-gap' : ''}
              aria-label={`${props.when(p.at)} · ${value(p)}`}
              aria-pressed={active.at === p.at}
              onFocus={() => select(p.at)}
              onClick={() => select(p.at)}
              onMouseEnter={() => select(p.at)}
            >
              <span class="mon-fill" style={{ height: `${Math.min(100, (100 * (p.value ?? 0)) / top)}%` }}>
                {p.parts?.map(
                  (n, i) => n > 0 && <span key={legend?.[i] ?? i} class={tone(i)} style={{ flexGrow: n }} />,
                )}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div class="mon-xaxis" aria-hidden="true">
        <span>{props.tick(points[0]!.at)}</span>
        <span>{props.tick(points[Math.floor(points.length / 2)]!.at)}</span>
        <span>{props.tick(points.at(-1)!.at)}</span>
      </div>
      {legend && legend.length > 0 && (
        <ul class="mon-keys">
          {legend.map((name, i) => (
            <li key={name}>
              <i class={tone(i)} />
              {name}
            </li>
          ))}
        </ul>
      )}
      {props.note && <p class="mon-note">{props.note}</p>}
    </div>
  );
}

/** A small line. Gaps (no counters recorded) break the line instead of drawing zero. */
export function Spark({ points, top }: { points: Point[]; top: number }) {
  let d = '';
  let pen = false;
  for (const [i, p] of points.entries()) {
    if (p.value === undefined) {
      pen = false;
      continue;
    }
    const x = points.length > 1 ? (100 * i) / (points.length - 1) : 50;
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${(30 - (28 * Math.min(p.value, top)) / top).toFixed(1)}`;
    pen = true;
  }
  return (
    <svg class="mon-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** A judged value. With `pick` it is a button that opens the value's history in the trends chart. */
export function MetricRow({ m, pick, spark }: { m: Metric; pick?: (key: string) => void; spark?: ComponentChildren }) {
  const body = (
    <>
      <span>
        {m.label}
        {m.detail && <small>{m.detail}</small>}
      </span>
      {spark}
      <b>{m.value}</b>
    </>
  );
  return pick && m.key ? (
    <button type="button" class={`mon-metric is-${m.level} is-link`} title="ดูกราฟย้อนหลัง" onClick={() => pick(m.key!)}>
      {body}
    </button>
  ) : (
    <div class={`mon-metric is-${m.level}`}>{body}</div>
  );
}
