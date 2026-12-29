import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { LocalMedia, type MicInput } from '../src/lib/media';
import { localCaptions } from '../src/lib/meeting-captions';
import { startCapture } from '../src/lib/meeting-capture';
import { MeetingCapture } from '../src/ui/MeetingCapture';

vi.mock('../src/lib/meeting-captions', () => ({ localCaptions: vi.fn() }));
vi.mock('../src/lib/meeting-capture', () => ({ startCapture: vi.fn() }));

const start = vi.mocked(startCapture);
const host = document.createElement('div');
const input = { track: { readyState: 'live' } } as unknown as MicInput;
let house: HouseSession;
let media: LocalMedia;

const show = (room: string | null = 'meet', privateCall = false) =>
  act(() => render(<MeetingCapture house={house} media={media} room={room} privateCall={privateCall} />, host));
const badge = () => host.querySelector('[role=status]');
const unmount = () => act(() => render(null, host));
const capture = (i = 0) => start.mock.results[i]!.value!;
const fail = (i = 0) =>
  act(() => {
    const [, , , onError, onDone] = start.mock.calls[i]!;
    onDone!();
    onError();
  });

beforeEach(() => {
  vi.useFakeTimers();
  house = new HouseSession('home', 'member');
  house.status.value = 'open';
  house.speechEnabled.value = true;
  house.sid.value = 5;
  vi.spyOn(house, 'submitSpeech').mockResolvedValue(undefined);
  media = new LocalMedia();
  media.mic.value = true;
  media.micInput.value = input;
  start.mockImplementation(() => ({ stop: vi.fn(), discard: vi.fn() }));
});

afterEach(() => {
  unmount();
  house.close();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('requires an enabled live meeting session, and explains when the mic is off or unavailable', () => {
  show(null);
  expect(badge()).toBeNull();
  house.speechEnabled.value = false;
  show();
  expect(badge()).toBeNull();
  act(() => {
    house.speechEnabled.value = true;
    house.sid.value = 0;
  });
  expect(badge()).toBeNull();
  act(() => {
    house.sid.value = 7;
    media.mic.value = false;
  });
  expect(badge()?.textContent).toContain('ปิดไมค์อยู่');
  act(() => {
    media.micInput.value = null;
    media.mic.value = true;
  });
  expect(badge()?.textContent).toContain('รอไมค์');
  expect(start).not.toHaveBeenCalled();
  act(() => {
    media.micInput.value = input;
  });
  expect(badge()?.textContent).toContain('ถอดเสียงบนคลาวด์');
  expect(badge()?.getAttribute('data-live')).toBe('true');
  act(() => {
    media.pushToTalk.value = true;
  });
  expect(badge()?.textContent).toContain('เมื่อกดพูด');
  expect(start).toHaveBeenCalledOnce();
});

it('forwards timestamps with the correct session and drains only on mic changes', async () => {
  show();
  const signal = new AbortController().signal;
  const pcm = new ArrayBuffer(3200);
  act(() => {
    media.mic.value = false;
  });
  expect(capture().stop).toHaveBeenCalledOnce();
  expect(capture().discard).not.toHaveBeenCalled();
  await start.mock.calls[0]![2](pcm, signal, 1000);
  expect(house.submitSpeech).toHaveBeenCalledExactlyOnceWith('meet', 5, pcm, signal, 1000);
  start.mock.calls[0]![4]!(); // the final submission has completed
  act(() => {
    media.mic.value = true;
  });
  const replacement = { ...input };
  act(() => {
    media.micInput.value = replacement;
  });
  expect(capture(1).stop).toHaveBeenCalledOnce();
  expect(start.mock.calls[2]![0]).toBe(replacement);
  show('rm2');
  expect(capture().discard).not.toHaveBeenCalled();
  expect(capture(1).discard).toHaveBeenCalledOnce();
  expect(capture(2).discard).toHaveBeenCalledOnce();
  expect(capture(2).stop).not.toHaveBeenCalled();
  await start.mock.calls[3]![2](pcm, signal, 2000);
  expect(house.submitSpeech).toHaveBeenLastCalledWith('rm2', 5, pcm, signal, 2000);
  unmount();
  expect(capture(3).discard).toHaveBeenCalledOnce();
});

it('revokes live and draining audio for private calls, offline transitions, rejoining, disabling and leaving', () => {
  show();
  act(() => {
    media.mic.value = false;
  });
  show('meet', true);
  expect(capture().discard).toHaveBeenCalledOnce();
  act(() => {
    media.mic.value = true;
  });
  expect(badge()?.textContent).toContain('พักระหว่างคอล');
  expect(start).toHaveBeenCalledOnce();
  show();
  act(() => {
    house.status.value = 'retrying';
  });
  expect(capture(1).discard).toHaveBeenCalledOnce();
  expect(badge()).toBeNull();
  act(() => {
    house.status.value = 'open';
  });
  act(() => {
    house.sid.value++;
  });
  expect(capture(2).discard).toHaveBeenCalledOnce();
  act(() => {
    house.speechEnabled.value = false;
  });
  expect(capture(3).discard).toHaveBeenCalledOnce();
  act(() => {
    house.speechEnabled.value = true;
  });
  show(null);
  expect(capture(4).discard).toHaveBeenCalledOnce();
  expect(start).toHaveBeenCalledTimes(5);
});

it('shows failures, retries only in the chosen mode, and cancels stale callbacks', async () => {
  show();
  act(() => {
    house.speechMode.value = 'local';
  });
  expect(capture().discard).toHaveBeenCalledOnce();
  expect(badge()?.textContent).toContain('ถอดเสียงในเครื่อง');
  fail(1);
  expect(badge()?.textContent).toContain('ลองใหม่');
  expect(badge()?.getAttribute('data-live')).toBe('false');
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(start.mock.calls.map((args) => args[1])).toEqual(['cloud', 'local', 'local']);
  expect(badge()?.textContent).toContain('คนในห้องอ่านได้');
  const signal = new AbortController().signal;
  await start.mock.calls[2]![2]('สวัสดี', signal, 123);
  expect(house.submitSpeech).toHaveBeenCalledExactlyOnceWith('meet', 5, 'สวัสดี', signal, 123);
  fail(2);
  show(null);
  fail(2);
  act(() => {
    vi.advanceTimersByTime(15000);
  });
  expect(start).toHaveBeenCalledTimes(3);
});

it('stops retrying cloud audio after a quota response and allows local recognition', async () => {
  show();
  vi.mocked(house.submitSpeech).mockRejectedValueOnce(new Error('speech_quota'));
  const submit = start.mock.calls[0]![2];
  await act(async () => {
    await expect(submit(new ArrayBuffer(3200), new AbortController().signal, 1000)).rejects.toThrow('speech_quota');
  });
  fail();
  act(() => {
    vi.advanceTimersByTime(15000);
  });
  expect(badge()?.textContent).toContain('ไม่มีนาทีคงเหลือ');
  expect(badge()?.getAttribute('data-live')).toBe('false');
  expect(start).toHaveBeenCalledOnce();
  act(() => {
    house.speechMode.value = 'local';
  });
  expect(badge()?.textContent).toContain('ในเครื่อง');
  expect(start).toHaveBeenCalledTimes(2);
});

it('only opens a local preview when requested and clears both captions on a private call', () => {
  const local = { stop: vi.fn(), feed: vi.fn() };
  const captions = vi.mocked(localCaptions).mockReturnValue(local);
  show();
  expect(captions).not.toHaveBeenCalled();
  act(() => {
    house.liveCaptions.value = true;
  });
  expect(start).toHaveBeenCalledOnce();
  expect(captions).toHaveBeenCalledOnce();
  const data = Float32Array.of(0.3);
  start.mock.calls[0]![5]!(data);
  expect(local.feed).toHaveBeenCalledWith(data);
  act(() => {
    captions.mock.calls[0]![0]('คำพูดสด');
    house.liveLine.value = { id: 1, uid: 'other', name: 'เพื่อน', text: 'คำพูดจริง', at: Date.now() };
  });
  expect(host.textContent).toContain('คำพูดสด');
  expect(host.textContent).toContain('คำพูดจริง');
  expect(house.submitSpeech).not.toHaveBeenCalled();
  show('meet', true);
  expect(host.textContent).not.toContain('คำพูด');
  expect(local.stop).toHaveBeenCalledOnce();
  expect(house.liveLine.value).toBeNull();
  act(() => {
    house.liveLine.value = { id: 2, uid: 'other', name: 'เพื่อน', text: 'คำพูดระหว่างคอล', at: Date.now() };
  });
  show();
  expect(host.textContent).not.toContain('คำพูดระหว่างคอล');
  act(() => {
    house.liveLine.value = { id: 3, uid: 'other', name: 'เพื่อน', text: 'หลังคอล', at: Date.now() };
  });
  expect(host.textContent).toContain('หลังคอล');
  act(() => {
    vi.advanceTimersByTime(6501);
  });
  expect(host.textContent).not.toContain('หลังคอล');
});

it('shows private microphone hints, clears stale feedback and preserves mute and call status', () => {
  show();
  const hint = start.mock.calls[0]![6]!;
  act(() => hint('low'));
  expect(badge()?.textContent).toContain('ลองเข้าใกล้ไมค์');
  act(() => hint('clipping'));
  expect(badge()?.textContent).toContain('ลองถอยจากไมค์');
  act(() => hint('ok'));
  expect(badge()?.textContent).toContain('คนในห้องอ่านได้');
  act(() => hint('no-signal'));
  expect(badge()?.textContent).toContain('ลองเช็กไมค์');
  act(() => {
    media.pushToTalk.value = true;
  });
  expect(badge()?.textContent).toContain('เมื่อกดพูด');
  act(() => {
    media.pushToTalk.value = false;
    media.micInput.value = { ...input };
  });
  act(() => hint('low'));
  expect(badge()?.textContent).toContain('คนในห้องอ่านได้');
  show('meet', true);
  act(() => start.mock.calls[1]![6]!('low'));
  expect(badge()?.textContent).toContain('พักระหว่างคอล');
  show();
  expect(badge()?.textContent).toContain('คนในห้องอ่านได้');
  expect(house.submitSpeech).not.toHaveBeenCalled();
  expect(house.missingSpeech.value).toBe(false);
});
