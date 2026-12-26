import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalMedia } from '../src/lib/media';
import { toasts } from '../src/lib/store';

const create = vi.fn();
vi.mock('../src/lib/noise-strong', () => ({ createRnnoise: (...a: unknown[]) => create(...a) }));

class Track extends EventTarget {
  enabled = true;
  readyState: 'live' | 'ended' = 'live';
  contentHint = '';
  muted = false;
  readonly kind = 'audio';
  applyConstraints = vi.fn(async () => {});
  stop() {
    this.readyState = 'ended';
  }
}
class Stream {
  constructor(readonly t = new Track()) {}
  getAudioTracks() {
    return [this.t];
  }
}
const node = () => Object.assign(new EventTarget(), { connect() {}, disconnect: vi.fn(), destroy: vi.fn() });
class Ctx {
  static made: { sampleRate?: number; closed: boolean }[] = [];
  state = 'running';
  constructor(opts?: { sampleRate?: number }) {
    Ctx.made.push({ sampleRate: opts?.sampleRate, closed: false });
    this.rec = Ctx.made.at(-1)!;
  }
  rec: { closed: boolean };
  addEventListener() {}
  createAnalyser() {
    return { fftSize: 0, getByteTimeDomainData: (b: Uint8Array) => b.fill(128), connect() {}, disconnect() {} };
  }
  createGain() {
    return { gain: { value: 0 }, connect() {}, disconnect() {} };
  }
  createMediaStreamSource() {
    return node();
  }
  createMediaStreamDestination() {
    return { stream: new Stream(), disconnect() {} };
  }
  async resume() {}
  async close() {
    this.rec.closed = true;
  }
}
const asked: MediaStreamConstraints[] = [];
const captured: Track[] = [];

beforeEach(() => {
  localStorage.clear();
  toasts.value = [];
  Ctx.made = [];
  asked.length = captured.length = 0;
  create.mockReset();
  vi.stubGlobal('AudioContext', Ctx);
  vi.stubGlobal('MediaStream', Stream);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async (c: MediaStreamConstraints) => {
        asked.push(c);
        const stream = new Stream();
        captured.push(stream.t);
        return stream;
      },
      getSupportedConstraints: () => ({ voiceIsolation: true }),
      addEventListener() {},
      removeEventListener() {},
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

it('แรง turns the browser cleaning off, asks for voice isolation, and sends the cleaned track', async () => {
  create.mockResolvedValue(node());
  const m = new LocalMedia();
  await m.setNoiseLevel('strong');
  await m.setMic(true);
  expect(asked.at(-1)).toMatchObject({ audio: { noiseSuppression: false, voiceIsolation: true } });
  expect(Ctx.made.some((c) => c.sampleRate === 48000)).toBe(true);
  expect(create).toHaveBeenCalledOnce();
  expect(m.micTrack).not.toBe(m.rawTrack);
  expect(m.noiseLevel.value).toBe('strong');
  // back to ปกติ: the browser cleaning is asked for again and the 48 kHz context is closed
  await m.setNoiseLevel('normal');
  expect(asked.at(-1)).toMatchObject({ audio: { noiseSuppression: true } });
  expect(Ctx.made.find((c) => c.sampleRate === 48000)?.closed).toBe(true);
  m.stopAll();
});

it('goes back to ปกติ with a toast when the model cannot load, and the mic keeps working', async () => {
  create.mockRejectedValue(new Error('wasm blocked'));
  const m = new LocalMedia();
  await m.setNoiseLevel('strong');
  expect(await m.setMic(true)).not.toBe(false);
  expect(m.noiseLevel.value).toBe('normal');
  expect(localStorage.getItem('tw-ns-level')).toBe('"normal"');
  expect(toasts.value.at(-1)?.text).toContain('ใช้โหมด “แรง” ไม่ได้ จึงตัดเสียงรบกวนแบบปกติ');
  expect(m.micTrack).toBe(m.rawTrack);
  expect(m.rawTrack?.applyConstraints).toHaveBeenCalledWith(expect.objectContaining({ noiseSuppression: true }));
  expect(Ctx.made.find((c) => c.sampleRate === 48000)?.closed).toBe(true);
  m.stopAll();
});

it('keeps the previous mic live during blocked registration and cleans up a processor arriving after timeout', async () => {
  vi.useFakeTimers();
  const m = new LocalMedia();
  try {
    await m.setMic(true);
    const original = m.micTrack;
    let registered!: () => void;
    const addModule = new Promise<void>((resolve) => (registered = resolve));
    const late = node();
    create.mockImplementation(async () => {
      await addModule;
      return late;
    });
    const switching = m.setNoiseLevel('strong');
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(m.micTrack).toBe(original);
    expect(original).toMatchObject({ enabled: true, readyState: 'live' });
    expect(captured.at(-1)).toMatchObject({ enabled: false, readyState: 'live' });

    await vi.advanceTimersByTimeAsync(12000);
    await switching;
    expect(m.noiseLevel.value).toBe('normal');
    const fallback = m.micTrack;
    expect(fallback).toBe(m.rawTrack);
    expect(fallback).toMatchObject({ enabled: true, readyState: 'live' });
    expect(fallback?.applyConstraints).toHaveBeenCalledWith(expect.objectContaining({ noiseSuppression: true }));
    expect(original?.readyState).toBe('ended');
    expect(Ctx.made.find((c) => c.sampleRate === 48000)?.closed).toBe(true);

    registered();
    await vi.advanceTimersByTimeAsync(0);
    expect(late.destroy).toHaveBeenCalledOnce();
    expect(m.micTrack).toBe(fallback);
  } finally {
    m.stopAll();
    vi.useRealTimers();
  }
});

it('a mute pressed while the model is still loading leaves the mic closed', async () => {
  let ready!: (n: ReturnType<typeof node>) => void;
  create.mockReturnValue(new Promise((r) => (ready = r)));
  const m = new LocalMedia();
  await m.setNoiseLevel('strong');
  const opening = m.setMic(true);
  await vi.waitFor(() => expect(create).toHaveBeenCalled());
  const muting = m.setMic(false);
  ready(node());
  await Promise.all([opening, muting]);
  expect(m.rawTrack?.enabled ?? false).toBe(false);
  expect(m.micTrack?.enabled ?? false).toBe(false);
  m.stopAll();
});

it('discards the pending model when the user leaves or changes the level before it is ready', async () => {
  for (const leave of [false, true]) {
    create.mockReset();
    let ready!: (n: ReturnType<typeof node>) => void;
    create.mockReturnValue(new Promise((r) => (ready = r)));
    const m = new LocalMedia();
    await m.setNoiseLevel('strong');
    const opening = m.setMic(true);
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    m.setFx('');
    expect(m.micTrack).toBeNull();
    const pending = captured.at(-1);
    if (leave) m.stopAll();
    else await m.setNoiseLevel('off');
    expect(pending?.readyState).toBe('ended');
    const stale = node();
    ready(stale);
    await opening;
    expect(stale.destroy).toHaveBeenCalledOnce();
    expect(Ctx.made.filter((c) => c.sampleRate === 48000).every((c) => c.closed)).toBe(true);
    if (leave) expect(m.micTrack).toBeNull();
    else {
      expect(m.noiseLevel.value).toBe('off');
      expect(m.micTrack).toBe(m.rawTrack);
      expect(m.micTrack?.enabled).toBe(true);
    }
    m.stopAll();
  }
});

it('does not change a newer setting if a superseded model download fails', async () => {
  let fail!: (reason: Error) => void;
  create.mockReturnValue(new Promise((_, reject) => (fail = reject)));
  const m = new LocalMedia();
  await m.setNoiseLevel('strong');
  const opening = m.setMic(true);
  await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
  await m.setNoiseLevel('off');
  fail(new Error('offline'));
  await opening;
  expect(m.noiseLevel.value).toBe('off');
  expect(toasts.value).toHaveLength(0);
  m.stopAll();
});

it('keeps push-to-talk closed if the processor fails after activation', async () => {
  const active = node();
  create.mockResolvedValue(active);
  const m = new LocalMedia();
  await m.setNoiseLevel('strong');
  await m.setMic(true);
  m.setPushToTalk(true);
  active.dispatchEvent(new Event('processorerror'));
  expect(m.noiseLevel.value).toBe('normal');
  expect(m.micTrack).toBe(m.rawTrack);
  expect(m.micTrack?.enabled).toBe(false);
  expect(active.destroy).toHaveBeenCalledOnce();
  m.talk(true);
  expect(m.micTrack?.enabled).toBe(true);
  m.stopAll();
});

it('mute then unmute while the model loads ends with the shown state and the track both on', async () => {
  let ready!: (n: ReturnType<typeof node>) => void;
  create.mockReturnValue(new Promise((r) => (ready = r)));
  const m = new LocalMedia();
  await m.setNoiseLevel('strong');
  const opening = m.setMic(true);
  await vi.waitFor(() => expect(create).toHaveBeenCalled());
  await m.setMic(false);
  const again = m.setMic(true);
  ready(node());
  await Promise.all([opening, again]);
  expect(m.mic.value).toBe(true);
  expect(m.rawTrack?.enabled).toBe(true);
  expect(m.micTrack?.enabled).toBe(true);
  m.stopAll();
});
