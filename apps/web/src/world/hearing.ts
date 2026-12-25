import { isPrivateZone } from '@tangwong/protocol';
import { worldWasm } from '../lib/browser-wasm';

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

type Circle = VoicePosition & { ring: number };
const MAX_PEERS = 128;
const sidFits = (sid: number) => sid === sid >>> 0;

/** The page selects eligible positions first, including its own at index zero. A result only
 * describes the circle. Pair, group, meeting and call rules are still applied by World. */
function batchCircles(peers: readonly Circle[], duo: number) {
  // A plain radius scan is cheaper on the page. Batch only when there are enough overlapping
  // two-person circles to require repeated nearest-neighbour searches.
  if (peers.length < 13 || peers.length > MAX_PEERS) return;
  const self = peers[0]!;
  let nearby = 0;
  for (let i = 1; i < peers.length && nearby < 12; i++) {
    const p = peers[i]!;
    if (p.ring === duo && (p.x - self.x) ** 2 + (p.y - self.y) ** 2 <= duo ** 2) nearby++;
  }
  if (nearby < 12) return;
  const runtime = worldWasm();
  if (!runtime) return;
  const view = runtime.scratchView();
  const n = peers.length;
  for (let i = 0; i < n; i++) {
    const p = peers[i]!;
    if (!sidFits(p.sid) || p.x !== (p.x | 0) || p.y !== (p.y | 0) || p.ring !== (p.ring & 65535)) return;
    const at = i * 16;
    view.setUint32(at, p.sid, true);
    view.setInt32(at + 4, p.x, true);
    view.setInt32(at + 8, p.y, true);
    view.setUint16(at + 12, p.ring, true);
  }
  if (runtime.wasm.world_proximity(n, duo) !== n) return;
  const bytes = runtime.bytes();
  const hits = new Map<number, boolean>();
  for (let i = 1; i < n; i++) {
    const p = peers[i]!;
    const result = bytes[i * 16 + 14];
    // Preserve browser rounding on an exact edge.
    hits.set(
      p.sid,
      result === 1 || (result === 2 && Math.hypot(p.x - self.x, p.y - self.y) <= Math.min(self.ring, p.ring)),
    );
  }
  return hits;
}

export function voiceCircles(peers: readonly Circle[], duo: number) {
  const self = peers[0]!;
  const batch = batchCircles(peers, duo);
  // A peer absent from the candidate list cannot have been selected by our own duo ring.
  const nearest = !batch && self.ring === duo ? nearestVoice(self, peers) : null;
  return (sid: number, x: number, y: number, ring: number) =>
    batch?.get(sid) ??
    (Math.hypot(x - self.x, y - self.y) <= Math.min(self.ring, ring) &&
      (self.ring !== duo || nearest === sid) &&
      (ring !== duo || nearestVoice({ sid, x, y }, peers) === self.sid));
}

type LinkInfo = (sid: number) => { sharing: boolean; dist: number };

/** Each eligible link is read once. Only silent/video starts compete for the slots left by voices. */
function batchLinks(rest: number[], slots: number, info: LinkInfo, linked: ReadonlySet<number>) {
  if (rest.length < 12 || rest.length > MAX_PEERS || !Number.isInteger(slots) || slots > rest.length) return;
  const runtime = worldWasm();
  if (!runtime) return;
  const view = runtime.scratchView();
  for (let i = 0; i < rest.length; i++) {
    const sid = rest[i]!;
    if (!sidFits(sid)) return;
    const entry = info(sid);
    const at = i * 16;
    view.setFloat64(at, entry.dist, true);
    view.setUint32(at + 8, sid, true);
    view.setUint8(at + 12, Number(entry.sharing));
    view.setUint8(at + 13, Number(linked.has(sid)));
  }
  if (runtime.wasm.world_links(rest.length, slots) !== slots) return;
  const bytes = runtime.bytes();
  return Array.from({ length: slots }, (_, i) => rest[bytes[i]!]!);
}

/**
 * Every listener initiates a link to every audible microphone. The budget only limits extra starts for video
 * and silent peers. Existing allowed links stay up and the other side can also initiate a connection.
 */
export function capWanted(
  wanted: ReadonlySet<number>,
  info: LinkInfo,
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
  if (keep.size >= max) return keep;
  const rest = [...wanted].filter((sid) => !keep.has(sid));
  const ranked = batchLinks(rest, max - keep.size, info, linked) ?? rest.sort((a, b) => rank(a) - rank(b) || a - b);
  for (const sid of ranked) {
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
