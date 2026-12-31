import { wasm } from './wasm';

/** One tagged text for a kernel. The tags are listed at the top of the Rust module that reads them. */
export type Field = readonly [tag: string, text: string];

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Put `size` bytes into the text buffer, run a kernel and copy its answer out before anything else runs. */
function run(size: number, write: (at: number) => void, kernel: () => number): string {
  const at = wasm.text_room(size);
  if (!at) throw new RangeError('text_too_long');
  write(at);
  const length = kernel();
  if (length < 0) throw new TypeError('bad_text');
  return decoder.decode(new Uint8Array(wasm.memory.buffer, wasm.text_ptr(), length));
}

/** Run a kernel that reads tagged fields. */
export function textKernel(fields: readonly Field[], kernel: () => number): string {
  const parts = fields.map(([tag, text]) => ({ tag: tag.charCodeAt(0), bytes: encoder.encode(text) }));
  const size = parts.reduce((sum, part) => sum + 5 + part.bytes.length, 0);
  return run(
    size,
    (at) => {
      const view = new DataView(wasm.memory.buffer, at, size);
      const bytes = new Uint8Array(wasm.memory.buffer, at, size);
      let next = 0;
      for (const part of parts) {
        view.setUint8(next, part.tag);
        view.setUint32(next + 1, part.bytes.length, true);
        bytes.set(part.bytes, next + 5);
        next += 5 + part.bytes.length;
      }
    },
    kernel,
  );
}

/** Text that people typed as one line of at most `max` characters, never cut inside a Thai syllable. */
export function oneLine(text: string, max: number): string {
  const bytes = encoder.encode(text);
  return run(
    bytes.length,
    (at) => new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes),
    () => wasm.text_line(max),
  );
}
