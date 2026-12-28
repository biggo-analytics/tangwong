import { captureAudio, FLUSH, PRE_ROLL, referenceAudio } from './capture-audio';
import type { MicInput } from './media';
import type { CaptionFeed } from './meeting-captions';
import { closeMic, prepareMic, speechNode } from './speech-input';
import { borrowModel } from './speech-session';

const RATE = 16_000;
const FRAME = RATE / 10; // The worklet posts 100 ms at a time and a last, possibly shorter packet.

/** Tap only the call's gated mic. Keep the call and its AudioContext alive on every exit path. */
export function startCapture(
  { track, context, source }: MicInput,
  mode: 'cloud' | 'local',
  submit: (payload: ArrayBuffer | string, signal: AbortSignal, startedAt: number) => Promise<void>,
  onError: () => void,
  onDone?: () => void,
  preview?: CaptionFeed,
) {
  let audio = referenceAudio;
  const controller = new AbortController();
  const { signal } = controller;
  let node: AudioWorkletNode | undefined;
  let connected = false;
  let stopping = false;
  let closed = false;
  let watchdog = setTimeout(fail, 10_000);
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let lease: Awaited<ReturnType<typeof borrowModel>> | undefined;
  const queue: { samples: Float32Array | ArrayBuffer; size: number; startedAt: number }[] = [];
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
        const { samples, size, startedAt } = queue[0]!;
        deadline = setTimeout(fail, 60_000);
        let payload: ArrayBuffer | string;
        if (samples instanceof Float32Array) {
          lease ??= await borrowModel(() => {});
          if (signal.aborted) return release();
          payload = (await lease.model.transcribe(samples, { signal })).text.trim();
        } else payload = samples;
        if (!signal.aborted && payload) await submit(payload, signal, startedAt);
        clearTimeout(deadline);
        queue.shift();
        queued -= size;
      }
      if (closed) release();
    } catch {
      fail();
    }
  }

  function flush() {
    if (onset !== undefined) {
      preview?.(null);
      const size = Math.max(
        FRAME,
        frames.reduce((sum, f) => sum + f.length, 0),
      );
      // Tolerate a cold model start, but never retain an entire meeting if a consumer stalls.
      if (queued + size > RATE * 32) return fail();
      // Queue only final PCM bytes for cloud uploads. The local model needs contiguous floats.
      let samples: Float32Array | ArrayBuffer;
      if (mode === 'cloud') {
        try {
          samples = audio.pcm16(frames, size);
        } catch {
          return fail();
        }
      } else {
        samples = new Float32Array(size);
        let offset = 0;
        for (const frame of frames) {
          samples.set(frame, offset);
          offset += frame.length;
        }
      }
      queue.push({ samples, size, startedAt: onset });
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
    frames.push(data);
    // Keep 200 ms before onset, 600 ms after speech and at most 8 seconds per clip.
    const decision = audio.segment(data, onset !== undefined, quiet, frames.length);
    if (decision === PRE_ROLL) {
      if (frames.length > 2) frames.shift();
      return;
    }
    if (decision === FLUSH) return flush();
    if (preview) {
      if (onset === undefined) for (const frame of frames) preview(frame);
      else preview(data);
    }
    onset ??= Date.now() - Math.round((data.length * 1000) / RATE);
    quiet = decision;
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
    closeMic(node, signal.aborted);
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
    const module = await prepareMic(context);
    if (closed) return;
    if (track.readyState !== 'live') return fail();
    if (module) {
      try {
        audio = captureAudio(module);
      } catch {
        // Keep the reference implementation if the page cannot instantiate the kernel.
      }
    }
    node = speechNode(context, module, receive);
    node.onprocessorerror = inputFailed;
    source.connect(node);
    connected = true;
    node.connect(context.destination); // WebKit needs an output. The worklet emits only silence.
  }

  track.addEventListener('ended', stop);
  void start().catch(inputFailed);
  return { stop, discard };
}
