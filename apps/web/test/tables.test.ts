import { parseDummyRules, parseRules } from '@tangwong/games';
import type { TableSummary } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import {
  betSteps,
  changeText,
  dummyLines,
  POK_DEFAULTS,
  pokError,
  pokLines,
  STAKES,
  stakeOf,
  tableLine,
} from '../src/lib/tables';

describe('table settings helpers', () => {
  it('recognises the stake levels, with the default table in the middle', () => {
    expect(stakeOf(POK_DEFAULTS)).toBe('mid');
    for (const p of STAKES) expect(stakeOf(p)).toBe(p.id);
    expect(stakeOf({ buyIn: 800, minBet: 10, maxBet: 200 })).toBe('custom');
    // every preset is a valid table
    for (const p of STAKES) expect(pokError({ ...POK_DEFAULTS, ...p })).toBeNull();
  });

  it('explains rules the server would refuse', () => {
    expect(pokError({ ...POK_DEFAULTS, minBet: 600 })).toBe('ลงต่ำสุดต้องไม่มากกว่าลงสูงสุด');
    expect(pokError({ ...POK_DEFAULTS, maxBet: 5000 })).toBe('ลงสูงสุดต้องไม่เกินชิปที่ใช้นั่ง');
    expect(pokError({ ...POK_DEFAULTS, buyIn: Number.NaN })).toBe('ชิปที่ใช้นั่งต้องเป็นเลข 10–1,000,000');
    expect(pokError({ ...POK_DEFAULTS, minBet: 0 })).toMatch(/^ลงต่ำสุดต้องเป็นเลข/);
  });

  it('offers round-number bet buttons between the limits', () => {
    expect(betSteps(10, 500, 1000)).toEqual([10, 20, 50, 100, 200, 500]);
    expect(betSteps(5, 100, 1000)).toEqual([5, 10, 20, 50, 100]);
    expect(betSteps(50, 2000, 5000)).toEqual([50, 100, 200, 500, 1000, 2000]);
    expect(betSteps(10, 500, 120)).toEqual([10, 20, 50, 100]);
    expect(betSteps(10, 500, 5)).toEqual([]);
    const wide = betSteps(1, 100_000, 1_000_000);
    expect(wide).toHaveLength(6);
    expect(wide[0]).toBe(1);
    expect(wide.at(-1)).toBe(100_000);
    expect([...wide].sort((a, b) => a - b)).toEqual(wide);
    expect(betSteps(30, 30, 100)).toEqual([30]);
  });

  it('describes a table and what changed in plain Thai', () => {
    const pok = { game: 'pokdeng', rules: POK_DEFAULTS } as TableSummary;
    expect(tableLine(pok)).toBe('ลง 10–500 · นั่ง 1,000 ชิป');
    const dum = { game: 'dummy', rules: parseDummyRules({}) } as TableSummary;
    expect(tableLine(dum)).toBe('เล่นถึง 500 แต้ม · ไม่ใช้ชิป');
    const after = parseRules({ minBet: 5, maxBet: 100, buyIn: 500, turnSeconds: 20 });
    expect(changeText(pokLines(POK_DEFAULTS), pokLines(after))).toBe(
      'ลงต่อตา 5–100 ชิป · ชิปที่ใช้นั่ง 500 ชิป · เวลาคิดต่อตา 20 วินาที',
    );
    expect(changeText(pokLines(POK_DEFAULTS), pokLines(after), 2)).toMatch(/และอื่น ๆ$/);
    expect(changeText(dummyLines(parseDummyRules({})), dummyLines(parseDummyRules({ target: 300 })))).toBe(
      'เล่นถึง 300 แต้ม',
    );
  });
});
