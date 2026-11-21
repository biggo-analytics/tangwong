import type { GameCtx } from '@tangwong/game-sdk';
import { parseCode } from '@tangwong/game-sdk';
import { autoDiscard, type DummyAction, type DummyState, findKnock, pickOptions } from './game';
import { cardPoints, cards, codes, cover, isSpeto, layoffGroup, meldsWith, sortMeld, without } from './meld';

/**
 * One step for the bot whose turn it is (the table calls this again after each step).
 * easy: draws unless the top card melds; bold: also digs a little into the pile; hard: digs deeper
 * and weighs points against the cards it has to take. All of them knock whenever they can.
 */
export function dummyBotStep(s: DummyState, ctx: GameCtx): DummyAction | null {
  if (s.phase !== 'play' || s.turn === null) return null;
  const x = s.seats[s.turn];
  if (!x?.bot) return null;
  const id = x.id;
  const me = s.turn;
  const depth = x.bot === 'easy' ? 1 : x.bot === 'bold' ? 3 : 6;

  const plan = findKnock(s, me, depth);
  if (plan) return { t: 'knock', id, ...plan };

  if (s.step === 'last') return { t: 'end', id };
  if (s.step === 'take') {
    let best: { at: number; with: string[]; gain: number } | null = null;
    for (let at = s.pile.length - 1; at >= Math.max(0, s.pile.length - depth); at--) {
      const extra = s.pile.length - 1 - at;
      for (const w of pickOptions(s, me, at)) {
        const meld = [parseCode(s.pile[at]!.c), ...cards(w)];
        const head = at === 0 && s.pile[0]?.by === -1 ? s.rules.headBonus : 0;
        const gain = meld.reduce((a, c) => a + cardPoints(c), 0) + head - extra * (x.bot === 'hard' ? 6 : 9);
        const pool = [...cards(x.hand), ...s.pile.slice(at + 1).map((p) => parseCode(p.c))];
        const rest = without(pool, cards(w));
        if (!rest || rest.length < 1) continue;
        if (!best || gain > best.gain) best = { at, with: w, gain };
      }
    }
    // An easy bot sometimes misses a pickup.
    if (best && best.gain > 0 && !(x.bot === 'easy' && ctx.rng.int(3) === 0))
      return { t: 'pick', id, at: best.at, with: best.with };
    return { t: 'draw', id };
  }

  // play step: lay down what we can while keeping at least two cards, then discard.
  if (x.born || s.rules.meldBeforeBorn) {
    const hand = cards(x.hand);
    for (let i = 0; i < s.melds.length; i++) {
      for (const c of hand) {
        const group = layoffGroup(c, cards(s.melds[i]!.cards), hand);
        if (group && hand.length - group.length >= 2) return { t: 'layoff', id, meld: i, cards: codes(group) };
      }
    }
    let bestMeld: string[] | null = null;
    let bestValue = 0;
    for (const c of hand)
      for (const m of meldsWith(c, hand)) {
        if (hand.length - m.length < 2) continue;
        const value = m.reduce((a, k) => a + cardPoints(k), 0);
        if (value > bestValue) {
          bestValue = value;
          bestMeld = codes(sortMeld(m));
        }
      }
    // Hard bots hold small melds while they still might extend them, unless a สเปโต is involved.
    if (bestMeld && !(x.bot === 'hard' && bestValue < 20 && !cards(bestMeld).some(isSpeto) && hand.length > 5))
      return { t: 'meld', id, cards: bestMeld };
  }
  return { t: 'discard', id, card: autoDiscard(s, me) };
}

/** Exposed for tests: whether a whole hand can be melded (no face-down card). */
export const canMeldAll = (hand: string[]) => cover(cards(hand), []) !== null;
