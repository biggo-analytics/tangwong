import { expect, it, vi } from 'vitest';

// A valid empty Wasm module for the mock processor.
const loadRnnoise = vi.fn(async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer);
class Node {
  constructor(
    readonly ctx: unknown,
    readonly opts: unknown,
  ) {}
}
vi.mock('@sapphi-red/web-noise-suppressor', () => ({ loadRnnoise, RnnoiseWorkletNode: Node }));

const ctx = (sampleRate: number) => ({ sampleRate, audioWorklet: { addModule: vi.fn(async () => {}) } });

it('needs a 48 kHz context, loads the wasm once and the worklet once per context', async () => {
  const { createRnnoise } = await import('../src/lib/noise-strong');
  await expect(createRnnoise(ctx(44100) as never)).rejects.toThrow('48 kHz');
  const a = ctx(48000);
  const n = await createRnnoise(a as never);
  await createRnnoise(a as never);
  expect(n).toBeInstanceOf(Node);
  expect(n.channelCount).toBe(1);
  expect(n.channelCountMode).toBe('explicit');
  expect(a.audioWorklet.addModule).toHaveBeenCalledOnce();
  const b = ctx(48000);
  await createRnnoise(b as never);
  expect(b.audioWorklet.addModule).toHaveBeenCalledOnce();
  expect(loadRnnoise).toHaveBeenCalledOnce();
});

it('tries the download again after it failed', async () => {
  vi.resetModules();
  loadRnnoise.mockClear();
  loadRnnoise.mockRejectedValueOnce(new Error('offline'));
  const { createRnnoise } = await import('../src/lib/noise-strong');
  await expect(createRnnoise(ctx(48000) as never)).rejects.toThrow('offline');
  loadRnnoise.mockResolvedValueOnce(new TextEncoder().encode('<html>offline</html>').buffer);
  await expect(createRnnoise(ctx(48000) as never)).rejects.toThrow('Invalid RNNoise module');
  await createRnnoise(ctx(48000) as never);
  expect(loadRnnoise).toHaveBeenCalledTimes(3);
});
