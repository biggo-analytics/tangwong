import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SFX } from '../src/art/art.js';

/** A fake audio context that records the starting gain of every oscillator note (the value set on its gain node). */
const notes: number[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  notes.length = 0;
  class FakeCtx {
    currentTime = 0;
    state = 'running';
    destination = {};
    sampleRate = 8000;
    resume() {}
    createGain() {
      const gain = {
        value: 1,
        setValueAtTime: (v: number) => notes.push(v),
        exponentialRampToValueAtTime() {},
      };
      return { gain, connect: (n: unknown) => n };
    }
    createBiquadFilter() {
      return { type: '', frequency: { value: 0 }, connect: (n: unknown) => n };
    }
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: (n: unknown) => n,
      };
    }
    createOscillator() {
      const o = {
        type: '',
        frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect: (n: unknown) => n,
        start() {},
        stop() {},
      };
      return o;
    }
  }
  vi.stubGlobal('AudioContext', FakeCtx);
});
afterEach(() => {
  SFX.setPick('ring', 'ring_trill');
  SFX.setPick('alert', 'chime_strong');
  SFX.stopRing();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('rings each note at gain .3 (the other effects keep their own level)', () => {
  SFX.setPick('ring', 'ring_soft'); // the sine notes as they always were (the new default is the louder warble)
  SFX.ring(12000);
  expect(notes).toEqual([0.3, 0.3, 0.3, 0.3]);
  notes.length = 0;
  SFX.pop();
  expect(notes).toEqual([0.12]);
});

it('keeps repeating until stopRing or the time runs out', () => {
  SFX.setPick('ring', 'ring_soft');
  SFX.ring(5000);
  expect(SFX.ringing).toBe(true);
  vi.advanceTimersByTime(3700);
  expect(notes.length).toBe(12); // the first burst and two repeats, four notes each
  vi.advanceTimersByTime(1400);
  expect(SFX.ringing).toBe(false);
});

it('has chat sounds at gain .2 and leaves pop and chime as they were', () => {
  SFX.setPick('house', 'pop');
  SFX.setPick('alert', 'chime_soft'); // the sine chime as it always was (the new default is the stronger one)
  SFX.chatPop();
  expect(notes).toHaveLength(1);
  expect(notes[0]).toBeCloseTo(0.09); // the pop of the library is the "strong" one: a square wave at .45 of the gain
  notes.length = 0;
  SFX.chatChime();
  expect(notes).toEqual([0.2, 0.2, 0.2]);
  notes.length = 0;
  SFX.pop();
  SFX.chime();
  expect(notes).toEqual([0.12, 0.13, 0.13, 0.1]);
});
