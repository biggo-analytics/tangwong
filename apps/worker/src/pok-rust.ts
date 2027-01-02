import {
  type Card,
  type HandEval,
  type HouseRules,
  type PokCalculations,
  type PokState,
  pokLabel,
  viewPok,
} from '@tangwong/games';
import { bytes, scratchView, wasm } from './wasm';

const packedCard = (c: Card) => (c.r << 2) | c.s;
const packedHand = (h: HandEval) => (h.cat << 8) | (h.pts << 4) | h.mult;

// The key contains only the public category, points, multiplier and label
// variant. No cards, seats or views are kept between calls.
const descriptions = new Map<number, HandEval>();

function packRules(r: HouseRules) {
  return (
    r.dengTwo |
    (r.dengThree << 4) |
    (r.tong << 8) |
    (r.straight << 12) |
    (r.straightFlush << 16) |
    (r.sian << 20) |
    (Number(r.aceStraight !== 'high') << 24) |
    (Number(r.aceStraight !== 'low') << 25)
  );
}

function packCards(cards: readonly Card[]) {
  return packedCard(cards[0]!) | (packedCard(cards[1]!) << 8) | (cards[2] ? packedCard(cards[2]) << 16 : 0);
}

function describe(packed: number) {
  const existing = descriptions.get(packed);
  if (existing) return existing;
  const cat = ((packed >> 8) & 15) as HandEval['cat'];
  const pts = (packed >> 4) & 15;
  const ev = Object.freeze({ cat, pts, mult: packed & 15, pok: cat === 6, label: pokLabel(cat, pts, packed >> 12) });
  descriptions.set(packed, ev);
  return ev;
}

// Only one synchronous TableDO broadcast retains these per-seat labels.
// The shared view applies its usual visibility checks before using a label.
export function pokViews(s: PokState) {
  const n = s.seats.length;
  const fallback = (id: string | null) => viewPok(s, id, pokCalculations);
  if (n < 2 || n > 10 || s.phase === 'waiting' || s.phase === 'cut') return fallback;
  const labels: (string | null)[] = [];
  let counts: number;
  try {
    const data = scratchView();
    let settled = 1 << s.dealer;
    for (const row of s.results) settled |= 1 << row.seat;
    for (let i = 0; i < n; i++) {
      const x = s.seats[i];
      const hand = x && x.hand.length >= 2 ? packCards(x.hand) : 0;
      const eligible = x?.inRound && !(settled & (1 << i));
      data.setUint32(4 * i, hand | (eligible ? 1 << 24 : 0), true);
    }
    counts = wasm.game_pok_table(n, packRules(s.rules));
    if (counts < 0) return fallback;
    for (let i = 0; i < n; i++) {
      const value = data.getUint32(4 * i, true);
      labels.push(value ? describe(value).label : null);
    }
  } finally {
    bytes().fill(0, 0, 4 * n);
  }
  const facts = { labels, catchable: { 2: counts & 255, 3: counts >>> 8 } };
  return (id: string | null) => viewPok(s, id, pokCalculations, facts);
}

export const pokCalculations: PokCalculations = {
  evaluate(cards, r) {
    if (cards.length < 2 || cards.length > 3) throw new RangeError('a pok deng hand has 2 or 3 cards');
    return describe(wasm.game_pok_evaluate(packCards(cards), packRules(r)));
  },
  payout(player, dealer, bet) {
    return wasm.game_pok_payout(packedHand(player), packedHand(dealer), bet);
  },
};
