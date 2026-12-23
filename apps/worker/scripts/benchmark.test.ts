import { HOS_DEFAULTS, type HosState, hos, seededRng, startBoard } from '@tangwong/games';
import { decodeMove, encodeMove, encodeRelay } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { hosWasm } from '../src/hos';
import * as wire from '../src/wire';

type Probe = (i: number) => number;
function compare(label: string, n: number, reference: Probe, compiled: Probe) {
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
    `median ms/op for ${label}, n=${n}, TS=${ts.toFixed(6)}, Wasm incl. adapter=${rust.toFixed(6)}, TS/Wasm=${(ts / rust).toFixed(2)}`,
  );
}

it('compares the same seeded hard-bot turn through both complete adapters', () => {
  const state: HosState = {
    ...hos.setup(HOS_DEFAULTS),
    phase: 'play',
    round: 1,
    turn: 0,
    board: startBoard(),
    seats: [
      { id: 'a', name: 'A', bot: 'hard', wins: 0 },
      { id: 'b', name: 'B', bot: 'hard', wins: 0 },
    ],
  };
  function probe(bot: NonNullable<typeof hos.bot>): Probe {
    return (i) => {
      const action = bot.step(state, { rng: seededRng(i), now: 1 });
      if (action?.t !== 'move') throw Error('Expected a move');
      return action.path.reduce((n, x) => n * 64 + x, 0);
    };
  }
  compare('checkers search', 3, probe(hos.bot!), probe(hosWasm.bot));
});

it('measures the full movement decode and relay path including byte copies', () => {
  const inputs = Array.from({ length: 64 }, (_, x) => encodeMove({ x: x - 32, y: x * 10, dir: 'up' }).buffer);
  function probe(read: typeof wire.decodeMove, write: typeof encodeRelay): Probe {
    return (i) => {
      const m = read(inputs[i % inputs.length]!)!;
      const out = write(i, m);
      return out[2]! + out[4]! + out[6]!;
    };
  }
  compare('movement codec', 25_000, probe(decodeMove, encodeRelay), probe(wire.decodeMove, wire.encodeRelay));
});
