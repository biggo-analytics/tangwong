import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SFX } from '../src/art/art.js';
import { armAudioUnlock } from '../src/lib/audio-unlock';

/** A context that starts suspended, as a browser makes it outside a gesture, and only runs once a gesture resumed it. */
let gesture = false;
let started = 0;
let made = 0;
const resumes: boolean[] = [];
beforeEach(() => {
  gesture = false;
  started = 0;
  made = 0;
  resumes.length = 0;
  const node = () => ({
    gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
    threshold: { value: 0 },
    knee: { value: 0 },
    ratio: { value: 0 },
    attack: { value: 0 },
    release: { value: 0 },
    type: '',
    frequency: { value: 0 },
    connect: (n: unknown) => n,
  });
  class FakeCtx {
    currentTime = 0;
    state = 'suspended';
    destination = {};
    sampleRate = 8000;
    constructor() {
      made++;
      // a context made inside a gesture runs at once
      if (gesture) this.state = 'running';
    }
    resume() {
      resumes.push(gesture);
      if (gesture) this.state = 'running';
      return Promise.resolve();
    }
    createGain = node;
    createBiquadFilter = node;
    createDynamicsCompressor = node;
    createOscillator() {
      return {
        type: '',
        frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect: (n: unknown) => n,
        start: () => started++,
        stop() {},
      };
    }
  }
  vi.stubGlobal('AudioContext', FakeCtx);
});
afterEach(() => {
  SFX.on = true;
  SFX.alertVolume = 1;
  SFX.stopRing();
  vi.unstubAllGlobals();
});

it('opens the audio context from the first touch, click or key press, before any call', () => {
  const stop = armAudioUnlock(SFX);
  expect(made).toBe(0);
  gesture = true;
  dispatchEvent(new Event('pointerdown'));
  expect(made).toBe(1);
  expect(SFX.ctx()?.state).toBe('running');
  // the call that comes later rings into a running context
  gesture = false;
  SFX.ring(3000);
  expect(started).toBe(4);
  expect(SFX.ctx()?.state).toBe('running');
  stop();
  SFX.stopRing();
});

it('turning off the game and effect sounds does not silence a call or the chat sounds', () => {
  SFX.on = false;
  SFX.card();
  SFX.pop();
  expect(started).toBe(0);
  SFX.ring(3000);
  expect(started).toBe(4);
  expect(SFX.ringing).toBe(true);
  SFX.chatChime();
  expect(started).toBe(7);
  SFX.alertVolume = 0;
  SFX.stopRing();
});

it('rings from a file while the context cannot run, then from notes once it can, and stops both', async () => {
  // a fresh sound module, whose context is not made yet (the others ran theirs already)
  vi.resetModules();
  const { SFX } = await import('../src/art/art.js');
  vi.useFakeTimers();
  const played: string[] = [];
  class FakeAudio {
    loop = false;
    volume = 1;
    currentTime = 0;
    constructor(public src: string) {}
    play() {
      played.push('play');
      return Promise.resolve();
    }
    pause() {
      played.push('pause');
    }
  }
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:ring' });
  try {
    // no touch yet: the context stays suspended, so the notes are not queued on a stopped clock
    SFX.ring(10_000);
    expect(started).toBe(0);
    expect(played).toEqual(['play']);
    // the person touches the page: the next burst plays the notes and the file is let go
    gesture = true;
    vi.advanceTimersByTime(1800);
    expect(started).toBe(4);
    expect(played.at(-1)).toBe('pause');
    SFX.stopRing();
    expect(SFX.ringing).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
