import type { Kernels } from './generated/kernels';
import compiled from './generated/kernels.wasm';

// Wrangler supplies a precompiled module. No network fetch, dynamic compilation or async
// initialization inside a Durable Object. Each isolate has a single synchronous instance.
export const wasm = new WebAssembly.Instance(compiled).exports as unknown as Kernels;
const base = wasm.buffer_ptr();
let view = new Uint8Array(wasm.memory.buffer, base, 65536);

/** Scratch memory only. Copy outputs before another call or await. Rebind after memory.grow. */
export function bytes() {
  if (view.buffer !== wasm.memory.buffer) view = new Uint8Array(wasm.memory.buffer, base, 65536);
  return view;
}
