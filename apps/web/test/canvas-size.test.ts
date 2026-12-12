import { describe, expect, it, vi } from 'vitest';
import { resizeCanvas } from '../src/world/canvas-size';

const portrait = { width: 374, height: 844 };
const landscape = { width: 828, height: 390 };

function phone() {
  const canvas = document.createElement('canvas');
  resizeCanvas(canvas, portrait, 2);
  const width = vi.spyOn(canvas, 'width', 'set');
  const height = vi.spyOn(canvas, 'height', 'set');
  return { canvas, width, height };
}

describe('map canvas backing size', () => {
  it('keeps the painted frame through repeated notifications and subpixel layout noise', () => {
    const { canvas, width, height } = phone();
    expect(resizeCanvas(canvas, portrait, 2)).toBe(false);
    expect(resizeCanvas(canvas, { width: 373.9, height: 844.1 }, 2)).toBe(false);
    expect(width).not.toHaveBeenCalled();
    expect(height).not.toHaveBeenCalled();
  });

  it('keeps the last usable size while the view is collapsed', () => {
    const { canvas } = phone();
    expect(resizeCanvas(canvas, { width: 0, height: 390 }, 2)).toBe(false);
    expect(resizeCanvas(canvas, { width: 828, height: 0 }, 2)).toBe(false);
    expect([canvas.width, canvas.height]).toEqual([748, 1688]);
  });

  it('changes just the height when the mobile toolbar moves', () => {
    const { canvas, width, height } = phone();
    expect(resizeCanvas(canvas, { ...portrait, height: 791.75 }, 2)).toBe(true);
    expect(width).not.toHaveBeenCalled();
    expect(height).toHaveBeenCalledExactlyOnceWith(1584);
  });

  it('shrinks before growing in both directions of rotation', () => {
    const { canvas, width, height } = phone();
    resizeCanvas(canvas, landscape, 2);
    expect(height).toHaveBeenCalledBefore(width);
    expect([canvas.width, canvas.height]).toEqual([1656, 780]);
    width.mockClear();
    height.mockClear();
    resizeCanvas(canvas, portrait, 2);
    expect(width).toHaveBeenCalledBefore(height);
    expect([canvas.width, canvas.height]).toEqual([748, 1688]);
  });

  it('tracks a changed pixel ratio even when the viewport stays the same', () => {
    const { canvas } = phone();
    expect(resizeCanvas(canvas, portrait, 1.5)).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([561, 1266]);
    expect(resizeCanvas(canvas, portrait, 1)).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([374, 844]);
  });
});
