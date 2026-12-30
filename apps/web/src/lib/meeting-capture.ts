import type { Transcript } from '@paxalabs/poopeyasr';
import { captureAudio, FLUSH, HARD_CUT, PRE_ROLL, referenceAudio, SpeechGate } from './capture-audio';
import type { MicInput } from './media';
import type { CaptionFeed } from './meeting-captions';
import { closeMic, prepareMic, speechNode } from './speech-input';
import { borrowModel } from './speech-session';
import { voiceCheckOn, voiceLog } from './voicecheck';

const RATE = 16_000;
const FRAME = RATE / 10; // The worklet posts 100 ms at a time and a last, possibly shorter packet.

// Share this marker only between immediately adjacent local clips from a single tap.
// Keep cloud uploads free of overlap so the shared context never consumes extra quota.
type Overlap = { word?: string };
type Clip = {
  samples: Float32Array | ArrayBuffer;
  size: number;
  startedAt: number;
  leading?: Overlap;
  trailing?: Overlap;
};

function localText(result: Transcript, { leading, trailing, size }: Clip) {
  const text = result.text.trim();
  const last = result.words.at(-1);
  if (trailing && last && last.start >= size / RATE - 0.2 && last.end <= size / RATE && text.endsWith(last.text))
    trailing.word = last.text;
  const first = result.words[0];
  // Only drop a whole word present at both ends and timed entirely inside the replay.
  // Leave partial words, different hypotheses and intentional repetitions untouched.
  if (first && first.start >= 0 && first.end <= 0.2 && leading?.word === first.text && text.startsWith(first.text))
    return text.slice(first.text.length).trimStart();
  return text;
}

export type MicHealth = 'no-signal' | 'low' | 'clipping' | 'ok';

// Private status transitions only. Never log a waveform, transcript or microphone identity.
function inputDiagnostics(report?: (health: MicHealth) => void) {
  let previous = '';
  let streak = 0;
  let reported: MicHealth = 'ok';
  let last = 0;
  let soft = 0;
  return (data: Float32Array, level: number, muted: boolean) => {
    // Somebody who only listens is not a soft speaker: a voice rises and falls all the time, the sound of a room does not.
    const top = Math.max(level, last);
    const moved = top > 0.0006 && Math.abs(level - last) > top * 0.25;
    last = level;
    if (muted || level >= 0.0035) soft = 0;
    else soft = moved ? Math.min(18, soft + 1) : Math.max(0, soft - 0.2);
    const state = muted
      ? 'ok'
      : level === 0
        ? 'no-signal'
        : soft >= 10
          ? 'low'
          : data.some((v) => Math.abs(v) >= 0.995)
            ? 'clipping'
            : 'ok';
    streak = previous === state ? streak + 1 : 1;
    previous = state;
    const hold = state === 'no-signal' ? 80 : state === 'low' ? 1 : 3;
    if (state === reported || (!muted && streak < hold)) return;
    reported = state;
    voiceLog('speech-input', state);
    report?.(state);
  };
}

/** Tap only the call's gated mic. Keep the call and its AudioContext alive on every exit path. */
export function startCapture(
  { track, context, source }: MicInput,
  mode: 'cloud' | 'local',
  submit: (payload: ArrayBuffer | string, signal: AbortSignal, startedAt: number) => Promise<void>,
  onError: () => void,
  onDone?: () => void,
  preview?: CaptionFeed,
  onHealth?: (health: MicHealth) => void,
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
  const queue: Clip[] = [];
  const gate = new SpeechGate();
  const diagnose = onHealth || voiceCheckOn() ? inputDiagnostics(onHealth) : undefined;
  let overlap: Overlap | undefined;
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
        const clip = queue[0]!;
        const { samples, size, startedAt } = clip;
        deadline = setTimeout(fail, 60_000);
        let payload: ArrayBuffer | string;
        if (samples instanceof Float32Array) {
          lease ??= await borrowModel(() => {});
          if (signal.aborted) return release();
          payload = localText(await lease.model.transcribe(samples, { signal }), clip);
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

  function flush(hard = false) {
    const leading = overlap;
    overlap = undefined;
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
      if (hard && mode === 'local' && !stopping) overlap = {};
      queue.push({ samples, size, startedAt: onset, leading, trailing: overlap });
      queued += size;
      if (queue.length === 1) void drain();
    }
    if (overlap) frames.splice(0, frames.length - 2);
    else frames.length = 0;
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
    const muted = !track.enabled || track.muted;
    if (muted) data.fill(0);
    // Guard the packet contract so even a broken worklet cannot produce an oversized upload.
    if (data.length > FRAME) return fail();
    frames.push(data);
    // Keep 200 ms before onset and at most 8 seconds per clip.
    // A closed push-to-talk gate supplies zeros, not a measurement of the room.
    const decision =
      muted && onset === undefined ? PRE_ROLL : audio.segment(data, onset !== undefined, quiet, frames.length, gate);
    diagnose?.(data, gate.level, muted);
    if (decision === PRE_ROLL) {
      // An interruption ends the overlap. Never replay an earlier turn on unmute.
      if (overlap) {
        frames.splice(0, frames.length - 1);
        overlap = undefined;
      } else if (frames.length > 2) frames.shift();
      return;
    }
    if (decision === FLUSH || decision === HARD_CUT) return flush(decision === HARD_CUT);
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
    overlap = undefined;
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
