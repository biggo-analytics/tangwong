import { readFileSync } from 'node:fs';
import { MAX, MIN } from './http.mjs';

const module = new WebAssembly.Module(readFileSync(new URL('./dist/pcm.wasm', import.meta.url)));
const { exports: pcm } = new WebAssembly.Instance(module);
if (pcm.capacity() !== MAX) throw Error('PCM buffer size mismatch');
const input = new Uint8Array(pcm.memory.buffer, pcm.input_ptr(), MAX);
const output = new Float32Array(pcm.memory.buffer, pcm.output_ptr(), MAX / 2);

// No await or callbacks while scratch space contains a clip. The asynchronous
// engine receives a fresh, exact-sized array with no access to Wasm memory.
export function samples(bytes) {
  const size = bytes.byteLength;
  if (!(bytes instanceof Uint8Array) || size < MIN || size > MAX || size % 2) throw RangeError('Invalid PCM clip');
  try {
    input.set(bytes);
    if (pcm.pcm16le(size) !== size / 2) throw Error('PCM conversion failed');
    return output.slice(0, size / 2);
  } finally {
    input.fill(0, 0, size);
    output.fill(0, 0, size / 2);
  }
}
