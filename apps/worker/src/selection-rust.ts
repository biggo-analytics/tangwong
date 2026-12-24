import { MUSIC_MAX_QUEUE, type MusicTrack, VOTE_OPTION_MAX, VOTE_OPTION_MIN, type Vote } from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

type Choice = Extract<Vote, { type: 'choice' }>;

/** Option IDs are assigned sequentially from one. Defer named and noncanonical records to the shared view. */
export function voteCounts(x: Choice): Uint8Array | undefined {
  if (
    x.named ||
    x.ballots.length * x.options.length < 160 ||
    x.ballots.length > 128 ||
    x.options.length < VOTE_OPTION_MIN ||
    x.options.length > VOTE_OPTION_MAX ||
    x.options.some((o, i) => o.id !== i + 1)
  )
    return;
  const view = scratchView();
  try {
    for (let i = 0; i < x.ballots.length; i++) {
      let mask = 0;
      for (const pick of x.ballots[i]!.picks) {
        if (!Number.isInteger(pick) || pick < 1 || pick > x.options.length) return;
        mask |= 1 << (pick - 1);
      }
      view.setUint16(i * 2, mask, true);
    }
    const count = wasm.vote_counts(x.ballots.length, x.options.length);
    if (count < 0) return;
    return bytes().slice(0, count);
  } finally {
    bytes().fill(0, 0, x.ballots.length * 2);
  }
}

/** Return original track references in order. Preserve the SDK's draw count and bounds. */
export function remainingTracks(queue: MusicTrack[], done: number[]) {
  if (queue.length < 64 || done.length < 32 || queue.length > MUSIC_MAX_QUEUE || done.length > MUSIC_MAX_QUEUE + 1)
    return;
  const view = scratchView();
  for (let i = 0; i < done.length; i++) view.setFloat64(i * 8, done[i]!, true);
  for (let i = 0; i < queue.length; i++) view.setFloat64((i + done.length) * 8, queue[i]!.id, true);
  const n = wasm.music_remaining(done.length, queue.length);
  if (n < 0) return;
  const indices = bytes();
  const remaining: MusicTrack[] = [];
  for (let i = 0; i < n; i++) remaining.push(queue[indices[i]!]!);
  return remaining;
}
