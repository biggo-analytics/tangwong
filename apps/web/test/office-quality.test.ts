import { describe, expect, it } from 'vitest';
import { firstQuality, LEVELS, Pace, pixelRatio, type Quality } from '../src/world/office-quality';

const mac = { renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)', touch: false };

describe('the first guess of how much the 3D office draws', () => {
  it('gives a computer or a phone with a real graphics card the full picture', () => {
    for (const renderer of [
      mac.renderer,
      'Apple GPU',
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      '',
    ])
      expect(firstQuality({ renderer, touch: false, cores: 8, memory: 8 })).toBe(2);
    expect(firstQuality({ renderer: 'Adreno (TM) 740', touch: true, cores: 8, memory: 8 })).toBe(2);
    // a browser that tells nothing about the machine
    expect(firstQuality({ renderer: 'Apple GPU', touch: true })).toBe(2);
  });
  it('starts light where the processor has to paint', () => {
    for (const renderer of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'llvmpipe (LLVM 17.0.6, 256 bits)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
    ])
      expect(firstQuality({ renderer, touch: false, cores: 16, memory: 32 })).toBe(0);
  });
  it('steps down for old graphics and small phones', () => {
    expect(firstQuality({ renderer: 'Intel(R) HD Graphics 4000', touch: false })).toBe(1);
    expect(firstQuality({ renderer: 'Mali-T720', touch: true })).toBe(0);
    expect(firstQuality({ ...mac, cores: 2 })).toBe(1);
    expect(firstQuality({ renderer: 'Adreno (TM) 610', touch: true, cores: 8, memory: 4 })).toBe(1);
    expect(firstQuality({ renderer: 'PowerVR Rogue GE8320', touch: true, cores: 8, memory: 2 })).toBe(0);
  });
});

describe('the pace of the first frames', () => {
  const frames = (pace: Pace, times: number[]) => times.map((ms) => pace.took(ms));

  it('keeps a level that is fast enough, however slow the very first frame was', () => {
    const pace = new Pace(2);
    expect(pace.timing).toBe(true);
    expect(frames(pace, [900, 40, 22, 9, 14])).toEqual([false, false, false, false, false]);
    expect(pace.quality).toBe(2);
    expect(pace.timing).toBe(false);
  });
  it('goes down one step at a time and times the next level again', () => {
    const pace = new Pace(2);
    expect(frames(pace, [500, 40, 38, 41, 39])).toEqual([false, false, false, false, true]);
    expect(pace.quality).toBe(1);
    expect(pace.timing).toBe(true);
    expect(frames(pace, [90, 30, 26, 33, 31]).at(-1)).toBe(true);
    expect(pace.quality).toBe(0);
    // there is nothing lighter, so nothing left to time
    expect(pace.timing).toBe(false);
    expect(pace.took(400)).toBe(false);
  });
  it('drops to the lightest at once when a frame is hopeless', () => {
    const second = new Pace(2);
    expect(frames(second, [1800, 700])).toEqual([false, true]);
    expect(second.quality).toBe(0);
    const first = new Pace(2);
    expect(first.took(6000)).toBe(true);
    expect(first.quality).toBe(0);
    expect(first.timing).toBe(false);
  });
  it('does not time a level that proved itself earlier, nor the lightest one', () => {
    expect(new Pace(2, true).timing).toBe(false);
    expect(new Pace(0).timing).toBe(false);
  });
});

it('paints as sharp as the screen, but never more pixels than the level allows', () => {
  expect(pixelRatio(2, 640, 600, 2, 2)).toBe(2);
  expect(pixelRatio(2, 640, 600, 2, 1)).toBe(1);
  expect(pixelRatio(2, 640, 600, 1, 3)).toBe(1);
  const painted = (quality: Quality, w: number, h: number, screen: number) =>
    w * h * pixelRatio(quality, w, h, 2, screen) ** 2;
  for (const quality of [0, 1, 2] as Quality[]) {
    // a window full of a dense screen is only as sharp as the budget for sharpness allows
    expect(painted(quality, 1000, 800, 2)).toBeCloseTo(LEVELS[quality].pixels, -1);
    // a very large window reaches the end of what a frame may paint, on any screen
    for (const screen of [1, 1.5, 2])
      expect(painted(quality, 2560, 1440, screen)).toBeCloseTo(LEVELS[quality].most, -1);
  }
  // a large plain screen still gets a pixel of its own for each of its pixels
  expect(pixelRatio(2, 2176, 1420, 2, 1)).toBe(1);
  // each step is heavier than the one before in everything it sets
  for (const key of ['most', 'pixels', 'map', 'shade', 'open', 'taps', 'detail'] as const)
    expect(LEVELS[0][key] < LEVELS[1][key] && LEVELS[1][key] < LEVELS[2][key]).toBe(true);
});
