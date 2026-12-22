import { signal } from '@preact/signals';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalMedia, mediaKinds } from '../src/lib/media';
import { MediaPrivacy } from '../src/lib/media-privacy';
import { autoPip, closePip, openPip, pipOpen, togglePip } from '../src/ui/PipPopup';

type Handler = () => void;
const handlers = new Map<string, Handler | null>();
const micActive = vi.fn();
const cameraActive = vi.fn();
const requestWindow = vi.fn();
const api = { requestWindow, window: null as Window | null };
let media: LocalMedia;
let privacy: MediaPrivacy;
const props = () =>
  ({
    media,
    privacy,
    house: { roster: signal([{ uid: 'b', name: 'ต้น', sid: 2, look: DEFAULT_LOOK }]) },
    houseName: 'บ้านทดสอบ',
    mesh: { speaking: signal(new Set()) },
    self: { uid: 'a', name: 'ฟ้า', look: DEFAULT_LOOK },
    hearing: { nearby: signal([2]), inCall: signal(false) },
  }) as unknown as Parameters<typeof openPip>[0];

function fakeWindow() {
  const pip = Object.assign(new EventTarget(), {
    document: document.implementation.createHTMLDocument(),
    setInterval: vi.fn(window.setInterval.bind(window)),
    clearInterval: vi.fn(window.clearInterval.bind(window)),
    close: vi.fn(() => {
      api.window = null;
      pip.dispatchEvent(new Event('pagehide'));
    }),
  });
  requestWindow.mockImplementation(async () => {
    api.window = pip as unknown as Window;
    return pip;
  });
  return pip;
}

beforeEach(() => {
  handlers.clear();
  vi.clearAllMocks();
  requestWindow.mockReset().mockRejectedValue(new Error('PiP was not granted'));
  media = new LocalMedia();
  privacy = new MediaPrivacy(media);
  vi.stubGlobal('documentPictureInPicture', api);
  vi.stubGlobal('navigator', {
    mediaSession: {
      setActionHandler: (name: string, fn: Handler | null) => handlers.set(name, fn),
      setMicrophoneActive: micActive,
      setCameraActive: cameraActive,
    },
  });
});
afterEach(() => {
  closePip();
  media.stopAll();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('reports real mic and camera changes to the browser, and releases both handlers on exit', () => {
  const stop = autoPip(props);
  expect(typeof handlers.get('enterpictureinpicture')).toBe('function');
  expect(micActive).toHaveBeenLastCalledWith(false);
  expect(cameraActive).toHaveBeenLastCalledWith(false);
  media.mic.value = true;
  expect(micActive).toHaveBeenLastCalledWith(true);
  media.mic.value = false;
  media.cam.value = true;
  expect(micActive).toHaveBeenLastCalledWith(false);
  expect(cameraActive).toHaveBeenLastCalledWith(true);
  stop();
  expect(cameraActive).toHaveBeenLastCalledWith(false);
  expect(handlers.get('enterpictureinpicture')).toBeNull();
  expect(handlers.get('togglemicrophone')).toBeNull();
});

it.each(mediaKinds)('opens immediately inside the browser gesture if only %s is on', (kind) => {
  const stop = autoPip(props);
  handlers.get('enterpictureinpicture')!();
  expect(requestWindow).not.toHaveBeenCalled();
  media[kind].value = true;
  handlers.get('enterpictureinpicture')!();
  expect(requestWindow).toHaveBeenCalledTimes(1);
  expect(micActive).toHaveBeenLastCalledWith(kind === 'mic');
  expect(cameraActive).toHaveBeenLastCalledWith(kind === 'cam');
  stop();
});

it('does nothing in a browser without the window API or the media session', () => {
  vi.stubGlobal('documentPictureInPicture', undefined);
  autoPip(props)();
  expect(handlers.size).toBe(0);
});

it('can open manually when idle, with no automatic activation or dismissal', async () => {
  const pip = fakeWindow();
  const stop = autoPip(props);
  await act(async () => {
    await togglePip(props());
  });
  expect(pip.document.body.textContent).toContain('คุยอยู่ด้วย 1 คน');
  expect(pip.document.body.textContent).toContain('เปิดไมค์');
  expect(pip.setInterval).not.toHaveBeenCalled();
  expect(mediaKinds.map((kind) => media[kind].value)).toEqual([false, false, false]);
  await act(() => {
    media.cam.value = true;
  });
  handlers.get('enterpictureinpicture')!();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(pipOpen.value).toBe(true);
  await act(async () => {
    await togglePip(props());
  });
  expect(pipOpen.value).toBe(false);
  expect(pip.clearInterval).toHaveBeenCalledOnce();
  stop();
});

it('shows duration by device and can stop one or all without opening another device', async () => {
  const pip = fakeWindow();
  const root = pip.document.body;
  const button = (name: string) => root.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!;
  const since = 100_000;
  const now = vi.spyOn(Date, 'now').mockReturnValue(since);
  vi.spyOn(media, 'startedAt').mockImplementation((kind) => since - { mic: 61000, cam: 4000, share: 30000 }[kind]);
  const stopAll = vi.spyOn(media, 'stopBroadcast');
  const releaseMic = vi.spyOn(media, 'releaseMic');
  for (const kind of mediaKinds) media[kind].value = true;
  await act(async () => {
    await openPip(props());
  });
  expect(button('ปิดไมค์').textContent).toContain('01:01');
  expect(button('ปิดกล้อง').textContent).toContain('00:04');
  expect(button('หยุดแชร์จอ').textContent).toContain('00:30');
  now.mockReturnValue(since + 2000);
  await act(() => {
    (pip.setInterval.mock.calls[0]![0] as Handler)();
  });
  expect(button('ปิดไมค์').textContent).toContain('01:03');
  await act(() => button('ปิดกล้อง').click());
  expect(mediaKinds.map((kind) => media[kind].value)).toEqual([true, false, true]);
  await act(() => button('หยุดแชร์จอ').click());
  expect(mediaKinds.map((kind) => media[kind].value)).toEqual([true, false, false]);
  await act(() => button('ปิดไมค์').click());
  expect(media.mic.value).toBe(false);
  // muted only: letting the capture go would cut other voices when it opens again
  expect(releaseMic).not.toHaveBeenCalled();
  expect(pip.clearInterval).toHaveBeenCalledOnce();
  await act(() => {
    for (const kind of mediaKinds) media[kind].value = true;
  });
  await act(() => root.querySelector<HTMLButtonElement>('.pipb-stop-all')!.click());
  expect(stopAll).toHaveBeenCalledOnce();
  expect(mediaKinds.map((kind) => media[kind].value)).toEqual([false, false, false]);
  expect(pip.clearInterval).toHaveBeenCalledTimes(2);
});

it('responds to the active privacy countdown from the mini window and closes it on tab return', async () => {
  const pip = fakeWindow();
  const root = pip.document.body;
  const acknowledge = vi.spyOn(privacy, 'acknowledge');
  const stop = autoPip(props);
  media.cam.value = true;
  await act(async () => {
    handlers.get('enterpictureinpicture')!();
  });
  expect(pipOpen.value).toBe(true);
  const warn = () =>
    act(() => {
      privacy.reminder.value = { reason: 'idle', text: 'ยังอยู่ไหม', deadline: Date.now() + 30_000, until: 0 };
    });
  await warn();
  expect(root.querySelector('[role="timer"]')?.textContent).toContain('จะปิดทั้งหมดใน 30 วินาที');
  const action = (text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text)!;
  await act(() => action('ยังใช้งานอยู่').click());
  expect(acknowledge).toHaveBeenCalledWith();
  expect(privacy.reminder.value).toBeNull();
  await warn();
  await act(() => action('เตือนอีก 5 นาที').click());
  expect(acknowledge).toHaveBeenCalledWith(true);
  expect(privacy.reminder.value).toBeNull();
  expect(media.cam.value).toBe(true);
  await act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(pipOpen.value).toBe(false);
  expect(pip.clearInterval).toHaveBeenCalledOnce();
  stop();
});

it('cancels a pending window on house exit', async () => {
  const pip = fakeWindow();
  requestWindow.mockResolvedValueOnce(pip);
  const pending = openPip(props());
  closePip();
  expect(await pending).toBe(false);
  expect(pip.close).toHaveBeenCalledOnce();
  expect(pipOpen.value).toBe(false);
});
