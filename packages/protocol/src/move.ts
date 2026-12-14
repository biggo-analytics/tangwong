// Binary movement frames. Movement is the hottest message, so it skips JSON.
export const DIRS = ['down', 'up', 'left', 'right'] as const;
export type Dir = (typeof DIRS)[number];
export const OP_MOVE = 1;
export const WORLD_MAX = 4095;
/** Land may grow left and up of the first house, so positions can be negative (down to this, map px). */
export const WORLD_MIN = -1024;
/** Frames of a person at a negative position: same layout with signed 16-bit coordinates. Old clients ignore them. */
export const OP_MOVE_NEG = 3;

export interface Move {
  x: number;
  y: number;
  dir: Dir;
}

const clampInt = (n: number) => Math.max(0, Math.min(WORLD_MAX, Math.round(n)));
const clampSigned = (n: number) => Math.max(WORLD_MIN, Math.min(WORLD_MAX, Math.round(n)));
const negative = (m: Move) => m.x < 0 || m.y < 0;

/** Client → server: [op u8][x u16][y u16][dir u8] = 6 bytes. */
export function encodeMove(m: Move): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(6);
  const d = new DataView(b.buffer);
  if (negative(m)) {
    d.setUint8(0, OP_MOVE_NEG);
    d.setInt16(1, clampSigned(m.x));
    d.setInt16(3, clampSigned(m.y));
  } else {
    d.setUint8(0, OP_MOVE);
    d.setUint16(1, clampInt(m.x));
    d.setUint16(3, clampInt(m.y));
  }
  d.setUint8(5, Math.max(0, DIRS.indexOf(m.dir)));
  return b;
}

export function decodeMove(data: ArrayBuffer | Uint8Array): Move | null {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (b.length !== 6 || (b[0] !== OP_MOVE && b[0] !== OP_MOVE_NEG)) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const signed = b[0] === OP_MOVE_NEG;
  const x = signed ? d.getInt16(1) : d.getUint16(1);
  const y = signed ? d.getInt16(3) : d.getUint16(3);
  const dir = DIRS[d.getUint8(5)];
  if (!dir || x > WORLD_MAX || y > WORLD_MAX || x < WORLD_MIN || y < WORLD_MIN) return null;
  return { x, y, dir };
}

/** Server → client: [op u8][sid u16][x u16][y u16][dir u8] = 8 bytes. */
export function encodeRelay(sid: number, m: Move): Uint8Array {
  const b = new Uint8Array(8);
  const d = new DataView(b.buffer);
  if (negative(m)) {
    d.setUint8(0, OP_MOVE_NEG);
    d.setUint16(1, sid & 0xffff);
    d.setInt16(3, clampSigned(m.x));
    d.setInt16(5, clampSigned(m.y));
  } else {
    d.setUint8(0, OP_MOVE);
    d.setUint16(1, sid & 0xffff);
    d.setUint16(3, clampInt(m.x));
    d.setUint16(5, clampInt(m.y));
  }
  d.setUint8(7, Math.max(0, DIRS.indexOf(m.dir)));
  return b;
}

export function decodeRelay(data: ArrayBuffer | Uint8Array): (Move & { sid: number }) | null {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (b.length !== 8 || (b[0] !== OP_MOVE && b[0] !== OP_MOVE_NEG)) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const dir = DIRS[d.getUint8(7)];
  if (!dir) return null;
  if (b[0] === OP_MOVE_NEG) return { sid: d.getUint16(1), x: d.getInt16(3), y: d.getInt16(5), dir };
  return { sid: d.getUint16(1), x: d.getUint16(3), y: d.getUint16(5), dir };
}

/** House → browser only, and only with ?batch=1. Concatenate intact eight-byte relays, including negative positions. */
export const OP_MOVE_BATCH = 10;
export const MAX_MOVE_BATCH = 49;
export function encodeMoveBatch(frames: readonly Uint8Array[]): Uint8Array {
  if (frames.length === 1) return frames[0]!;
  if (!frames.length || frames.length > MAX_MOVE_BATCH) throw new RangeError('Invalid movement batch');
  const out = new Uint8Array(1 + 8 * frames.length);
  out[0] = OP_MOVE_BATCH;
  for (let i = 0; i < frames.length; i++) out.set(frames[i]!, 1 + i * 8);
  return out;
}
export function decodeMoveBatch(buf: ArrayBuffer): (Move & { sid: number })[] | null {
  if (
    buf.byteLength < 17 ||
    buf.byteLength > 1 + 8 * MAX_MOVE_BATCH ||
    buf.byteLength % 8 !== 1 ||
    new Uint8Array(buf)[0] !== OP_MOVE_BATCH
  )
    return null;
  const moves = [];
  for (let i = 1; i < buf.byteLength; i += 8) {
    const m = decodeRelay(new Uint8Array(buf, i, 8));
    if (!m) return null;
    moves.push(m);
  }
  return moves;
}
