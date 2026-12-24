import { type Counters, WINDOW } from './metrics';
import { bytes, scratchView, wasm } from './wasm';

export type Highlight = { at: number; text: string; topic: number };

/** Only clip lengths and topic ranks cross the boundary. Tie order is the selection order. */
export function selectHighlights(choices: Highlight[]) {
  if (!choices.length) return [];
  if (choices.length > 3000) throw new RangeError('Standup input exceeds review limit');
  const buf = bytes();
  for (let i = 0; i < choices.length; i++) {
    const choice = choices[i]!;
    buf[i * 2] = choice.topic < 0 ? 4 : choice.topic;
    buf[i * 2 + 1] = Math.min(80, choice.text.length);
  }
  const n = wasm.standup_picks(choices.length);
  if (n < 0) throw new RangeError('Invalid standup topic');
  const view = scratchView();
  const picked: Highlight[] = [];
  for (let i = 0; i < n; i++) picked.push(choices[view.getUint16(i * 2, true)]!);
  return picked.sort((a, b) => a.at - b.at);
}

/** One distinct row per occupied five-minute window, newest first, as read by incidents(). */
export function slowBaselines(bins: Map<number, Counters>) {
  if (bins.size > 2028) throw new RangeError('Monitor history exceeds retention');
  const view = scratchView();
  let offset = 0;
  for (const [at, c] of bins) {
    view.setFloat64(offset, at, true);
    view.setFloat64(offset + 8, c.http ?? 0, true);
    view.setFloat64(offset + 16, c.httpMs ?? 0, true);
    offset += 24;
  }
  if (wasm.slow_windows(bins.size, WINDOW) !== bins.size) throw new RangeError('Invalid monitor windows');
  const results = new Map<number, number>();
  offset = 0;
  for (const at of bins.keys()) {
    const baseline = view.getFloat64(offset, true);
    if (!Number.isNaN(baseline)) results.set(at, baseline);
    offset += 24;
  }
  return results;
}

/** Called only for candidates flagged by incident_flags. Avoid copying a week of healthy
 * counters for one slow window. Amortize a full pass when candidates recur. */
export function baselineLookup(bins: Map<number, Counters>) {
  let all: Map<number, number> | undefined;
  // A baseline scans at most 12 windows. Stay on the scalar path through
  // one candidate per 16 bins before paying for the full history copy.
  const scalarLimit = Math.floor(bins.size / 16);
  let lookups = 0;
  return (at: number, mean: number) => {
    if (++lookups > scalarLimit) {
      all ??= slowBaselines(bins);
      return all.get(at);
    }
    let n = 0,
      ms = 0;
    for (let t = at - 12 * WINDOW; t < at; t += WINDOW) {
      const prev = bins.get(t);
      n += prev?.http ?? 0;
      ms += prev?.httpMs ?? 0;
    }
    return wasm.is_slow(mean, ms, n) ? ms / n : undefined;
  };
}
