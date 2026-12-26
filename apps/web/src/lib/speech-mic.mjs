// Same-origin AudioWorklet. The pinned Paxa filter remains available at every device rate.
import { resampler } from 'poopeyasr-resampler';
import { micResampler, useRustFilter } from './capture-audio';

registerProcessor(
  'standup-mic',
  class extends AudioWorkletProcessor {
    constructor(options) {
      super();
      let chunk = new Float32Array(1600);
      let count = 0;
      const emit = (value) => {
        chunk[count++] = value;
        if (count === chunk.length) {
          this.port.postMessage(chunk, [chunk.buffer]);
          chunk = new Float32Array(1600);
          count = 0;
        }
      };
      let filter;
      try {
        const module = options?.processorOptions?.module;
        if (module && useRustFilter(sampleRate)) filter = micResampler(module, sampleRate, emit);
      } catch {
        // Some engines can compile on the page but cannot instantiate inside the worklet.
      }
      this.push = filter?.push ?? resampler(sampleRate, emit);
      // Opt-in local diagnostics. Some worklet globals have no high-resolution
      // clock. Never approximate CPU cost from audio stream time in that case.
      if (options?.processorOptions?.diagnose) {
        const timed = typeof globalThis.performance?.now === 'function';
        this.port.postMessage({ filterName: filter ? 'rust' : 'js', rate: sampleRate, timed });
        if (timed) {
          const times = new Float32Array(512);
          let used = 0;
          let overBudget = 0;
          const push = this.push;
          this.push = (input) => {
            const start = performance.now();
            push(input);
            const elapsed = performance.now() - start;
            times[used++] = elapsed;
            if (elapsed * sampleRate > input.length * 1000) overBudget++;
            if (used === times.length) {
              // Copy timings only. Percentiles are calculated off the audio thread.
              this.port.postMessage({ times, overBudget });
              used = 0;
              overBudget = 0;
            }
          };
        }
      }
      this.port.onmessage = ({ data }) => {
        if (this.done) return;
        this.done = true;
        filter?.clear();
        if (data === 'finish' && count) this.port.postMessage(chunk.slice(0, count));
        chunk.fill(0);
        if (data === 'finish') this.port.postMessage(null);
      };
    }

    process([input]) {
      if (!this.done && input?.length) this.push(input[0]);
      return !this.done;
    }
  },
);
