import { expect, it } from 'vitest';
import { blockFrom, joinsBlock } from '../src/lib/gh-block';

const at = Date.UTC(2027, 0, 5, 7);
const gh = (id: number, repo: string, when = at) => ({ id, at: when + id, gh: { repo } });
const say = (id: number) => ({ id, at: at + id });

it('keeps news of one repository together and breaks at a person, another repository, a new day and the unread line', () => {
  const lines = [gh(1, 'o/a'), gh(2, 'o/a'), say(3), gh(4, 'o/a'), gh(5, 'o/b'), gh(6, 'o/b', at + 2 * 86_400_000)];
  expect(joinsBlock(lines, 0)).toBe(false);
  expect(joinsBlock(lines, 1)).toBe(true);
  // somebody wrote in between
  expect(joinsBlock(lines, 3)).toBe(false);
  // another repository
  expect(joinsBlock(lines, 4)).toBe(false);
  // the next day
  expect(joinsBlock(lines, 5)).toBe(false);
  expect(blockFrom(lines, 0).map((l) => l.id)).toEqual([1, 2]);
  expect(blockFrom(lines, 3).map((l) => l.id)).toEqual([4]);
  // the line "not read yet" starts a block of its own
  const run = [gh(1, 'o/a'), gh(2, 'o/a'), gh(3, 'o/a')];
  expect(blockFrom(run, 0, 2).map((l) => l.id)).toEqual([1]);
  expect(blockFrom(run, 1, 2).map((l) => l.id)).toEqual([2, 3]);
});
