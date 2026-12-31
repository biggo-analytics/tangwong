import { DG_CATEGORY_LIST } from '@tangwong/games';
import { describe, expect, it } from 'vitest';
import { DG_PICK_DEFAULT, pickSummary, readPick, togglePick } from '../src/lib/dg-pick';

describe('the word choice of draw & guess', () => {
  it('reads a saved choice, dropping what is unknown or damaged', () => {
    expect(readPick(null)).toEqual(DG_PICK_DEFAULT);
    expect(readPick('{oops')).toEqual(DG_PICK_DEFAULT);
    expect(readPick(JSON.stringify({ cats: ['body', 'body', 'gone', 7], level: 'hard' }))).toEqual({
      cats: ['body'],
      level: 'hard',
    });
    expect(readPick(JSON.stringify({ cats: 'body', level: 'nope' }))).toEqual(DG_PICK_DEFAULT);
  });
  it('adds and takes away a category', () => {
    const one = togglePick(DG_PICK_DEFAULT, 'food');
    expect(one.cats).toEqual(['food']);
    expect(togglePick(one, 'food').cats).toEqual([]);
  });
  it('says in one line what the words will be', () => {
    expect(pickSummary(DG_PICK_DEFAULT)).toBe('ทุกหมวด · ผสม');
    expect(pickSummary({ cats: ['animals'], level: 'easy' })).toBe('สัตว์ · ง่าย');
    expect(pickSummary({ cats: ['animals', 'food', 'jobs'], level: 'medium' })).toBe('3 หมวด · ปานกลาง');
    expect(pickSummary({ cats: DG_CATEGORY_LIST.map((c) => c.id), level: 'hard' })).toBe('ทุกหมวด · ยาก');
  });
});
