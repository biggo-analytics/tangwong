import { expect, it } from 'vitest';
import { blockFrom, inOrder, joinsBlock } from '../src/lib/gh-block';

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

it('draws an old updated card no later than what follows it, so the days do not go back and forth', () => {
  const day = 86_400_000;
  // stored before cards kept their first time: the first and third were updated a day later, in place
  const lines = [gh(1, 'o/a', at + day), gh(2, 'o/a'), gh(3, 'o/a', at + day), say(4), gh(5, 'o/a', at + day)];
  const shown = inOrder(lines);
  expect(shown.map((l) => l.at)).toEqual([at + 2, at + 2, at + 4, at + 4, at + day + 5]);
  expect(shown.map((l) => !!l.moved)).toEqual([true, false, true, false, false]);
  expect(shown[0]?.was).toBe(at + day + 1);
  expect(blockFrom(shown, 0).map((l) => l.id)).toEqual([1, 2, 3]);
});
