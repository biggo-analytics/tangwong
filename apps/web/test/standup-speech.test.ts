import type { Recognizer, Transcript } from '@paxalabs/poopeyasr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MicInput } from '../src/lib/media';
import { listenForTurn, prepareSpeech } from '../src/lib/standup-speech';

const load = vi.hoisted(() => vi.fn());
const audio = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/browser-wasm', () => ({ loadAudioModule: audio }));
vi.mock('@paxalabs/poopeyasr', () => ({ load }));

beforeEach(() => {
  vi.useFakeTimers();
  audio.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const transcript = (text: string): Transcript => ({ text, words: [], syllables: [] });
function mic() {
  const track = Object.assign(new EventTarget(), { readyState: 'live', enabled: true, muted: false, stop: vi.fn() });
  const options: AudioWorkletNodeOptions[] = [];
  const port = { close: vi.fn(), postMessage: vi.fn(), onmessage: vi.fn() };
  const input = { connect: vi.fn(), disconnect: vi.fn() };
  const context = {
    close: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    audioWorklet: { addModule: vi.fn(async () => {}) },
  };
  let node: { onprocessorerror: () => void };
  vi.stubGlobal(
    'AudioWorkletNode',
    class FakeWorklet {
      port = port;
      connect = vi.fn();
      disconnect = vi.fn();
      onprocessorerror = vi.fn();
      constructor(_ctx: unknown, _name: string, opts: AudioWorkletNodeOptions) {
        options.push(opts);
        node = this;
      }
    },
  );
  const stream = {
    feed: vi.fn(async () => transcript('รายงาน')),
    finish: vi.fn(async () => transcript('รายงานวันนี้')),
    close: vi.fn(),
  };
  const model: Pick<Recognizer, 'stream'> = { stream: vi.fn(() => stream) };
  const text = vi.fn();
  const end = vi.fn();
  const session = listenForTurn(model, { track, context, source: input } as unknown as MicInput, text, end);
  return {
    session,
    options,
    track,
    port,
    input,
    context,
    get node() {
      return node;
    },
    stream,
    text,
    end,
    model,
  };
}

it('loads the SDK only on request with download progress in MB and the default integrity-checked URL', async () => {
  const progress = vi.fn();
  const model = {};
  load.mockImplementation(({ onProgress }) => {
    onProgress(4_500_000);
    return model;
  });
  expect(load).not.toHaveBeenCalled();
  expect(await prepareSpeech(progress)).toBe(model);
  expect(progress).toHaveBeenCalledWith(4);
  expect(load).toHaveBeenCalledWith({ onProgress: expect.any(Function) });
});

it('borrows only the gated track, flushes once on track loss, and never stops the call', async () => {
  const r = mic();
  await vi.advanceTimersByTimeAsync(0);
  expect(r.input.connect).toHaveBeenCalledWith(r.node);
  await r.port.onmessage({ data: new Float32Array(1600) });
  expect(r.text).toHaveBeenCalledWith('รายงาน');
  r.track.dispatchEvent(new Event('ended'));
  r.session.stop();
  expect(r.port.postMessage).toHaveBeenCalledTimes(1);
  await r.port.onmessage({ data: new Float32Array(17) });
  await r.port.onmessage({ data: null });
  expect(r.text).toHaveBeenLastCalledWith('รายงานวันนี้');
  expect(r.end).toHaveBeenCalledExactlyOnceWith(false);
  expect(r.port.close).toHaveBeenCalledOnce();
  expect(r.track.stop).not.toHaveBeenCalled();
  expect(r.stream.close).not.toHaveBeenCalled();
  expect(r.input.disconnect).toHaveBeenCalledExactlyOnceWith(r.node);
  expect(r.context.close).not.toHaveBeenCalled();
});

it('cancels before the worklet starts without attaching to a new turn', async () => {
  const r = mic();
  r.session.stop();
  await vi.advanceTimersByTimeAsync(0);
  expect(r.input.connect).not.toHaveBeenCalled();
  expect(r.end).toHaveBeenCalledExactlyOnceWith(false);
  const gone = mic();
  gone.track.readyState = 'ended';
  await vi.advanceTimersByTimeAsync(0);
  expect(gone.end).toHaveBeenCalledExactlyOnceWith(true);
});

it('ignores late events and unfinished recognition after the speaker leaves', async () => {
  const r = mic();
  await vi.advanceTimersByTimeAsync(0);
  const job = r.port.onmessage({ data: new Float32Array(100) });
  r.session.discard();
  await job;
  await r.port.onmessage({ data: null });
  expect(r.stream.close).toHaveBeenCalledOnce();
  expect(r.text).not.toHaveBeenCalled();
  expect(r.end).not.toHaveBeenCalled();
});

it('bounds stalled input and cleans up processor and model failures', async () => {
  const interrupted = mic();
  await vi.advanceTimersByTimeAsync(10000);
  expect(interrupted.end).toHaveBeenCalledExactlyOnceWith(true);
  const hung = mic();
  await vi.advanceTimersByTimeAsync(0);
  hung.session.stop();
  await vi.advanceTimersByTimeAsync(5000);
  expect(hung.end).toHaveBeenCalledExactlyOnceWith(true);
  const failure = mic();
  await vi.advanceTimersByTimeAsync(0);
  failure.stream.feed.mockRejectedValueOnce(new Error('model unavailable'));
  await failure.port.onmessage({ data: new Float32Array(1) });
  expect(failure.end).toHaveBeenCalledExactlyOnceWith(true);
  const broken = mic();
  await vi.advanceTimersByTimeAsync(0);
  broken.node.onprocessorerror();
  expect(broken.end).toHaveBeenCalledExactlyOnceWith(true);
  const slow = mic();
  await vi.advanceTimersByTimeAsync(0);
  await Promise.all(Array.from({ length: 51 }, () => slow.port.onmessage({ data: new Float32Array(1600) })));
  expect(slow.end).toHaveBeenCalledExactlyOnceWith(true);
  expect(slow.text).not.toHaveBeenCalled();
});

it('shares the compiled microphone filter for dictation and drops muted input before recognition', async () => {
  const module = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  audio.mockResolvedValueOnce(module);
  const r = mic();
  await vi.advanceTimersByTimeAsync(0);
  expect(r.options[0]?.processorOptions?.module).toBe(module);
  r.track.muted = true;
  const packet = new Float32Array(1600).fill(1);
  await r.port.onmessage({ data: packet });
  expect(r.stream.feed).toHaveBeenCalledWith(new Float32Array(1600));
  r.session.discard();
  expect(r.port.postMessage).toHaveBeenCalledWith('discard');
  expect(r.track.stop).not.toHaveBeenCalled();
});
