import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { Video } from '../src/ui/common';

const host = document.createElement('div');
const stream = () => document.createElement('canvas').captureStream();
const unmute = (s: MediaStream) => s.getVideoTracks()[0]!.dispatchEvent(new Event('unmute'));
const visibility = () => document.dispatchEvent(new Event('visibilitychange'));

function show(source: MediaStream | null) {
  document.body.append(host);
  act(() => render(<Video stream={source} />, host));
  return host.querySelector('video')!;
}

afterEach(() => {
  act(() => render(null, host));
  host.remove();
  vi.restoreAllMocks();
});

it('retries paused muted video when the tab returns or its track unmutes', () => {
  const source = stream();
  const video = show(source);
  const play = vi.spyOn(video, 'play');
  expect(video.paused).toBe(false);
  visibility();
  expect(play).not.toHaveBeenCalled();

  video.pause();
  const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  visibility();
  unmute(source);
  expect(play).not.toHaveBeenCalled();
  state.mockReturnValue('visible');
  play.mockRejectedValueOnce(new Error('Playback blocked'));
  visibility();
  expect(play).toHaveBeenCalledOnce();
  unmute(source);
  expect(video.paused).toBe(false);
  expect(video.srcObject).toBe(source);
});

it('leaves audible video, disabled autoplay and replaced sources alone', () => {
  const source = stream();
  const video = show(source);
  const play = vi.spyOn(video, 'play');
  video.pause();
  video.muted = false;
  visibility();
  video.muted = true;
  video.autoplay = false;
  unmute(source);
  video.autoplay = true;
  video.srcObject = stream();
  unmute(source);
  expect(play).not.toHaveBeenCalled();
});

it('stops listening when a stream changes or the video unmounts', () => {
  const first = stream();
  const second = stream();
  show(first);
  const video = show(second);
  video.pause();
  const play = vi.spyOn(video, 'play');
  unmute(first);
  act(() => render(null, host));
  unmute(second);
  visibility();
  expect(play).not.toHaveBeenCalled();
});
