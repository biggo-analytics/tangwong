import { describe, expect, it } from 'vitest';
import { FRIDGE, fridgeMove } from '../src/art/fridge';
import { HELD } from '../src/art/held';

describe('the fridge menu', () => {
  it('lists only things the hand can hold, beer first', () => {
    expect(FRIDGE[0]!.id).toBe('beer');
    for (const f of FRIDGE) expect(HELD as readonly string[]).toContain(f.id);
  });
  it('walks two columns with the arrows and stays put at an edge', () => {
    expect(fridgeMove(0, 'ArrowRight')).toBe(1);
    expect(fridgeMove(1, 'ArrowLeft')).toBe(0);
    expect(fridgeMove(0, 'ArrowDown')).toBe(2);
    expect(fridgeMove(2, 'ArrowUp')).toBe(0);
    expect(fridgeMove(0, 'ArrowLeft')).toBe(0);
    expect(fridgeMove(0, 'ArrowUp')).toBe(0);
    expect(fridgeMove(FRIDGE.length - 1, 'ArrowDown')).toBe(FRIDGE.length - 1);
    expect(fridgeMove(3, 'x')).toBe(3);
  });
});
