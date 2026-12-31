import { describe, expect, it } from 'vitest';
import {
  DG_CATEGORY_LIST,
  DG_LEVELS,
  type DrawGuessState,
  dgInitial,
  dgJoin,
  dgPool,
  dgSkip,
  dgStart,
  seededRng,
} from '../src';
import { DG_CATEGORIES } from '../src/drawguess/words';

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const two = (): DrawGuessState => {
  let s = dgInitial();
  for (const u of ['a', 'b']) s = ok(dgJoin(s, u, u.toUpperCase())).state;
  return s;
};

describe('the word lists', () => {
  it('has the 20 categories the screens list, with the same ids and names, in the same order', () => {
    expect(DG_CATEGORIES.map((c) => ({ id: c.id, th: c.th }))).toEqual(DG_CATEGORY_LIST);
    expect(DG_CATEGORIES).toHaveLength(20);
  });

  for (const c of DG_CATEGORIES) {
    it(`${c.id}: about 100 words, every level really filled, no word twice`, () => {
      const all = [...c.easy, ...c.medium, ...c.hard];
      expect(all.length).toBeGreaterThanOrEqual(95);
      expect(all.length).toBeLessThanOrEqual(110);
      for (const level of [c.easy, c.medium, c.hard]) expect(level.length).toBeGreaterThanOrEqual(30);
      expect(new Set(all).size).toBe(all.length);
    });
  }

  it('keeps every word plain Thai without spaces, short enough to draw, written the way a guess is compared', () => {
    for (const w of dgPool()) {
      expect(w, w).toMatch(/^[\u0E01-\u0E3A\u0E40-\u0E4E]+$/);
      expect(w.length, w).toBeGreaterThanOrEqual(2);
      expect(w.length, w).toBeLessThanOrEqual(18);
      expect(w, w).toBe(w.normalize('NFC'));
    }
  });
});

describe('choosing the words of a game', () => {
  it('draws only from the chosen categories and level', () => {
    const rng = seededRng(3);
    const animals = DG_CATEGORIES.find((c) => c.id === 'animals')!;
    expect(dgPool(['animals'], 'easy')).toEqual([...animals.easy]);
    for (let i = 0; i < 20; i++) {
      const s = ok(dgStart(two(), 'a', 1, 0, rng, { cats: ['animals', 'food'], level: 'hard' })).state;
      expect(dgPool(['animals', 'food'], 'hard')).toContain(s.word);
      expect(s.cats).toEqual(['animals', 'food']);
      expect(s.level).toBe('hard');
    }
  });

  it('means every category when none is chosen or none is known, and mixes the levels in "mix"', () => {
    const everything = dgPool();
    expect(dgPool([])).toEqual(everything);
    expect(dgPool(['nonsense'], 'mix')).toEqual(everything);
    const animals = DG_CATEGORIES.find((c) => c.id === 'animals')!;
    const mix = dgPool(['animals'], 'mix');
    expect(mix).toEqual(expect.arrayContaining([animals.easy[0]!, animals.medium[0]!, animals.hard[0]!]));
    expect(dgPool(['animals'], 'medium')).not.toContain(animals.easy[0]!);
    // the ids the house keeps are only real ones
    const s = ok(dgStart(two(), 'a', 1, 0, seededRng(1), { cats: ['nonsense', 'food'], level: 'easy' })).state;
    expect(s.cats).toEqual(['food']);
    expect(DG_LEVELS).toContain(s.level);
  });

  it('does not repeat a word until the pool is used up, and swaps inside the same choice', () => {
    const pool = dgPool(['body'], 'easy');
    let s = ok(dgStart(two(), 'a', 3, 0, seededRng(9), { cats: ['body'], level: 'easy' })).state;
    const seen = new Set([s.word]);
    for (let i = 0; i < 12; i++) {
      s = { ...s, skipped: false, guessed: [] };
      s = ok(dgSkip(s, s.drawer!, 5, seededRng(i + 20))).state;
      expect(pool).toContain(s.word);
      expect(seen.has(s.word)).toBe(false);
      seen.add(s.word);
    }
  });

  it('still plays a game saved before the choice existed: every category, mixed', () => {
    const old = { ...ok(dgStart(two(), 'a', 1, 0, seededRng(5))).state, used: [4, 999_999] } as DrawGuessState;
    delete (old as { cats?: string[] }).cats;
    delete (old as { level?: string }).level;
    const next = ok(dgSkip(old, old.drawer!, 9, seededRng(6))).state;
    expect(dgPool()).toContain(next.word);
  });
});
