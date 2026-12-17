import { signal } from '@preact/signals';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { autoPip } from '../src/ui/PipPopup';

type Handler = () => void;
const handlers = new Map<string, Handler | null>();
const micActive = vi.fn();
const requestWindow = vi.fn();
const mic = signal(false);
// only what autoPip reads: the mic signal (the rest of the props is used after the window opens)
const props = () => ({ media: { mic, setMic: vi.fn() } }) as never;

beforeEach(() => {
  handlers.clear();
  micActive.mockClear();
  requestWindow.mockReset().mockRejectedValue(new Error('stop here: only the call itself is checked'));
  mic.value = false;
  vi.stubGlobal('documentPictureInPicture', { requestWindow, window: null });
  vi.stubGlobal('navigator', {
    mediaSession: {
      setActionHandler: (name: string, fn: Handler | null) => handlers.set(name, fn),
      setMicrophoneActive: micActive,
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

it('registers the automatic window and tells Chrome whether the mic is live, every time it changes', () => {
  const stop = autoPip(props, () => mic.value);
  expect(typeof handlers.get('enterpictureinpicture')).toBe('function');
  expect(micActive).toHaveBeenLastCalledWith(false);
  mic.value = true;
  expect(micActive).toHaveBeenLastCalledWith(true);
  mic.value = false;
  expect(micActive).toHaveBeenLastCalledWith(false);
  stop();
  expect(handlers.get('enterpictureinpicture')).toBeNull();
});

it('opens the window inside the handler itself (no await first, or Chrome refuses it) and only with the mic on', () => {
  autoPip(props, () => mic.value);
  handlers.get('enterpictureinpicture')!();
  expect(requestWindow).not.toHaveBeenCalled();
  mic.value = true;
  handlers.get('enterpictureinpicture')!();
  expect(requestWindow).toHaveBeenCalledTimes(1);
});

it('does nothing in a browser without the window API or the media session', () => {
  vi.stubGlobal('documentPictureInPicture', undefined);
  autoPip(props, () => true)();
  expect(handlers.size).toBe(0);
});
