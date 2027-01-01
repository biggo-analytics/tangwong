import { code } from '@tangwong/game-sdk';
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import { type PokState, parseRules, pokdeng } from '../src/index';

/** Cards a viewer must not see: every hidden hand and, until the reveal, the deck order and salt. */
function secrets(s: PokState, viewer: string | null): string[] {
  const out = s.phase === 'settled' ? [] : [s.salt, s.preDeck].filter(Boolean);
  s.seats.forEach((x) => {
    if (!x || x.id === viewer || x.revealed || (viewer === null && x.peek) || x.hand.length < 2) return;
    // two cards in a row is specific enough to catch a leaked hand
    out.push(`"${code(x.hand[0]!)}","${code(x.hand[1]!)}"`);
  });
  return out;
}

describe('ป๊อกเด้ง as a module', () => {
  it('follows the module contract with bots dealing and betting', () => {
    const r = checkGameModule(pokdeng, { players: 4, rounds: 4, secrets, seed: 3 });
    expect(r.rounds).toBeGreaterThanOrEqual(4);
    expect(r.finished).toBeGreaterThanOrEqual(4);
  });

  it('waits for the round to end before new rules apply', () => {
    checkGameModule(pokdeng, {
      players: 3,
      rounds: 2,
      seed: 11,
      otherRules: parseRules({ minBet: 5, maxBet: 100, buyIn: 1000, turnSeconds: 20 }),
    });
  });

  it('has to be played out once the cards are dealt', () => {
    const phases: PokState['phase'][] = ['waiting', 'cut', 'deciding', 'dealer', 'settled'];
    const s = pokdeng.setup(pokdeng.rules.defaults);
    expect(phases.filter((phase) => pokdeng.mustFinish!({ ...s, phase }))).toEqual(['deciding', 'dealer']);
  });

  it('keeps a person alone with bots out of the league', () => {
    const seat = (id: string, bot: 'easy' | null) => ({ id, name: id, bot, chips: 100 });
    const round = (second: 'easy' | null) => {
      const s = pokdeng.setup(pokdeng.rules.defaults);
      Object.assign(s, { phase: 'settled', round: 1, commit: 'c'.repeat(64) });
      s.seats[0] = seat('a', null) as PokState['seats'][number];
      s.seats[1] = seat('b', second) as PokState['seats'][number];
      s.results = [
        { seat: 1, id: 'b', label: '', delta: 10 },
        { seat: 0, id: 'a', label: '', delta: -10 },
      ];
      return pokdeng.finished!({ ...s, phase: 'dealer' }, s, 'pok-1')!;
    };
    expect(round('easy').results).toEqual([]);
    expect(round('easy').record).toMatchObject({ results: [{ id: 'b' }, { id: 'a' }] });
    expect(round(null).results.map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('describes itself for the host', () => {
    expect(pokdeng).toMatchObject({ id: 'pokdeng', prefix: 'pok', economy: 'chips', maxTables: 4, starter: true });
    expect(pokdeng.buyIn!(pokdeng.rules.defaults)).toBe(1000);
    expect(pokdeng.rules.check!({ ...pokdeng.rules.defaults, maxBet: 5000 })?.code).toBe('bet_over_buyin');
    expect(pokdeng.messages.map((m) => m.entries.t.literal)).toEqual([
      'bet',
      'cut',
      'reshuffle',
      'draw',
      'stand',
      'catch',
      'peek',
    ]);
  });
});
