import type { DgLevel } from './categories';
import { DG_CATEGORIES } from './words';

/**
 * The words a game draws from: the chosen categories (all of them when none is chosen, or when none chosen is known) at the chosen
 * level. "mix" is every word of the categories, so the easy and the hard ones are drawn side by side. A word in two categories
 * counts once. The order is fixed, so the indexes a game keeps of the words it has used stay true for the whole game.
 */
export function dgPool(cats?: readonly string[], level: DgLevel = 'mix'): string[] {
  const known = DG_CATEGORIES.filter((c) => cats?.includes(c.id));
  const from = known.length ? known : DG_CATEGORIES;
  const words = from.flatMap((c) => (level === 'mix' ? [...c.easy, ...c.medium, ...c.hard] : c[level]));
  return [...new Set(words)];
}

/** The ids among `cats` that are categories, once each, in the host's order of the list. */
export function dgKnownCats(cats: readonly string[] | undefined): string[] {
  return DG_CATEGORIES.filter((c) => cats?.includes(c.id)).map((c) => c.id);
}

/** Every word there is (a test uses it to check the lists; the game never needs it). */
export const dgAllWords = (): string[] => dgPool(undefined, 'mix');
