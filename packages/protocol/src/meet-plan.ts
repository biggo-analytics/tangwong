/*
 * From a meeting to the task board (ADR 0051): what the assistant heard in a meeting room, as changes to the cards of
 * one board that a person can check, apply and take back. The requests go over HTTP (`POST /api/houses/:id/meet-plan`),
 * because a plan is bigger than a socket frame; the socket only says that something changed (`mt.plan`). An entry point
 * of its own, so the page loads nothing of it before a meeting room is linked to a board.
 */
import * as v from 'valibot';
import { isTkDay, TK_STAGES, TK_TITLE_MAX, type TkStage } from './tasks';

/** What one line of a plan does. */
export const MEET_OPS = ['new', 'done', 'progress', 'blocked', 'help', 'due', 'assign', 'reopen', 'cancel'] as const;
export type MeetOp = (typeof MEET_OPS)[number];

/** Why a line is not certain enough to apply by itself. The page has the words. */
export const MEET_WHY = [
  /** The assistant's second look was not convinced. */
  'unsure',
  /** The words do not say clearly who. `call` is what the person was called. */
  'who',
  /** Nobody took it yet. */
  'nobody',
  /** The person is not on the board. */
  'member',
  /** Another card fits the words as well. */
  'card',
  /** A card with nearly the same title exists. */
  'similar',
  /** A date was said, but it could not be read, or it may not be the one the work is due. */
  'due',
  /** Asked, but nobody answered. */
  'open',
  /** Somebody else said it, not the person doing it. */
  'other',
  /** The meeting said two different things. */
  'conflict',
  /** A number that was not said. */
  'number',
  /** Work that was already finished and has no card. */
  'finished',
  /** Putting a card away is always asked. */
  'cancel',
] as const;
export type MeetWhy = (typeof MEET_WHY)[number];

/** `auto`: certain changes go to the board by themselves, the rest waits. `ask`: everything waits. */
export const MEET_MODES = ['auto', 'ask'] as const;
export type MeetMode = (typeof MEET_MODES)[number];

/**
 * wait: planned, or trying again · run: the assistant is reading · ready: something to check · done: nothing left to
 * check · empty: nothing for the board was said · fail: the assistant could not be reached
 */
export type MeetPlanState = 'wait' | 'run' | 'ready' | 'done' | 'empty' | 'fail';

export const MEET_PLAN_ITEMS = 80;
export const MEET_TEXT_MAX = 300;
/** A plan is kept this long, applied or not. */
export const MEET_PLAN_KEEP_MS = 30 * 86_400_000;

export interface MeetPlanItem {
  n: number;
  op: MeetOp;
  /** The card it changes; for `new` the card made from it, once it is on the board. */
  card?: number;
  /** The new card's title, or the title of the card it changes. */
  title: string;
  /** What was said about it, in the assistant's words. */
  text: string;
  /** Whose line it is: who does the work, or who told about it. */
  uid: string;
  /** Who gets the card (`new`, `assign`) or helps with it (`help`). */
  who: string[];
  /** What the meeting called a person nobody could match. */
  call?: string;
  due?: string;
  /** The words for a date that could not be read. */
  said?: string;
  /** Where the card is now, and where it goes. */
  from?: { stage: TkStage; list: string; who: string[]; due: string };
  stage?: TkStage;
  /** A similar card (with `similar`). */
  like?: { card: number; title: string };
  sure: boolean;
  why?: MeetWhy[];
  /** Not decided, on the board, left out, or taken back. */
  state: 'open' | 'on' | 'off' | 'undone';
  /** Applied, but somebody changed the card since, so taking it back leaves that part. */
  kept?: boolean;
  /** When it was said, by whom, and the words, as long as the transcript of the room still has them. */
  heard: { at: number; uid: string; text?: string }[];
}

export interface MeetPlanHead {
  id: number;
  state: MeetPlanState;
  mode: MeetMode;
  board: number;
  /** The stretch of the meeting it covers. */
  since: number;
  until: number;
  at: number;
  /** How many lines wait, are on the board, and need a look. */
  open: number;
  on: number;
  check: number;
  /** Part of the meeting could not be read. */
  partial?: boolean;
  /** The assistant was busy or away; it is asked again by itself. */
  again?: boolean;
}

export interface MeetPlan extends MeetPlanHead {
  room: string;
  roomName: string;
  boardName: string;
  boardColor: string;
  lists: { id: number; name: string; stage: TkStage }[];
  members: { uid: string; name: string }[];
  /** Open cards to point a line at. */
  cards: { id: number; title: string }[];
  items: MeetPlanItem[];
}

/** A card of the person speaking in a stand-up. */
export interface MeetCardLine {
  id: number;
  title: string;
  stage: TkStage;
  list: string;
  due: string;
}

/** What the strip in the meeting panel shows. */
export interface MeetPlanInfo {
  /** The assistant can work here at all. */
  on: boolean;
  /** The room feeds a board. Its name only for people who may see that board. */
  link: null | {
    mode: MeetMode;
    board?: { id: number; name: string; color: string };
    /** I may change or end the link. */
    mine: boolean;
  };
  /** The boards I could link, and whether I run them (`auto` needs that). */
  boards: { id: number; name: string; color: string; admin: boolean }[];
  /** Newest first, only the ones I may open. */
  plans: MeetPlanHead[];
  /** Open cards of the person asked for (`who`), when I may see the board. */
  cards?: MeetCardLine[];
}

/** The column a purpose means on a board, or the nearest one there is: the server moves the card, the page says where. */
export function listFor<T extends { stage: TkStage }>(lists: readonly T[], stage: TkStage): T | undefined {
  const at = (s: TkStage) => lists.find((l) => l.stage === s);
  if (stage === 'done' || stage === 'backlog' || stage === 'doing') return at(stage);
  if (stage === 'review') return at('review') ?? at('doing');
  return at('todo') ?? at('') ?? at('backlog') ?? lists.find((l) => l.stage !== 'done') ?? lists[0];
}

const id = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
const uid = v.pipe(v.string(), v.minLength(1), v.maxLength(64));
const room = v.pipe(v.string(), v.regex(/^(meet|rm[1-9]\d{0,14})$/));
const sid = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(65535));
const day = v.pipe(
  v.string(),
  v.check((s) => !s || isTkDay(s)),
);
const line = v.pipe(v.string(), v.trim(), v.minLength(1), v.regex(/^[^\p{Cc}]*$/u));
const n = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MEET_PLAN_ITEMS));

/** One line as the person left it: on or off, and what they changed in it. */
const choice = v.strictObject({
  n,
  on: v.boolean(),
  title: v.optional(v.pipe(line, v.maxLength(TK_TITLE_MAX))),
  text: v.optional(v.pipe(line, v.maxLength(MEET_TEXT_MAX))),
  who: v.optional(v.pipe(v.array(uid), v.maxLength(8))),
  due: v.optional(day),
  stage: v.optional(v.picklist(TK_STAGES)),
  /** Another card than the assistant picked. */
  card: v.optional(id),
});
export type MeetChoice = v.InferOutput<typeof choice>;

export const MeetPlanSchema = v.variant('action', [
  /** What the strip shows; `who` also asks for that person's cards. */
  v.strictObject({ action: v.literal('info'), room, who: v.optional(uid) }),
  v.strictObject({ action: v.literal('link'), room, sid, board: id, mode: v.picklist(MEET_MODES) }),
  v.strictObject({ action: v.literal('unlink'), room, sid }),
  /** Read the meeting up to now. */
  v.strictObject({ action: v.literal('run'), room, sid }),
  v.strictObject({ action: v.literal('get'), plan: id }),
  v.strictObject({
    action: v.literal('apply'),
    plan: id,
    items: v.pipe(v.array(choice), v.minLength(1), v.maxLength(MEET_PLAN_ITEMS)),
  }),
  /** Take back one line, or all of them. */
  v.strictObject({ action: v.literal('undo'), plan: id, n: v.optional(n) }),
]);
export type MeetPlanRequest = v.InferOutput<typeof MeetPlanSchema>;

/** Why a request was refused. */
export type MeetPlanError =
  | 'not_allowed'
  | 'not_in_room'
  | 'not_board_member'
  | 'not_board_admin'
  | 'no_link'
  | 'no_plan'
  | 'no_speech'
  | 'plan_busy'
  | 'board_full'
  | 'board_closed';
