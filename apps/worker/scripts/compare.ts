import { expect } from 'vitest';

export type Probe = (i: number) => number;
export function compare(label: string, n: number, reference: Probe, compiled: Probe) {
  const run = (probe: Probe) => {
    let sum = 0;
    const start = performance.now();
    for (let i = 0; i < n; i++) sum += probe(i);
    return { sum, elapsed: performance.now() - start };
  };
  const a: number[] = [];
  const b: number[] = [];
  // Discard warmup, alternate order, and consume all results outside the timed loop.
  for (let i = -2; i < 7; i++) {
    const pair = i % 2 ? [run(compiled), run(reference)].reverse() : [run(reference), run(compiled)];
    expect(pair[0]!.sum).toBe(pair[1]!.sum);
    if (i >= 0) {
      a.push(pair[0]!.elapsed);
      b.push(pair[1]!.elapsed);
    }
  }
  const median = (xs: number[]) => xs.sort((x, y) => x - y)[3]! / n;
  const ts = median(a),
    rust = median(b);
  console.log(
    `median ms/op for ${label}, n=${n}, TS=${ts.toFixed(6)}, Worker incl. adapter=${rust.toFixed(6)}, TS/Worker=${(ts / rust).toFixed(2)}`,
  );
}
