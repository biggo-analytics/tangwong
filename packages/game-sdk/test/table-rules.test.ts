import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { botsAllowed, splitRules, TABLE_RULE_DEFAULTS, TABLE_RULE_KEYS, TableRulesSchema } from '../src/index';

describe('table rules (kept by the host for every game)', () => {
  it('allows bots unless a table says otherwise, so tables from before keep working', () => {
    expect(TABLE_RULE_KEYS).toEqual(['bots']);
    expect(v.parse(TableRulesSchema, {})).toEqual(TABLE_RULE_DEFAULTS);
    expect(v.parse(TableRulesSchema, { bots: false })).toEqual({ bots: false });
    expect(v.safeParse(TableRulesSchema, { bots: 'no' }).success).toBe(false);
    expect(botsAllowed(undefined)).toBe(true);
    expect(botsAllowed({ minBet: 10 })).toBe(true);
    expect(botsAllowed({ bots: true })).toBe(true);
    expect(botsAllowed({ bots: false })).toBe(false);
  });

  it('splits a patch from the house into the host’s part and the game’s part', () => {
    expect(splitRules({ minBet: 5, bots: false, cut: true })).toEqual({
      table: { bots: false },
      game: { minBet: 5, cut: true },
    });
    expect(splitRules({})).toEqual({ table: {}, game: {} });
  });
});
