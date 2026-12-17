import type { Recognizer } from '@paxalabs/poopeyasr';
import type { MicInput } from './media';
import { listenForTurn, prepareSpeech } from './standup-speech';

// Multiple tools can be open on the same page. Keep one model, and let only one of them listen.
let shared: Promise<Recognizer> | undefined;
let listeners = 0;
let recording = false;
export async function borrowModel(progress: (mb: number) => void) {
  listeners++;
  try {
    shared ??= prepareSpeech(progress);
    const model = await shared;
    return {
      model,
      release() {
        if (!--listeners) {
          model.dispose();
          shared = undefined;
        }
      },
    };
  } catch (e) {
    if (!--listeners) shared = undefined;
    throw e;
  }
}

/** Desk dictation uses a separate short-lived, unpublished capture only when the house mic is off. */
export function dictate(
  model: Recognizer,
  input: MicInput | 'private',
  onText: (text: string) => void,
  onEnd: (failed: boolean) => void,
) {
  if (recording) return null;
  recording = true;
  let cancelled = false;
  let session: ReturnType<typeof listenForTurn> | undefined;
  let context: AudioContext | undefined;
  let own: MediaStream | undefined;
  function release() {
    if (cancelled) return;
    cancelled = true;
    recording = false;
    for (const track of own?.getTracks() ?? []) track.stop();
    void context?.close().catch(() => {});
  }
  function end(failed: boolean) {
    if (cancelled) return;
    release();
    onEnd(failed);
  }
  async function start() {
    let mic = input;
    if (mic === 'private') {
      context = new AudioContext();
      void context.resume().catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelled) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      own = stream;
      mic = { context, track: stream.getAudioTracks()[0]!, source: context.createMediaStreamSource(stream) };
    }
    session = listenForTurn(model, mic, onText, end);
  }
  void start().catch(() => end(true));
  return {
    stop() {
      if (!session) return end(false);
      session.stop();
      for (const track of own?.getTracks() ?? []) track.stop();
    },
    discard() {
      session?.discard();
      release();
    },
  };
}
