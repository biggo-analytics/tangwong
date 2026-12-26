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
    this.yaw += dx * 0.006;
    this.pitch = clamp(this.pitch + dy * 0.005, 0.4, 1.4);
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
    const f = (focal * height) / 2;
    const near = 6;
    const far = 5000;
    const a = (far + near) / (far - near);
    const b = (2 * far * near) / (far - near);
    const fx = (f * 2) / width;
    const w = d + (s * cx + c * cy) * cos;
    const matrix = new Float32Array([
      c * fx,
      -s * sin * focal,
      -a * s * cos,
      -s * cos,
      -s * fx,
      -c * sin * focal,
      -a * c * cos,
      -c * cos,
      0,
      cos * focal,
      -a * sin,
      -sin,
      (s * cy - c * cx) * fx,
      (s * cx + c * cy) * sin * focal,
      a * w - b,
      w,
    ]);
    return {
      cx,
      cy,
      width,
      height,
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
          Math.abs((toward * sin - 16 * cos) * focal) <= depth + 24 * Math.sqrt(1 + focal * focal)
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
export type PickBox = { id: number; min: Vec; max: Vec };

/** Return the closest furnished piece hit by the eye-to-floor ray. A click on a monitor can
 * hit floor several desks away when the camera is low. The sprite rectangles aren't useful here. */
export function pickOffice(frame: OfficeFrame, floor: { x: number; y: number }, boxes: readonly PickBox[]) {
  const from = frame.eye;
  const delta: Vec = [floor.x - from[0], floor.y - from[1], -from[2]];
  let closest = 1;
  let hit: number | null = null;
  for (const box of boxes) {
    let enter = 0;
    let exit = closest;
    for (const i of [0, 1, 2] as const) {
      if (Math.abs(delta[i]) < 1e-8) {
        if (from[i] < box.min[i] || from[i] > box.max[i]) {
          exit = -1;
          break;
        }
        continue;
      }
      const a = (box.min[i] - from[i]) / delta[i];
      const b = (box.max[i] - from[i]) / delta[i];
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
