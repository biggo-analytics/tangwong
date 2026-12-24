import { decodePen, encodePen, encodePenRelay } from '@tangwong/protocol';
import { it } from 'vitest';
import { forwardPen, penJSON } from '../src/wire';
import { compare } from './compare';

for (const points of [1, 10, 40]) {
  const frames = Array.from(
    { length: 32 },
    (_, i) =>
      encodePen({ at: 257, id: i, col: i % 8, c: Array.from({ length: 2 * points }, (_, k) => k * 89 + i) }).buffer,
  );
  for (const mixed of [false, true]) {
    it(`measures a complete binary relay for ${points} points, mixed clients: ${mixed}`, () => {
      const probe = (fused: boolean) => (i: number) => {
        const source = frames[i % frames.length]!;
        const frame = fused ? forwardPen(513, source)! : decodePen(source)!;
        const binary = frame instanceof Uint8Array ? frame : encodePenRelay(513, frame);
        return binary[4]! + binary[binary.length - 1]! + (mixed ? penJSON(513, frame).length : 0);
      };
      compare(`pen ${points} points, ${mixed ? 'binary + JSON' : 'binary only'}`, 5000, probe(false), probe(true));
    });
  }
}
