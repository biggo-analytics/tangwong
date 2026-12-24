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
const node = () => ({ connect() {}, disconnect: vi.fn(), destroy: vi.fn() });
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

beforeEach(() => {
  localStorage.clear();
  toasts.value = [];
  Ctx.made = [];
  asked.length = 0;
  create.mockReset();
  vi.stubGlobal('AudioContext', Ctx);
  vi.stubGlobal('MediaStream', Stream);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async (c: MediaStreamConstraints) => {
        asked.push(c);
        return new Stream();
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
  expect(toasts.value.at(-1)?.text).toContain('ตัดเสียงแรงไม่ได้');
  expect(m.micTrack).toBe(m.rawTrack);
  expect(Ctx.made.find((c) => c.sampleRate === 48000)?.closed).toBe(true);
  m.stopAll();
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
