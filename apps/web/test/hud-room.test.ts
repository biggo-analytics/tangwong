import { describe, expect, it } from 'vitest';
import { cameraAt, centredOn, coveredBy, hudInsets, NO_INSETS } from '../src/world/hud-room';

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
const canvas = box(0, 0, 390, 844);
const screen = { width: 390, height: 844 };

describe('what the HUD covers', () => {
  it('reaches down to the lowest thing at the top and up to the highest at the bottom', () => {
    const top = [box(14, 14, 40, 40), box(14, 62, 100, 42), box(0, 500, 0, 0)];
    const bottom = [box(10, 778, 370, 56), box(20, 640, 110, 110)];
    expect(coveredBy(canvas, top, bottom, NO_INSETS, screen)).toEqual({ top: 104, bottom: 204, left: 0, right: 0 });
  });

  it('counts only the safe area that reaches into the canvas, and never more than a share of a side', () => {
    const safe = { top: 47, right: 44, bottom: 34, left: 44 };
    expect(coveredBy(canvas, [], [], safe, screen)).toEqual({ top: 47, bottom: 34, left: 44, right: 44 });
    const inside = box(44, 47, 302, 763);
    expect(coveredBy(inside, [], [], safe, screen)).toEqual(NO_INSETS);
    expect(coveredBy(canvas, [box(0, 0, 390, 700)], [], NO_INSETS, screen).top).toBe(844 * 0.4);
  });

  it('reads the elements beside the canvas', () => {
    const world = document.createElement('div');
    const canvasEl = document.createElement('canvas');
    const dock = document.createElement('div');
    dock.className = 'dock';
    world.append(canvasEl, dock);
    canvasEl.getBoundingClientRect = () => canvas as DOMRect;
    dock.getBoundingClientRect = () => box(10, 778, 370, 56) as DOMRect;
    document.body.append(world);
    expect(hudInsets(canvasEl)).toEqual({ top: 0, bottom: 66, left: 0, right: 0 });
    world.remove();
  });

  it('finds the catalog panel outside the box that holds the canvas', () => {
    const world = document.createElement('div');
    const canvasEl = document.createElement('canvas');
    const panel = document.createElement('aside');
    panel.className = 'decor cat';
    world.append(canvasEl);
    canvasEl.getBoundingClientRect = () => box(0, 0, 1000, 800) as DOMRect;
    panel.getBoundingClientRect = () => box(540, 12, 450, 776) as DOMRect;
    document.body.append(world, panel);
    expect(hudInsets(canvasEl, true).right).toBe(460);
    // a camera that still follows us (the panel is up a moment before decorating starts) is left alone
    expect(hudInsets(canvasEl).right).toBe(0);
    world.remove();
    panel.remove();
  });
});

describe('where the camera may go', () => {
  // a map 0..1000 seen through 400, with 100 covered before and 60 after
  const at = (want: number) => cameraAt(0, 1000, 400, 100, 60, want);

  it('runs past each edge by what is covered there', () => {
    expect(at(-500)).toBe(-100);
    expect(at(5000)).toBe(660);
    expect(at(300)).toBe(300);
  });

  it('keeps the old limits with nothing over the map', () => {
    expect(cameraAt(0, 1000, 400, 0, 0, -500)).toBe(0);
    expect(cameraAt(0, 1000, 400, 0, 0, 5000)).toBe(600);
  });

  it('centres a map that fits, and moves it no further than keeps it uncovered', () => {
    expect(cameraAt(0, 200, 400, 0, 0, 999)).toBe(-100);
    expect(cameraAt(0, 200, 400, 60, 60, 999)).toBe(-100);
    expect(cameraAt(0, 200, 400, 150, 20, 999)).toBe(-150);
    expect(cameraAt(0, 200, 400, 20, 150, 999)).toBe(-50);
  });

  it('puts a point in the middle of what is left uncovered', () => {
    expect(centredOn(500, 400, 100, 60)).toBe(280);
    expect(500 - 280).toBe(100 + (400 - 160) / 2);
  });
});

describe('a panel on the right side (the decorating catalog)', () => {
  const wide = box(0, 0, 1000, 800);
  const view = { width: 1000, height: 800 };
  it('lets the camera go past the map by the width of the panel', () => {
    expect(coveredBy(wide, [], [], NO_INSETS, view, [box(540, 12, 450, 776)]).right).toBe(460);
  });
  it('ignores a panel that is not on the right: a bottom sheet, a hidden one', () => {
    expect(coveredBy(wide, [], [], NO_INSETS, view, [box(8, 400, 984, 392)]).right).toBe(0);
    expect(coveredBy(wide, [], [], NO_INSETS, view, [box(540, 0, 0, 0)]).right).toBe(0);
  });
});
