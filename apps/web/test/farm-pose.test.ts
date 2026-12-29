import { describe, expect, it } from 'vitest';
import { facesLeft, handAt, TOOLS } from '../src/art/farm-pose';
import hands from '../src/art/hand-points.json';
import { POSE_DEFS } from '../src/art/poses';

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
    const i = list.findIndex((h) => h === null);
    expect(i).toBeGreaterThan(0);
    expect(handAt(9, i)).toEqual(list[i - 1]);
    expect(handAt(5, 0)).toEqual([8, 26]);
  });
  it('knows which frames face left', () => {
    expect(facesLeft(13, 12)).toBe(true);
    expect(facesLeft(13, 0)).toBe(false);
    expect(facesLeft(13, 18)).toBe(false);
  });
});
