import type { Kernels } from './generated/kernels';
import compiled from './generated/kernels.wasm';

// Wrangler supplies a precompiled module. No network fetch, dynamic compilation or async
// initialization inside a Durable Object. Each isolate has a single synchronous instance.
export const wasm = new WebAssembly.Instance(compiled).exports as unknown as Kernels;
const base = wasm.buffer_ptr();
let view = new Uint8Array(wasm.memory.buffer, base, 65536);

let data = new DataView(view.buffer, base, view.byteLength);

/** JS and Wasm share bytes, with no alignment requirement on the base address. */
export function scratchView() {
  if (data.buffer !== wasm.memory.buffer) data = new DataView(wasm.memory.buffer, base, 65536);
  return data;
}

/** Scratch memory only. Copy outputs before another call or await. Rebind after memory.grow. */
export function bytes() {
  if (view.buffer !== wasm.memory.buffer) view = new Uint8Array(wasm.memory.buffer, base, 65536);
  return view;
}
