import { afterEach, expect, it, vi } from 'vitest';
import type { LocalMedia } from '../src/lib/media';
import type { Mesh } from '../src/lib/rtc';
import { mountVoiceCheck, voiceCheckOn } from '../src/lib/voicecheck';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.removeItem('tw-voicecheck');
});

it('persists an explicit opt-in, accepts opt-out and stays off if storage is blocked', () => {
  const location = { search: '?voicecheck=1' };
  vi.stubGlobal('location', location);
  expect(voiceCheckOn()).toBe(true);
  location.search = '';
  expect(voiceCheckOn()).toBe(true);
  location.search = '?voicecheck=0';
  expect(voiceCheckOn()).toBe(false);
  vi.stubGlobal('localStorage', undefined);
  location.search = '?voicecheck=1';
  expect(voiceCheckOn()).toBe(false);
});

it('reports stalled audio and microphone state while enabled, then stops polling on unmount', async () => {
  vi.useFakeTimers();
  const check = vi.fn().mockResolvedValue([
    {
      sid: 2,
      state: 'connected',
      ice: 'completed',
      bytes: 10,
      energy: 1,
      paused: true,
      muted: true,
      volume: 0.5,
      sending: true,
      path: 'relay',
    },
  ]);
  const mesh = { check } as unknown as Mesh;
  const media = {
    rawTrack: { readyState: 'live', enabled: false, muted: true },
    mic: { value: false },
  } as unknown as LocalMedia;
  mountVoiceCheck(mesh, media)();
  expect(check).not.toHaveBeenCalled();
  localStorage.setItem('tw-voicecheck', '1');
  const stop = mountVoiceCheck(mesh, media);
  await vi.advanceTimersByTimeAsync(0);
  const box = document.querySelector('.voice-check');
  expect(box?.textContent).toContain('mic=live,off,MUTED');
  expect(box?.textContent).toContain('rx=10+');
  await vi.advanceTimersByTimeAsync(2000);
  expect(box?.textContent).toContain('rx=10= e=1 PAUSED mute vol=0.50');
  stop();
  await vi.advanceTimersByTimeAsync(4000);
  expect(check).toHaveBeenCalledTimes(2);
  expect(document.querySelector('.voice-check')).toBeNull();
  expect('__voiceCheck' in window).toBe(false);
});
