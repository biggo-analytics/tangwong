/**
 * How loud one chat room is for one person (like Slack): every message, only when tagged (@name or @ทุกคน), or muted.
 * A room with no entry keeps the old behaviour: a pop in the app for every message, a chime and a push for mentions.
 * "Muted" and "only when tagged" may end by themselves (`until`, milliseconds since the epoch).
 */
export type NotifyMode = 'all' | 'mentions' | 'mute';

export interface RoomNotify {
  /** Chat room (0 is the whole-house room); -1 for a private chat, where `dm` is the other person. */
  ch: number;
  /** Set for a private chat: the other person. Only `all` and `mute` apply (a private message always tags you). */
  dm?: string;
  mode: NotifyMode;
  /** When the setting ends and the room goes back to its default (leave out for no end). */
  until?: number;
}

/** The longest a setting may last: "until tomorrow morning" is at most a day and a half away. */
export const NOTIFY_MAX_MS = 36 * 3600_000;
/** Rooms one person can set (the whole list travels with every change). */
export const NOTIFY_MAX_ROOMS = 200;

/** The setting in force now (an ended one is the same as none). */
export function notifyNow(e: Pick<RoomNotify, 'mode' | 'until'> | undefined, now: number): NotifyMode | undefined {
  if (!e) return undefined;
  return e.until !== undefined && e.until <= now ? undefined : e.mode;
}

/** What a person hears from a room: `kind` is a plain message, or one that tags them (a mention or @ทุกคน). */
export function roomHears(mode: NotifyMode | undefined, kind: 'plain' | 'tag'): boolean {
  if (mode === 'mute') return false;
  if (mode === 'mentions') return kind === 'tag';
  return true;
}
