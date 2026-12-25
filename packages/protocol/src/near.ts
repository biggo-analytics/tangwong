import { isPrivateZone } from './layout';

/** How far a message "to the people nearby" reaches, in map pixels. The worker's Rust rule (`spatial.rs`) uses the same. */
export const NEAR_CHAT_RADIUS = 160;

/**
 * Does a message from `a` reach `b`? Inside a private zone (whisper, meeting, a built room) only people in that very
 * zone hear it; everywhere else it is the circle alone. The worker decides the real audience with its Rust twin of this
 * rule; the client uses this one to show who a message will reach, and a test keeps the two equal.
 */
export function nearChatReaches(
  a: { x: number; y: number; zone: string },
  b: { x: number; y: number; zone: string },
): boolean {
  if (isPrivateZone(a.zone) || isPrivateZone(b.zone)) return a.zone === b.zone;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy <= NEAR_CHAT_RADIUS * NEAR_CHAT_RADIUS;
}
