import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  DECOR_BY_ID,
  decorAs,
  decorLoaded,
  decorSolid,
  growStage,
  growsUntil,
  treeImage,
} from '../src/art/decor';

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
    expect(d.grow).toBe('oak-green');
    expect(decorAs(d, 0, 0)).toMatchObject({ w: 62, h: 65, stage: 1 });
    expect(decorAs(d, 0, 3 * DAY_MS)).toMatchObject({ w: 114, h: 130, stage: 4 });
    expect(decorAs(d, 0, 0)).toBe(decorAs(d, 5, 5));
    expect(decorSolid(decorAs(d, 0, 3 * DAY_MS), 100, 200)).toEqual([151, 196, 12, 4]);
    expect(decorAs(DECOR_BY_ID.get('tree-pine')!, undefined, 0)).toMatchObject({ w: 66, h: 94 });
  });
});

describe('growsUntil (how long what the map worked out for a piece stays right)', () => {
  const tree = DECOR_BY_ID.get('tree-round')!;
  const at = 1_000_000;
  it("is the start of a growing tree's next stage", () => {
    expect(growsUntil(tree, at, at)).toBe(at + DAY_MS);
    expect(growsUntil(tree, at, at + DAY_MS - 1)).toBe(at + DAY_MS);
    expect(growsUntil(tree, at, at + DAY_MS)).toBe(at + 2 * DAY_MS);
    expect(growsUntil(tree, at, at + 2 * DAY_MS + 5)).toBe(at + 3 * DAY_MS);
  });
  it('agrees with decorAs: the same picture until then, another one from then on', () => {
    for (const now of [at, at + DAY_MS, at + 2 * DAY_MS]) {
      const until = growsUntil(tree, at, now);
      expect(decorAs(tree, at, until - 1)).toBe(decorAs(tree, at, now));
      expect(decorAs(tree, at, until)).not.toBe(decorAs(tree, at, now));
    }
  });
  it('never ends for a full tree, a tree without a time, a tree of a picked size and things that do not grow', () => {
    expect(growsUntil(tree, at, at + 3 * DAY_MS)).toBe(Number.POSITIVE_INFINITY);
    expect(growsUntil(tree, undefined, at)).toBe(Number.POSITIVE_INFINITY);
    // (a tree whose size the owner picks does not grow by the clock)
    expect(growsUntil(DECOR_BY_ID.get('tree-round-sized')!, at, at)).toBe(Number.POSITIVE_INFINITY);
    const chair = [...DECOR_BY_ID.values()].find((d) => !d.grow)!;
    expect(growsUntil(chair, at, at)).toBe(Number.POSITIVE_INFINITY);
  });
  it('reads the clock only for a piece that grows', () => {
    const chair = [...DECOR_BY_ID.values()].find((d) => !d.grow)!;
    expect(decorAs(chair, at)).toBe(chair);
  });
});

describe('decorLoaded (may a drawn piece be kept, or did its picture draw nothing yet?)', () => {
  it('is true for a piece cut from the furniture sheet and for a game set', () => {
    const chair = [...DECOR_BY_ID.values()].find((d) => !d.grow && !d.own && !d.boardSet)!;
    expect(decorLoaded(chair)).toBe(true);
    const set = [...DECOR_BY_ID.values()].find((d) => d.boardSet)!;
    expect(decorLoaded(set)).toBe(true);
  });
  it('follows the picture file of a tree at its stage', () => {
    const tree = decorAs(DECOR_BY_ID.get('tree-round')!, 0, 0);
    const im = treeImage('oak-green', 1);
    expect(decorLoaded(tree)).toBe(im.complete && !!im.naturalWidth);
    // (nothing loads a picture in the unit tests: a tree is not ready here)
    Object.defineProperty(im, 'complete', { value: false, configurable: true });
    expect(decorLoaded(tree)).toBe(false);
    Object.defineProperty(im, 'complete', { value: true, configurable: true });
    Object.defineProperty(im, 'naturalWidth', { value: 62, configurable: true });
    expect(decorLoaded(tree)).toBe(true);
  });
});
