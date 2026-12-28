import type { LiveStream } from '@paxalabs/poopeyasr';
import { borrowModel } from './speech-session';

export type CaptionFeed = (frame: Float32Array | null) => void;

/** Opt-in private preview. The stream is limited to one clip so the recognizer never retains a whole meeting.
 * Dropping the preview must not block or stop the real microphone, recognition or queue. */
export function localCaptions(show: (text: string) => void, unavailable: () => void) {
  let active = true;
  let pending = 0;
  let lease: Awaited<ReturnType<typeof borrowModel>> | undefined;
  let stream: LiveStream | undefined;
  function reset() {
    try {
      stream?.close();
    } catch {
      // A preview worker can already have stopped. The call and final clip remain independent.
    }
    stream = undefined;
  }
  function stop() {
    active = false;
    reset();
    lease?.release();
    lease = undefined;
  }
  function fail() {
    if (!active) return;
    stop();
    unavailable();
  }
  void borrowModel(() => {}).then((loaded) => {
    if (!active) return loaded.release();
    lease = loaded;
  }, fail);
  const feed: CaptionFeed = (frame) => {
    if (!lease) return;
    if (!frame) {
      reset();
      show('');
      return;
    }
    if (pending >= 15) return fail();
    try {
      stream ??= lease.model.stream();
      const current = stream;
      pending++;
      // Paxa may transfer the array to a worker. Never detach the clip being sent to the server.
      void current.feed(frame.slice()).then(
        (result) => {
          pending--;
          if (active && current === stream && result.text) show(result.text);
        },
        () => {
          pending--;
          if (current === stream) fail();
        },
      );
    } catch {
      fail();
    }
  };
  return { feed, stop };
}
