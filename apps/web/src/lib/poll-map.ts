import { signal } from '@preact/signals';
import type { VoteView } from '@tangwong/protocol';
import type { HouseSession } from './house';
import { storeGet, storeSet } from './util';

/** How long the card of a closed vote stays on the map with its result. */
export const RESULT_MS = 60_000;

export type Side = 'l' | 'r';
const SIDE_KEY = 'tw-pollmap-side';
const MIN_KEY = 'tw-pollmap-min';

/** Which corner of the map the card sits in, on this device only (right unless chosen). */
export const pollSide = signal<Side>(storeGet<string>(SIDE_KEY, 'r') === 'l' ? 'l' : 'r');
export function setPollSide(side: Side) {
  pollSide.value = side;
  storeSet(SIDE_KEY, side);
}

/** The last choice about folding the card: for which vote, and whether it is a small pill. Another vote starts afresh. */
const saved = storeGet<{ id?: number; min?: boolean } | null>(MIN_KEY, null);
export const pollFold = signal<{ id: number; min: boolean } | null>(
  saved && typeof saved.id === 'number' && typeof saved.min === 'boolean' ? { id: saved.id, min: saved.min } : null,
);
export function setPollFold(id: number, min: boolean) {
  pollFold.value = { id, min };
  storeSet(MIN_KEY, { id, min });
}
/** A vote nobody has folded yet is a card, except on a phone, where it is a pill until it is opened. */
export const isMinimised = (id: number, phone: boolean): boolean => {
  const f = pollFold.value;
  return f && f.id === id ? f.min : phone;
};

export type ChoiceView = Extract<VoteView, { type: 'choice' }>;

/** The vote to draw on the map now: the house's choice, while it is open or for RESULT_MS after it closed. */
export function mapPoll(house: HouseSession, now: number): ChoiceView | null {
  const { votes = [], mapVote } = house.social.value;
  if (mapVote === undefined) return null;
  const x = votes.find((item) => item.id === mapVote);
  if (x?.type !== 'choice') return null;
  const closed = x.closedAt ?? (x.closeAt <= now ? x.closeAt : undefined);
  return closed !== undefined && closed + RESULT_MS <= now ? null : x;
}

/** What is open over the map. Any of these takes the card out of the way, so it never sits over (or under) a click. */
export interface Covers {
  modal: boolean;
  activity: boolean;
  /** The bell, voice, emote, throw, status or "more" popover. */
  popover: boolean;
  board: boolean;
  chat: boolean;
  profile: boolean;
  side: boolean;
  rules: boolean;
  /** A game table, the builder, the decorator or a desk edit takes the whole screen. */
  tool: boolean;
  /** A card of a person on the map (the menu of someone I clicked). */
  personMenu: boolean;
  /** A call, talk or poke card is up. */
  call: boolean;
}
export const pollCardHidden = (c: Covers) => Object.values(c).some(Boolean);
