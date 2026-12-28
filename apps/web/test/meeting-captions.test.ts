import type { Recognizer } from '@paxalabs/poopeyasr';
import { afterEach, expect, it, vi } from 'vitest';
import { localCaptions } from '../src/lib/meeting-captions';
import { borrowModel } from '../src/lib/speech-session';

vi.mock('../src/lib/speech-session', () => ({ borrowModel: vi.fn() }));
afterEach(() => vi.resetAllMocks());

function preview() {
  const feed = vi.fn().mockResolvedValue({ text: 'ร่าง' });
  const close = vi.fn();
  const release = vi.fn();
  const stream = vi.fn(() => ({ feed, close }));
  vi.mocked(borrowModel).mockResolvedValue({ model: { stream } as unknown as Recognizer, release });
  const show = vi.fn();
  const unavailable = vi.fn();
  const local = localCaptions(show, unavailable);
  return { local, feed, close, release, show, unavailable, stream };
}

it('previews only copies of live audio, closes each clip and discards late partials', async () => {
  const p = preview();
  const audio = Float32Array.of(0.3);
  p.local.feed(audio);
  expect(p.feed).not.toHaveBeenCalled();
  await Promise.resolve();
  p.local.feed(audio);
  await Promise.resolve();
  expect(p.show).toHaveBeenCalledWith('ร่าง');
  expect(p.feed.mock.calls[0]![0]).not.toBe(audio);
  p.local.feed(audio);
  p.local.feed(null);
  await Promise.resolve();
  expect(p.show).toHaveBeenLastCalledWith('');
  expect(p.close).toHaveBeenCalledOnce();
  p.local.feed(audio);
  expect(p.stream).toHaveBeenCalledTimes(2);
  p.local.stop();
  expect(p.close).toHaveBeenCalledTimes(2);
  expect(p.release).toHaveBeenCalledOnce();
});

it('releases a late model and isolates a slow or failing caption worker', async () => {
  const first = preview();
  first.local.stop();
  await Promise.resolve();
  expect(first.release).toHaveBeenCalledOnce();
  const p = preview();
  await Promise.resolve();
  for (let i = 0; i < 20; i++) p.local.feed(Float32Array.of(1));
  expect(p.unavailable).toHaveBeenCalledOnce();
  expect(p.release).toHaveBeenCalledOnce();
  p.local.stop();
  expect(p.release).toHaveBeenCalledOnce();
  const lost = preview();
  await Promise.resolve();
  lost.feed.mockRejectedValueOnce(new Error('worker failure'));
  lost.local.feed(Float32Array.of(0.1));
  await Promise.resolve();
  expect(lost.unavailable).toHaveBeenCalledOnce();
  const offline = vi.fn();
  vi.mocked(borrowModel).mockRejectedValueOnce(new Error('offline'));
  localCaptions(vi.fn(), offline);
  await Promise.resolve();
  expect(offline).toHaveBeenCalledOnce();
});
