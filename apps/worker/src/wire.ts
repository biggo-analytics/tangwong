import { THROW_ITEMS, type ThrowItem } from '@tangwong/games';
import {
  DIRS,
  decodePenRelay,
  EMOTE_LIST,
  type Emote,
  MAX_MOVE_BATCH,
  type Move,
  PEN_MAX_COORDS,
  type PenFrame,
} from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

function input(frame: ArrayBuffer, max: number) {
  if (frame.byteLength > max) return 0;
  bytes().set(new Uint8Array(frame));
  return frame.byteLength;
}

// All returned data is owned by JS. Even a single relay may be queued for multiple sockets.
const output = (size: number) => bytes().slice(0, size);

export function decodeMove(frame: ArrayBuffer): Move | null {
  const v = wasm.wire_move(input(frame, 6));
  return v < 0 ? null : { x: (v & 8191) - 1024, y: ((v >>> 13) & 8191) - 1024, dir: DIRS[v >>> 26]! };
}

export function encodeRelay(sid: number, m: Move) {
  return output(wasm.wire_relay(sid, m.x, m.y, DIRS.indexOf(m.dir)));
}

export function encodeMoveBatch(frames: readonly Uint8Array[]) {
  if (!frames.length || frames.length > MAX_MOVE_BATCH) throw new RangeError('Invalid movement batch');
  if (frames.length === 1 && frames[0]!.length === 8) return frames[0]!;
  const b = bytes();
  for (let i = 0; i < frames.length; i++) {
    if (frames[i]!.length !== 8) throw new RangeError('Invalid movement relay');
    b.set(frames[i]!, 1 + 8 * i);
  }
  return output(wasm.wire_batch(frames.length));
}

export function decodeThrow(frame: ArrayBuffer) {
  const value = wasm.wire_throw(input(frame, 4), THROW_ITEMS.length);
  return value < 0 ? null : { item: THROW_ITEMS[value >>> 16]!, to: value & 65535 };
}

export function encodeThrowRelay(m: { from: number; to: number; item: ThrowItem }) {
  return output(wasm.wire_throw_relay(m.from, m.to, THROW_ITEMS.indexOf(m.item)));
}

export function decodeEmote(frame: ArrayBuffer) {
  return EMOTE_LIST[wasm.wire_emote(input(frame, 2), EMOTE_LIST.length)] ?? null;
}

export function encodeEmoteRelay(sid: number, e: Emote) {
  return output(wasm.wire_emote_relay(sid, EMOTE_LIST.indexOf(e)));
}

/** Keep the v1 payload intact. Copy the owned relay before audience planning reuses scratch. */
export function forwardPen(sid: number, frame: ArrayBuffer) {
  if (frame.byteLength > 7 + PEN_MAX_COORDS * 2) return null;
  bytes().set(new Uint8Array(frame), 2);
  const size = wasm.wire_pen_forward(frame.byteLength, sid);
  return size ? output(size) : null;
}

/** Expand only when a legacy viewer needs JSON. Never relay extra client fields. */
export function penJSON(sid: number, stroke: (PenFrame & { stay?: boolean }) | Uint8Array) {
  // a binary frame never carries `stay`
  const m: PenFrame & { stay?: boolean } = stroke instanceof Uint8Array ? decodePenRelay(stroke)! : stroke;
  return JSON.stringify({
    v: 1,
    t: 'pen',
    sid,
    at: m.at,
    id: m.id,
    c: m.c,
    ...(m.end ? { end: true } : {}),
    ...(m.keep ? { keep: true } : {}),
    ...(m.stay ? { stay: true } : {}),
    ...(m.col !== undefined ? { col: m.col } : {}),
  });
}

export function encodePenRelay(sid: number, m: PenFrame) {
  const data = scratchView();
  const n = Math.min(m.c.length, PEN_MAX_COORDS);
  for (let i = 0; i < n; i++) data.setFloat64(16 + 8 * i, m.c[i]!, true);
  return output(wasm.wire_pen_relay(sid, m.at, m.id, Number(!!m.keep), Number(!!m.end), m.col ?? Number.NaN, n));
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export function decodeTable(frame: ArrayBuffer): Record<string, unknown> | null {
  const size = input(frame, bytes().length);
  if (!size) return null;
  let written = 0;
  try {
    written = wasm.wire_table(size);
    return written ? (JSON.parse(decoder.decode(bytes().subarray(0, written))) as Record<string, unknown>) : null;
  } finally {
    // A chat payload can shrink or grow when converted to JSON.
    bytes().fill(0, 0, Math.max(size, written));
  }
}
