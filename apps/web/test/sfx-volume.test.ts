import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as Art from '../src/art/art.js';

/** A fresh sound engine per test: it keeps its audio context for the life of the module. */
let SFX: typeof Art.SFX;
let SOUND_IDS: string[];

interface Node {
  gain: {
    value: number;
    setValueAtTime(): void;
    exponentialRampToValueAtTime(): void;
    linearRampToValueAtTime(): void;
  };
  frequency: { value: number; setValueAtTime(): void; linearRampToValueAtTime(): void };
  type: string;
  connect(n: Node): Node;
  start(): void;
  stop(): void;
}
/** Every gain node made, in order: the five buses first (fx, alert, house, ring, invite), then one per note. */
const gains: Node[] = [];
/** Every node something was connected to, in order. */
const hits: Node[] = [];
const BUSES = ['fx', 'alert', 'house', 'ring', 'invite'];
let limiter: object | undefined;

const fake = (): Node => {
  const node: Node = {
    gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
    frequency: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} },
    type: '',
    connect(n) {
      hits.push(n);
      return n;
    },
    start() {},
    stop() {},
  };
  return node;
};
beforeEach(async () => {
  gains.length = 0;
  hits.length = 0;
  limiter = undefined;
  class FakeCtx {
    currentTime = 0;
    state = 'running';
    destination = fake();
    sampleRate = 8000;
    resume() {}
    createGain() {
      const g = fake();
      gains.push(g);
      return g;
    }
    createOscillator() {
      return fake();
    }
    createBiquadFilter() {
      return fake();
    }
    createDynamicsCompressor() {
      const c = Object.assign(fake(), {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
      });
      limiter = c;
      return c;
    }
    createBuffer() {
      return { getChannelData: () => new Float32Array(8) };
    }
    createBufferSource() {
      return fake();
    }
  }
  vi.stubGlobal('AudioContext', FakeCtx);
  vi.resetModules();
  ({ SFX, SOUND_IDS } = await import('../src/art/art.js'));
  SFX.ctx(); // the buses exist before the first sound, as they do once the page has been touched
});
afterEach(() => {
  SFX.stopRing();
  vi.unstubAllGlobals();
});

const TOP = 0.55 * 2 * 15;
/** The bus the last sound went to, with its master gain. */
const lastBus = () => {
  const bus = hits.filter((n) => gains.indexOf(n) >= 0 && gains.indexOf(n) < 5).at(-1)!;
  return { name: BUSES[gains.indexOf(bus)], gain: bus.gain.value };
};

it('puts a limiter before the speakers and every bus behind it', () => {
  expect(limiter).toMatchObject({
    threshold: { value: -6 },
    knee: { value: 6 },
    ratio: { value: 20 },
    attack: { value: 0.002 },
    release: { value: 0.15 },
  });
  // the five buses (each started at 50%, 15 times the old top level at 100%) end in the limiter
  expect(gains.slice(0, 5).map((g) => g.gain.value)).toEqual([TOP / 2, TOP / 2, TOP / 2, TOP / 2, TOP / 2]);
  expect(hits.filter((n) => n === (limiter as unknown as Node))).toHaveLength(5);
});

it('keeps each row on its own bus and level', () => {
  SFX.volume = 0.2;
  SFX.pop();
  expect(lastBus()).toEqual({ name: 'fx', gain: expect.closeTo(TOP * 0.2) });
  SFX.alertVolume = 1;
  SFX.chatChime();
  expect(lastBus()).toEqual({ name: 'alert', gain: expect.closeTo(TOP) });
  SFX.houseVolume = 0.1;
  SFX.chatPop();
  expect(lastBus()).toEqual({ name: 'house', gain: expect.closeTo(TOP * 0.1) });
  SFX.play('knock', 'invite');
  expect(lastBus().name).toBe('invite');
});

it('clamps a level to 0..1', () => {
  SFX.volume = 7;
  expect(SFX.volume).toBe(1);
  SFX.volume = -1;
  expect(SFX.volume).toBe(0);
  SFX.ringVolume = Number.NaN;
  expect(SFX.ringVolume).toBe(0);
});

it('plays the sound a row has chosen, and the same id is the same sound on any bus', () => {
  const count = (id: string, bus: string) => {
    const before = gains.length;
    SFX.play(id, bus);
    return gains.length - before;
  };
  for (const id of SOUND_IDS) expect(count(id, 'alert')).toBe(count(id, 'ring'));
  expect(count('chime_strong', 'fx')).toBe(3);
  expect(count('ring_trill', 'fx')).toBe(4);
  expect(count('pop', 'fx')).toBe(1);
  SFX.setPick('alert', 'pop');
  const before = gains.length;
  SFX.chatChime();
  expect(gains.length - before).toBe(1);
  SFX.setPick('alert', 'not-a-sound');
  expect(SFX.pick('alert')).toBe('pop');
});

it('rings the chosen sound on the ring bus or the invite bus, and stopRing(only) stops only that one', () => {
  SFX.ringVolume = 0.4;
  SFX.ring(3000);
  expect(lastBus()).toEqual({ name: 'ring', gain: expect.closeTo(TOP * 0.4) });
  expect(SFX.ringing).toBe(true);
  SFX.stopRing('invite');
  expect(SFX.ringing).toBe(true);
  SFX.stopRing('ring');
  expect(SFX.ringing).toBe(false);
  SFX.ring(3000, 'invite');
  expect(lastBus().name).toBe('invite');
  SFX.stopRing('ring');
  expect(SFX.ringing).toBe(true);
  SFX.stopRing();
  expect(SFX.ringing).toBe(false);
  SFX.ringVolume = 0;
  SFX.ring(3000);
  expect(lastBus().gain).toBe(0);
});

it('rings even with the effects switch off, and the switch still silences the effects', () => {
  SFX.on = false;
  try {
    SFX.ring(3000);
    expect(lastBus().name).toBe('ring');
    expect(SFX.ringing).toBe(true);
    SFX.stopRing();
    SFX.chatChime();
    expect(lastBus().name).toBe('alert');
    const before = gains.length;
    SFX.pop();
    expect(gains.length).toBe(before);
  } finally {
    SFX.on = true;
  }
});

it('rings from a sound file made from the chosen sound while the audio context is not running', () => {
  const made: { src: string; volume: number }[] = [];
  const blobs: Blob[] = [];
  vi.stubGlobal(
    'Audio',
    class {
      loop = false;
      volume = 1;
      currentTime = 0;
      constructor(public src: string) {
        made.push(this);
      }
      play() {
        return Promise.resolve();
      }
      pause() {}
    },
  );
  vi.stubGlobal('URL', {
    createObjectURL: (b: Blob) => {
      blobs.push(b);
      return `blob:${blobs.length}`;
    },
  });
  const ctx = SFX.ctx() as unknown as { state: string };
  ctx.state = 'suspended';
  SFX.ringVolume = 0.6;
  SFX.ring(3000);
  expect(made).toHaveLength(1);
  expect(made[0]!.volume).toBeCloseTo(0.6);
  expect(blobs[0]!.type).toBe('audio/wav');
  // a different sound is a different file; a level above the audio element's range never happens
  SFX.setPick('ring', 'chime_high');
  expect(made).toHaveLength(2);
  expect(blobs).toHaveLength(2);
  SFX.ringVolume = 1;
  expect(made[1]!.volume).toBeLessThanOrEqual(1);
  SFX.stopRing();
  ctx.state = 'running';
});
