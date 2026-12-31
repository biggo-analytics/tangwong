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
    'world_document_path',
    'world_entry',
    'world_clip_remaining',
    'world_work',
    'world_work_status',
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

/** Canonical URL paths from the browser are ASCII. Do not pass query strings, fragments or origins.
 * Undefined means the module is not ready, null is a definitive rejection. */
export function documentPath(path: string, miro: boolean): [string, string] | null | undefined {
  if (path.length > 256) return null;
  const runtime = worldWasm();
  if (!runtime) return;
  const data = runtime.bytes().subarray(0, path.length);
  try {
    for (let i = 0; i < path.length; i++) {
      const value = path.charCodeAt(i);
      if (value > 127) return null;
      data[i] = value;
    }
    const result = runtime.wasm.world_document_path(path.length, Number(miro));
    if (!result) return null;
    const start = (result >>> 8) & 255;
    return [
      ['', 'document', 'spreadsheets', 'presentation', 'miro'][result >>> 16]!,
      path.slice(start, start + (result & 255)),
    ];
  } finally {
    data.fill(0);
  }
}
