// Binary movement frames. Movement is the hottest message, so it skips JSON.
export const DIRS = ['down', 'up', 'left', 'right'] as const;
export type Dir = (typeof DIRS)[number];
export const OP_MOVE = 1;
export const WORLD_MAX = 4095;

export interface Move {
  x: number;
  y: number;
  dir: Dir;
}

const clampInt = (n: number) => Math.max(0, Math.min(WORLD_MAX, Math.round(n)));

/** Client → server: [op u8][x u16][y u16][dir u8] = 6 bytes. */
export function encodeMove(m: Move): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(6);
  const d = new DataView(b.buffer);
  d.setUint8(0, OP_MOVE);
  d.setUint16(1, clampInt(m.x));
  d.setUint16(3, clampInt(m.y));
  d.setUint8(5, Math.max(0, DIRS.indexOf(m.dir)));
  return b;
}

export function decodeMove(data: ArrayBuffer | Uint8Array): Move | null {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (b.length !== 6 || b[0] !== OP_MOVE) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const x = d.getUint16(1);
  const y = d.getUint16(3);
  const dir = DIRS[d.getUint8(5)];
  if (!dir || x > WORLD_MAX || y > WORLD_MAX) return null;
  return { x, y, dir };
}

/** Server → client: [op u8][sid u16][x u16][y u16][dir u8] = 8 bytes. */
export function encodeRelay(sid: number, m: Move): Uint8Array {
  const b = new Uint8Array(8);
  const d = new DataView(b.buffer);
  d.setUint8(0, OP_MOVE);
  d.setUint16(1, sid & 0xffff);
  d.setUint16(3, clampInt(m.x));
  d.setUint16(5, clampInt(m.y));
  d.setUint8(7, Math.max(0, DIRS.indexOf(m.dir)));
  return b;
}

export function decodeRelay(data: ArrayBuffer | Uint8Array): (Move & { sid: number }) | null {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (b.length !== 8 || b[0] !== OP_MOVE) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const dir = DIRS[d.getUint8(7)];
  if (!dir) return null;
  return { sid: d.getUint16(1), x: d.getUint16(3), y: d.getUint16(5), dir };
}
