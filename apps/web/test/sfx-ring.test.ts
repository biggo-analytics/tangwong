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
  SFX.stopRing();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('rings each note at gain .3 (the other effects keep their own level)', () => {
  SFX.ring(12000);
  expect(notes).toEqual([0.3, 0.3, 0.3, 0.3]);
  notes.length = 0;
  SFX.pop();
  expect(notes).toEqual([0.12]);
});

it('keeps repeating until stopRing or the time runs out', () => {
  SFX.ring(5000);
  expect(SFX.ringing).toBe(true);
  vi.advanceTimersByTime(3700);
  expect(notes.length).toBe(12); // the first burst and two repeats, four notes each
  vi.advanceTimersByTime(1400);
  expect(SFX.ringing).toBe(false);
});

it('has chat sounds at gain .2 and leaves pop and chime as they were', () => {
  SFX.chatPop();
  expect(notes).toEqual([0.2]);
  notes.length = 0;
  SFX.chatChime();
  expect(notes).toEqual([0.2, 0.2, 0.2]);
  notes.length = 0;
  SFX.pop();
  SFX.chime();
  expect(notes).toEqual([0.12, 0.13, 0.13, 0.1]);
});
