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

type VoicePosition = { sid: number; x: number; y: number };

/** Compare the same wire coordinates on both sides, including our own real session ID in every tie. */
export function nearestVoice(p: VoicePosition, candidates: readonly VoicePosition[]): number | null {
  let best: number | null = null;
  let distance = Infinity;
  for (const q of candidates) {
    if (q.sid === p.sid) continue;
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < distance || (d === distance && (best === null || q.sid < best))) {
      distance = d;
      best = q.sid;
    }
  }
  return best;
}

/**
 * Every listener initiates a link to every audible microphone. The budget only limits extra starts for video
 * and silent peers. Existing allowed links stay up and the other side can also initiate a connection.
 */
export function capWanted(
  wanted: ReadonlySet<number>,
  info: (sid: number) => { sharing: boolean; dist: number },
  linked: ReadonlySet<number>,
  max: number,
  voices: ReadonlySet<number> = new Set(),
): Set<number> {
  if (wanted.size <= max) return new Set(wanted);
  const rank = (sid: number) => {
    const i = info(sid);
    return (i.sharing ? 0 : 2e6) + (linked.has(sid) ? 0 : 1e6) + i.dist;
  };
  const keep = new Set([...wanted].filter((sid) => voices.has(sid)));
  const rest = [...wanted].filter((sid) => !keep.has(sid)).sort((a, b) => rank(a) - rank(b) || a - b);
  for (const sid of rest) {
    if (keep.size >= max) break;
    keep.add(sid);
  }
  return keep;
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
