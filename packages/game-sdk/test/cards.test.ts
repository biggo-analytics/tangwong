import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  code,
  commitDeck,
  cryptoRng,
  cutDeck,
  deckString,
  freshDeck,
  isRed,
  parseCode,
  randomHex,
  seededRng,
  shuffle,
  verifyDeal,
} from '../src/index';

describe('cards', () => {
  it('has 52 unique cards whose codes round-trip', () => {
    const deck = freshDeck();
    expect(new Set(deck.map(code)).size).toBe(52);
    for (const c of deck) expect(parseCode(code(c))).toEqual(c);
    expect(isRed(parseCode('QH'))).toBe(true);
    expect(isRed(parseCode('10S'))).toBe(false);
    expect(() => parseCode('1X')).toThrow(RangeError);
    expect(() => parseCode('ZZ')).toThrow(RangeError);
  });

  it('shuffle is always a permutation of the input', async () => {
    await fc.assert(
      fc.property(fc.integer(), (seed) => {
        const deck = freshDeck();
        const out = shuffle(deck, seededRng(seed));
        expect(out).toHaveLength(52);
        expect(new Set(out.map(code))).toEqual(new Set(deck.map(code)));
      }),
    );
  });

  it('cut moves the top n cards to the bottom; 0 is a knock', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 51 }), (n) => {
        const deck = freshDeck().map(code);
        const cut = cutDeck(deck, n);
        if (n === 0) expect(cut).toEqual(deck);
        else {
          expect(cut[0]).toBe(deck[n]);
          expect(cut.slice(52 - n)).toEqual(deck.slice(0, n));
        }
      }),
    );
    expect(() => cutDeck(freshDeck(), 52)).toThrow(RangeError);
    expect(() => cutDeck(freshDeck(), -1)).toThrow(RangeError);
  });

  it('verifyDeal accepts an honest deal and catches tampering', () => {
    const rng = seededRng(7);
    const pre = deckString(shuffle(freshDeck(), rng));
    const salt = randomHex(rng);
    const commit = commitDeck(pre, salt);
    const dealt = cutDeck(pre.split(','), 13).slice(0, 8).join(',');
    expect(verifyDeal({ commit, preDeck: pre, salt, cut: 13, dealt })).toEqual({ hashOk: true, cutOk: true });
    expect(verifyDeal({ commit, preDeck: pre, salt: `${salt}x`, cut: 13, dealt }).hashOk).toBe(false);
    expect(verifyDeal({ commit, preDeck: pre, salt, cut: 14, dealt }).cutOk).toBe(false);
    expect(verifyDeal({ commit, preDeck: pre, salt, cut: 99, dealt }).cutOk).toBe(false);
  });
});

describe('rng', () => {
  it('cryptoRng stays in range and rejects bad bounds', () => {
    const r = cryptoRng();
    for (let i = 0; i < 500; i++) {
      const x = r.int(52);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(52);
    }
    expect(() => r.int(0)).toThrow(RangeError);
    expect(() => r.int(1.5)).toThrow(RangeError);
  });

  it('seededRng is deterministic and randomHex has the requested length', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    expect([a.int(100), a.int(100), a.int(100)]).toEqual([b.int(100), b.int(100), b.int(100)]);
    expect(randomHex(seededRng(1), 16)).toMatch(/^[0-9a-f]{32}$/);
    expect(() => seededRng(1).int(-3)).toThrow(RangeError);
  });
});
