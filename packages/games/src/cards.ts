import type { Rng } from './rng';
import { sha256Hex } from './sha256';

export type Suit = 0 | 1 | 2 | 3; // spades, hearts, diamonds, clubs
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export interface Card {
  readonly r: Rank;
  readonly s: Suit;
}

export const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const SUIT_CODES = 'SHDC';
export const SUIT_NAMES_TH = ['โพดำ', 'โพแดง', 'ข้าวหลามตัด', 'ดอกจิก'] as const;

export const isRed = (c: Card): boolean => c.s === 1 || c.s === 2;
export const code = (c: Card): string => `${RANK_LABELS[c.r]}${SUIT_CODES[c.s]}`;

export function parseCode(text: string): Card {
  const r = RANK_LABELS.indexOf(text.slice(0, -1) as (typeof RANK_LABELS)[number]);
  const s = SUIT_CODES.indexOf(text.slice(-1));
  if (r < 1 || s < 0) throw new RangeError(`invalid card code: ${text}`);
  return { r: r as Rank, s: s as Suit };
}

export function freshDeck(): Card[] {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ r: r as Rank, s: s as Suit });
  return deck;
}

/** Fisher–Yates shuffle returning a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Cut the deck: move the top `n` cards to the bottom. `n = 0` is a knock (no cut). */
export function cutDeck<T>(deck: readonly T[], n: number): T[] {
  if (!Number.isInteger(n) || n < 0 || n >= Math.max(1, deck.length))
    throw new RangeError(`cut must be 0..${deck.length - 1}`);
  return deck.slice(n).concat(deck.slice(0, n));
}

export const deckString = (deck: readonly Card[]): string => deck.map(code).join(',');

/** Commitment published before dealing: SHA-256 of the shuffled order and a secret salt. */
export const commitDeck = (preDeck: string, salt: string): string => sha256Hex(`${preDeck}|${salt}`);

export interface DealProof {
  commit: string;
  preDeck: string;
  salt: string;
  cut: number;
  dealt: string;
}

/** Verify a revealed round: the committed order hashes correctly and the dealt cards follow the cut. */
export function verifyDeal(p: DealProof): { hashOk: boolean; cutOk: boolean } {
  const hashOk = commitDeck(p.preDeck, p.salt) === p.commit;
  const pre = p.preDeck.split(',');
  let cutOk = false;
  if (Number.isInteger(p.cut) && p.cut >= 0 && p.cut < pre.length) {
    const after = cutDeck(pre, p.cut);
    const dealt = p.dealt ? p.dealt.split(',') : [];
    cutOk = dealt.every((c, i) => after[i] === c);
  }
  return { hashOk, cutOk };
}
