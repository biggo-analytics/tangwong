import { describe, expect, it } from 'vitest';
import { walksIntoChair } from '../src/world/desk-walk';

// a chair 16 wide whose foot is at x 100..116, y 206..212, facing the desk above it
const foot = [100, 206, 16, 6] as const;

describe('walking into an office chair', () => {
  it('sits only when stepping up into it from the open front', () => {
    expect(walksIntoChair('up', foot, { x: 108, y: 216 }, { x: 108, y: 215 })).toBe(true);
    expect(walksIntoChair('up', foot, { x: 112, y: 214 }, { x: 112, y: 213 })).toBe(true);
  });
  it('does not sit when brushing past sideways along the row', () => {
    expect(walksIntoChair('up', foot, { x: 120, y: 209 }, { x: 119, y: 209 })).toBe(false);
    expect(walksIntoChair('up', foot, { x: 96, y: 209 }, { x: 97, y: 209 })).toBe(false);
  });
  it('does not sit from behind (the desk side), nor when walking away, nor when clipping a corner', () => {
    expect(walksIntoChair('up', foot, { x: 108, y: 200 }, { x: 108, y: 201 })).toBe(false);
    expect(walksIntoChair('up', foot, { x: 108, y: 216 }, { x: 108, y: 217 })).toBe(false);
    expect(walksIntoChair('up', foot, { x: 122, y: 216 }, { x: 122, y: 215 })).toBe(false);
  });
  it('works for the other facings too', () => {
    expect(walksIntoChair('down', foot, { x: 108, y: 200 }, { x: 108, y: 201 })).toBe(true);
    expect(walksIntoChair('left', foot, { x: 120, y: 209 }, { x: 119, y: 209 })).toBe(true);
    expect(walksIntoChair('right', foot, { x: 96, y: 209 }, { x: 97, y: 209 })).toBe(true);
    expect(walksIntoChair('left', foot, { x: 120, y: 209 }, { x: 120, y: 208 })).toBe(false);
  });
});
