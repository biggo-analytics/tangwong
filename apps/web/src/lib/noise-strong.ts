import { loadRnnoise, RnnoiseWorkletNode } from '@sapphi-red/web-noise-suppressor';
import rnnoiseWasm from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasm from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import rnnoiseWorklet from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';

/**
 * RNNoise (MIT, from @sapphi-red/web-noise-suppressor), run in an AudioWorklet. This file is only loaded when someone
 * chooses แรง, and its worklet and wasm are build assets of this site (nothing comes from another host).
 * RNNoise works at 48 kHz, so it lives in its own 48 kHz AudioContext; the browser resamples the mic into it.
 */
export const RNNOISE_RATE = 48000;

let binary: Promise<ArrayBuffer> | null = null;
const registered = new WeakSet<BaseAudioContext>();

/** A mic-in, cleaned-out node on `ctx` (a 48 kHz context). Rejects when the worklet or the wasm cannot load. */
export async function createRnnoise(ctx: AudioContext): Promise<AudioWorkletNode & { destroy(): void }> {
  if (ctx.sampleRate !== RNNOISE_RATE) throw new Error('rnnoise needs 48 kHz');
  binary ??= loadRnnoise({ url: rnnoiseWasm, simdUrl: rnnoiseSimdWasm }).catch((e) => {
    binary = null;
    throw e;
  });
  const wasmBinary = await binary;
  if (!registered.has(ctx)) {
    await ctx.audioWorklet.addModule(rnnoiseWorklet);
    registered.add(ctx);
  }
  return new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary });
}
