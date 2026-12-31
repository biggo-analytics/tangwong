import { describe, expect, it } from 'vitest';
import { facesLeft, handAt, layerPlace, TOOLS } from '../src/art/farm-pose';
import hands from '../src/art/hand-points.json';
import { POSE_DEFS, poseFrame } from '../src/art/poses';

describe('the hand a farm tool is drawn in', () => {
  it('has an icon for every tool a pose uses', () => {
    for (const d of Object.values(POSE_DEFS)) {
      if (d.tool) expect(TOOLS).toContain(d.tool);
      if (d.farm?.intro?.tool) expect(TOOLS).toContain(d.farm.intro.tool);
    }
  });
  it('finds the hand of a frame, from the table', () => {
    expect(handAt(13, 3)).toEqual((hands as Record<string, number[][]>)['13']![3]);
  });
  it('takes the nearest earlier hand when a frame hides it, and rests when there is none', () => {
    const list = (hands as Record<string, (number[] | null)[]>)['9']!;
    const i = list.indexOf(null);
    expect(i).toBeGreaterThan(0);
    const [bx, by] = list[i - 1] as [number, number];
    // (facing sideways a hand over the middle of the body is moved to its front edge, see below)
    expect(handAt(9, i)[1]).toBe(Math.min(by, bx > 4 && bx < 12 ? 25 : 99));
    expect(handAt(5, 0)).toEqual([8, 26]);
  });
  it('brings a hand hidden behind the body to the front edge of it, facing sideways', () => {
    for (let c = 0; c < 6; c++) {
      const right = handAt(13, c);
      const left = handAt(13, 12 + c);
      expect(right[0] === 11 || right[0] >= 12 || right[0] <= 4).toBe(true);
      expect(left[0] === 4 || left[0] <= 4 || left[0] >= 12).toBe(true);
    }
  });
  it('knows which frames face left', () => {
    expect(facesLeft(13, 12)).toBe(true);
    expect(facesLeft(13, 0)).toBe(false);
    expect(facesLeft(13, 18)).toBe(false);
  });
  it('plays a frame of the tool layer sheet (3 rows of 48 px, up to 56 frames wide) for every frame of the poses that use it', () => {
    for (const k of ['water', 'dig', 'chop'] as const) {
      const d = POSE_DEFS[k];
      for (const dir of ['right', 'up', 'left', 'down'] as const)
        for (const i of d.loop) {
          const l = poseFrame(k, dir, i * d.ms).farm?.layer;
          expect(l).toBeDefined();
          expect(l!.row).toBeLessThan(3);
          expect(l!.idx).toBeLessThan(4 * d.layer!.per);
        }
    }
  });
  it('holds the watering can low at the hip, to one side facing the camera and behind the body facing away', () => {
    const dirs = [0, 14, 28, 42]; // the first frame of right, up, left, down
    const [right, up, left, down] = dirs.map((idx) => layerPlace(2, idx));
    expect(right!.dy).toBeGreaterThan(layerPlace(0, 0).dy);
    expect(left!.dy).toBe(right!.dy);
    expect(up!.behind).toBe(true);
    expect(down!.dx).toBeGreaterThan(0);
    expect(down!.behind).toBe(false);
    expect(layerPlace(0, 0)).toEqual({ dx: 0, dy: 4, behind: false });
  });
});
