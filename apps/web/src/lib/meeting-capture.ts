import type { MicInput } from './media';
import worklet from './speech-mic.mjs?worker&url';
import { borrowModel } from './speech-session';

const RATE = 16_000;
const FRAME = RATE / 10; // The worklet posts 100 ms at a time and a last, possibly shorter packet.

function pcm16(samples: Float32Array) {
  const bytes = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((v, i) => {
    bytes.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(v * 32768))), true);
  });
  return bytes.buffer;
}

/** Tap only the call's gated mic. Keep the call and its AudioContext alive on every exit path. */
export function startCapture(
  { track, context, source }: MicInput,
  mode: 'cloud' | 'local',
  submit: (payload: ArrayBuffer | string, signal: AbortSignal, startedAt: number) => Promise<void>,
  onError: () => void,
  onDone?: () => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let node: AudioWorkletNode | undefined;
  let connected = false;
  let stopping = false;
  let closed = false;
  let watchdog = setTimeout(fail, 10_000);
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let lease: Awaited<ReturnType<typeof borrowModel>> | undefined;
  const queue: { samples: Float32Array; startedAt: number }[] = [];
  let queued = 0;
  const frames: Float32Array[] = [];
  let onset: number | undefined;
  let quiet = 0;

  function release() {
    lease?.release();
    lease = undefined;
    onDone?.();
    onDone = undefined;
  }

  // Keep the in-flight item at the head. No later utterance can overtake recognition or upload.
  async function drain() {
    try {
      while (queue.length) {
        const { samples, startedAt } = queue[0]!;
        deadline = setTimeout(fail, 60_000);
        let payload: ArrayBuffer | string;
        if (mode === 'local') {
          lease ??= await borrowModel(() => {});
          if (signal.aborted) return release();
          payload = (await lease.model.transcribe(samples, { signal })).text.trim();
        } else payload = pcm16(samples);
        if (!signal.aborted && payload) await submit(payload, signal, startedAt);
        clearTimeout(deadline);
        queue.shift();
        queued -= samples.length;
      }
      if (closed) release();
    } catch {
      fail();
    }
  }

  function flush() {
    if (onset !== undefined) {
      const size = Math.max(
        FRAME,
        frames.reduce((sum, f) => sum + f.length, 0),
      );
      // Tolerate a cold model start, but never retain an entire meeting if a consumer stalls.
      if (queued + size > RATE * 32) return fail();
      const samples = new Float32Array(size);
      let offset = 0;
      for (const frame of frames) {
        samples.set(frame, offset);
        offset += frame.length;
      }
      queue.push({ samples, startedAt: onset });
      queued += size;
      if (queue.length === 1) void drain();
    }
    frames.length = 0;
    onset = undefined;
    quiet = 0;
  }

  function receive({ data }: MessageEvent<Float32Array | null>) {
    if (closed) return;
    if (!data) return finish();
    if (!stopping) {
      clearTimeout(watchdog);
      watchdog = setTimeout(fail, 10_000);
    }
    if (!track.enabled || track.muted) data.fill(0);
    // Guard the packet contract so even a broken worklet cannot produce an oversized upload.
    if (data.length > FRAME) return fail();
    let energy = 0;
    for (const v of data) energy += v * v;
    frames.push(data);
    // Start at -42 dBFS, then allow softer syllables. Keep 200 ms before onset and 600 ms
    // of quiet at the end, with a hard cut after 8 seconds of continuous conversation.
    if (energy > data.length * (onset === undefined ? 0.008 : 0.004) ** 2) {
      onset ??= Date.now() - Math.round((data.length * 1000) / RATE);
      quiet = 0;
    } else if (onset === undefined) {
      if (frames.length > 2) frames.shift();
      return;
    } else quiet++;
    if (quiet >= 6 || frames.length >= 80) flush();
  }

  function detach() {
    if (!connected || !node) return;
    connected = false;
    try {
      source.disconnect(node);
    } catch {
      // LocalMedia can already have detached every tap during a device change.
    }
  }

  function closeInput() {
    if (closed) return;
    closed = true;
    clearTimeout(watchdog);
    track.removeEventListener('ended', stop);
    detach();
    node?.disconnect();
    node?.port.close();
  }

  function finish() {
    closeInput();
    flush();
    if (!queue.length) release();
  }

  function stop() {
    if (closed || stopping) return;
    stopping = true;
    detach();
    if (!node) return finish();
    // A suspended context may never acknowledge the flush. Preserve the packets already received.
    clearTimeout(watchdog);
    watchdog = setTimeout(finish, 1000);
    try {
      node.port.postMessage('finish');
    } catch {
      finish();
    }
  }

  function discard() {
    controller.abort();
    closeInput();
    clearTimeout(deadline);
    frames.length = queue.length = 0;
    release();
  }

  function fail() {
    if (signal.aborted) return;
    discard();
    onError();
  }

  function inputFailed() {
    if (closed) return;
    if (stopping) finish();
    else fail();
  }

  async function start() {
    await Promise.all([context.resume(), context.audioWorklet.addModule(worklet)]);
    if (closed) return;
    if (track.readyState !== 'live') return fail();
    node = new AudioWorkletNode(context, 'standup-mic', {
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    node.port.onmessage = receive;
    node.onprocessorerror = inputFailed;
    source.connect(node);
    connected = true;
    node.connect(context.destination); // WebKit needs an output. The worklet emits only silence.
  }

  track.addEventListener('ended', stop);
  void start().catch(inputFailed);
  return { stop, discard };
}
