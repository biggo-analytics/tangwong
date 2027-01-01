/** The manual in the app: what opens it, and the shape of its text (built from docs/guide by scripts/guide.mjs). */
import { signal } from '@preact/signals';

export type Part = string | [kind: 'b' | 'c' | 'a' | 'x', children: Part[], to?: string];
export interface Card {
  /** `<category>#<heading>`, what `guide` in updates.json names. */
  id: string;
  title: string;
  from: Part[];
  does?: Part[];
  who?: Part[];
  limits?: Part[];
}
export interface Category {
  id: string;
  icon: string;
  title: string;
  items: Card[];
}

/** Null while the manual is closed, '' for its contents, else a category or a card. */
export const manualAt = signal<string | null>(null);
export const openManual = (at: string | null = '') => {
  manualAt.value = at;
};

/** Where the "?" of each window leads. test/manual.test.tsx checks that every card is there. */
export const HELP = {
  members: 'house-owner#the-member-list',
  roles: 'house-owner#roles',
  settings: 'house-owner#house-settings',
  meeting: 'meetings#go-into-a-room',
  chat: 'talk-and-chat#chat',
  decorate: 'house#decorate',
  games: 'play#start-a-game',
} as const;

/** "New" and "improved" stay on a card for 14 days from the day its update came out (Bangkok days). */
export function isFresh(day: string | null, now = Date.now()) {
  if (!day) return false;
  const age = (Date.parse(new Date(now + 7 * 3600_000).toISOString().slice(0, 10)) - Date.parse(day)) / 86400_000;
  return age >= 0 && age < 14;
}
