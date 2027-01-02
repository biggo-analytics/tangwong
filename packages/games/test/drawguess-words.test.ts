import { describe, expect, it } from 'vitest';
import {
  DG_CATEGORY_LIST,
  DG_DRAW_MS,
  DG_LEVELS,
  DG_LIGHTNING_LEFT_MS,
  DG_LIGHTNING_MS,
  type DrawGuessState,
  dgGuess,
  dgInitial,
  dgJoin,
  dgPool,
  dgSkip,
  dgStart,
  dgView,
  oneLetterOff,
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

describe('a guess one letter off', () => {
  it('knows one letter added, left out or changed, and nothing else', () => {
    expect(oneLetterOff('กระต่าย', 'กระต่าย')).toBe(false);
    expect(oneLetterOff('กระต่าย', 'กระต่า')).toBe(true);
    expect(oneLetterOff('กระต่า', 'กระต่าย')).toBe(true);
    expect(oneLetterOff('กระต่าม', 'กระต่าย')).toBe(true);
    expect(oneLetterOff('กระต่ามม', 'กระต่าย')).toBe(false);
    expect(oneLetterOff('แมว', 'แมงมุม')).toBe(false);
    expect(oneLetterOff('', 'ก')).toBe(true);
  });

  it('counts Thai graphemes, not code units, at the three-letter hint threshold', () => {
    const s = ok(dgStart(two(), 'a', 1, 0, seededRng(2), { lightning: true })).state;
    expect(ok(dgGuess({ ...s, word: 'นั่ง' }, 'b', 'นั่', 100))).toMatchObject({ correct: false, close: false });
    expect(ok(dgGuess({ ...s, word: 'ช้าง' }, 'b', 'ช้า', 100))).toMatchObject({ correct: false, close: true });
  });

  it('is told to the guesser only for a longer word, and is not a right or a repeated guess', () => {
    let s = dgInitial();
    for (const u of ['a', 'b']) s = ok(dgJoin(s, u, u)).state;
    s = ok(dgStart(s, 'a', 1, 0, seededRng(2), { cats: ['animals'], level: 'easy' })).state;
    s = { ...s, word: 'กระต่าย' };
    const near = ok(dgGuess(s, 'b', 'กระต่า', 100));
    expect(near).toMatchObject({ correct: false, close: true });
    expect(near.state).toBe(s);
    expect(ok(dgGuess(s, 'b', 'ช้าง', 100))).toMatchObject({ correct: false, close: false });
    // two letters is too short for "close"
    expect(ok(dgGuess({ ...s, word: 'ปู' }, 'b', 'ปา', 100)).close).toBe(false);
    expect(ok(dgGuess(s, 'b', 'กระต่าย', 100))).toMatchObject({ correct: true });
  });
});

describe('a lightning round', () => {
  const start = (lightning: boolean) => {
    let s = dgInitial();
    for (const u of ['a', 'b', 'c']) s = ok(dgJoin(s, u, u)).state;
    return ok(dgStart(s, 'a', 1, 0, seededRng(4), { lightning })).state;
  };

  it('gives 40 seconds to draw, and 80 otherwise', () => {
    expect(start(true).endsAt).toBe(DG_LIGHTNING_MS);
    expect(start(true).hintAt).toBe(DG_LIGHTNING_MS / 2);
    expect(start(false).endsAt).toBe(DG_DRAW_MS);
    expect(dgView(start(true), 'b').lightning).toBe(true);
  });

  it('drops the time left to 20 seconds once somebody has guessed it, and not when more than that is not left', () => {
    const s = start(true);
    const first = ok(dgGuess(s, 'b', s.word, 5_000));
    expect(first.state.endsAt).toBe(5_000 + DG_LIGHTNING_LEFT_MS);
    // a second right guess does not move it again
    const second = ok(dgGuess(first.state, 'c', s.word, 8_000));
    expect(second.state.phase).toBe('reveal');
    // late in the round (less than 20 s left) the end stays where it was
    const late = ok(dgGuess(s, 'b', s.word, 30_000));
    expect(late.state.endsAt).toBe(DG_LIGHTNING_MS);
    // a normal round is left alone
    const n = start(false);
    expect(ok(dgGuess(n, 'b', n.word, 5_000)).state.endsAt).toBe(DG_DRAW_MS);
  });

  it('swapping the word keeps the round lightning', () => {
    const s = start(true);
    const swapped = ok(dgSkip(s, 'a', 3_000, seededRng(8))).state;
    expect(swapped.endsAt).toBe(3_000 + DG_LIGHTNING_MS);
  });
});
