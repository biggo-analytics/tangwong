import { THROW_ITEMS } from '@tangwong/games';
import * as proto from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { bytes } from '../src/wasm';
import * as wire from '../src/wire';

it('preserves v1 relay bytes, queued frames, coordinate rounding and negative land', () => {
  const frames: Uint8Array[] = [];
  for (const dir of proto.DIRS)
    for (const x of [-1025, -1024, -1.5, -0.1, 0, 0.49, 0.5, 1.5, 4095, 4096]) {
      const m = { x, y: -x, dir };
      const frame = proto.encodeMove(m);
      expect(wire.decodeMove(frame.buffer)).toEqual(proto.decodeMove(frame));
      const relay = wire.encodeRelay(65535, m);
      expect(relay).toEqual(proto.encodeRelay(65535, m));
      frames.push(relay);
    }
  const expected = proto.encodeMoveBatch(frames);
  expect(wire.encodeMoveBatch(frames)).toEqual(expected);
  expect(wire.encodeMoveBatch([frames[0]!])).toEqual(frames[0]);
  expect(() => wire.encodeMoveBatch([])).toThrow();
  expect(() => wire.encodeMoveBatch([new Uint8Array(7)])).toThrow();
  expect(() => wire.encodeMoveBatch([frames[0]!, new Uint8Array(7)])).toThrow();
  expect(() => wire.encodeMoveBatch([...frames, ...frames])).toThrow();
  for (const value of [0, 1, 65535]) {
    const m = { x: value, y: 123, dir: 'up' as const };
    expect(wire.encodeRelay(value, m)).toEqual(proto.encodeRelay(value, m));
  }
  expect(proto.encodeMoveBatch(frames)).toEqual(expected);
});

it('matches all pen flags, coordinate bounds, odd inputs, emotes and throws', () => {
  for (const flag of [true, false])
    for (const end of [true, false])
      for (const col of [undefined, 0, 1, 7, 9]) {
        const m = { at: 65535, id: 42, c: Array.from({ length: 81 }, (_, i) => i * 132.5), keep: flag, end, col };
        const frame = proto.encodePen(m);
        const relay = wire.forwardPen(513, frame.buffer)!;
        expect(relay).toEqual(proto.encodePenRelay(513, proto.decodePen(frame)!));
        bytes().fill(255, 0, relay.length);
        expect(JSON.parse(wire.penJSON(513, relay))).toEqual({ v: 1, t: 'pen', sid: 513, ...proto.decodePen(frame) });
        expect(wire.encodePenRelay(1, m)).toEqual(proto.encodePenRelay(1, m));
      }
  for (const item of THROW_ITEMS) {
    const m = { item, to: 65535, from: 456 };
    expect(wire.decodeThrow(proto.encodeThrow(m).buffer)).toEqual({ item, to: m.to });
    expect(wire.encodeThrowRelay(m)).toEqual(proto.encodeThrowRelay(m));
  }
  for (const e of proto.EMOTE_LIST) {
    expect(wire.decodeEmote(proto.encodeEmote(e).buffer)).toBe(e);
    expect(wire.encodeEmoteRelay(65533, e)).toEqual(proto.encodeEmoteRelay(65533, e));
  }
});

it('rejects malformed and truncated input like the shared reference, even after valid frames', () => {
  function readPen(buffer: ArrayBuffer) {
    const b = wire.forwardPen(42, buffer);
    return b && proto.decodePenRelay(b);
  }
  function referencePen(buffer: Uint8Array) {
    const data = proto.decodePen(buffer);
    return data && { sid: 42, ...data };
  }
  const cases = [
    [proto.encodeMove({ x: -123, y: 2, dir: 'left' }), wire.decodeMove, proto.decodeMove],
    [proto.encodePen({ at: 1, id: 2, c: [0, 10000, 100, 23] }), readPen, referencePen],
    [proto.encodeThrow({ item: 'egg', to: 1 }), wire.decodeThrow, proto.decodeThrow],
    [proto.encodeEmote('cry'), wire.decodeEmote, proto.decodeEmote],
    [proto.encodeTable({ t: 'chat', text: 'สวัสดี 🐱' }), wire.decodeTable, proto.decodeTable],
  ] as const;
  for (const [frame, actual, reference] of cases) {
    for (let i = 0; i < frame.length; i++) {
      expect(actual(frame.slice(0, i).buffer)).toEqual(reference(frame.slice(0, i)));
      for (const v of [0, 1, 3, 4, 8, 127, 128, 255]) {
        const mutated = frame.slice();
        mutated[i] = v;
        expect(actual(mutated.buffer)).toEqual(reference(mutated));
      }
    }
    expect(actual(new ArrayBuffer(65537))).toBeNull();
  }
});

it('forwards only valid pen frames with the authenticated sid, preserving network words and every allowed flag', () => {
  for (const count of [1, 2, 39, 40]) {
    const frame = proto.encodePen({
      at: 257,
      id: 65535,
      c: Array.from({ length: count * 2 }, (_, i) => (i % 2 ? 10000 : 0)),
    });
    for (let flag = 0; flag < 256; flag++) {
      frame[5] = flag;
      const read = proto.decodePen(frame);
      expect(wire.forwardPen(65535, frame.buffer)).toEqual(read && proto.encodePenRelay(65535, read));
    }
  }
  const frame = proto.encodePen({ at: 3, id: 9, c: [1, 2] });
  expect(wire.forwardPen(0, frame.buffer)).toBeNull();
  expect(wire.forwardPen(65536, frame.buffer)).toBeNull();
  expect(wire.forwardPen(1, proto.encodePenRelay(2, proto.decodePen(frame)!).buffer)).toBeNull();
});

it('preserves tagged objects, varints, float64, Unicode, BOM, control characters and size validation', () => {
  for (const v of [
    null,
    true,
    false,
    0,
    -1,
    128,
    Number.MAX_SAFE_INTEGER,
    -Number.MAX_SAFE_INTEGER,
    1e-35,
    1.0125,
    1e30,
    'สวัสดี\u0000"\n\\\ufeff',
    { constructor: 1 },
    [1, {}, 2],
    {},
    'x'.repeat(5000),
    [[[[[[[0]]]]]]],
  ]) {
    const data = proto.encodeTable({ t: 'chat', text: v });
    expect(wire.decodeTable(data.buffer)).toEqual(proto.decodeTable(data));
  }
  for (const f of [
    [16, 7, 2, 0, 0, 0, 1],
    [16, 7, 1, 0, 8, 127, 240, 0, 0, 0, 0, 0, 0],
    [16, 7, 1, 0, 5, 1, 255],
    [16, 7, 1, 0, 3, 255, 255, 255, 255, 255, 255, 255, 255],
    [16, 7, 1, 0, 6, 1, 6, 1, 6, 1, 6, 1, 6, 1, 6, 1, 6, 1, 6, 1, 0],
    [16, 7, 1, 9, ...new TextEncoder().encode('__proto__'), 0],
  ]) {
    expect(wire.decodeTable(new Uint8Array(f).buffer)).toBeNull();
  }
});

it('clears the entire used scratch region after success or rejection', () => {
  const frame = proto.encodeTable({ t: 'chat', text: 'Test only' });
  for (const input of [frame, frame.slice(0, -1)]) {
    wire.decodeTable(input.buffer);
    expect(bytes().slice(0, input.length)).toEqual(new Uint8Array(input.length));
  }
});
