import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { VoiceClip } from '../src/ui/VoiceClip';

// Exercise the browser fallback with the real worklet wiring, PCM encoder and WAV writer.
vi.mock('../src/lib/browser-wasm', () => ({ loadAudioModule: async () => undefined }));

const container = document.createElement('section');
afterEach(() => {
  act(() => render(null, container));
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mount() {
  vi.useFakeTimers();
  const ready = vi.fn<(blob: Blob) => void>();
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const getUserMedia = vi.fn(async () => stream);
  const close = vi.fn(async () => {});
  const connect = vi.fn();
  const port = { postMessage: vi.fn(), close: vi.fn(), onmessage: vi.fn() };
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal(
    'AudioContext',
    class {
      audioWorklet = { addModule: async () => {} };
      resume = async () => {};
      close = close;
      createMediaStreamSource = () => ({ connect });
    },
  );
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      port = port;
      connect = vi.fn();
      disconnect = vi.fn();
    },
  );
  document.body.append(container);
  act(() => render(<VoiceClip ready={ready} />, container));
  const start = () =>
    act(async () => {
      container.querySelector('button')!.click();
      await vi.advanceTimersByTimeAsync(0);
    });
  return { ready, track, stream, getUserMedia, close, connect, port, start };
}

it('releases a late permission grant without connecting the mic after close', async () => {
  const { ready, track, stream, getUserMedia, close, connect, start } = mount();
  let grant!: () => void;
  getUserMedia.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = () => resolve(stream);
      }),
  );
  expect(getUserMedia).not.toHaveBeenCalled();
  await start();
  act(() => render(null, container));
  expect(close).toHaveBeenCalledOnce();
  grant();
  await Promise.resolve();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(connect).not.toHaveBeenCalled();
  expect(ready).not.toHaveBeenCalled();
});

it('discards buffered speech on pagehide even if another frame or ended event arrives', async () => {
  const { ready, track, close, port, start } = mount();
  await start();
  const frame = { data: new Float32Array(1600) };
  act(() => {
    port.onmessage(frame);
    window.dispatchEvent(new Event('pagehide'));
    port.onmessage(frame);
    track.dispatchEvent(new Event('ended'));
    vi.advanceTimersByTime(60000);
  });
  expect(port.postMessage).toHaveBeenCalledWith('discard');
  expect(port.close).toHaveBeenCalledOnce();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(ready).not.toHaveBeenCalled();
});

it('stops after one minute even if frames stall and saves only the PCM received', async () => {
  const { ready, track, close, port, start } = mount();
  await start();
  act(() => {
    port.onmessage({ data: new Float32Array(1600) });
    vi.advanceTimersByTime(59999);
  });
  expect(ready).not.toHaveBeenCalled();
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(ready).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'audio/wav', size: 44 + 1600 * 2 }));
  expect(track.stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it('closes the audio context on permission denial and offers a retry', async () => {
  const { ready, getUserMedia, close, start } = mount();
  getUserMedia.mockRejectedValueOnce(new Error('denied'));
  await start();
  expect(close).toHaveBeenCalledOnce();
  expect(ready).not.toHaveBeenCalled();
  expect(container.querySelector('[role=alert]')?.textContent).toContain('ตรวจสิทธิ์ไมค์');
  expect(container.querySelector('button')?.textContent).toBe('เริ่มอัดเสียง');
});
