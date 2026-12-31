import { wasm } from './wasm';

const FRAMES_PER_SECOND = 20;
const MEDIA_PER_SECOND = 80;
/** A member who joins a room of N people sends about 11 signals per link at once (an offer and its candidates), so the
 * pen limit of 80 a second dropped some of them from 8 peers on. Signalling reaches one peer only, so it is cheap. */
export const SIGNAL_PER_SECOND = 240;
const MEMBER_BURST = 30;
const TRACKED_MEMBERS = 256;
/** Looking through the whole history of a house takes far longer than an ordinary message. */
const LOOKUPS_PER_SECOND = 3;
const LOOKUP_BURST = 30;
/** Notices to somebody's devices for what one member did: this many in a row, and then one in 20 seconds. */
const NUDGES_PER_SECOND = 1 / 20;
const NUDGE_BURST = 20;

/** Preserve these keys in hibernating socket attachments across releases. */
export interface SocketCounters {
  win: number;
  count: number;
  rwin: number;
  rcount: number;
}

/** Reject before parsing JSON. Signalling and drawing have their own burst allowance. */
export function acceptFrame(p: SocketCounters, media: boolean, now: number, mediaLimit = MEDIA_PER_SECOND): boolean {
  const start = media ? 'rwin' : 'win';
  const counter = media ? 'rcount' : 'count';
  const next = wasm.frame_window(now - p[start], p[counter], media ? mediaLimit : FRAMES_PER_SECOND);
  if (next < 0) return false;
  if (next === 0) p[start] = now;
  p[counter] = next || 1;
  return true;
}

/** Share a token bucket across tabs and quick reconnects without a database write for every message.
 * A busy house keeps only the most recently active senders. Socket limits still apply on a cold wake.
 */
export class MemberLimiter {
  private readonly recent = new Map<string, { at: number; remaining: number }>();

  constructor(
    private readonly perSecond = FRAMES_PER_SECOND,
    private readonly burst = MEMBER_BURST,
  ) {}

  static lookups() {
    return new MemberLimiter(LOOKUPS_PER_SECOND, LOOKUP_BURST);
  }

  static nudges() {
    return new MemberLimiter(NUDGES_PER_SECOND, NUDGE_BURST);
  }

  accept(uid: string, now: number): boolean {
    const last = this.recent.get(uid);
    const remaining = last
      ? wasm.token_balance(now - last.at, last.remaining, this.perSecond, this.burst)
      : this.burst - 1;
    if (remaining < 0) return false;
    if (last) this.recent.delete(uid);
    else if (this.recent.size >= TRACKED_MEMBERS) this.recent.delete(this.recent.keys().next().value!);
    this.recent.set(uid, { at: now, remaining });
    return true;
  }

  forget(uid: string) {
    this.recent.delete(uid);
  }
}

/**
 * Work of a member that is counted once it is done (ADR 0054): one large change always fits, and the next one waits until
 * something is left again. In memory like the limiters above, so a house that wakes starts with all of it.
 */
export class WorkBudget {
  private readonly spent = new Map<string, { at: number; left: number }>();

  /** So much at once, and then so much a second. Nobody ever owes more than `owed`. */
  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
    private readonly owed = 2 * burst,
  ) {}

  left(uid: string, now: number): number {
    const was = this.spent.get(uid);
    if (!was) return this.burst;
    const left = Math.min(this.burst, was.left + ((now - was.at) / 1000) * this.perSecond);
    if (left >= this.burst) this.spent.delete(uid);
    return left;
  }

  charge(uid: string, work: number, now: number) {
    if (work > 0) this.spent.set(uid, { at: now, left: Math.max(-this.owed, this.left(uid, now) - work) });
  }
}

/**
 * A full house or table still has a place for somebody who is not in it yet, while someone inside holds more than one: the
 * quietest connection of whoever holds the most gives way. So one person's connections never shut the others out, and
 * nobody loses their only one.
 */
export function givesWay<T extends { uid: string; seen: number }>(
  inside: readonly T[],
  newcomer: string,
): T | undefined {
  const held = new Map<string, number>();
  for (const { uid } of inside) held.set(uid, (held.get(uid) ?? 0) + 1);
  const most = Math.max(0, ...held.values());
  if (most < 2 || held.has(newcomer)) return undefined;
  return inside.filter((p) => held.get(p.uid) === most).reduce((a, b) => (b.seen < a.seen ? b : a));
}
