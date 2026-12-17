/** How long the whole house waits before another plain chat message may pop again (mentions and DMs are never held back). */
export const CHAT_POP_GAP_MS = 5000;

export type ChatSoundKind = 'room' | 'mention' | 'dm';

/**
 * Which sound a chat message from someone else makes: a chime for a private message or an @mention of me, a short pop
 * for anything said in the house or a room (at most once per `CHAT_POP_GAP_MS`, for all rooms together), and nothing
 * while I am in focus mode. `lastPop` is when a pop last played; the result carries its new value.
 */
export function chatSound(
  kind: ChatSoundKind,
  s: { focus: boolean; now: number; lastPop: number },
): { play: 'pop' | 'chime' | null; lastPop: number } {
  if (s.focus) return { play: null, lastPop: s.lastPop };
  if (kind !== 'room') return { play: 'chime', lastPop: s.lastPop };
  if (s.now - s.lastPop < CHAT_POP_GAP_MS) return { play: null, lastPop: s.lastPop };
  return { play: 'pop', lastPop: s.now };
}
