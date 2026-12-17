import { isPrivateZone } from '@tangwong/protocol';

/**
 * Do two people hear each other by where they stand? Private zones (whisper, meeting, built rooms) only hear the same
 * zone; in a built room set to "near" they must also be inside each other's voice circle (`inCircle`, which already
 * includes the two-person rule). Everywhere else it is the circle alone. Pair, group and call talk are not decided here.
 */
export function hearsByPlace(o: { myZone: string; theirZone: string; inCircle: boolean; nearRoom: boolean }): boolean {
  if (!isPrivateZone(o.myZone) && !isPrivateZone(o.theirZone)) return o.inCircle;
  if (o.myZone !== o.theirZone) return false;
  return !o.nearRoom || o.inCircle;
}

/**
 * Keep at most `max` of the wanted links. Screen sharers first, then people I already hold a link to (so the cut does
 * not flap as people shuffle around: a link that works is not swapped for one that is a step nearer), then the nearest.
 * A link also comes up when the OTHER side wants it (the other side's offer or "hi" is accepted whenever the peer is
 * allowed), so the two sides do not have to agree on the cut for a pair to hear each other.
 */
export function capWanted(
  wanted: ReadonlySet<number>,
  info: (sid: number) => { sharing: boolean; dist: number },
  linked: ReadonlySet<number>,
  max: number,
): Set<number> {
  if (wanted.size <= max) return new Set(wanted);
  const rank = (sid: number) => {
    const i = info(sid);
    return (i.sharing ? 0 : 2e6) + (linked.has(sid) ? 0 : 1e6) + i.dist;
  };
  const sorted = [...wanted].sort((a, b) => rank(a) - rank(b) || a - b);
  return new Set(sorted.slice(0, max));
}

/**
 * How loud one person's voice plays for me. Everyone who is heard (in my circle, a pair, a group, a game table or a
 * call) is at full level, whatever the distance; the edge of the circle still decides who is heard at all.
 */
export function voiceGain(o: { hear: boolean; call: boolean }): number {
  return o.hear || o.call ? 1 : 0;
}

/** The throw sound is only for the person who throws and the person hit; everyone else just sees the item fly. */
export function throwIsMine(o: { fromMe: boolean; toMe: boolean }): boolean {
  return o.fromMe || o.toMe;
}

/**
 * The people who hear me right now, for the mini window: those I hear by place, pair or group (`nearby`, the world's
 * list of the sids it plays), and in a call everyone else who is in it. The rules are symmetric, so who I hear is who
 * hears me.
 */
export function whoHearsMe<T extends { sid: number; call: boolean }>(
  roster: readonly T[],
  nearby: readonly number[],
  inCall: boolean,
): T[] {
  const near = new Set(nearby);
  return roster.filter((p) => near.has(p.sid) || (inCall && p.call));
}
