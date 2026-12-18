import type { GameCtx } from '@tangwong/game-sdk';
import { countTotal, type StumpsAction, type StumpsChoice, type StumpsState, stumpsChoosers } from './game';

/**
 * One simple bot: it mostly goes for a stump with plenty on it, sometimes steals from the fullest basket, and stores
 * when its own basket is worth keeping. Whether a bot is due depends on the state alone (the host asks with a fixed
 * seed just to know if an alarm is needed); only the choice itself uses the random numbers.
 */
export function stumpsBotStep(s: StumpsState, ctx: GameCtx): StumpsAction | null {
  if (s.phase !== 'choose') return null;
  const seat = stumpsChoosers(s).find((p) => s.seats[p]?.bot && s.choices[p] === null);
  if (seat === undefined) return null;
  const bot = s.seats[seat]!;
  const mine = countTotal(s.baskets[seat]!);
  const roll = ctx.rng.int(100);
  let choice: StumpsChoice;
  if (mine >= 5 && roll < 35) choice = { k: 'store' };
  else {
    const others = s.players.filter((p) => p !== seat);
    const richest = others.reduce(
      (a, b) => (countTotal(s.baskets[b]!) > countTotal(s.baskets[a]!) ? b : a),
      others[0]!,
    );
    if (roll < 55 && countTotal(s.baskets[richest]!) >= 4) choice = { k: 'steal', n: richest };
    else {
      // a stump in proportion to what is on it (an empty one still gets a little chance)
      const weights = s.stumps.map((st) => countTotal(st) + 1);
      let r = ctx.rng.int(weights.reduce((a, b) => a + b, 0));
      let n = 0;
      for (; n < weights.length - 1; n++) {
        if (r < weights[n]!) break;
        r -= weights[n]!;
      }
      choice = { k: 'stump', n };
    }
  }
  return choice.k === 'store'
    ? { t: 'pick', id: bot.id, k: 'store' }
    : { t: 'pick', id: bot.id, k: choice.k, n: choice.n };
}
