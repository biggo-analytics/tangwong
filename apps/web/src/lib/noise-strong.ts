import { loadRnnoise } from '@sapphi-red/web-noise-suppressor';
import rnnoiseWasm from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasm from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import rnnoiseWorklet from './noise-processor.mjs?worker&url';

/** Same-origin assets, loaded only for แรง. The browser resamples the microphone into this context. */
export const RNNOISE_RATE = 48000;
let compiled: Promise<WebAssembly.Module> | null = null;
const registered = new WeakSet<BaseAudioContext>();

/** Load the SDK's scalar or SIMD model once, off the audio thread. A failed fetch or compile is retryable. */
async function loadModel() {
  const bytes = await loadRnnoise(
    { url: rnnoiseWasm, simdUrl: rnnoiseSimdWasm },
    { signal: AbortSignal.timeout(12000) },
  );
  // The SDK returns bytes even for HTTP errors or an HTML fallback.
  if (!WebAssembly.validate(bytes)) throw new Error('Invalid RNNoise module');
  return WebAssembly.compile(bytes);
}

/** Resolve only after the worklet has initialized its Wasm state. LocalMedia handles subsequent processor errors. */
export async function createRnnoise(ctx: AudioContext): Promise<AudioWorkletNode & { destroy(): void }> {
  if (ctx.sampleRate !== RNNOISE_RATE) throw new Error('RNNoise requires 48 kHz');
  compiled ??= loadModel().catch((error) => {
    compiled = null;
    throw error;
  });
  const module = await compiled;
  if (!registered.has(ctx)) {
    await ctx.audioWorklet.addModule(rnnoiseWorklet);
    registered.add(ctx);
  }
  const node = new AudioWorkletNode(ctx, 'tw-rnnoise', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
    processorOptions: { module },
  });
  const destroy = () => {
    node.port.postMessage('destroy');
    node.port.close();
    node.disconnect();
  };
  await new Promise<void>((resolve, reject) => {
    const finish = (ready: boolean) => {
      clearTimeout(timeout);
      node.port.onmessage = null;
      node.onprocessorerror = null;
      if (ready) resolve();
      else {
        destroy();
        reject(new Error('RNNoise processor failed to start'));
      }
    };
    const timeout = setTimeout(() => finish(false), 5000);
    node.onprocessorerror = () => finish(false);
    node.port.onmessage = ({ data }) => finish(data === 'ready');
  });
  return Object.assign(node, { destroy });
}
