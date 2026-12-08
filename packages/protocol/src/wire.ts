// More binary frames (opcodes after move.ts: 1 and 3, and pen.ts: 4 and 5).
//  - throw and emote on the house socket: fixed layouts, in both directions
//  - table frames: any game message as a compact tagged value (see encodeValue), client → server
// Everything decoded here goes through the same valibot schema and size limit as the JSON text form, so a binary frame
// is accepted exactly when its JSON twin would be.
import { THROW_ITEMS, type ThrowItem } from '@tangwong/game-sdk';

export const OP_THROW = 6;
export const OP_THROW_RELAY = 7;
export const OP_EMOTE = 8;
export const OP_EMOTE_RELAY = 9;
/** Client → table server: [op][tagged value of the message without its `v` envelope]. */
export const OP_TABLE = 16;

// kept in step with EMOTES in index.ts (a test checks it): importing it here would make a cycle
export const EMOTE_LIST = ['wave', 'laugh', 'clap', 'heart', 'fire', 'cry', 'wow', 'pray'] as const;
type EmoteName = (typeof EMOTE_LIST)[number];

const u8 = (data: ArrayBuffer | Uint8Array) => (data instanceof Uint8Array ? data : new Uint8Array(data));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const sidOk = (n: number) => Number.isInteger(n) && n >= 1 && n <= 65_535;

/** Client → server: [op][item u8][to u16] */
export function encodeThrow(m: { item: ThrowItem; to: number }): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(4);
  b[0] = OP_THROW;
  b[1] = Math.max(0, THROW_ITEMS.indexOf(m.item));
  view(b).setUint16(2, Math.max(0, Math.min(65_535, Math.round(m.to))));
  return b;
}
export function decodeThrow(data: ArrayBuffer | Uint8Array): { item: ThrowItem; to: number } | null {
  const b = u8(data);
  if (b.length !== 4 || b[0] !== OP_THROW) return null;
  const item = THROW_ITEMS[b[1]!];
  const to = view(b).getUint16(2);
  return item && sidOk(to) ? { item, to } : null;
}
/** Server → client: [op][from u16][to u16][item u8] */
export function encodeThrowRelay(m: { from: number; to: number; item: ThrowItem }): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(6);
  const d = view(b);
  b[0] = OP_THROW_RELAY;
  d.setUint16(1, m.from & 0xffff);
  d.setUint16(3, m.to & 0xffff);
  b[5] = Math.max(0, THROW_ITEMS.indexOf(m.item));
  return b;
}
export function decodeThrowRelay(data: ArrayBuffer | Uint8Array): { from: number; to: number; item: ThrowItem } | null {
  const b = u8(data);
  if (b.length !== 6 || b[0] !== OP_THROW_RELAY) return null;
  const d = view(b);
  const item = THROW_ITEMS[b[5]!];
  return item ? { from: d.getUint16(1), to: d.getUint16(3), item } : null;
}

/** Client → server: [op][e u8] */
export function encodeEmote(e: EmoteName): Uint8Array<ArrayBuffer> {
  return new Uint8Array([OP_EMOTE, Math.max(0, EMOTE_LIST.indexOf(e))]);
}
export function decodeEmote(data: ArrayBuffer | Uint8Array): EmoteName | null {
  const b = u8(data);
  return b.length === 2 && b[0] === OP_EMOTE ? (EMOTE_LIST[b[1]!] ?? null) : null;
}
/** Server → client: [op][sid u16][e u8] */
export function encodeEmoteRelay(sid: number, e: EmoteName): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(4);
  b[0] = OP_EMOTE_RELAY;
  view(b).setUint16(1, sid & 0xffff);
  b[3] = Math.max(0, EMOTE_LIST.indexOf(e));
  return b;
}
export function decodeEmoteRelay(data: ArrayBuffer | Uint8Array): { sid: number; e: EmoteName } | null {
  const b = u8(data);
  if (b.length !== 4 || b[0] !== OP_EMOTE_RELAY) return null;
  const e = EMOTE_LIST[b[3]!];
  return e ? { sid: view(b).getUint16(1), e } : null;
}

// ---- tagged values: a JSON value as compact bytes ----
const T_NULL = 0;
const T_FALSE = 1;
const T_TRUE = 2;
const T_UINT = 3;
const T_NINT = 4; // -1 - n
const T_STR = 5;
const T_ARR = 6;
const T_OBJ = 7;
const T_F64 = 8;
/** Deepest nesting a decoded value may have, and most entries in one array or object (a frame is at most a few KB anyway). */
const MAX_DEPTH = 8;
const MAX_ITEMS = 512;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function putVar(out: number[], n: number) {
  let x = n;
  while (x >= 0x80) {
    out.push((x % 0x80) | 0x80);
    x = Math.floor(x / 0x80);
  }
  out.push(x);
}

function put(out: number[], val: unknown, depth: number) {
  if (depth > MAX_DEPTH) throw new Error('too deep');
  if (val === null) out.push(T_NULL);
  else if (val === false) out.push(T_FALSE);
  else if (val === true) out.push(T_TRUE);
  else if (typeof val === 'number') {
    if (Number.isSafeInteger(val)) {
      out.push(val >= 0 ? T_UINT : T_NINT);
      putVar(out, val >= 0 ? val : -1 - val);
    } else if (Number.isFinite(val)) {
      out.push(T_F64);
      const f = new Uint8Array(8);
      new DataView(f.buffer).setFloat64(0, val);
      out.push(...f);
    } else throw new Error('not finite');
  } else if (typeof val === 'string') {
    const s = enc.encode(val);
    out.push(T_STR);
    putVar(out, s.length);
    for (const c of s) out.push(c);
  } else if (Array.isArray(val)) {
    out.push(T_ARR);
    putVar(out, val.length);
    for (const x of val) put(out, x, depth + 1);
  } else if (typeof val === 'object') {
    const e = Object.entries(val as Record<string, unknown>).filter(([, x]) => x !== undefined);
    out.push(T_OBJ);
    putVar(out, e.length);
    for (const [k, x] of e) {
      const s = enc.encode(k);
      putVar(out, s.length);
      for (const c of s) out.push(c);
      put(out, x, depth + 1);
    }
  } else throw new Error('unsupported value');
}

/** A JSON value as bytes: null/booleans one byte, integers as varints, strings and keys length-prefixed UTF-8. */
export function encodeValue(val: unknown): Uint8Array {
  const out: number[] = [];
  put(out, val, 0);
  return Uint8Array.from(out);
}

class Reader {
  at = 0;
  constructor(readonly b: Uint8Array) {}
  byte(): number {
    if (this.at >= this.b.length) throw new Error('short');
    return this.b[this.at++]!;
  }
  varint(): number {
    let n = 0;
    let mul = 1;
    for (let i = 0; i < 8; i++) {
      const c = this.byte();
      n += (c & 0x7f) * mul;
      if (!(c & 0x80)) {
        if (!Number.isSafeInteger(n)) throw new Error('big');
        return n;
      }
      mul *= 0x80;
    }
    throw new Error('long varint');
  }
  text(): string {
    const n = this.varint();
    if (this.at + n > this.b.length) throw new Error('short');
    const s = dec.decode(this.b.subarray(this.at, this.at + n));
    this.at += n;
    return s;
  }
}

function read(r: Reader, depth: number): unknown {
  if (depth > MAX_DEPTH) throw new Error('too deep');
  switch (r.byte()) {
    case T_NULL:
      return null;
    case T_FALSE:
      return false;
    case T_TRUE:
      return true;
    case T_UINT:
      return r.varint();
    case T_NINT:
      return -1 - r.varint();
    case T_F64: {
      if (r.at + 8 > r.b.length) throw new Error('short');
      const x = view(r.b).getFloat64(r.at);
      r.at += 8;
      if (!Number.isFinite(x)) throw new Error('not finite');
      return x;
    }
    case T_STR:
      return r.text();
    case T_ARR: {
      const n = r.varint();
      if (n > MAX_ITEMS || n > r.b.length - r.at) throw new Error('long');
      const a: unknown[] = [];
      for (let i = 0; i < n; i++) a.push(read(r, depth + 1));
      return a;
    }
    case T_OBJ: {
      const n = r.varint();
      if (n > MAX_ITEMS || n > r.b.length - r.at) throw new Error('long');
      const o: Record<string, unknown> = Object.create(null);
      for (let i = 0; i < n; i++) {
        const k = r.text();
        // a repeated key or a prototype key is not something a JSON message would carry
        if (k in o || k === '__proto__') throw new Error('key');
        o[k] = read(r, depth + 1);
      }
      return { ...o };
    }
    default:
      throw new Error('tag');
  }
}

/** Decode one value that fills the whole buffer; null when it is malformed or has bytes left over. */
export function decodeValue(data: ArrayBuffer | Uint8Array): unknown | undefined {
  const b = u8(data);
  try {
    const r = new Reader(b);
    const v = read(r, 0);
    return r.at === b.length ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Client → table server: a game message (without its `v` envelope) as one frame. */
export function encodeTable(msg: { t: string } & Record<string, unknown>): Uint8Array<ArrayBuffer> {
  const body = encodeValue(msg);
  const b = new Uint8Array(1 + body.length);
  b[0] = OP_TABLE;
  b.set(body, 1);
  return b;
}
/** The message of a table frame, or null. The caller validates it like any parsed JSON message. */
export function decodeTable(data: ArrayBuffer | Uint8Array): Record<string, unknown> | null {
  const b = u8(data);
  if (b.length < 2 || b[0] !== OP_TABLE) return null;
  const v = decodeValue(b.subarray(1));
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
