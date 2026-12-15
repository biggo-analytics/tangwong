import { describe, expect, it } from 'vitest';
import { moveInOrder, orderInRoom, toggleInOrder } from '../src/lib/standup-order';

describe('standup order', () => {
  it('numbers people by the order they are tapped, and a second tap takes one out', () => {
    let o: string[] = [];
    o = toggleInOrder(o, 'b');
    o = toggleInOrder(o, 'a');
    o = toggleInOrder(o, 'c');
    expect(o).toEqual(['b', 'a', 'c']);
    expect(toggleInOrder(o, 'a')).toEqual(['b', 'c']);
  });

  it('moves a name to a new place, and leaves the order alone for a place that is not there', () => {
    expect(moveInOrder(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveInOrder(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveInOrder(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'b', 'c']);
    expect(moveInOrder(['a', 'b', 'c'], 0, 5)).toEqual(['a', 'b', 'c']);
    expect(moveInOrder(['a', 'b', 'c'], -1, 1)).toEqual(['a', 'b', 'c']);
  });

  it('does not change the list it is given', () => {
    const o = ['a', 'b'];
    moveInOrder(o, 0, 1);
    toggleInOrder(o, 'c');
    expect(o).toEqual(['a', 'b']);
  });

  it('drops people who left the room', () => {
    expect(orderInRoom(['a', 'b', 'c'], new Set(['a', 'c']))).toEqual(['a', 'c']);
  });
});
