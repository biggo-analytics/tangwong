import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalMedia } from '../src/lib/media';
import { asFx, buildFx, fxStages, VOICE_FX_OPTIONS } from '../src/lib/voicefx';

/** Just enough AudioContext to see which nodes an effect makes and how they are wired. */
class FakeNode {
  connected: FakeNode[] = [];
  stopped = false;
  disconnected = false;
  gain = new FakeParam();
  delayTime = new FakeParam();
  frequency = new FakeParam();
  stream = { getAudioTracks: () => [{ kind: 'audio', enabled: true, readyState: 'live', stop() {} }] };
  constructor(readonly kind: string) {}
  connect(to: FakeNode | FakeParam) {
    if (to instanceof FakeNode) this.connected.push(to);
    else to.fed.push(this);
    return to;
  }
  disconnect() {
    this.disconnected = true;
  }
  start() {}
  stop() {
    this.stopped = true;
  }
}
class FakeParam {
  value = 1;
  fed: FakeNode[] = [];
}
class FakeCtx {
  static last: FakeCtx | null = null;
  sampleRate = 8000;
  currentTime = 0;
  destination = new FakeNode('speakers');
  made: FakeNode[] = [];
  state = 'running';
  constructor() {
    FakeCtx.last = this;
  }
  private mk(kind: string) {
    const n = new FakeNode(kind);
    this.made.push(n);
    return n;
  }
  createGain = () => this.mk('gain');
  createDelay = () => this.mk('delay');
  createOscillator = () => this.mk('osc');
  createBiquadFilter = () => this.mk('biquad');
  createWaveShaper = () => this.mk('shaper');
  createBufferSource = () => this.mk('source');
  createBuffer(_c: number, len: number) {
    return { getChannelData: () => new Float32Array(len) };
  }
  createAnalyser = () => Object.assign(this.mk('analyser'), { fftSize: 0, getByteTimeDomainData() {} });
  createMediaStreamSource = () => this.mk('mic');
  createMediaStreamDestination = () => this.mk('dest');
  async resume() {}
  async close() {}
  count(kind: string) {
    return this.made.filter((n) => n.kind === kind).length;
  }
}

describe('voice effect chains', () => {
  it('lists the stages of each effect, none for the plain voice', () => {
    expect(fxStages('')).toEqual([]);
    expect(fxStages('robot')).toEqual(['ring', 'comb']);
    expect(fxStages('high')).toEqual(['pitch-up']);
    expect(fxStages('low')).toEqual(['pitch-down']);
    expect(fxStages('radio')).toEqual(['highpass', 'lowpass', 'clip', 'gain']);
    expect(fxStages('echo')).toEqual(['echo']);
    expect(VOICE_FX_OPTIONS.map((o) => o.id)).toHaveLength(6);
    expect(asFx('robot')).toBe('robot');
    expect(asFx('nope')).toBe('');
  });

  it('builds no nodes for the plain voice', () => {
    const ctx = new FakeCtx();
    const input = new FakeNode('mic');
    const g = buildFx(ctx as unknown as AudioContext, input as unknown as AudioNode, '');
    expect(g.output).toBe(input);
    expect(ctx.made).toHaveLength(0);
  });

  it('robot: an oscillator near 55 Hz drives the gain of a gain node, plus a short feedback delay', () => {
    const ctx = new FakeCtx();
    const g = buildFx(ctx as unknown as AudioContext, new FakeNode('mic') as unknown as AudioNode, 'robot');
    const osc = ctx.made.find((n) => n.kind === 'osc');
    expect(osc?.frequency.value).toBeGreaterThanOrEqual(50);
    expect(osc?.frequency.value).toBeLessThanOrEqual(60);
    const ring = ctx.made.find((n) => n.kind === 'gain' && n.gain.fed.includes(osc as FakeNode));
    expect(ring?.gain.value).toBe(0);
    expect(ctx.made.find((n) => n.kind === 'delay')?.delayTime.value).toBeLessThan(0.03);
    g.stop();
    expect(osc?.stopped).toBe(true);
    expect(ctx.made.every((n) => n.disconnected)).toBe(true);
  });

  it('pitch: two delay lines swept and crossfaded, a short delay, up and down differ', () => {
    for (const fx of ['high', 'low'] as const) {
      const ctx = new FakeCtx();
      buildFx(ctx as unknown as AudioContext, new FakeNode('mic') as unknown as AudioNode, fx);
      expect(ctx.count('delay')).toBe(2);
      expect(ctx.count('source')).toBe(4);
      // every delay time is driven by a sweep
      for (const d of ctx.made.filter((n) => n.kind === 'delay')) expect(d.delayTime.fed).toHaveLength(1);
    }
    const depth = (fx: 'high' | 'low') => {
      const ctx = new FakeCtx();
      buildFx(ctx as unknown as AudioContext, new FakeNode('mic') as unknown as AudioNode, fx);
      return ctx.made.find((n) => n.kind === 'delay')?.delayTime.fed[0]?.gain.value ?? 0;
    };
    expect(depth('high')).toBeGreaterThan(depth('low'));
    expect(depth('high')).toBeLessThan(0.05);
  });

  it('radio: highpass 400, lowpass 3000, soft clip, then a gain', () => {
    const ctx = new FakeCtx();
    buildFx(ctx as unknown as AudioContext, new FakeNode('mic') as unknown as AudioNode, 'radio');
    expect(ctx.made.map((n) => n.kind)).toEqual(['biquad', 'biquad', 'shaper', 'gain']);
    const [hp, lp] = ctx.made;
    expect(hp?.frequency.value).toBe(400);
    expect(lp?.frequency.value).toBe(3000);
  });

  it('echo: a 250 ms delay with feedback about 0.35, mixed with the dry voice', () => {
    const ctx = new FakeCtx();
    buildFx(ctx as unknown as AudioContext, new FakeNode('mic') as unknown as AudioNode, 'echo');
    const d = ctx.made.find((n) => n.kind === 'delay');
    expect(d?.delayTime.value).toBe(0.25);
    expect(ctx.made.filter((n) => n.kind === 'gain').some((n) => n.gain.value === 0.35)).toBe(true);
  });
});

/** A fake microphone: getUserMedia gives a stream with one raw track. */
function fakeTrack() {
  return {
    kind: 'audio',
    enabled: true,
    readyState: 'live',
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
}

describe('which track the mesh sends', () => {
  let raw: ReturnType<typeof fakeTrack>;
  beforeEach(() => {
    localStorage.clear();
    raw = fakeTrack();
    vi.stubGlobal('AudioContext', FakeCtx);
    vi.stubGlobal(
      'MediaStream',
      class {
        constructor(readonly tracks: unknown[] = []) {}
        getAudioTracks() {
          return this.tracks;
        }
      },
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getAudioTracks: () => [raw] }) },
    });
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sends the raw track for the plain voice, without touching the AudioContext for an effect', async () => {
    const m = new LocalMedia();
    await m.setMic(true);
    expect(m.micTrack).toBe(raw);
    expect(FakeCtx.last?.count('dest') ?? 0).toBe(0);
    m.stopAll();
  });

  it('sends the processed track while an effect is on, and the raw one again after', async () => {
    const m = new LocalMedia();
    const swaps = vi.fn();
    m.onTracks = swaps;
    await m.setMic(true);
    swaps.mockClear();
    m.setFx('robot');
    expect(m.micTrack).not.toBe(raw);
    expect(m.micTrack).toBeTruthy();
    expect(m.rawTrack).toBe(raw);
    expect(swaps).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('tw-voicefx')).toBe('"robot"');
    m.setFx('');
    expect(m.micTrack).toBe(raw);
    m.stopAll();
  });

  it('remembers the choice per device', async () => {
    new LocalMedia().setFx('echo');
    expect(new LocalMedia().fx.value).toBe('echo');
  });

  it('push-to-talk and mute switch the sent track too', async () => {
    const m = new LocalMedia();
    m.setPushToTalk(true);
    await m.setMic(true);
    m.setFx('radio');
    const sent = m.micTrack as unknown as { enabled: boolean };
    expect(sent).not.toBe(raw);
    expect(sent.enabled).toBe(false);
    m.talk(true);
    expect(sent.enabled).toBe(true);
    expect(raw.enabled).toBe(true);
    m.talk(false);
    expect(sent.enabled).toBe(false);
    m.setPushToTalk(false);
    expect(sent.enabled).toBe(true);
    await m.setMic(false);
    expect(sent.enabled).toBe(false);
    expect(raw.enabled).toBe(false);
    // the unmute puts the new track out again with the effect still on
    await m.setMic(true);
    expect(m.micTrack).toBe(sent);
    expect(sent.enabled).toBe(true);
    m.stopAll();
  });

  it('keeps the effect when a new capture opens (device switch) and lets go of it when the mic is released', async () => {
    const m = new LocalMedia();
    await m.setMic(true);
    m.setFx('echo');
    const first = m.micTrack;
    const raw2 = fakeTrack();
    raw = raw2;
    await m.setMic(true, true);
    expect(m.rawTrack).toBe(raw2);
    expect(m.micTrack).not.toBe(raw2);
    expect(m.micTrack).not.toBe(first);
    m.releaseMic();
    expect(m.micTrack).toBeNull();
    expect(m.rawTrack).toBeNull();
  });

  it('falls back to the plain voice with a toast when the graph cannot be built', async () => {
    const m = new LocalMedia();
    await m.setMic(true);
    vi.stubGlobal('AudioContext', undefined);
    (m as unknown as { meterCtx: null }).meterCtx = null;
    m.setFx('robot');
    expect(m.fx.value).toBe('');
    expect(m.micTrack).toBe(raw);
  });

  it('listening to myself needs the mic open', async () => {
    const m = new LocalMedia();
    m.setMonitor(true);
    expect(m.monitor.value).toBe(false);
    await m.setMic(true);
    m.setMonitor(true);
    expect(m.monitor.value).toBe(true);
    expect(m.micTrack).toBe(raw);
    m.releaseMic();
    expect(m.monitor.value).toBe(false);
  });
});
