import { type Card, code, parseCode } from '@tangwong/game-sdk';

/** Ace is high only in Dummy: 2 … K A. Runs never wrap. */
export const ord = (c: Card): number => (c.r === 1 ? 14 : c.r);
/** สเปโต: 2♣ and Q♠. */
export const isSpeto = (c: Card): boolean => (c.r === 2 && c.s === 3) || (c.r === 12 && c.s === 0);
/** Points for a card on the table, and the penalty for one left in hand. */
export const cardPoints = (c: Card): number => (isSpeto(c) ? 50 : c.r === 1 ? 15 : c.r >= 10 ? 10 : 5);
export const sumPoints = (cards: readonly Card[]): number => cards.reduce((a, c) => a + cardPoints(c), 0);

export type MeldKind = 'set' | 'run';

export function meldKind(cards: readonly Card[]): MeldKind | null {
  if (cards.length < 3) return null;
  const r0 = cards[0]!.r;
  if (cards.length <= 4 && cards.every((c) => c.r === r0) && new Set(cards.map((c) => c.s)).size === cards.length)
    return 'set';
  const s0 = cards[0]!.s;
  if (!cards.every((c) => c.s === s0)) return null;
  const o = cards.map(ord).sort((a, b) => a - b);
  for (let i = 1; i < o.length; i++) if (o[i] !== o[i - 1]! + 1) return null;
  return 'run';
}

/** Display order: runs low to high, sets by suit. */
export function sortMeld(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => ord(a) - ord(b) || a.s - b.s);
}

export const sameCard = (a: Card, b: Card) => a.r === b.r && a.s === b.s;
export const codes = (cards: readonly Card[]) => cards.map(code);
export const cards = (list: readonly string[]) => list.map(parseCode);

/** Remove `take` from `from` (multiset). Returns null if any card is missing. */
export function without(from: readonly Card[], take: readonly Card[]): Card[] | null {
  const rest = [...from];
  for (const t of take) {
    const i = rest.findIndex((c) => sameCard(c, t));
    if (i < 0) return null;
    rest.splice(i, 1);
  }
  return rest;
}

/** Every meld of 3+ cards from `pool` that contains `c` (c itself must be in pool). */
export function meldsWith(c: Card, pool: readonly Card[]): Card[][] {
  const out: Card[][] = [];
  const others = pool.filter((x) => !sameCard(x, c));
  // sets: c plus 2 or 3 cards of the same rank in other suits
  const rank = others.filter((x) => x.r === c.r);
  const bySuit = new Map(rank.map((x) => [x.s, x]));
  const peers = [...bySuit.values()];
  for (let i = 0; i < peers.length; i++)
    for (let j = i + 1; j < peers.length; j++) {
      out.push([c, peers[i]!, peers[j]!]);
      for (let k = j + 1; k < peers.length; k++) out.push([c, peers[i]!, peers[j]!, peers[k]!]);
    }
  // runs: consecutive cards of c's suit that include c
  const suit = new Map(others.filter((x) => x.s === c.s).map((x) => [ord(x), x]));
  suit.set(ord(c), c);
  const o = ord(c);
  let lo = o;
  while (suit.has(lo - 1)) lo -= 1;
  let hi = o;
  while (suit.has(hi + 1)) hi += 1;
  for (let a = lo; a <= o; a++)
    for (let b = Math.max(o, a + 2); b <= hi; b++) {
      const run: Card[] = [];
      for (let x = a; x <= b; x++) run.push(suit.get(x)!);
      out.push(run);
    }
  return out;
}

/**
 * Smallest group of cards from `pool` that, together with `c`, extends `meld`.
 * Runs may need bridging cards (laying off 4♥ and 3♥ onto 5♥6♥7♥). Returns null if impossible.
 */
export function layoffGroup(c: Card, meld: readonly Card[], pool: readonly Card[]): Card[] | null {
  const kind = meldKind(meld);
  if (kind === 'set') return meldKind([...meld, c]) ? [c] : null;
  if (kind !== 'run' || meld[0]!.s !== c.s) return null;
  const o = meld.map(ord);
  const lo = Math.min(...o);
  const hi = Math.max(...o);
  const oc = ord(c);
  if (oc >= lo && oc <= hi) return null;
  const need = oc < lo ? range(oc + 1, lo - 1) : range(hi + 1, oc - 1);
  const group = [c];
  for (const x of need) {
    const found = pool.find((p) => p.s === c.s && ord(p) === x);
    if (!found) return null;
    group.push(found);
  }
  return group;
}

const range = (a: number, b: number) => (a > b ? [] : Array.from({ length: b - a + 1 }, (_, i) => a + i));

export interface Plan {
  melds: Card[][];
  layoffs: { meld: number; cards: Card[] }[];
}

/**
 * Cover every card in `hand` with new melds or lay-offs onto `table`. Lay-off indexes count existing
 * melds first, then new melds in the order they are listed, so a plan is applied as: all melds, then
 * all lay-offs in order. Depth-first with a node budget so huge hands cannot stall the server.
 */
export function cover(hand: readonly Card[], table: readonly (readonly Card[])[], budget = { n: 20_000 }): Plan | null {
  if (hand.length === 0) return { melds: [], layoffs: [] };
  if (--budget.n < 0) return null;
  const sorted = [...hand].sort((a, b) => ord(a) - ord(b) || a.s - b.s);
  const c = sorted[0]!;
  const rest = sorted.slice(1);
  for (let i = 0; i < table.length; i++) {
    const group = layoffGroup(c, table[i]!, rest);
    if (!group) continue;
    const left = without(sorted, group)!;
    const next = table.map((m, k) => (k === i ? [...m, ...group] : m));
    const sub = cover(left, next, budget);
    if (sub) return { melds: sub.melds, layoffs: [{ meld: i, cards: group }, ...sub.layoffs] };
  }
  for (const m of meldsWith(c, sorted)) {
    const left = without(sorted, m)!;
    const sub = cover(left, [...table, m], budget);
    if (sub) return { melds: [m, ...sub.melds], layoffs: sub.layoffs };
  }
  return null;
}
