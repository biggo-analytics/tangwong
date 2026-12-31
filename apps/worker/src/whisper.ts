import { PASS_MS } from '@tangwong/protocol';

// The lock of the whisper room, held by the house and not only by each browser. The lock is one person's own flag and ends
// when they walk out, so the room is locked while anyone inside has it on: whoever is outside then stays outside, however
// their client says they came in. The list below says who may be inside meanwhile. It is kept in kv `whisper`, so it
// outlives a sleeping house and a restart that dropped everyone.

export const WHISPER = 'whisper';

/** uid -> 0 while they are inside, else until when they may walk back in (their connection dropped there). */
export type WhisperList = Record<string, number>;
type Person = { uid: string; zone: string; lock: boolean };

const inside = (people: readonly Person[]) => people.filter((p) => p.zone === WHISPER);
const locked = (people: readonly Person[]) => people.some((p) => p.lock);

/**
 * The list after somebody came in, turned the lock or went; null when it holds nobody. `left` walked out and knocks again.
 * Someone still marked as inside but not there any more lost their connection (a blip, a reload, a restart of the house):
 * they may come back for PASS_MS. Once the room is `opened`, by turning the lock or walking out, nobody needs the list.
 */
export function whisperList(
  before: WhisperList,
  people: readonly Person[],
  now: number,
  { left, opened = left !== undefined }: { left?: string; opened?: boolean } = {},
): WhisperList | null {
  const here = inside(people);
  const shut = locked(here);
  if (!shut && opened) return null;
  const list: WhisperList = {};
  for (const [uid, until] of Object.entries(before)) {
    const back = until || now + PASS_MS;
    if (uid !== left && back > now) list[uid] = back;
  }
  if (shut) for (const p of here) list[p.uid] = 0;
  return Object.keys(list).length ? list : null;
}

/** May this person step in? A locked room takes only who is inside already (another tab) or dropped out of it just now. */
export function mayWhisper(list: WhisperList, people: readonly Person[], uid: string, now: number): boolean {
  const here = inside(people);
  if (!locked(here) || here.some((p) => p.uid === uid)) return true;
  const until = list[uid];
  return until !== undefined && (until === 0 || until > now);
}
