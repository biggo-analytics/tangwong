import audioUrl from './generated/audio.wasm?url';
import type { WorldKernels } from './generated/world';
import worldUrl from './generated/world.wasm?url';

// Vite emits content-addressed URLs. No module participates in page startup or SW precaching.
export async function compileBrowserWasm(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Cannot load browser computation module');
  return WebAssembly.compile(await response.arrayBuffer());
}

let audio: Promise<WebAssembly.Module> | undefined;
/** Share compiled code only. Each capture and processor creates its own private memory. */
export function loadAudioModule() {
  audio ??= compileBrowserWasm(audioUrl).catch((err) => {
    audio = undefined;
    throw err;
  });
  return audio;
}

export function instantiateWorld(module: WebAssembly.Module) {
  const wasm = new WebAssembly.Instance(module).exports as unknown as WorldKernels;
  const required = [
    'layout_check',
    'layout_connected',
    'layout_uncovered',
    'layout_walls',
    'layout_doors',
    'world_grid',
    'world_grid_options',
    'world_links',
    'world_proximity',
    'world_radial',
    'world_radial_options',
  ] as const satisfies readonly (keyof WorldKernels)[];
  if (required.some((key) => typeof wasm[key] !== 'function')) throw new Error('Incomplete world module');
  const base = wasm.buffer_ptr();
  let view = new Uint8Array(wasm.memory.buffer, base, 65536);
  let data = new DataView(view.buffer, base, view.byteLength);
  function bytes() {
    if (view.buffer !== wasm.memory.buffer) {
      view = new Uint8Array(wasm.memory.buffer, base, 65536);
      data = new DataView(view.buffer, base, view.byteLength);
    }
    return view;
  }
  function scratchView() {
    bytes();
    return data;
  }
  return { wasm, bytes, scratchView };
}

let world: ReturnType<typeof instantiateWorld> | undefined;
let started = false;
/** Never delay a frame or a voice route for a download. Offline tabs retain the reference implementation. */
export function worldWasm() {
  if (!started) {
    started = true;
    void compileBrowserWasm(worldUrl)
      .then((module) => {
        world = instantiateWorld(module);
      })
      .catch(() => {
        // A missing versioned asset must not cause a retry on every frame.
      });
  }
  return world;
}
