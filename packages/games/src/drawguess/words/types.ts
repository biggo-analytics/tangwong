/**
 * One category of draw & guess words, written for this project (no third-party word list). The three lists are how hard a word is
 * to draw and to guess: easy (a child can draw it), medium (needs a little thought) and hard (abstract, or made of several parts).
 */
export interface DgCategory {
  /** Stable id: the host's choice is stored and sent by it, so it never changes once shipped. */
  id: string;
  /** The name on the host's list. */
  th: string;
  easy: readonly string[];
  medium: readonly string[];
  hard: readonly string[];
}
