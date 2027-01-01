import * as v from 'valibot';
import { FEED_LEVELS, type FeedCard, FeedConfigSchema } from './team-feed';

/**
 * GitHub in the house's chat rooms (ADR 0040). The owner connects the GitHub App once for the house and picks the
 * repositories; the people who manage a chat room then pick, per room, which of those repositories it hears from and
 * what each one reports. Cards come into the room as chat messages (one per PR or run, updated in place).
 */
export const GH_REPO = /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/;
/** Repositories the house connects. */
export const GH_HOUSE_MAX = 30;
/** Repositories one chat room listens to. */
export const GH_ROOM_MAX = 10;
/** Cards a chat room keeps (the newest). */
export const GH_CARDS_KEPT = 60;

const repo = v.pipe(v.string(), v.regex(GH_REPO));
const zone = v.pipe(v.string(), v.regex(/^(meet|rm[1-9]\d{0,15})$/));
const room = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));

export const GhActionSchema = v.variant('op', [
  /** Ask for the house's repositories (and, with `ch`, what that room listens to). */
  v.strictObject({ op: v.literal('state'), ch: v.optional(room) }),
  /** Owner: take these repositories from what the GitHub sign-in just offered. */
  v.strictObject({ op: v.literal('pick'), repos: v.pipe(v.array(repo), v.maxLength(GH_HOUSE_MAX)) }),
  /** Owner: stop using a repository for the whole house (every room drops it). */
  v.strictObject({ op: v.literal('forget'), repo }),
  v.strictObject({ op: v.literal('add'), ch: room, repo }),
  v.strictObject({ op: v.literal('cfg'), ch: room, repo, cfg: FeedConfigSchema }),
  v.strictObject({ op: v.literal('del'), ch: room, repo }),
  /** A meeting room: which chat rooms' cards it shows (read, and set by the people who run the room). */
  v.strictObject({ op: v.literal('mget'), room: v.optional(zone) }),
  v.strictObject({
    op: v.literal('mset'),
    room: v.optional(zone),
    chs: v.pipe(v.array(room), v.maxLength(GH_ROOM_MAX * 2)),
  }),
  /** My own notification level for GitHub cards of this room. */
  v.strictObject({ op: v.literal('level'), ch: room, level: v.picklist(FEED_LEVELS) }),
]);
export type GhAction = v.InferOutput<typeof GhActionSchema>;

export interface GhRoomFeed {
  repo: string;
  cfg: v.InferOutput<typeof FeedConfigSchema>;
}
/** What the house shows about its GitHub link. */
export interface GhState {
  /** The repositories the house connected; `lost` once GitHub no longer grants one. */
  repos: { repo: string; lost?: true; rooms?: number }[];
  /** The owner may connect (the operator turned the GitHub App on) */
  canConnect: boolean;
  /** Owner only: repositories the last GitHub sign-in offered that the house does not hold yet. */
  offered?: string[];
  /** Owner only: the list was fetched from GitHub in the last ten minutes, even if it held nothing new. */
  pulled?: true;
  /** Owner only: where to allow more repositories on GitHub (the App's install page). */
  install?: string;
  /** Owner only, on a test server (E2E_FAKE_TEAM): made-up news can be posted from a chat room's settings. */
  sample?: true;
  /** For the room asked about: what it listens to, my level, and whether I may change it. */
  room?: { ch: number; feeds: GhRoomFeed[]; level: (typeof FEED_LEVELS)[number]; manage: boolean };
}
/** The chat rooms a meeting room shows GitHub cards from. `rooms` are those that have feeds and that I may read. */
export interface GhMeet {
  room: string;
  chs: number[];
  rooms: { ch: number; name: string }[];
  admin: boolean;
}
/** The card of a chat message from GitHub. */
export interface GhChatCard {
  repo: string;
  card: FeedCard;
}
