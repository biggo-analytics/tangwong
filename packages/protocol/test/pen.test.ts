import { describe, expect, it } from 'vitest';
import {
  decodePen,
  decodePenRelay,
  encodePen,
  encodePenRelay,
  OP_PEN,
  OP_PEN_RELAY,
  PEN_MAX,
  PEN_MAX_COORDS,
  parseMessage,
  SpaceClientSchema,
} from '../src';

const frame = { at: 7, id: 513, c: [0, 1, PEN_MAX, 4242], keep: true, end: true, col: 5 };

describe('binary pen frames', () => {
  it('round-trips client frames, with and without the optional parts', () => {
    expect(decodePen(encodePen(frame))).toEqual(frame);
    const plain = { at: 65_535, id: 0, c: [10, 20] };
    expect(decodePen(encodePen(plain))).toEqual(plain);
    expect(decodePen(encodePen({ ...plain, col: 0 }))).toEqual({ ...plain, col: 0 });
    expect(encodePen(plain)).toHaveLength(11);
  });

  it('round-trips relay frames', () => {
    expect(decodePenRelay(encodePenRelay(300, frame))).toEqual({ sid: 300, ...frame });
    expect(encodePenRelay(1, frame)[0]).toBe(OP_PEN_RELAY);
    expect(encodePen(frame)[0]).toBe(OP_PEN);
  });

  it('decodes to exactly what the JSON schema yields for the same message', () => {
    const json = parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'pen', ...frame }));
    expect(json.ok && json.msg).toMatchObject({ t: 'pen', ...decodePen(encodePen(frame))! });
  });

  it('takes `stay` in the JSON form only, so a client without it sees a fading pen line', () => {
    const json = parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'pen', ...frame, stay: true }));
    expect(json.ok && json.msg).toMatchObject({ keep: true, stay: true });
    expect(decodePen(encodePen(frame))).not.toHaveProperty('stay');
  });

  it('takes `all` on a clear, and leaves it out otherwise', () => {
    const clear = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'pen.clear', at: 2, ...o }));
    expect(clear({ all: true })).toMatchObject({ ok: true, msg: { all: true } });
    expect(clear({})).toMatchObject({ ok: true });
  });

  it('bounds an eraser path and its size', () => {
    const rub = (o: object) =>
      parseMessage(
        SpaceClientSchema,
        JSON.stringify({ v: 1, t: 'pen.erase', at: 2, c: [1, 2], rx: 100, ry: 100, ...o }),
      );
    expect(rub({}).ok).toBe(true);
    expect(rub({ rx: 19 }).ok).toBe(false);
    expect(rub({ ry: 1 }).ok).toBe(false);
    expect(rub({ rx: 20, ry: 20 }).ok).toBe(true);
    expect(rub({ ry: 1001 }).ok).toBe(false);
    expect(rub({ c: Array.from({ length: PEN_MAX_COORDS + 2 }, () => 1) }).ok).toBe(false);
  });

  it('carries a full batch (PEN_MAX_COORDS numbers) and refuses a longer one on decode', () => {
    const c = Array.from({ length: PEN_MAX_COORDS }, (_, i) => i * 100);
    expect(decodePen(encodePen({ at: 1, id: 1, c }))?.c).toEqual(c);
    const long = new Uint8Array(7 + 41 * 4);
    long[0] = OP_PEN;
    long[2] = 1;
    long[6] = 41;
    expect(decodePen(long)).toBeNull();
  });

  it('refuses what the schema refuses', () => {
    const ok = encodePen(frame);
    const bad = (f: (b: Uint8Array) => void) => {
      const b = ok.slice();
      f(b);
      return decodePen(b);
    };
    expect(bad(() => {})).not.toBeNull();
    // wrong length for the point count, or no points
    expect(decodePen(ok.slice(0, ok.length - 1))).toBeNull();
    expect(decodePen(new Uint8Array([...ok, 0]))).toBeNull();
    expect(bad((b) => (b[6] = 0))).toBeNull();
    // a coordinate over PEN_MAX
    expect(bad((b) => b.set([0x27, 0x11], 7))).toBeNull();
    // the share of sid 0 does not exist
    expect(bad((b) => b.set([0, 0], 1))).toBeNull();
    // reserved flag bits, and colour bits without the colour flag
    expect(bad((b) => (b[5] = b[5]! | 0x40))).toBeNull();
    expect(decodePen(new Uint8Array([OP_PEN, 0, 1, 0, 0, 8, 1, 0, 1, 0, 1]))).toBeNull();
    // wrong opcode, too short
    expect(bad((b) => (b[0] = 1))).toBeNull();
    expect(decodePen(new Uint8Array([OP_PEN]))).toBeNull();
    expect(decodePenRelay(ok)).toBeNull();
    expect(decodePenRelay(encodePenRelay(0, frame))).toBeNull();
  });

  it('clamps out-of-range values when encoding, so a bad caller cannot produce an invalid frame', () => {
    expect(decodePen(encodePen({ at: 1, id: 70_000, c: [-5, 99_999], col: 12 }))).toEqual({
      at: 1,
      id: 65_535,
      c: [0, PEN_MAX],
      col: 7,
    });
  });

  it('is about a fifth of the JSON size', () => {
    const f = { at: 12, id: 345, c: [1234, 5678, 2345, 6789, 3456, 7890], col: 3 };
    const json = JSON.stringify({ v: 1, t: 'pen', ...f }).length;
    expect(encodePen(f).length).toBeLessThan(json / 3);
  });
});
