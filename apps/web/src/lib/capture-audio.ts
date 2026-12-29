import type { AudioKernels } from './generated/audio';

const BLOCK = 4096;
const FRAME = 1600;

// Only the compiled code may be shared. The worklet and each capture own separate, fixed memory.
function open(module: WebAssembly.Module, capacity = BLOCK) {
  const api = new WebAssembly.Instance(module).exports as unknown as AudioKernels;
  const input = new Float32Array(api.memory.buffer, api.audio_input(), capacity);
  return { api, input };
}

// The fixed-size filter supports both integer and fractional input phases.
export const useRustFilter = (rate: number) => rate === 44100 || rate === 48000;

/** The processor only transfers complete 100 ms chunks and an optional short tail. */
export function micResampler(module: WebAssembly.Module, rate: number, emit: (value: number) => void) {
  if (!useRustFilter(rate)) return;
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
export const HARD_CUT = -3;

/** Per tap, independent of the call's input gain. Keep only level estimates between clips. */
export class SpeechGate {
  level = 0;
  private floor?: number;
  private typical = 0;

  segment(level: number, active: boolean, quiet: number, frames: number, samples: Float32Array) {
    this.level = level;
    // Learn a steady fan or hum on startup. A clear voice opens immediately. A soft voice
    // can rise above a quieter floor, and the pre-roll preserves the initial syllables.
    if (this.floor === undefined) {
      this.floor = level < 0.025 ? level : 0;
      // If speech starts inside the very first packet, use its quietest 20 ms
      // instead of treating a quiet first word as the background.
      for (let i = 0; this.floor && i + 320 <= samples.length; i += 320) {
        let energy = 0;
        for (let j = i; j < i + 320; j++) energy += samples[j]! ** 2;
        this.floor = Math.min(this.floor, Math.sqrt(energy / 320));
      }
    }
    const threshold = active ? Math.max(0.0018, this.floor * 1.4) : Math.max(0.0035, this.floor * 2);
    if (level > Math.min(threshold, active ? 0.025 : 0.035)) {
      // A dip near the end of a long turn is a better split than the middle of the next word.
      if (active && frames >= 70 && level < Math.min(0.018, this.typical * 0.18)) return FLUSH;
      this.typical = active ? 0.85 * this.typical + 0.15 * level : level;
      return frames >= 80 ? HARD_CUT : 0;
    }
    // Only update the noise floor between utterances. Track a quieter room quickly
    // without letting a sustained vowel raise the threshold for the rest of the turn.
    if (!active) {
      this.floor += (level - this.floor) * (level < this.floor ? 0.5 : 0.12);
      return PRE_ROLL;
    }
    // Keep short hesitations inside the same clip, then prefer a natural pause near 8s.
    quiet++;
    return frames >= 70 || quiet >= (frames >= 60 ? 2 : 6) ? FLUSH : quiet;
  }
}

export const referenceAudio = {
  segment(samples: Float32Array, active: boolean, quiet: number, frames: number, gate = new SpeechGate()) {
    let energy = 0;
    for (const v of samples) energy += v * v;
    return gate.segment(samples.length ? Math.sqrt(energy / samples.length) : 0, active, quiet, frames, samples);
  },
  // Write packets straight into the upload. Allocation also zero-pads a lone short tail.
  pcm16(frames: readonly Float32Array[], size: number) {
    const bytes = new DataView(new ArrayBuffer(size * 2));
    let offset = 0;
    for (const frame of frames) {
      for (let i = 0; i < frame.length; i++) {
        bytes.setInt16(offset, Math.max(-32768, Math.min(32767, Math.round(frame[i]! * 32768))), true);
        offset += 2;
      }
    }
    return bytes.buffer;
  },
};

/** Keep the host queue independent from Wasm memory, including while awaiting a previous upload. */
export function captureAudio(module: WebAssembly.Module): typeof referenceAudio {
  const { api, input } = open(module, FRAME);
  const pcm = new Uint8Array(api.memory.buffer, api.audio_pcm(), FRAME * 2);
  return {
    segment(samples, active, quiet, frames, gate = new SpeechGate()) {
      input.set(samples);
      try {
        return gate.segment(api.audio_rms(samples.length), active, quiet, frames, samples);
      } finally {
        input.fill(0, 0, samples.length);
      }
    },
    pcm16(frames, size) {
      const result = new Uint8Array(size * 2);
      let offset = 0;
      try {
        for (const frame of frames) {
          input.set(frame);
          const bytes = api.audio_encode(frame.length);
          result.set(bytes === pcm.length ? pcm : pcm.subarray(0, bytes), offset);
          offset += bytes;
        }
        return result.buffer;
      } finally {
        input.fill(0);
        pcm.fill(0);
      }
    },
  };
}
