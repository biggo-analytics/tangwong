// Follows the pose of people over the frames (no canvas here, so it is easy to test).
import type { PeerInfo } from '@tangwong/protocol';
import { outroMs, type Pose } from '../art/poses';

type WirePose = Pick<PeerInfo, 'pose' | 'sipping' | 'grabbing'>;

/** Never put a new pose key into the animation table lookup of an older, still-open PWA. */
export function wirePose(pose: '' | Pose): WirePose {
  return { pose: pose === 'sip' || pose === 'grab' ? '' : pose, sipping: pose === 'sip', grabbing: pose === 'grab' };
}

export function displayPose(peer: WirePose): '' | Pose {
  return peer.sipping ? 'sip' : peer.grabbing ? 'grab' : (peer.pose ?? '');
}

/** One person's pose this frame: which pose, how long it has run, and (while it plays out) how long the outro has run. */
export interface PoseNow {
  pose: Pose;
  elapsed: number;
  outro: number | null;
}

interface Track {
  pose: '' | Pose;
  since: number;
  /** The pose that is playing out and when it ended. */
  leaving?: Pose;
  endedAt?: number;
}
/**
 * Follows the pose of people over the frames: when it began (so a pose that someone else holds starts from its first
 * frame here) and, when it ends while they stand still, plays the outro (the phone goes away, the load goes down).
 */
export class PoseTracker {
  private m = new WeakMap<object, Track>();
  see(key: object, pose: '' | Pose, now: number, still: boolean): PoseNow | null {
    let t = this.m.get(key);
    if (!t) {
      t = { pose, since: now };
      this.m.set(key, t);
    }
    if (pose !== t.pose) {
      if ((t.pose === 'phone' || t.pose === 'read') && !pose && still) {
        t.leaving = t.pose;
        t.endedAt = now;
      } else t.leaving = undefined;
      t.pose = pose;
      t.since = now;
      if (pose) t.leaving = undefined;
    }
    if (pose) return { pose, elapsed: now - t.since, outro: null };
    if (t.leaving && t.endedAt !== undefined) {
      const o = now - t.endedAt;
      if (o < outroMs(t.leaving)) return { pose: t.leaving, elapsed: 0, outro: o };
      t.leaving = undefined;
    }
    return null;
  }
}
