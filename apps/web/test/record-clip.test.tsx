import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RecordClip } from '../src/ui/RecordClip';

const container = document.createElement('section');
const stop = vi.fn();
const attach = vi.fn(() => true);
const stream = { getTracks: () => [{ stop, addEventListener: vi.fn() }] };
const screen = vi.fn(async () => stream);
const mic = vi.fn(async () => stream);
const recorderStarted = vi.fn();
const click = (name: string) =>
  act(async () => {
    [...document.querySelectorAll('button')].find((b) => b.textContent === name)!.click();
    await Promise.resolve();
  });
class Recorder {
  static isTypeSupported() {
    return true;
  }
  state = 'inactive';
  ondataavailable?: (e: { data: Blob }) => void;
  onstop?: () => void;
  start() {
    this.state = 'recording';
    recorderStarted();
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['recording']) });
    this.onstop?.();
  }
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('MediaRecorder', Recorder);
  vi.stubGlobal('MediaStream', class {});
  vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia: screen, getUserMedia: mic } });
  document.body.append(container);
  act(() => render(<RecordClip attach={attach} close={() => {}} />, container));
});
afterEach(() => {
  act(() => render(null, container));
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('does not open devices before a click and releases the screen when microphone access is denied', async () => {
  expect(screen).not.toHaveBeenCalled();
  mic.mockRejectedValueOnce(new Error('denied'));
  await click('เริ่มอัด');
  expect(stop).toHaveBeenCalledOnce();
  expect(document.querySelector('[role=alert]')?.textContent).toContain('เริ่มอัดไม่ได้');
  expect(recorderStarted).not.toHaveBeenCalled();
  expect(attach).not.toHaveBeenCalled();
});
it('releases a capture permission granted after the composer was closed', async () => {
  let grant!: () => void;
  screen.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = () => resolve(stream);
      }),
  );
  await click('เริ่มอัด');
  act(() => render(null, container));
  await act(async () => {
    grant();
    await Promise.resolve();
  });
  expect(stop).toHaveBeenCalledOnce();
  expect(mic).not.toHaveBeenCalled();
  expect(recorderStarted).not.toHaveBeenCalled();
});
it('stops at a minute, previews and requires an explicit decision to attach', async () => {
  await click('เริ่มอัด');
  expect(recorderStarted).toHaveBeenCalledOnce();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60000);
  });
  expect(stop).toHaveBeenCalled();
  expect(attach).not.toHaveBeenCalled();
  await click('แนบคลิป');
  expect(attach).toHaveBeenCalledWith(expect.objectContaining({ type: 'video/webm', size: 9 }));
});
