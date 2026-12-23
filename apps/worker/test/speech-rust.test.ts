import { MEETING_SPEECH_TTL_MS, UNDO_MS } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { chargeSpeech } from '../src/meeting-speech';
import { wasm } from '../src/wasm';

const start = 1_800_000_000_000;

it('chooses the earlier of retention expiry and the first millisecond after undo', () => {
  const ttl = MEETING_SPEECH_TTL_MS;
  const tie = start + ttl - UNDO_MS - 1;
  for (const oldest of [start, Infinity]) {
    for (const deleted of [0, tie - 1, tie, tie + 1, Infinity]) {
      expect(wasm.retention_deadline(oldest, ttl, deleted, UNDO_MS)).toBe(
        Math.min(oldest + ttl, deleted + UNDO_MS + 1),
      );
    }
  }
});

it('accepts only complete PCM samples between the inclusive byte bounds', () => {
  for (const size of [0, 3198, 3199, 3200, 3201, 3202, 319998, 319999, 320000, 320001, 320002, 2 ** 32 + 3200]) {
    expect(!!wasm.speech_pcm(size)).toBe(size >= 3200 && size <= 320000 && size % 2 === 0);
  }
});

it('requires a mute timestamp and enforces both independent grace periods', () => {
  expect(wasm.speech_after_mute(1, 1, 0)).toBe(0);
  for (const elapsed of [-1, 0, 9999, 10000, 10001]) {
    for (const offset of [-90000, -1, 0, 499, 500, 501]) {
      expect(!!wasm.speech_after_mute(start + elapsed, start + offset, start)).toBe(elapsed <= 10000 && offset <= 500);
    }
  }
});

it('charges rejected attempts and resets both limits exactly at one minute', () => {
  const limit = 32000 * 80;
  for (const elapsed of [-1, 0, 59999, 60000, 60001]) {
    for (const clips of [0, 119, 120, 121]) {
      for (const bytes of [limit - 3200, limit - 3199, limit, limit + 1]) {
        const actual = { since: start, clips, bytes };
        const now = start + elapsed;
        const expected = elapsed < 60000 ? { ...actual } : { since: now, clips: 0, bytes: 0 };
        for (const size of [0, 3200, 0]) {
          expected.bytes += size;
          expected.clips++;
          expect(chargeSpeech(actual, now, size)).toBe(expected.clips <= 120 && expected.bytes <= limit);
          expect(actual).toEqual(expected);
        }
      }
    }
  }
});
