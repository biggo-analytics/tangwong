import { describe, expect, it } from 'vitest';
import { DAY_MS, DECOR_BY_ID, decorAs, decorSolid, growStage } from '../src/art/decor';

describe('growStage', () => {
  const at = 1_000_000;
  it('starts as a seedling and gains a stage per real day', () => {
    expect(growStage(at, at)).toBe(1);
    expect(growStage(at, at + DAY_MS - 1)).toBe(1);
    expect(growStage(at, at + DAY_MS)).toBe(2);
    expect(growStage(at, at + 2 * DAY_MS)).toBe(3);
    expect(growStage(at, at + 3 * DAY_MS)).toBe(4);
  });
  it('stops at 4 and never goes below 1 (clock skew)', () => {
    expect(growStage(at, at + 100 * DAY_MS)).toBe(4);
    expect(growStage(at, at - DAY_MS)).toBe(1);
  });
  it('treats a piece without a time as fully grown', () => {
    expect(growStage(undefined, 5)).toBe(4);
  });
});

describe('growing items', () => {
  it('take the size of their stage and keep a small trunk solid', () => {
    const d = DECOR_BY_ID.get('tree-round')!;
    expect(d.grow).toBe('round');
    expect(decorAs(d, 0, 0)).toMatchObject({ w: 29, h: 37, stage: 1 });
    expect(decorAs(d, 0, 3 * DAY_MS)).toMatchObject({ w: 72, h: 79, stage: 4 });
    expect(decorAs(d, 0, 0)).toBe(decorAs(d, 5, 5));
    expect(decorSolid(decorAs(d, 0, 3 * DAY_MS), 100, 200)).toEqual([130, 196, 12, 4]);
    expect(decorAs(DECOR_BY_ID.get('tree-pine')!, undefined, 0)).toMatchObject({ w: 45, h: 63 });
  });
});
