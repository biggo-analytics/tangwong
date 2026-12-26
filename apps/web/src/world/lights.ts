import type { Light } from '../art/art.js';

type Brush = {
  x: number;
  y: number;
  radius: number;
  color: string;
  gradient: CanvasGradient;
};

// Keep only the latest gradient of each kind per light, in the original pass's
// coordinate space. Scaling a unit gradient can change WebKit's fractional zoom.
export class LightBrushes {
  private lamp = new WeakMap<Light, Brush>();
  private glow = new WeakMap<Light, Brush>();
  private mask = new WeakMap<Light, Brush>();

  gradient(
    g: CanvasRenderingContext2D,
    light: Light,
    pass: 'lamp' | 'glow' | 'mask',
    x: number,
    y: number,
    radius: number,
  ) {
    const brushes = this[pass];
    const prev = brushes.get(light);
    const color = light.c;
    if (prev && x === prev.x && y === prev.y && radius === prev.radius && color === prev.color) return prev.gradient;
    const gradient = g.createRadialGradient(x, y, 0, x, y, radius);
    if (pass === 'mask') {
      gradient.addColorStop(0, 'rgba(0,0,0,1)');
      gradient.addColorStop(0.5, 'rgba(0,0,0,.8)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      gradient.addColorStop(0, `rgba(${color},${pass === 'lamp' ? '.3' : '.2'})`);
      gradient.addColorStop(1, `rgba(${color},0)`);
    }
    brushes.set(light, { x, y, radius, color, gradient });
    return gradient;
  }
}
