import { describe, expect, it } from 'vitest';
import { fitSize, REPORT_IMAGE_SIDE } from '../src/lib/shrink-image';

describe('fitSize', () => {
  it('keeps the shape and brings the longest side down to the limit', () => {
    expect(fitSize(4000, 3000)).toEqual({ w: REPORT_IMAGE_SIDE, h: 960 });
    expect(fitSize(3000, 4000)).toEqual({ w: 960, h: REPORT_IMAGE_SIDE });
    expect(fitSize(5000, 100)).toEqual({ w: REPORT_IMAGE_SIDE, h: 26 });
  });

  it('never enlarges a small picture and never reaches zero', () => {
    expect(fitSize(300, 200)).toEqual({ w: 300, h: 200 });
    expect(fitSize(100_000, 1)).toEqual({ w: REPORT_IMAGE_SIDE, h: 1 });
    expect(fitSize(0, 0)).toEqual({ w: 1, h: 1 });
  });
});
