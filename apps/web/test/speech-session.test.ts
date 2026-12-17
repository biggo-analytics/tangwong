import type { Recognizer } from '@paxalabs/poopeyasr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MicInput } from '../src/lib/media';
import { borrowModel, dictate } from '../src/lib/speech-session';
import { listenForTurn, prepareSpeech } from '../src/lib/standup-speech';

vi.mock('../src/lib/standup-speech', () => ({ listenForTurn: vi.fn(), prepareSpeech: vi.fn() }));

const model = { dispose: vi.fn() } as unknown as Recognizer;
const call = { track: { stop: vi.fn() }, context: { close: vi.fn() }, source: {} } as unknown as MicInput;
const turn = { stop: vi.fn(), discard: vi.fn() };
const listen = vi.mocked(listenForTurn);
const load = vi.mocked(prepareSpeech);

beforeEach(() => {
  vi.useFakeTimers();
  listen.mockReturnValue(turn);
  load.mockResolvedValue(model);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function privateMic() {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
  const stream = { getTracks: () => tracks, getAudioTracks: () => tracks };
  const getUserMedia = vi.fn(async () => stream);
  const source = {};
  const createMediaStreamSource = vi.fn(() => source);
  const close = vi.fn(async () => {});
  const resume = vi.fn(async () => {});
  class Context {
    resume = resume;
    close = close;
    createMediaStreamSource = createMediaStreamSource;
  }
  vi.stubGlobal('AudioContext', Context);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  return { tracks, stream, getUserMedia, source, createMediaStreamSource, close, resume };
}

it('shares an in-flight model across tools and disposes it only after the last release', async () => {
  const progress = vi.fn();
  const [meeting, desk] = await Promise.all([borrowModel(progress), borrowModel(vi.fn())]);
  expect(meeting.model).toBe(desk.model);
  meeting.release();
  const work = await borrowModel(vi.fn());
  expect(load).toHaveBeenCalledExactlyOnceWith(progress);
  desk.release();
  expect(model.dispose).not.toHaveBeenCalled();
  work.release();
  expect(model.dispose).toHaveBeenCalledOnce();
  const next = await borrowModel(vi.fn());
  expect(load).toHaveBeenCalledTimes(2);
  next.release();
});

it('lets every borrower retry after one failed shared download', async () => {
  const error = new Error('offline');
  load.mockRejectedValueOnce(error);
  const attempts = await Promise.allSettled([borrowModel(vi.fn()), borrowModel(vi.fn())]);
  expect(attempts).toEqual(Array(2).fill({ status: 'rejected', reason: error }));
  expect(load).toHaveBeenCalledOnce();
  const retry = await borrowModel(vi.fn());
  retry.release();
  expect(model.dispose).toHaveBeenCalledOnce();
});

it('keeps the meeting mic alive and exclusive until the final transcript is delivered', () => {
  const mic = privateMic();
  const text = vi.fn();
  const end = vi.fn();
  const meeting = dictate(model, call, text, end)!;
  expect(listen).toHaveBeenCalledExactlyOnceWith(model, call, text, expect.any(Function));
  meeting.stop();
  expect(turn.stop).toHaveBeenCalledOnce();
  expect(dictate(model, 'private', text, end)).toBeNull();
  expect(mic.getUserMedia).not.toHaveBeenCalled();
  const [, , deliver, finish] = listen.mock.calls[0]!;
  deliver('เสร็จแล้ว');
  finish(false);
  expect(text).toHaveBeenCalledExactlyOnceWith('เสร็จแล้ว');
  expect(end).toHaveBeenCalledExactlyOnceWith(false);
  const next = dictate(model, call, text, end)!;
  finish(true);
  expect(dictate(model, call, text, end)).toBeNull();
  next.discard();
  expect(turn.discard).toHaveBeenCalledOnce();
  expect(end).toHaveBeenCalledOnce();
  expect(call.track.stop).not.toHaveBeenCalled();
  expect(call.context.close).not.toHaveBeenCalled();
});

it('uses an audio-only private stream and stops all tracks before the recognizer finishes', async () => {
  const mic = privateMic();
  const end = vi.fn();
  const desk = dictate(model, 'private', vi.fn(), end)!;
  expect(dictate(model, call, vi.fn(), end)).toBeNull();
  await vi.advanceTimersByTimeAsync(0);
  expect(mic.getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true });
  expect(mic.resume).toHaveBeenCalledOnce();
  expect(mic.createMediaStreamSource).toHaveBeenCalledExactlyOnceWith(mic.stream);
  const [, input, , finish] = listen.mock.calls[0]!;
  expect(input.track).toBe(mic.tracks[0]);
  expect(input.context).toBeInstanceOf(AudioContext);
  expect(input.source).toBe(mic.source);
  desk.stop();
  expect(turn.stop).toHaveBeenCalledOnce();
  for (const track of mic.tracks) expect(track.stop).toHaveBeenCalled();
  expect(end).not.toHaveBeenCalled();
  finish(false);
  expect(end).toHaveBeenCalledExactlyOnceWith(false);
  expect(mic.close).toHaveBeenCalledOnce();
});

it.each(['discard', 'stop'] as const)('releases late microphone permission after %s', async (action) => {
  const mic = privateMic();
  const end = vi.fn();
  // getUserMedia resolves on the next microtask, after the user has closed or stopped the draft.
  dictate(model, 'private', vi.fn(), end)![action]();
  expect(mic.getUserMedia).toHaveBeenCalledOnce();
  expect(mic.close).toHaveBeenCalledOnce();
  const meeting = dictate(model, call, vi.fn(), vi.fn())!;
  await vi.advanceTimersByTimeAsync(0);
  expect(mic.createMediaStreamSource).not.toHaveBeenCalled();
  for (const track of mic.tracks) expect(track.stop).toHaveBeenCalledOnce();
  expect(listen).toHaveBeenCalledOnce();
  expect(listen.mock.calls[0]![1]).toBe(call);
  if (action === 'stop') expect(end).toHaveBeenCalledExactlyOnceWith(false);
  else expect(end).not.toHaveBeenCalled();
  meeting.discard();
});

it('silently discards private capture and ignores callbacks after the draft unmounts', async () => {
  const mic = privateMic();
  const end = vi.fn();
  const desk = dictate(model, 'private', vi.fn(), end)!;
  await vi.advanceTimersByTimeAsync(0);
  desk.discard();
  listen.mock.calls[0]![3](true);
  expect(turn.discard).toHaveBeenCalledOnce();
  expect(end).not.toHaveBeenCalled();
  for (const track of mic.tracks) expect(track.stop).toHaveBeenCalledOnce();
  expect(mic.close).toHaveBeenCalledOnce();
});

it.each(['permission', 'source', 'recognizer'])('cleans up and unlocks dictation on %s failure', async (failure) => {
  const mic = privateMic();
  const end = vi.fn();
  const error = new Error(failure);
  mic.close.mockRejectedValueOnce(error);
  if (failure === 'permission') mic.getUserMedia.mockRejectedValueOnce(error);
  if (failure === 'source')
    mic.createMediaStreamSource.mockImplementationOnce(() => {
      throw error;
    });
  dictate(model, 'private', vi.fn(), end);
  await vi.advanceTimersByTimeAsync(0);
  if (failure === 'recognizer') listen.mock.calls[0]![3](true);
  expect(end).toHaveBeenCalledExactlyOnceWith(true);
  expect(mic.close).toHaveBeenCalledOnce();
  for (const track of mic.tracks) expect(track.stop).toHaveBeenCalledTimes(failure === 'permission' ? 0 : 1);
  dictate(model, call, vi.fn(), vi.fn())!.discard();
});
