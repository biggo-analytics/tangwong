import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, expect, it } from 'vitest';
import { type DummyState, dummy, parseDummyRules } from '../src/index';

/** Other players' hands and the stock must stay hidden while a hand is played. */
function secrets(s: DummyState, viewer: string | null): string[] {
  if (s.phase !== 'play') return [];
  const out = [s.salt, s.preDeck, s.stock.slice(0, 4).join('","')].filter(Boolean);
  for (const x of s.seats) if (x && x.id !== viewer && x.hand.length >= 3) out.push(x.hand.slice(0, 3).join('","'));
  return out;
}

describe('ดัมมี่ as a module', () => {
  it('follows the module contract with three bots', () => {
    const r = checkGameModule(dummy, { players: 3, rounds: 2, secrets, seed: 5, maxSteps: 6000 });
    expect(r.rounds).toBe(2);
  });

  it('waits for the hand to end before new rules apply', () => {
    checkGameModule(dummy, { players: 2, rounds: 1, otherRules: parseDummyRules({ target: 300, turnSeconds: 90 }) });
  });

  it('describes itself for the host', () => {
    expect(dummy).toMatchObject({ id: 'dummy', prefix: 'dum', economy: 'points', maxTables: 2, starter: true });
    expect(dummy.finished).toBeUndefined();
  });
});
