import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SFX } from '../src/art/art.js';

interface Node {
  gain: { value: number; setValueAtTime(): void; exponentialRampToValueAtTime(): void };
  to?: Node;
  connect(n: Node): Node;
}
/** Every note's own gain node, so the master it ends in (the effect bus or the alert bus) can be read. */
const notes: Node[] = [];
beforeEach(() => {
  notes.length = 0;
  class FakeCtx {
    currentTime = 0;
    state = 'running';
    destination = {} as Node;
    sampleRate = 8000;
    resume() {}
    createGain(): Node {
      const node: Node = {
        gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect(n) {
          node.to = n;
          return n;
        },
      };
      notes.push(node);
      return node;
    }
    createOscillator() {
      return {
        type: '',
        frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect: (n: Node) => n,
        start() {},
        stop() {},
      };
    }
  }
  vi.stubGlobal('AudioContext', FakeCtx);
});
afterEach(() => {
  SFX.volume = 1;
  SFX.alertVolume = 1;
  SFX.stopRing();
  vi.unstubAllGlobals();
});

/** The master level (`.55` at full) of the bus the last played note went to. */
const lastBus = () => notes.filter((n) => n.to?.gain).at(-1)?.to?.gain.value;

it('keeps the effect and the alert sounds on their own master levels', () => {
  SFX.volume = 0.5;
  SFX.alertVolume = 1;
  SFX.pop();
  expect(lastBus()).toBeCloseTo(0.275);
  SFX.chatPop();
  expect(lastBus()).toBeCloseTo(0.55);
  SFX.chime();
  expect(lastBus()).toBeCloseTo(0.55);
  SFX.alertVolume = 0.2;
  SFX.chatChime();
  expect(lastBus()).toBeCloseTo(0.11);
  SFX.pop();
  expect(lastBus()).toBeCloseTo(0.275);
});

it('applies a level set before the first sound, clamps it, and the ring follows the alert level', () => {
  SFX.volume = 7;
  expect(SFX.volume).toBe(1);
  SFX.volume = -1;
  SFX.alertVolume = 0.4;
  SFX.ring(3000);
  expect(lastBus()).toBeCloseTo(0.22);
  SFX.stopRing();
});
