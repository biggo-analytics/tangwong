import type { AudioKernels } from './generated/audio';

const BLOCK = 4096;
const FRAME = 1600;

// Only the compiled code may be shared. The worklet and each capture own separate, fixed memory.
function open(module: WebAssembly.Module) {
  const api = new WebAssembly.Instance(module).exports as unknown as AudioKernels;
  const input = new Float32Array(api.memory.buffer, api.audio_input(), BLOCK);
  return { api, input };
}

// Only the 48 kHz integer-phase filter consistently reduced CPU time on both test hosts.
// Retain the 44.1 kHz candidate for sample parity and benchmarks.
export const useRustFilter = (rate: number) => rate === 48000;

/** The processor only transfers complete 100 ms chunks and an optional short tail. */
export function micResampler(module: WebAssembly.Module, rate: number, emit: (value: number) => void) {
  if (rate !== 44100 && rate !== 48000) return;
  const { api, input } = open(module);
  if (!api.audio_init(rate)) return;
  const output = new Float32Array(api.memory.buffer, api.audio_output(), FRAME);
  return {
    push(samples: Float32Array) {
      for (let i = 0; i < samples.length; i += BLOCK) {
        // No view allocation for normal audio quanta.
        const part = samples.length <= BLOCK ? samples : samples.subarray(i, i + BLOCK);
        input.set(part);
        const count = api.audio_resample(part.length);
        for (let j = 0; j < count; j++) emit(output[j]!);
      }
    },
    clear: () => api.audio_clear(),
  };
}

// Decisions keep the time and track checks in the page. The other values count trailing quiet packets.
export const PRE_ROLL = -1;
export const FLUSH = -2;
export const referenceAudio = {
  segment(samples: Float32Array, active: boolean, quiet: number, frames: number) {
    let energy = 0;
    for (const v of samples) energy += v * v;
    if (energy > samples.length * (active ? 0.004 : 0.008) ** 2) quiet = 0;
    else if (!active) return PRE_ROLL;
    else quiet++;
    return quiet >= 6 || frames >= 80 ? FLUSH : quiet;
  },
  pcm16(samples: Float32Array) {
    const bytes = new DataView(new ArrayBuffer(samples.length * 2));
    for (let i = 0; i < samples.length; i++) {
      bytes.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i]! * 32768))), true);
    }
    return bytes.buffer;
  },
};

/** Keep the host queue independent from Wasm memory, including while awaiting a previous upload. */
export function captureAudio(module: WebAssembly.Module): typeof referenceAudio {
  const { api, input } = open(module);
  const pcm = new Uint8Array(api.memory.buffer, api.audio_pcm(), BLOCK * 2);
  return {
    segment(samples, active, quiet, frames) {
      input.set(samples);
      try {
        return api.audio_segment(samples.length, Number(active), quiet, frames);
      } finally {
        input.fill(0, 0, samples.length);
      }
    },
    pcm16(samples) {
      const result = new Uint8Array(samples.length * 2);
      try {
        for (let i = 0; i < samples.length; i += BLOCK) {
          const block = samples.subarray(i, i + BLOCK);
          input.set(block);
          const bytes = api.audio_encode(block.length);
          result.set(pcm.subarray(0, bytes), i * 2);
        }
        return result.buffer;
      } finally {
        input.fill(0);
        pcm.fill(0);
      }
    },
  };
}
