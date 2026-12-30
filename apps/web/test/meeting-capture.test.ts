import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Recognizer } from '@paxalabs/poopeyasr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadAudioModule } from '../src/lib/browser-wasm';
import { referenceAudio } from '../src/lib/capture-audio';
import type { MicInput } from '../src/lib/media';
import { startCapture } from '../src/lib/meeting-capture';
import { borrowModel } from '../src/lib/speech-session';

vi.mock('../src/lib/speech-session', () => ({ borrowModel: vi.fn() }));
vi.mock('../src/lib/browser-wasm', () => ({ loadAudioModule: vi.fn() }));
const module = new WebAssembly.Module(readFileSync(join(__dirname, '../src/lib/generated/audio.wasm')));
const load = vi.mocked(loadAudioModule);
const borrow = vi.mocked(borrowModel);
const tick = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  load.mockResolvedValue(module);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function deferred<T>() {
  let resolve!: (result: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function tap(mode: 'cloud' | 'local' = 'cloud', rejectModule = false) {
  const options: AudioWorkletNodeOptions[] = [];
  const track = Object.assign(new EventTarget(), { readyState: 'live', enabled: true, muted: false, stop: vi.fn() });
  const source = { connect: vi.fn(), disconnect: vi.fn() };
  const context = {
    resume: vi.fn(async () => {}),
    close: vi.fn(),
    audioWorklet: { addModule: vi.fn(async () => {}) },
  };
  const port = { postMessage: vi.fn(), close: vi.fn(), onmessage: vi.fn() };
  let node!: { disconnect: () => void; onprocessorerror: () => void };
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      port = port;
      connect = vi.fn();
      disconnect = vi.fn();
      onprocessorerror = vi.fn();
      constructor(_ctx: unknown, _name: string, opts: AudioWorkletNodeOptions) {
        options.push(opts);
        if (rejectModule && opts.processorOptions) throw new Error('clone failed');
        node = this;
      }
    },
  );
  const transcribe = vi.fn<Recognizer['transcribe']>().mockResolvedValue({ text: ' คุยกัน ', words: [], syllables: [] });
  const lease = { model: { transcribe } as unknown as Recognizer, release: vi.fn() };
  borrow.mockImplementation(async (progress) => {
    progress(1);
    return lease;
  });
  const submit = vi.fn<Parameters<typeof startCapture>[2]>().mockResolvedValue(undefined);
  const error = vi.fn();
  const done = vi.fn();
  const preview = vi.fn();
  const health = vi.fn();
  const capture = startCapture(
    { track, source, context } as unknown as MicInput,
    mode,
    submit,
    error,
    done,
    preview,
    health,
  );
  const send = (data: Float32Array | null) => port.onmessage({ data });
  const frames = (count: number, amplitude = 0) => {
    for (let i = 0; i < count; i++) send(new Float32Array(1600).fill(amplitude));
  };
  const audio = (index = 0) => new DataView(submit.mock.calls[index]![0] as ArrayBuffer);
  return {
    ...capture,
    health,
    preview,
    options,
    get node() {
      return node;
    },
    track,
    source,
    context,
    port,
    lease,
    transcribe,
    submit,
    error,
    done,
    send,
    frames,
    audio,
  };
}

it('sends little-endian PCM with a short pre-roll, soft endings and the speech onset time', async () => {
  const r = tap();
  await tick();
  expect(r.source.connect).toHaveBeenCalledExactlyOnceWith(r.node);
  r.frames(100, 0.001);
  expect(r.submit).not.toHaveBeenCalled();
  expect(r.preview).not.toHaveBeenCalled();
  const onset = Date.now() - 100;
  r.frames(1, 0.5);
  r.frames(5);
  r.frames(1, 0.005);
  r.frames(5);
  expect(r.submit).not.toHaveBeenCalled();
  r.frames(1);
  expect(r.submit).toHaveBeenCalledExactlyOnceWith(expect.any(ArrayBuffer), expect.any(AbortSignal), onset);
  expect(r.preview).toHaveBeenCalledTimes(15);
  expect(r.preview).toHaveBeenLastCalledWith(null);
  const audio = r.audio();
  expect(audio.byteLength).toBe(15 * 3200);
  expect(audio.getInt16(0, true)).toBe(33);
  expect(audio.getInt16(6400, true)).toBe(16384);
  expect(audio.getInt16(8 * 3200, true)).toBe(164);
  r.frames(100);
  r.stop();
  r.send(null);
  expect(r.submit).toHaveBeenCalledOnce();
  expect(borrow).not.toHaveBeenCalled();
});

it('pads a short tail on track loss, clamps samples and leaves the shared mic running', async () => {
  const r = tap();
  await tick();
  r.source.disconnect.mockImplementationOnce(() => {
    throw new Error('already detached');
  });
  r.track.dispatchEvent(new Event('ended'));
  r.stop();
  expect(r.port.postMessage).toHaveBeenCalledExactlyOnceWith('finish');
  r.send(new Float32Array([-2, 2, -0.5]));
  r.send(null);
  r.send(null);
  await tick();
  expect(r.audio().byteLength).toBe(3200);
  expect([...new Uint8Array(r.audio().buffer, 0, 8)]).toEqual([0, 128, 255, 127, 0, 192, 0, 0]);
  expect(r.source.disconnect).toHaveBeenCalledExactlyOnceWith(r.node);
  expect(r.node.disconnect).toHaveBeenCalledOnce();
  expect(r.port.close).toHaveBeenCalledOnce();
  expect(r.track.stop).not.toHaveBeenCalled();
  expect(r.context.close).not.toHaveBeenCalled();
  expect(r.error).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not submit muted or disabled audio, even if a source still delivers nonzero data', async () => {
  const r = tap();
  await tick();
  r.track.enabled = false;
  r.frames(90, 1);
  r.track.enabled = true;
  r.track.muted = true;
  r.frames(90, 1);
  r.track.muted = false;
  expect(r.submit).not.toHaveBeenCalled();
  r.frames(1, 0.25);
  r.stop();
  await vi.advanceTimersByTimeAsync(1000); // no flush reply from the worklet
  expect(r.audio().getInt16(0, true)).toBe(0);
  expect(r.audio().getInt16(6400, true)).toBe(8192);
  expect(r.port.close).toHaveBeenCalledOnce();
});

it('ignores a muted tail and a late processor error after a clean stop', async () => {
  const r = tap();
  await tick();
  r.track.enabled = false;
  r.stop();
  r.send(new Float32Array(20).fill(1));
  r.send(null);
  r.node.onprocessorerror();
  expect(r.submit).not.toHaveBeenCalled();
  expect(r.error).not.toHaveBeenCalled();
});

it.each(['processor', 'port'])('flushes buffered speech when the %s fails during stop', async (failure) => {
  const r = tap();
  await tick();
  r.frames(2, 0.25);
  if (failure === 'port')
    r.port.postMessage.mockImplementationOnce(() => {
      throw new Error('closed port');
    });
  r.stop();
  if (failure === 'processor') r.node.onprocessorerror();
  await tick();
  expect(r.audio().byteLength).toBe(6400);
  expect(r.port.close).toHaveBeenCalledOnce();
  expect(r.error).not.toHaveBeenCalled();
});

it('splits long turns at eight seconds and drains a slow first request before later segments', async () => {
  const r = tap();
  await tick();
  const first = deferred<void>();
  r.submit.mockReturnValueOnce(first.promise);
  r.frames(80, 0.5);
  await vi.advanceTimersByTimeAsync(8000);
  r.frames(80, -0.5);
  await vi.advanceTimersByTimeAsync(7000);
  r.frames(70, 0.25);
  r.stop();
  r.send(null);
  expect(r.submit).toHaveBeenCalledOnce();
  expect(r.audio().byteLength).toBe(256000);
  first.resolve();
  await tick();
  expect(r.submit).toHaveBeenCalledTimes(3);
  expect(r.audio(1).getInt16(0, true)).toBe(-16384);
  expect(r.audio(2).byteLength).toBe(70 * 3200);
  expect(r.submit.mock.calls[1]![2] - r.submit.mock.calls[0]![2]).toBe(8000);
  expect(r.error).not.toHaveBeenCalled();
});

it('keeps the original unquantized samples and short tail for local recognition', async () => {
  const r = tap('local');
  await tick();
  const first = new Float32Array(1600).fill(0.123456);
  const tail = Float32Array.of(-0.123456, 0.234567, 0.345678);
  r.send(first);
  r.stop();
  r.send(tail);
  r.send(null);
  await tick();
  const samples = r.transcribe.mock.calls[0]![0];
  expect(samples).toBeInstanceOf(Float32Array);
  expect(samples).toEqual(Float32Array.of(...first, ...tail));
  expect(r.submit).toHaveBeenCalledExactlyOnceWith('คุยกัน', expect.any(AbortSignal), expect.any(Number));
});

it('closes without uploading when a cloud encoder fails during flush', async () => {
  load.mockRejectedValueOnce(new Error('offline'));
  const r = tap();
  await tick();
  const encode = vi.spyOn(referenceAudio, 'pcm16').mockImplementationOnce(() => {
    throw new Error('encoder failed');
  });
  try {
    r.frames(80, 1);
  } finally {
    encode.mockRestore();
  }
  expect(r.submit).not.toHaveBeenCalled();
  expect(r.error).toHaveBeenCalledOnce();
  expect(r.done).toHaveBeenCalledOnce();
  expect(r.port.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('reuses a local model, submits only nonempty text and releases after the final upload', async () => {
  const r = tap('local');
  await tick();
  r.transcribe.mockResolvedValueOnce({ text: '   ', words: [], syllables: [] });
  const last = deferred<void>();
  r.submit.mockReturnValueOnce(last.promise);
  r.frames(1, 0.5);
  r.frames(6);
  await tick();
  expect(r.submit).not.toHaveBeenCalled();
  expect(r.lease.release).not.toHaveBeenCalled();
  r.frames(1, 0.25);
  r.stop();
  r.send(null);
  await tick();
  expect(borrow).toHaveBeenCalledOnce();
  expect(r.transcribe).toHaveBeenCalledTimes(2);
  const signal = r.transcribe.mock.calls[1]![1]!.signal;
  expect(r.submit).toHaveBeenCalledExactlyOnceWith('คุยกัน', signal, expect.any(Number));
  expect(r.lease.release).not.toHaveBeenCalled();
  expect(r.done).not.toHaveBeenCalled();
  last.resolve();
  await tick();
  expect(r.lease.release).toHaveBeenCalledOnce();
  expect(r.done).toHaveBeenCalledOnce();
});

it('aborts in-flight and queued requests on discard, including during stop', async () => {
  const r = tap();
  await tick();
  r.submit.mockImplementationOnce(
    (_, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')))),
  );
  r.frames(161, 1);
  r.stop();
  r.discard();
  r.send(null);
  await tick();
  expect(r.submit.mock.calls[0]![1].aborted).toBe(true);
  expect(r.submit).toHaveBeenCalledOnce();
  expect(r.port.close).toHaveBeenCalledOnce();
  expect(r.error).not.toHaveBeenCalled();
});

it.each(['download', 'recognition'])('drops late local %s results and releases the model', async (stage) => {
  const r = tap('local');
  const download = deferred<typeof r.lease>();
  const recognition = deferred<Awaited<ReturnType<Recognizer['transcribe']>>>();
  if (stage === 'download') borrow.mockReturnValueOnce(download.promise);
  r.transcribe.mockReturnValueOnce(recognition.promise);
  await tick();
  r.frames(80, 1);
  await tick();
  r.discard();
  download.resolve(r.lease);
  recognition.resolve({ text: 'late', words: [], syllables: [] });
  await tick();
  if (stage === 'recognition') expect(r.transcribe.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  else expect(r.transcribe).not.toHaveBeenCalled();
  expect(r.submit).not.toHaveBeenCalled();
  expect(r.lease.release).toHaveBeenCalledOnce();
  expect(r.done).toHaveBeenCalledOnce();
  expect(r.error).not.toHaveBeenCalled();
});

it('does not attach after an early stop or a device loss during setup', async () => {
  const stopped = tap();
  stopped.stop();
  await tick();
  expect(stopped.source.connect).not.toHaveBeenCalled();
  expect(stopped.error).not.toHaveBeenCalled();
  const gone = tap();
  gone.track.readyState = 'ended';
  await tick();
  expect(gone.source.connect).not.toHaveBeenCalled();
  expect(gone.error).toHaveBeenCalledOnce();
});

it.each(['queue', 'timeout', 'processor', 'interruption', 'oversized', 'upload', 'recognizer'])(
  'closes exactly once on %s failure',
  async (failure) => {
    const r = tap(failure === 'recognizer' ? 'local' : 'cloud');
    await tick();
    r.submit.mockReturnValue(deferred<void>().promise);
    if (failure === 'upload') r.submit.mockRejectedValueOnce(new Error('offline'));
    if (failure === 'recognizer') r.transcribe.mockRejectedValueOnce(new Error('failed'));
    if (failure === 'queue') r.frames(400, 1);
    else if (failure === 'processor') r.node.onprocessorerror();
    else if (failure === 'interruption') await vi.advanceTimersByTimeAsync(10000);
    else if (failure === 'oversized') r.send(new Float32Array(1601));
    else {
      r.frames(80, 1);
      r.stop();
      r.send(null);
      await vi.advanceTimersByTimeAsync(60_000);
    }
    expect(r.error).toHaveBeenCalledOnce();
    expect(r.port.close).toHaveBeenCalledOnce();
    expect(r.source.disconnect).toHaveBeenCalledOnce();
    if (failure === 'queue' || failure === 'timeout') expect(r.submit.mock.calls[0]![1].aborted).toBe(true);
    if (failure === 'recognizer') expect(r.lease.release).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it.each(['offline', 'timeout', 'clone'])('captures through the fallback on %s', async (kind) => {
  if (kind === 'offline') load.mockRejectedValueOnce(new Error('offline'));
  if (kind === 'timeout') load.mockReturnValueOnce(deferred<WebAssembly.Module>().promise);
  const r = tap('cloud', kind === 'clone');
  await tick();
  expect(r.source.connect).toHaveBeenCalledOnce();
  expect(r.options).toHaveLength(kind === 'clone' ? 2 : 1);
  expect(r.options.at(-1)?.processorOptions).toBeUndefined();
  r.track.muted = true;
  r.frames(4, 1);
  r.track.muted = false;
  r.frames(1, -0.5);
  r.frames(6);
  r.stop();
  r.send(null);
  await tick();
  expect(r.submit).toHaveBeenCalledOnce();
  expect(r.audio().getInt16(0, true)).toBe(0);
  expect(r.audio().getInt16(6400, true)).toBe(-16384);
  expect(r.error).not.toHaveBeenCalled();
});

it('passes only compiled code to the processor and discards a cancelled partial turn', async () => {
  const r = tap();
  await tick();
  expect(r.options[0]?.processorOptions?.module).toBe(module);
  r.frames(1, 0.25);
  r.discard();
  expect(r.port.postMessage).toHaveBeenCalledExactlyOnceWith('discard');
  expect(r.submit).not.toHaveBeenCalled();
});

it('keeps opt-in filter diagnostics out of the recognizer and logs only aggregate timing', async () => {
  localStorage.setItem('tw-voicecheck', '1');
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  const r = tap();
  try {
    await tick();
    expect(r.options[0]?.processorOptions?.diagnose).toBe(true);
    r.port.onmessage({ data: { filterName: 'rust', rate: 44100, timed: true } });
    const times = Float32Array.from({ length: 100 }, (_, i) => 100 - i);
    r.port.onmessage({ data: { times, overBudget: 98 } });
    r.frames(1, 0.25);
    r.frames(6);
    r.stop();
    r.send(null);
    await tick();
    expect(r.error).not.toHaveBeenCalled();
    expect(r.audio().byteLength).toBe(7 * 3200);
    expect(log).toHaveBeenCalledWith('[voice]', expect.stringContaining('speech-filter 44100 rust timed'));
    expect(log).toHaveBeenCalledWith(
      '[voice]',
      expect.stringContaining('p95ms 95.000 p99ms 99.000 over-budget 98 of 100'),
    );
  } finally {
    log.mockRestore();
    localStorage.removeItem('tw-voicecheck');
  }
});

it.each(['wasm', 'reference'])(
  'learns a noisy room and follows a quieter voice after a pause with %s',
  async (engine) => {
    if (engine === 'reference') load.mockRejectedValueOnce(new Error('offline'));
    const r = tap();
    await tick();
    // Across ten seconds of low, steady noise above the old fixed threshold, send nothing.
    for (let i = 0; i < 100; i++) r.frames(1, 0.012 + Math.sin(i) * 0.001);
    r.track.enabled = false;
    r.frames(50, 1);
    r.track.enabled = true;
    r.frames(15, 0.012);
    expect(r.submit).not.toHaveBeenCalled();
    expect(r.preview).not.toHaveBeenCalled();
    r.frames(3, 0.04);
    r.frames(6, 0.012);
    await tick();
    expect(r.submit).toHaveBeenCalledOnce();
    expect(r.audio().byteLength).toBe((2 + 3 + 6) * 3200);
    r.frames(10, 0.0005);
    r.frames(4, 0.005);
    r.frames(4, 0.0025);
    r.frames(6, 0.0005);
    await tick();
    expect(r.submit).toHaveBeenCalledTimes(2);
    expect(r.audio(1).byteLength).toBe((2 + 4 + 4 + 6) * 3200);
    r.stop();
    r.send(null);
    expect(r.done).toHaveBeenCalledOnce();
    expect(r.error).not.toHaveBeenCalled();
  },
);

it.each([
  [60, 2, 0],
  [70, 1, 0],
  [72, 1, 0.008],
])('uses a quiet boundary after %i frames and uploads each cloud sample once', async (count, quiet, level) => {
  const r = tap();
  await tick();
  r.frames(count, 0.12);
  r.frames(quiet, level);
  expect(r.submit).toHaveBeenCalledOnce();
  expect(r.audio().byteLength).toBe((count + quiet) * 3200);
  r.frames(10, -0.125);
  r.stop();
  r.send(null);
  await tick();
  expect(r.submit).toHaveBeenCalledTimes(2);
  expect(r.audio(1).byteLength).toBe(10 * 3200);
  expect(r.audio(1).getInt16(0, true)).toBe(-4096);
});

it.each([
  [0.16, 'ต่อ'],
  [0.3, 'งานต่อ'],
] as const)(
  'uses 200ms local hard-cut context and only removes the shared timed word ending at %s',
  async (end, expected) => {
    const r = tap('local');
    await tick();
    r.transcribe
      .mockResolvedValueOnce({
        text: 'ตรวจงาน',
        words: [{ text: 'งาน', start: 7.83, end: 8 }],
        syllables: [],
      })
      .mockResolvedValueOnce({
        text: 'งานต่อ',
        words: [{ text: 'งาน', start: 0, end }],
        syllables: [],
      });
    r.frames(78, 0.125);
    r.frames(2, 0.25);
    r.frames(4, -0.25);
    r.stop();
    r.send(null);
    await tick();
    expect(r.submit.mock.calls.map(([text]) => text)).toEqual(['ตรวจงาน', expected]);
    const samples = r.transcribe.mock.calls[1]![0] as Float32Array;
    expect(samples.length).toBe(6 * 1600);
    expect(samples[0]).toBe(0.25);
    expect(samples[2 * 1600]).toBe(-0.25);
    expect(r.done).toHaveBeenCalledOnce();
  },
);

it('never replays a local hard-cut tail on unmute or as a standalone clip on stop', async () => {
  const r = tap('local');
  await tick();
  r.frames(80, 0.125);
  r.track.muted = true;
  r.frames(2, 0.5);
  r.track.muted = false;
  r.frames(78, -0.125);
  r.stop();
  r.send(null);
  await tick();
  expect(r.transcribe).toHaveBeenCalledTimes(2);
  const second = r.transcribe.mock.calls[1]![0] as Float32Array;
  expect(second.length).toBe(8 * 16000);
  expect(second.subarray(0, 3200).every((sample) => sample === 0)).toBe(true);
  expect(second[3200]).toBe(-0.125);
  expect(r.submit).toHaveBeenCalledTimes(2);
  expect(r.done).toHaveBeenCalledOnce();
});

/** Syllables too soft to be sent, with the room between them. */
const softly = (r: ReturnType<typeof tap>, seconds: number, room = 0.0004) => {
  for (let i = 0; i < seconds * 2; i++) {
    r.frames(1, 0.0025);
    r.frames(1, 0.0014);
    r.frames(1, 0.003);
    r.frames(2, room);
  }
};

it('does not tell somebody who only listens to come closer', async () => {
  const r = tap();
  await tick();
  // a quiet room, then a fan that starts, with a cough and a chair in between
  for (const room of [0.0004, 0.0018, 0.0009]) {
    r.frames(100, room);
    r.frames(4, 0.0032);
    r.frames(100, room);
  }
  // a whole turn at a normal strength, and then listening again
  r.frames(40, 0.05);
  r.frames(100, 0.0004);
  expect(r.health).not.toHaveBeenCalled();
  // the hint comes while somebody speaks too softly, and goes away when they stop
  softly(r, 5);
  expect(r.health.mock.calls).toEqual([['low']]);
  r.frames(60, 0.0004);
  expect(r.health.mock.calls).toEqual([['low'], ['ok']]);
  r.discard();
});

it('reports sustained microphone problems locally without logging or reacting to a muted input', async () => {
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    const r = tap();
    await tick();
    r.track.enabled = false;
    r.frames(90, 1);
    r.track.enabled = true;
    r.frames(29, 0);
    expect(r.health).not.toHaveBeenCalled();
    r.frames(60, 0);
    softly(r, 5);
    r.frames(2, 1);
    expect(r.health.mock.calls).toEqual([['no-signal'], ['ok'], ['low']]);
    r.frames(3, 0.1);
    r.frames(5, 1);
    r.track.muted = true;
    r.frames(3, 1);
    expect(r.health.mock.calls).toEqual([['no-signal'], ['ok'], ['low'], ['ok'], ['clipping'], ['ok']]);
    r.discard();
    expect(r.submit).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
