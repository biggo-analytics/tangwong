// Mono AudioWorklet for the pinned RNNoise Wasm ABI. Compile on the page, instantiate one independent
// filter per microphone here. No allocation, copying between JS buffers or heap growth in process().
const FRAME = 480;
const PCM = 32767;

class NoiseProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions: { module } }) {
    super();
    if (sampleRate !== 48000) throw new Error('RNNoise requires 48 kHz');
    let heap;
    const { exports: api } = new WebAssembly.Instance(module, {
      env: {
        emscripten_memcpy_big(to, from, length) {
          heap.copyWithin(to, from, from + length);
          return to;
        },
        // Fixed memory. In particular, never invalidate typed array views on the audio thread.
        emscripten_resize_heap: () => 0,
        __assert_fail() {
          throw new Error('RNNoise assertion failed');
        },
      },
    });
    heap = new Uint8Array(api.memory.buffer);
    api.emscripten_stack_init();
    api.__wasm_call_ctors();
    if (api.rnnoise_get_frame_size() !== FRAME) throw new Error('Unexpected RNNoise frame size');

    const state = api.rnnoise_create(0);
    const input = api.malloc(2 * FRAME * Float32Array.BYTES_PER_ELEMENT);
    if (!state || !input) throw new Error('RNNoise allocation failed');
    const output = input + FRAME * Float32Array.BYTES_PER_ELEMENT;
    this.input = new Float32Array(api.memory.buffer, input, FRAME);
    this.output = new Float32Array(api.memory.buffer, output, FRAME);
    this.filter = () => api.rnnoise_process_frame(state, output, input);

    // Match the original processor's silent warm-up frame and 512-sample delay.
    // Read each completed frame as the next one fills, then delay it by 32 more samples.
    this.input.fill(0);
    this.filter();
    this.delay = new Float32Array(512 - FRAME);
    this.index = 0;
    this.cursor = 0;
    this.done = false;
    this.port.onmessage = ({ data }) => {
      if (data !== 'destroy' || this.done) return;
      this.done = true;
      api.rnnoise_destroy(state);
      api.free(input);
    };
    this.port.postMessage('ready');
  }

  process(inputs, outputs) {
    if (this.done) return false;
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (!input || !output) return true;
    // Render quanta can have any length. Only the Wasm frame size is fixed.
    for (let i = 0; i < input.length; i++) {
      output[i] = this.delay[this.cursor];
      this.delay[this.cursor] = this.output[this.index] / PCM;
      if (++this.cursor === this.delay.length) this.cursor = 0;
      this.input[this.index] = input[i] * PCM;
      if (++this.index === FRAME) {
        this.filter();
        this.index = 0;
      }
    }
    return true;
  }
}

registerProcessor('tw-rnnoise', NoiseProcessor);
