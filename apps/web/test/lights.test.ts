import { expect, it, vi } from 'vitest';
import { LightBrushes } from '../src/world/lights';

it('reuses gradients only for matching map or screen coordinates, radius, pass and color', () => {
  const make = vi.fn(() => ({ addColorStop: vi.fn() }));
  const g = { createRadialGradient: make, setTransform: vi.fn() } as unknown as CanvasRenderingContext2D;
  const cache = new LightBrushes();
  const light = { x: 12, y: 40, r: 20, c: '125,70,90' };
  const brush = (pass: 'lamp' | 'glow' | 'mask', radius = 20) =>
    cache.gradient(g, light, pass, light.x, light.y, radius);
  const day = brush('lamp');
  const night = brush('glow');
  const mask = brush('mask');
  expect(day).not.toBe(night);
  expect(day.addColorStop).toHaveBeenCalledWith(0, 'rgba(125,70,90,.3)');
  expect(night.addColorStop).toHaveBeenCalledWith(0, 'rgba(125,70,90,.2)');
  g.setTransform(2.1, 0, 0, 2.1, -100, 40);
  expect(brush('lamp')).toBe(day);
  expect(brush('glow')).toBe(night);
  expect(brush('mask')).toBe(mask);
  expect(make).toHaveBeenCalledTimes(3);
  expect(brush('mask', 18.5)).not.toBe(mask);
  expect(make).toHaveBeenLastCalledWith(12, 40, 0, 12, 40, 18.5);
  const steady = brush('mask');
  expect(steady).not.toBe(mask);
  light.x++;
  expect(brush('mask')).not.toBe(steady);
  light.c = '80,80,80';
  expect(brush('glow')).not.toBe(night);
});
