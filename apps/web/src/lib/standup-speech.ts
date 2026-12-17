import type { Recognizer } from '@paxalabs/poopeyasr';
import type { MicInput } from './media';
import worklet from './speech-mic.mjs?worker&url';

/** The SDK checks the published weights and caches them in Cache Storage. No request until opt-in. */
export async function prepareSpeech(progress: (mb: number) => void) {
  const { load } = await import('@paxalabs/poopeyasr');
  return load({ onProgress: (bytes) => progress(Math.floor(bytes / 1_000_000)) });
}

/**
 * Borrow the meeting's gated input, never a second microphone or a clone that could outlive mute.
 * The SDK's listen() needs blob scripts. Instead a same-origin worklet feeds its streaming API.
 * The worker processes messages in order, so finish() includes the last short audio packet.
 */
export function listenForTurn(
  model: Pick<Recognizer, 'stream'>,
  { track, context, source }: MicInput,
  onText: (text: string) => void,
  onEnd: (failed: boolean) => void,
) {
  let connected = false;
  let node: AudioWorkletNode | undefined;
  let stream: ReturnType<Recognizer['stream']> | undefined;
  let pending = 0;
  let stopping = false;
  let closed = false;
  // A browser may leave resume() pending or stop pulling packets on interruption. Avoid leaving
  // the UI in listening mode when the worklet is silent (a muted input still emits zeroes).
  const timeout = () => close(true);
  let timer = setTimeout(timeout, 10000);

  function detach() {
    if (!connected || !node) return;
    connected = false;
    try {
      source.disconnect(node);
    } catch {
      // LocalMedia already disconnected every output while replacing the capture.
    }
  }

  function close(failed: boolean, discard = false) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    track.removeEventListener('ended', stop);
    detach();
    node?.disconnect();
    node?.port.close();
    if (failed || discard) stream?.close();
    if (!discard) onEnd(failed);
  }

  function stop() {
    if (stopping || closed) return;
    stopping = true;
    detach();
    if (!node) return close(false);
    // A suspended worklet (phone interruption) might never flush. Keep the latest preview on failure.
    clearTimeout(timer);
    timer = setTimeout(timeout, 5000);
    node.port.postMessage('finish');
  }

  async function receive({ data }: MessageEvent<Float32Array | null>) {
    if (closed || !stream) return;
    if (!stopping) {
      clearTimeout(timer);
      timer = setTimeout(timeout, 10000);
    }
    try {
      // Each packet contains 100 ms. Bound the queue on a device that cannot keep up.
      if (++pending > 50) return close(true);
      const result = await (data ? stream.feed(data) : stream.finish());
      pending--;
      if (!closed) onText(result.text);
      if (!data) close(false);
    } catch {
      close(true);
    }
  }

  async function start() {
    await Promise.all([context.resume(), context.audioWorklet.addModule(worklet)]);
    if (closed) return;
    if (track.readyState !== 'live') return close(true);
    stream = model.stream();
    node = new AudioWorkletNode(context, 'standup-mic', {
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    node.port.onmessage = receive;
    node.onprocessorerror = () => close(true);
    // WebKit may stop pulling a worklet with no output. Its output stays zero-filled so the
    // local microphone can never play back through the speaker.
    source.connect(node);
    connected = true;
    node.connect(context.destination);
  }

  track.addEventListener('ended', stop);
  void start().catch(() => close(true));
  return { stop, discard: () => close(false, true) };
}
