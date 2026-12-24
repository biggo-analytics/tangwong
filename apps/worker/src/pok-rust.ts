import { type Card, type HandEval, type PokCalculations, pokLabel } from '@tangwong/games';
import { wasm } from './wasm';

const packedCard = (c: Card) => (c.r << 2) | c.s;
const packedHand = (h: HandEval) => (h.cat << 8) | (h.pts << 4) | h.mult;

// The key contains only the public category, points, multiplier and label
// variant. No cards, seats or views are kept between calls.
const descriptions = new Map<number, HandEval>();

export const pokCalculations: PokCalculations = {
  evaluate(cards, r) {
    if (cards.length < 2 || cards.length > 3) throw new RangeError('a pok deng hand has 2 or 3 cards');
    const hand = packedCard(cards[0]!) | (packedCard(cards[1]!) << 8) | (cards[2] ? packedCard(cards[2]) << 16 : 0);
    const rules =
      r.dengTwo |
      (r.dengThree << 4) |
      (r.tong << 8) |
      (r.straight << 12) |
      (r.straightFlush << 16) |
      (r.sian << 20) |
      (Number(r.aceStraight !== 'high') << 24) |
      (Number(r.aceStraight !== 'low') << 25);
    const packed = wasm.game_pok_evaluate(hand, rules);
    const existing = descriptions.get(packed);
    if (existing) return existing;
    const cat = ((packed >> 8) & 15) as HandEval['cat'];
    const pts = (packed >> 4) & 15;
    const ev = Object.freeze({ cat, pts, mult: packed & 15, pok: cat === 6, label: pokLabel(cat, pts, packed >> 12) });
    descriptions.set(packed, ev);
    return ev;
  },
  payout(player, dealer, bet) {
    return wasm.game_pok_payout(packedHand(player), packedHand(dealer), bet);
  },
};
