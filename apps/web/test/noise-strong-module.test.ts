import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// A valid empty Wasm module for the mock processor. The built worklet runs both real SDK modules in pwa.test.mjs.
const loadRnnoise = vi.fn(async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer);
vi.mock('@sapphi-red/web-noise-suppressor', () => ({ loadRnnoise }));

class Node {
  static fail = false;
  static latest: Node;
  onprocessorerror: (() => void) | null = null;
  port = { onmessage: null as null | ((event: { data: string }) => void), postMessage: vi.fn(), close: vi.fn() };
  disconnect = vi.fn();

  constructor(
    readonly ctx: unknown,
    readonly name: string,
    readonly opts: AudioWorkletNodeOptions,
  ) {
    Node.latest = this;
    queueMicrotask(() => {
      if (Node.fail) this.onprocessorerror?.();
      else this.port.onmessage?.({ data: 'ready' });
    });
  }
}

const ctx = (sampleRate: number) => ({ sampleRate, audioWorklet: { addModule: vi.fn(async () => {}) } });

beforeEach(() => {
  vi.resetModules();
  loadRnnoise.mockClear();
  Node.fail = false;
  vi.stubGlobal('AudioWorkletNode', Node);
});
afterEach(() => vi.unstubAllGlobals());

it('needs a 48 kHz context, loads the wasm once and the worklet once per context', async () => {
  const { createRnnoise } = await import('../src/lib/noise-strong');
  await expect(createRnnoise(ctx(44100) as never)).rejects.toThrow('48 kHz');
  const a = ctx(48000);
  const n = await createRnnoise(a as never);
  expect(n).toBeInstanceOf(Node);
  expect(Node.latest.name).toBe('tw-rnnoise');
  expect(Node.latest.opts).toMatchObject({ channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
  const module = Node.latest.opts.processorOptions?.module;
  expect(module).toBeInstanceOf(WebAssembly.Module);
  n.destroy();
  expect(Node.latest.port.postMessage).toHaveBeenCalledWith('destroy');
  expect(Node.latest.port.close).toHaveBeenCalledOnce();
  await createRnnoise(a as never);
  expect(a.audioWorklet.addModule).toHaveBeenCalledOnce();
  const b = ctx(48000);
  await createRnnoise(b as never);
  expect(b.audioWorklet.addModule).toHaveBeenCalledOnce();
  expect(Node.latest.opts.processorOptions?.module).toBe(module);
  expect(loadRnnoise).toHaveBeenCalledOnce();
});

it('tries the download again after it failed', async () => {
  loadRnnoise.mockRejectedValueOnce(new Error('offline'));
  const { createRnnoise } = await import('../src/lib/noise-strong');
  await expect(createRnnoise(ctx(48000) as never)).rejects.toThrow('offline');
  loadRnnoise.mockResolvedValueOnce(new TextEncoder().encode('<html>offline</html>').buffer);
  await expect(createRnnoise(ctx(48000) as never)).rejects.toThrow('Invalid RNNoise module');
  await createRnnoise(ctx(48000) as never);
  expect(loadRnnoise).toHaveBeenCalledTimes(3);
});

it('rejects and disposes a processor that cannot initialize before handing over the microphone', async () => {
  Node.fail = true;
  const { createRnnoise } = await import('../src/lib/noise-strong');
  await expect(createRnnoise(ctx(48000) as never)).rejects.toThrow('failed to start');
  expect(Node.latest.disconnect).toHaveBeenCalledOnce();
  expect(Node.latest.port.close).toHaveBeenCalledOnce();
});
