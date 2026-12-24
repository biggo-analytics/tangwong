import { expect } from 'vitest';

export type Probe = (i: number) => number;
export function compare(label: string, n: number, reference: Probe, compiled: Probe) {
  const run = (probe: Probe) => {
    let sum = 0;
    const blocks: number[] = [];
    let elapsed = 0;
    // Collect four block means per round without timing each sub-microsecond invocation.
    for (let first = 0; first < n; first += Math.ceil(n / 4)) {
      const stop = Math.min(n, first + Math.ceil(n / 4));
      const start = performance.now();
      for (let i = first; i < stop; i++) sum += probe(i);
      const delta = performance.now() - start;
      elapsed += delta;
      blocks.push(delta / (stop - first));
    }
    return { sum, elapsed, blocks };
  };
  const a: number[] = [];
  const b: number[] = [];
  const blocksA: number[] = [],
    blocksB: number[] = [];
  // Discard warmup, alternate order, and consume all results outside the timed loop.
  for (let i = -2; i < 7; i++) {
    const pair = i % 2 ? [run(compiled), run(reference)].reverse() : [run(reference), run(compiled)];
    expect(pair[0]!.sum).toBe(pair[1]!.sum);
    if (i >= 0) {
      a.push(pair[0]!.elapsed);
      b.push(pair[1]!.elapsed);
      blocksA.push(...pair[0]!.blocks);
      blocksB.push(...pair[1]!.blocks);
    }
  }
  const median = (xs: number[]) => xs.sort((x, y) => x - y)[3]! / n;
  const p95 = (xs: number[]) => xs.sort((x, y) => x - y)[Math.ceil(xs.length * 0.95) - 1]!.toFixed(6);
  const ts = median(a),
    rust = median(b);
  console.log(
    `median ms/op for ${label}, n=${n}, TS=${ts.toFixed(6)}, Worker incl. adapter=${rust.toFixed(6)}, TS/Worker=${(ts / rust).toFixed(2)}, block p95 TS=${p95(blocksA)} Worker=${p95(blocksB)}`,
  );
}
