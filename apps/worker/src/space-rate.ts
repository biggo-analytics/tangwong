const FRAMES_PER_SECOND = 20;
const MEDIA_PER_SECOND = 80;
/** A member who joins a room of N people sends about 11 signals per link at once (an offer and its candidates), so the
 * pen limit of 80 a second dropped some of them from 8 peers on. Signalling reaches one peer only, so it is cheap. */
export const SIGNAL_PER_SECOND = 240;
const MEMBER_BURST = 30;
const TRACKED_MEMBERS = 256;

/** Preserve these keys in hibernating socket attachments across releases. */
export interface SocketCounters {
  win: number;
  count: number;
  rwin: number;
  rcount: number;
}

/** Reject before parsing JSON. Signalling and drawing have their own burst allowance. */
export function acceptFrame(p: SocketCounters, media: boolean, now: number, mediaLimit = MEDIA_PER_SECOND): boolean {
  if (media) {
    if (now - p.rwin >= 1000) Object.assign(p, { rwin: now, rcount: 0 });
    if (p.rcount >= mediaLimit) return false;
    p.rcount++;
  } else {
    if (now - p.win >= 1000) Object.assign(p, { win: now, count: 0 });
    if (p.count >= FRAMES_PER_SECOND) return false;
    p.count++;
  }
  return true;
}

/** Share a token bucket across tabs and quick reconnects without a database write for every message.
 * A busy house keeps only the most recently active senders. Socket limits still apply on a cold wake.
 */
export class MemberLimiter {
  private readonly recent = new Map<string, { at: number; remaining: number }>();

  accept(uid: string, now: number): boolean {
    const last = this.recent.get(uid);
    const available = last
      ? Math.min(MEMBER_BURST, last.remaining + (Math.max(0, now - last.at) * FRAMES_PER_SECOND) / 1000)
      : MEMBER_BURST;
    if (available < 1) return false;
    if (last) this.recent.delete(uid);
    else if (this.recent.size >= TRACKED_MEMBERS) this.recent.delete(this.recent.keys().next().value!);
    this.recent.set(uid, { at: now, remaining: available - 1 });
    return true;
  }

  forget(uid: string) {
    this.recent.delete(uid);
  }
}
