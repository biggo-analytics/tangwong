// The map uses x to the right and y toward the viewer. The camera orbits a point on the floor.
// Use the same basis for label anchors, floor picks, panning and the GPU's perspective transform.
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const focal = 2.75;

export class OfficeCamera {
  yaw = 0.25;
  pitch = 0.87;
  distance = 490;
  panX = 0;
  panY = 0;

  rotate(dx: number, dy: number) {
    this.begun = 0;
    this.yaw += dx * 0.006;
    this.pitch = clamp(this.pitch + dy * 0.005, 0.4, 1.4);
  }

  private from = 0;
  private to = 0;
  private begun = 0;
  /** Turn by this much: at once, or as a short glide that `step` carries on. */
  turn(by: number, now = 0, glide = false) {
    if (!glide) {
      this.yaw += by;
      this.begun = 0;
      return;
    }
    // (a second press before the first turn ends adds to it)
    this.to = (this.begun ? this.to : this.yaw) + by;
    this.from = this.yaw;
    this.begun = now;
  }
  step(now: number) {
    if (!this.begun) return;
    const t = clamp((now - this.begun) / 260, 0, 1);
    this.yaw = this.from + (this.to - this.from) * t * (2 - t);
    if (t === 1) this.begun = 0;
  }

  scale(ratio: number) {
    this.distance = clamp(this.distance * ratio, 105, 1250);
  }

  frame(x: number, y: number, width: number, height: number) {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const cos = Math.cos(this.pitch);
    const sin = Math.sin(this.pitch);
    const d = this.distance;
    const cx = x + this.panX - s * d * 0.137;
    const cy = y + this.panY - c * d * 0.137;
    // a narrow window (a phone upright) sees further to the sides than its width alone would give it
    const f = (focal * Math.min(height, width * 1.3)) / 2;
    const near = d * 0.08;
    const far = 5000;
    const a = (far + near) / (far - near);
    const b = (2 * far * near) / (far - near);
    const fx = (f * 2) / width,
      fy = (f * 2) / height;
    const w = d + (s * cx + c * cy) * cos;
    const matrix = new Float32Array([
      c * fx,
      -s * sin * fy,
      -a * s * cos,
      -s * cos,
      -s * fx,
      -c * sin * fy,
      -a * c * cos,
      -c * cos,
      0,
      cos * fy,
      -a * sin,
      -sin,
      (s * cy - c * cx) * fx,
      (s * cx + c * cy) * sin * fy,
      a * w - b,
      w,
    ]);
    return {
      cx,
      cy,
      width,
      height,
      yaw: this.yaw,
      distance: d,
      /** The size of one CSS pixel on a surface one unit away. */
      pixel: 1 / f,
      matrix,
      eye: [cx + s * d * cos, cy + c * d * cos, d * sin] as const,
      // Every part, including the speaker ring and shadow, lies inside a sphere
      // of radius 24 about the torso. Test it against the four side planes before
      // building any triangles. A point test on the head would clip the feet.
      avatarVisible(px: number, py: number) {
        const dx = px - cx;
        const dy = py - cy;
        const toward = s * dx + c * dy;
        const depth = d - toward * cos - 16 * sin;
        return (
          Math.abs((dx * c - dy * s) * fx) <= depth + 24 * Math.sqrt(1 + fx * fx) &&
          Math.abs((toward * sin - 16 * cos) * fy) <= depth + 24 * Math.sqrt(1 + fy * fy)
        );
      },
      project(px: number, py: number, z: number) {
        const dx = px - cx;
        const dy = py - cy;
        const toward = s * dx + c * dy;
        const depth = d - toward * cos - z * sin;
        if (depth <= near || depth >= far) return null;
        const k = f / depth;
        return { x: width / 2 + (dx * c - dy * s) * k, y: height / 2 + (toward * sin - z * cos) * k, k };
      },
      floor(u: number, v: number) {
        const down = (v - height / 2) / f;
        const div = sin + down * cos;
        if (div <= 0.001) return null;
        const toward = (down * d) / div;
        const right = ((u - width / 2) * (d - toward * cos)) / f;
        return { x: cx + c * right + s * toward, y: cy - s * right + c * toward };
      },
    };
  }
}

export type OfficeFrame = ReturnType<OfficeCamera['frame']>;

type Vec = [number, number, number];
/** The space a piece fills. `wall`: what it hangs on, as a place in `wallSinks` (0 or none: it stands on the floor). */
export type PickBox = { id: number; min: Vec; max: Vec; wall?: number };

/** Return the closest furnished piece hit by the eye-to-floor ray. A click on a monitor can
 * hit floor several desks away when the camera is low. The sprite rectangles aren't useful here.
 * `sinks` says how far each wall is down: what hangs on a wall that made way for the camera cannot be hit where it was. */
export function pickOffice(
  frame: OfficeFrame,
  floor: { x: number; y: number },
  boxes: readonly PickBox[],
  sinks?: ArrayLike<number>,
) {
  const from = frame.eye;
  const delta: Vec = [floor.x - from[0], floor.y - from[1], -from[2]];
  let closest = 1;
  let hit: number | null = null;
  for (const box of boxes) {
    let enter = 0;
    let exit = closest;
    const down = sinks?.[box.wall ?? 0] ?? 0;
    for (const i of [0, 1, 2] as const) {
      const min = box.min[i] - (i === 2 ? down : 0);
      const max = box.max[i] - (i === 2 ? down : 0);
      if (Math.abs(delta[i]) < 1e-8) {
        if (from[i] < min || from[i] > max) {
          exit = -1;
          break;
        }
        continue;
      }
      const a = (min - from[i]) / delta[i];
      const b = (max - from[i]) / delta[i];
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (enter > exit) break;
    }
    if (enter <= exit) {
      closest = enter;
      hit = box.id;
    }
  }
  return hit;
}
