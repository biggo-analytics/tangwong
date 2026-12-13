import { expect, it } from 'vitest';
import { decodeMoveBatch, encodeMoveBatch, encodeRelay, MAX_MOVE_BATCH, OP_MOVE_BATCH } from '../src';

const frame = encodeRelay(7, { x: -1024, y: 240, dir: 'left' });

it('keeps single relays compatible, and round trips a full batch in order across both coordinate spaces', () => {
  expect(encodeMoveBatch([frame])).toBe(frame);
  const other = encodeRelay(9, { x: 4095, y: 0, dir: 'right' });
  const batch = encodeMoveBatch([frame, ...Array(MAX_MOVE_BATCH - 1).fill(other)]);
  const moves = decodeMoveBatch(Uint8Array.from(batch).buffer)!;
  expect(moves).toHaveLength(MAX_MOVE_BATCH);
  expect(moves[0]).toEqual({ sid: 7, x: -1024, y: 240, dir: 'left' });
  expect(moves.at(-1)).toEqual({ sid: 9, x: 4095, y: 0, dir: 'right' });
});
it('rejects empty, oversized, truncated and invalid frames as a unit', () => {
  expect(() => encodeMoveBatch([])).toThrow();
  expect(() => encodeMoveBatch(Array(MAX_MOVE_BATCH + 1).fill(frame))).toThrow();
  const batch = Uint8Array.from(encodeMoveBatch([frame, frame]));
  expect(decodeMoveBatch(batch.slice(0, -1).buffer)).toBeNull();
  batch[0] = 0;
  expect(decodeMoveBatch(batch.buffer)).toBeNull();
  batch[0] = OP_MOVE_BATCH;
  batch[9] = 0;
  expect(decodeMoveBatch(batch.buffer)).toBeNull();
});
