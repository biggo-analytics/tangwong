import { describe, expect, it } from 'vitest';
import { fitTag } from '../src/world/tag-fit';

describe('fitTag: a name tag stays on the screen', () => {
  const CW = 800;
  const M = 4;
  it('leaves a tag that fits where it is', () => {
    expect(fitTag(300, 120, CW, M, 360)).toBe(300);
  });
  it('slides a tag in from the left edge', () => {
    // centred on a person 20px from the edge, a 200px tag would start at -80
    expect(fitTag(-80, 200, CW, M, 20)).toBe(M);
  });
  it('slides a tag in from the right edge', () => {
    // a person 780px from the left edge: the 200px tag would end at 880
    expect(fitTag(680, 200, CW, M, 780)).toBe(CW - 200 - M);
  });
  it('leaves the tag of a person who is off the screen as it is', () => {
    expect(fitTag(-300, 200, CW, M, -200)).toBe(-300);
    expect(fitTag(900, 200, CW, M, 1000)).toBe(900);
  });
  it('starts a tag wider than the screen at the left margin, never past it', () => {
    expect(fitTag(100, 900, CW, M, 400)).toBe(M);
  });
});
