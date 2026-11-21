import { parseCode } from '@tangwong/game-sdk';
import { describe, expect, it } from 'vitest';
import { compare, DEFAULT_RULES, evaluate, parseRules, payout } from '../src/index';

const h = (...codes: string[]) => codes.map(parseCode);

describe('evaluate · test vectors', () => {
  const vectors: [string[], { cat: number; pts: number; mult: number; label: string }][] = [
    [['9H', 'KS'], { cat: 6, pts: 9, mult: 1, label: 'ป๊อกเก้า' }],
    [['9H', 'KH'], { cat: 6, pts: 9, mult: 2, label: 'ป๊อกเก้า สองเด้ง' }],
    [['4C', '4D'], { cat: 6, pts: 8, mult: 2, label: 'ป๊อกแปด สองเด้ง' }],
    [['8S', '10D'], { cat: 6, pts: 8, mult: 1, label: 'ป๊อกแปด' }],
    [['KS', 'QH'], { cat: 1, pts: 0, mult: 1, label: 'บอด' }],
    [['7S', '7H'], { cat: 1, pts: 4, mult: 2, label: '4 แต้ม · สองเด้ง' }],
    [['2S', '5S'], { cat: 1, pts: 7, mult: 2, label: '7 แต้ม · สองเด้ง' }],
    [['5S', '5H', '5D'], { cat: 5, pts: 5, mult: 5, label: 'ตอง' }],
    [['AS', '2H', '3D'], { cat: 3, pts: 3, mult: 3, label: 'เรียง' }],
    [['QS', 'KH', 'AD'], { cat: 3, pts: 14, mult: 3, label: 'เรียง' }],
    [['2H', '3H', '4H'], { cat: 4, pts: 4, mult: 5, label: 'สเตรทฟลัช' }],
    [['QH', 'KH', 'AH'], { cat: 4, pts: 14, mult: 5, label: 'สเตรทฟลัช' }],
    [['JS', 'QS', 'KS'], { cat: 2, pts: 0, mult: 3, label: 'สามเหลือง' }],
    [['JS', 'QH', 'KD'], { cat: 2, pts: 0, mult: 3, label: 'สามเหลือง' }],
    [['KS', 'AH', '2D'], { cat: 1, pts: 3, mult: 1, label: '3 แต้ม' }],
    [['JS', 'JH', 'QD'], { cat: 2, pts: 0, mult: 3, label: 'สามเหลือง' }],
    [['2S', '3S', '9S'], { cat: 1, pts: 4, mult: 3, label: '4 แต้ม · สามเด้ง' }],
    [['4S', '4H', 'AD'], { cat: 1, pts: 9, mult: 1, label: '9 แต้ม' }],
    [['10S', 'JH', '9D'], { cat: 3, pts: 11, mult: 3, label: 'เรียง' }],
    [['6H', '6D', '6S'], { cat: 5, pts: 6, mult: 5, label: 'ตอง' }],
    [['3C', 'KD'], { cat: 1, pts: 3, mult: 1, label: '3 แต้ม' }],
  ];
  it.each(vectors)('%j', (cards, expected) => {
    const e = evaluate(h(...cards));
    expect({ cat: e.cat, pts: e.pts, mult: e.mult, label: e.label }).toEqual(expected);
  });

  it('respects house rules', () => {
    const low = parseRules({ aceStraight: 'low', dengTwo: 3 });
    expect(evaluate(h('AS', 'KH', 'QS'), low).cat).toBe(1);
    expect(evaluate(h('AS', '2H', '3S'), low).cat).toBe(3);
    expect(evaluate(h('9H', 'KH'), low).mult).toBe(3);
    const high = parseRules({ aceStraight: 'high' });
    expect(evaluate(h('AS', 'KH', 'QS'), high).cat).toBe(3);
    expect(evaluate(h('AS', '2H', '3S'), high).cat).toBe(1);
    // tables saved with the old `allowQKA: false` keep Q-K-A off
    expect(parseRules({ allowQKA: false }).aceStraight).toBe('low');
    expect(parseRules({}).dealerCatch).toBe(true);
    expect(() => parseRules({ dengTwo: 99 })).toThrow();
    expect(parseRules(undefined)).toEqual(DEFAULT_RULES);
  });

  it('rejects hands that are not 2 or 3 cards', () => {
    expect(() => evaluate(h('AS'))).toThrow(RangeError);
    expect(() => evaluate(h('AS', '2S', '3S', '4S'))).toThrow(RangeError);
  });
});

describe('compare and payout', () => {
  it('orders categories: pok > tong > straight flush > straight > สามเหลือง > points', () => {
    const order = [
      h('9S', 'KH'),
      h('8S', 'KH'),
      h('6H', '6D', '6S'),
      h('2H', '3H', '4H'),
      h('5D', '6C', '7S'),
      h('AS', '2H', '3D'),
      h('JS', 'JH', 'QD'),
      h('4S', '4H', 'AD'),
    ].map((x) => evaluate(x));
    for (let i = 0; i < order.length - 1; i++) {
      expect(compare(order[i]!, order[i + 1]!)).toBe(1);
      expect(compare(order[i + 1]!, order[i]!)).toBe(-1);
    }
    expect(compare(evaluate(h('4S', '4H', 'AD')), evaluate(h('9S', 'KD', 'QH')))).toBe(0);
    expect(compare(evaluate(h('6H', '6D', '6S')), evaluate(h('5H', '5D', '5S')))).toBe(1);
  });

  it('a straight flush beats any plain straight, and pays its own multiplier', () => {
    const sf = evaluate(h('2H', '3H', '4H'));
    const straight = evaluate(h('5D', '6C', '7S'));
    expect(compare(sf, straight)).toBe(1);
    expect(payout(straight, sf, 10)).toBe(-50);
  });

  it('pays the winner’s multiplier', () => {
    const pok9deng = evaluate(h('9H', 'KH'));
    const five = evaluate(h('2S', '3H'));
    const tong = evaluate(h('6H', '6D', '6S'));
    expect(payout(pok9deng, five, 50)).toBe(100);
    expect(payout(five, tong, 50)).toBe(-250);
    expect(payout(five, evaluate(h('AS', '4D')), 50)).toBe(0);
  });
});
