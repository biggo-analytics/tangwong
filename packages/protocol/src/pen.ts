// Binary pen frames: a laser or pen batch is the hottest JSON message left (about 30 a second while someone draws).
// Same style and opcode scheme as move.ts (1 and 3 are moves). A frame is exactly as strict as the `pen` schema in index.ts:
// at 1..65535, id 0..65535, 1..PEN_MAX_COORDS/2 points, each coordinate 0..PEN_MAX, colour 0..7.

/** Pen coordinates are integers 0..PEN_MAX across the shared video; a message carries at most PEN_MAX_COORDS numbers. */
export const PEN_MAX = 10_000;
export const PEN_MAX_COORDS = 80;
/**
 * Points of lines that stay one person may have over one share. Clients drop that person's oldest lines past it, and the
 * house lets them send no more than this at once (it refills slowly).
 */
export const PEN_STAY_POINTS = 10_000;
/** The half-size of the eraser, in pen coordinates (on screen it is about 12 px: 20 is that on a 6000 px picture). */
export const PEN_ERASE_MIN = 20;
export const PEN_ERASE_MAX = 1000;

/** Client → server: a batch of points of one stroke. */
export const OP_PEN = 4;
/** Server → client: the same, with the drawer's sid. Only sent to clients that said they understand binary. */
export const OP_PEN_RELAY = 5;

const F_KEEP = 1;
const F_END = 2;
const F_COL = 4;
/** The colour sits in bits 3..5 (0..7). Bits 6 and 7 are reserved and must be 0. */
const COL_SHIFT = 3;
const MAX_POINTS = PEN_MAX_COORDS / 2;

export interface PenFrame {
  at: number;
  id: number;
  c: number[];
  keep?: boolean;
  end?: boolean;
  col?: number;
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n)));

function write(b: Uint8Array, d: DataView, at: number, m: PenFrame): number {
  const pts = Math.min(MAX_POINTS, m.c.length >> 1);
  d.setUint16(at, clamp(m.at, 65_535));
  d.setUint16(at + 2, clamp(m.id, 65_535));
  const col = m.col === undefined ? 0 : clamp(m.col, 7);
  b[at + 4] = (m.keep ? F_KEEP : 0) | (m.end ? F_END : 0) | (m.col !== undefined ? F_COL | (col << COL_SHIFT) : 0);
  b[at + 5] = pts;
  for (let i = 0; i < pts * 2; i++) d.setUint16(at + 6 + i * 2, clamp(m.c[i]!, PEN_MAX));
  return pts;
}

/** Client → server: [op u8][at u16][id u16][flags u8][n u8][x u16, y u16] × n = 7 + 4n bytes (at most 167). */
export function encodePen(m: PenFrame): Uint8Array<ArrayBuffer> {
  const pts = Math.min(MAX_POINTS, m.c.length >> 1);
  const b = new Uint8Array(7 + pts * 4);
  b[0] = OP_PEN;
  write(b, new DataView(b.buffer), 1, m);
  return b;
}

function read(b: Uint8Array, d: DataView, at: number): PenFrame | null {
  const pts = b[at + 5]!;
  const flags = b[at + 4]!;
  if (pts < 1 || pts > MAX_POINTS || b.length !== at + 6 + pts * 4) return null;
  if (flags & 0xc0 || (!(flags & F_COL) && flags >> COL_SHIFT)) return null;
  const sidAt = d.getUint16(at);
  if (sidAt < 1) return null;
  const c: number[] = [];
  for (let i = 0; i < pts * 2; i++) {
    const v = d.getUint16(at + 6 + i * 2);
    if (v > PEN_MAX) return null;
    c.push(v);
  }
  return {
    at: sidAt,
    id: d.getUint16(at + 2),
    c,
    ...(flags & F_KEEP ? { keep: true } : {}),
    ...(flags & F_END ? { end: true } : {}),
    ...(flags & F_COL ? { col: (flags >> COL_SHIFT) & 7 } : {}),
  };
}

export function decodePen(data: ArrayBuffer | Uint8Array): PenFrame | null {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (b.length < 7 || b[0] !== OP_PEN) return null;
  return read(b, new DataView(b.buffer, b.byteOffset, b.byteLength), 1);
}

/** Server → client: [op u8][sid u16][at u16][id u16][flags u8][n u8][x u16, y u16] × n = 9 + 4n bytes. */
export function encodePenRelay(sid: number, m: PenFrame): Uint8Array<ArrayBuffer> {
  const pts = Math.min(MAX_POINTS, m.c.length >> 1);
  const b = new Uint8Array(9 + pts * 4);
  const d = new DataView(b.buffer);
  b[0] = OP_PEN_RELAY;
  d.setUint16(1, clamp(sid, 65_535));
  write(b, d, 3, m);
  return b;
}

export function decodePenRelay(data: ArrayBuffer | Uint8Array): (PenFrame & { sid: number }) | null {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (b.length < 9 || b[0] !== OP_PEN_RELAY) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const sid = d.getUint16(1);
  const f = read(b, d, 3);
  return f && sid >= 1 ? { sid, ...f } : null;
}
