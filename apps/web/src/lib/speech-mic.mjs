// This file runs in an AudioWorklet. Use the package's anti-aliasing filter at the device's native
// sample rate, but load the processor from our origin so the page never needs blob: in script-src.
import { resampler } from 'poopeyasr-resampler';

registerProcessor(
  'standup-mic',
  class extends AudioWorkletProcessor {
    constructor() {
      super();
      let chunk = new Float32Array(1600);
      let count = 0;
      this.push = resampler(sampleRate, (value) => {
        chunk[count++] = value;
        if (count === chunk.length) {
          this.port.postMessage(chunk, [chunk.buffer]);
          chunk = new Float32Array(1600);
          count = 0;
        }
      });
      this.port.onmessage = () => {
        this.done = true;
        if (count) this.port.postMessage(chunk.slice(0, count));
        this.port.postMessage(null);
      };
    }

    process([input]) {
      if (!this.done && input?.length) this.push(input[0]);
      return !this.done;
    }
  },
);
