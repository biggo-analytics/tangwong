import { type Card, type DummyCalculations, type DummyState, ord, RANK_LABELS, SUIT_CODES } from '@tangwong/games';
import { bytes, scratchView, wasm } from './wasm';

// The shared reducer already validated the card codes. Encode the public
// pile and melds in one pass, without constructing temporary card objects.
const dummyCards = new Map<string, number>();
for (let i = 8; i < 60; i++) dummyCards.set(dummyCode(i), i);

export function writeDummy(s: DummyState, cards: string[] | Card) {
  const buf = bytes();
  let p = 0;
  if (Array.isArray(cards)) {
    buf[p++] = cards.length;
    for (const c of cards) buf[p++] = dummyCards.get(c)!;
  } else {
    buf[p++] = 1;
    buf[p++] = 4 * ord(cards) + cards.s;
  }
  buf[p++] = s.pile.length;
  for (const item of s.pile) buf[p++] = dummyCards.get(item.c)!;
  for (const m of s.melds) {
    buf[p++] = m.cards.length;
    for (const c of m.cards) buf[p++] = dummyCards.get(c)!;
  }
  buf[p++] = 0;
  return p;
}

export function dummyDiscardFlags(s: DummyState, card: Card) {
  writeDummy(s, card);
  // This operation sends only the public discard and table. The kernel
  // clears its input before returning the two flags as a scalar.
  const flags = wasm.game_dummy(4, 0, 0, 0, 0);
  return { full: !!(flags & 1), mi: !!(flags & 2) };
}

export function dummyCode(c: number) {
  const rank = c >> 2;
  return RANK_LABELS[rank === 14 ? 1 : rank]! + SUIT_CODES[c & 3]!;
}

// Every input is bounded by the table's single deck. An unmapped request
// card becomes zero, which the kernel rejects before inspecting its rank.
export const dummyCalculations: DummyCalculations = {
  placement(hand, list, fixed, above) {
    if (hand.length + above.length > 52 || list.length > 13 || fixed.length > 13) return null;
    const buf = bytes();
    let p = 0;
    for (const set of [hand, above, list, fixed]) {
      for (const c of set) buf[p++] = dummyCards.get(c) ?? 0;
    }
    const result = wasm.game_dummy_place(hand.length, above.length, list.length, fixed.length);
    if (!result) {
      buf.fill(0, 0, p);
      return null;
    }
    const remaining = result & 255;
    const length = (result >>> 8) & 255;
    const read = (start: number, n: number) => {
      const out = new Array<string>(n);
      for (let i = 0; i < n; i++) out[i] = dummyCode(buf[start + i]!);
      return out;
    };
    const rest = remaining === 255 ? null : read(0, remaining);
    const sorted = length ? read(hand.length + above.length, length) : null;
    buf.fill(0, 0, p);
    return { fromHand: !!(result & 65536), rest, sorted };
  },
  batch(hand, table, action) {
    const steps = action.melds.length + action.layoffs.length;
    if (steps < 2 || steps > 30 || table.length > 17 || hand.length > 52) return null;
    const buf = bytes();
    // A single deck, at most 17 existing groups and 30 requests of 13 cards
    // plus two header bytes each fit in the first KiB. No opponent hands.
    let p = 0;
    let end = 0;
    function write(cards: string[], limit: number) {
      if (cards.length > limit) return false;
      buf[p++] = cards.length;
      for (const c of cards) {
        const card = dummyCards.get(c);
        if (!card) return false;
        buf[p++] = card;
      }
      return true;
    }
    try {
      if (!write(hand, 52)) return null;
      for (const m of table) if (!write(m.cards, 13)) return null;
      for (const m of action.melds) {
        buf[p++] = 255;
        if (!write(m, 13)) return null;
      }
      for (const l of action.layoffs) {
        if (!Number.isInteger(l.meld) || l.meld < 0 || l.meld >= 17) return null;
        buf[p++] = l.meld;
        if (!write(l.cards, 13)) return null;
      }
      const size = wasm.game_dummy_knock(p, table.length, steps, dummyCards.get(action.last) ?? 0);
      if (!size) return null;
      end = 1024 + size;
      const rows = [];
      let at = 1024;
      const read = (n: number) => {
        const cards = new Array<string>(n);
        for (let i = 0; i < n; i++) cards[i] = dummyCode(buf[at++]!);
        return cards;
      };
      while (at < end) {
        const left = buf[at++]!;
        const n = buf[at++]!;
        rows.push({ rest: read(left), sorted: read(n) });
      }
      return rows;
    } finally {
      buf.fill(0, 0, p);
      if (end) buf.fill(0, 1024, end);
    }
  },
  score(s, knocker, last) {
    const buf = bytes();
    const data = scratchView();
    const rules = s.rules;
    let p = 36;
    buf.fill(0, 0, p);
    for (let i = 0; i < s.seats.length; i++) {
      const seat = s.seats[i];
      if (!seat) continue;
      buf[9 * i] = Number(seat.born) | (Number(seat.gotHead) << 1) | (Number(seat.bornTurn === s.turnNo) << 2);
      data.setFloat64(9 * i + 1, seat.pen, true);
      for (const c of seat.hand) {
        buf[p++] = 4 + i;
        buf[p++] = dummyCards.get(c)!;
      }
    }
    for (const m of s.melds) {
      for (let i = 0; i < m.cards.length; i++) {
        buf[p++] = m.by[i]!;
        buf[p++] = dummyCards.get(m.cards[i]!)!;
      }
    }
    const result = wasm.game_dummy_score(
      (p - 36) / 2,
      knocker ?? -1,
      last ? dummyCards.get(last)! : 0,
      rules.headBonus,
      rules.knockBonus,
      rules.penalty,
    );
    if (!result) {
      buf.fill(0, 0, p);
      throw Error('Invalid Dummy score input');
    }
    const rows = [];
    for (let i = 0; i < s.seats.length; i++) {
      if (!s.seats[i]) continue;
      const offset = i * 14;
      rows.push({
        seat: i,
        table: data.getUint16(offset, true),
        bonus: data.getUint16(offset + 2, true),
        deadwood: data.getUint16(offset + 4, true),
        score: data.getFloat64(offset + 6, true),
      });
    }
    buf.fill(0, 0, 56);
    return { mult: result & 7, dark: !!(result & 8), suit: !!(result & 16), rows };
  },
};
