import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type DoorState, doorKey, OPEN_LAST } from '../src/world/auto-door';
import { DoorArt } from '../src/world/door-art';
import { ctxOf, usePixelCanvas } from './pixel-canvas';

beforeEach(() => {
  usePixelCanvas();
});
afterEach(() => vi.restoreAllMocks());

function surface(color?: string) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  if (color) {
    g.fillStyle = color;
    g.fillRect(0, 0, 128, 128);
  }
  return { cv, g, pixels: ctxOf(cv) };
}

const south: DoorState = { room: 1, side: 's', x: 3, y: 2, w: 2, h: 1, px: 48, top: 48, f: OPEN_LAST, empty: 0 };

it('reuses a door frame until the room is repainted, then shows the new floor below its lintel', () => {
  const art = new DoorArt();
  const { g, pixels } = surface();
  const draw = () => {
    art.drawLayer(g, [south], [], null);
    return pixels.calls.at(-1)!.args[0];
  };
  const floor = (color: string) => new Map([[doorKey(south), surface(color).cv]]);
  art.reset(floor('#336699'));
  const first = draw();
  expect(pixels.pixel(64, 52)).toBeNull();
  expect(pixels.pixel(64, 64)).toBe('#336699');
  expect(draw()).toBe(first);
  art.reset(floor('#998855'));
  expect(draw()).not.toBe(first);
  expect(pixels.pixel(64, 64)).toBe('#998855');
});

it('only overlaps the walker at the lintel and jambs while inside the door', () => {
  const art = new DoorArt();
  const { g, pixels } = surface('#cc0000');
  const plots = [{ id: 1, x: 0, y: 0, cv: surface('#00bb00').cv }];
  const overlap = (y: number) => art.drawOverlay(g, [south], plots, [{ x: 64, y }]);
  overlap(81);
  expect(pixels.pixel(64, 50)).toBe('#cc0000');
  overlap(64);
  expect(pixels.pixel(64, 50)).toBe('#00bb00');
  expect(pixels.pixel(54, 62)).toBe('#00bb00');
  expect(pixels.pixel(72, 62)).toBe('#00bb00');
  expect(pixels.pixel(64, 62)).toBe('#cc0000');
});

it.each(['e', 'w'] as const)('swings the %s side door out of the passage and leaves the jambs in place', (side) => {
  const art = new DoorArt();
  const door = { ...south, side, w: 1, h: 2, f: 0 };
  const draw = () => {
    const { g, pixels } = surface();
    art.drawLayer(g, [door], [], null);
    return pixels;
  };
  expect(draw().pixel(56, 64)).not.toBeNull();
  door.f = 3;
  const swinging = draw();
  expect(swinging.pixel(side === 'e' ? 80 : 32, 56)).not.toBeNull();
  expect(swinging.pixel(side === 'e' ? 32 : 80, 56)).toBeNull();
  door.f = OPEN_LAST;
  const open = draw();
  expect(open.pixel(56, 64)).toBeNull();
  expect(open.pixel(56, 49)).not.toBeNull();
  expect(open.pixel(56, 78)).not.toBeNull();
});
