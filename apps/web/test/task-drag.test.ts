import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reorder, send, sent, settle } from '../src/ui/tasks/drag';

const ids = (xs: { id: string }[]) => xs.map((x) => x.id).join('');
const abc = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('a card or a column that was carried', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sent.value = null;
  });
  afterEach(() => vi.useRealTimers());

  it('is drawn before the one it was let go on, or at the end', () => {
    expect(ids(reorder(abc, abc[2], 'a'))).toBe('cab');
    expect(ids(reorder(abc, abc[0], 'c'))).toBe('bac');
    expect(ids(reorder(abc, abc[0], null))).toBe('bca');
    // from another column, and when the neighbour has gone meanwhile
    expect(ids(reorder(abc, { id: 'x' }, 'b'))).toBe('axbc');
    expect(ids(reorder(abc, abc[1], 'gone'))).toBe('acb');
    expect(reorder(abc, undefined, 'a')).toBe(abc);
    expect(ids(abc)).toBe('abc');
  });

  it('stays where it was let go until the server has moved it', () => {
    send('card', 'a', { col: '2', before: null }, '1:a0');
    settle('1:a0'); // something else changed
    expect(sent.value).toMatchObject({ id: 'a', col: '2' });
    settle('2:a5');
    expect(sent.value).toBeNull();
  });

  it('goes back when no answer comes, and a second move gets its own time', () => {
    send('card', 'a', { col: '2', before: null }, 'x');
    vi.advanceTimersByTime(3000);
    send('card', 'b', { col: '3', before: null }, 'y');
    vi.advanceTimersByTime(3000);
    expect(sent.value?.id).toBe('b');
    vi.advanceTimersByTime(1500);
    expect(sent.value).toBeNull();
  });
});
