/*
 * เพลงในบ้าน: one shared YouTube queue per house. The house (SpaceDO) keeps the state and applies these pure
 * functions to it; every screen draws the same state and works out the playing position from it.
 *
 * Time: `pos` is where the current song was (in ms) at the server time `at`. While the song runs, the position
 * moves on by the server clock. The clock only runs while somebody listens (`listening`): with nobody listening
 * the position stands still, so a song never ends unheard and a late listener does not skip through the queue.
 * The house rebases (`musicRebase`) at the moment the first listener arrives or the last one leaves.
 */

/** A YouTube video id: exactly 11 characters of this alphabet. */
export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** Songs in one house queue. */
export const MUSIC_MAX_QUEUE = 100;
export const MUSIC_TITLE_MAX = 150;
export const MUSIC_CHANNEL_MAX = 80;
/** "Previous" within this many ms of a song's start goes to the song before; later it restarts this one. */
export const MUSIC_RESTART_MS = 3000;
/** A song cannot have ended within this many ms of its start: such a report is a late duplicate. */
export const MUSIC_MIN_PLAY_MS = 3000;

export interface MusicTrack {
  /** Numbered by the house, never reused. */
  id: number;
  vid: string;
  title: string;
  channel: string;
  /** Who added it. */
  uid: string;
  name: string;
  /** Length in seconds, once known (search results or the player tell). */
  dur?: number;
}

/** A song as YouTube describes it, before it is queued (what the house's lookup and search answer). */
export interface MusicVideo {
  vid: string;
  title: string;
  channel: string;
  /** Seconds, when known. */
  dur?: number;
}

export interface MusicState {
  /** Every song of the queue in order, the current one and the ones already played included. */
  queue: MusicTrack[];
  /** Id of the current song, or null when the queue is empty. */
  cur: number | null;
  /** The house wants the music running (it still stands still while nobody listens). */
  playing: boolean;
  pos: number;
  at: number;
  shuffle: boolean;
  repeat: boolean;
  /** Last track id handed out. */
  seq: number;
  /** Shuffle only: ids already played in this round, oldest first. */
  done: number[];
  /** The house wants songs like the last one added by itself when the queue runs out (absent: no). */
  auto?: boolean;
}

/** The state with the server time it was sent at (the receiver works out its clock offset from `now`). */
export interface MusicView {
  st: MusicState;
  now: number;
}

export const emptyMusic = (): MusicState => ({
  queue: [],
  cur: null,
  playing: false,
  pos: 0,
  at: 0,
  shuffle: false,
  repeat: false,
  seq: 0,
  done: [],
});

export interface MusicCtx {
  now: number;
  /** Somebody listens, so the song clock runs. */
  listening: boolean;
  /** A uniform integer in [0, n): the game-sdk Rng fits. */
  rng: { int(n: number): number };
  /** Optional server implementation for large shuffled queues. done includes the current track. */
  remaining?: (queue: MusicTrack[], done: number[]) => MusicTrack[] | undefined;
}

/** Where the current song is, in ms. */
export function musicPos(st: MusicState, now: number, listening: boolean): number {
  if (st.cur === null) return 0;
  return st.playing && listening ? Math.max(0, st.pos + (now - st.at)) : st.pos;
}

/** The clock moves from running to standing (or back): keep the position, restart the clock from now. */
export function musicRebase(st: MusicState, now: number, wasListening: boolean): MusicState {
  if (st.cur === null) return st;
  return { ...st, pos: musicPos(st, now, wasListening), at: now };
}

const idxOf = (st: MusicState, id: number | null) => st.queue.findIndex((t) => t.id === id);

/** The songs still to come, as the queue panel lists them. */
export function musicUpcoming(st: MusicState): MusicTrack[] {
  const i = idxOf(st, st.cur);
  if (i < 0) return [];
  if (st.shuffle) return st.queue.filter((t) => t.id !== st.cur && !st.done.includes(t.id));
  return st.queue.slice(i + 1);
}

const start = (st: MusicState, id: number, now: number, extra: Partial<MusicState> = {}): MusicState => ({
  ...st,
  ...extra,
  cur: id,
  pos: 0,
  at: now,
});

/** The queue ran out: it starts empty again. */
const finish = (st: MusicState, now: number): MusicState => ({
  ...st,
  queue: [],
  cur: null,
  playing: false,
  pos: 0,
  at: now,
  done: [],
});

/** Move on to the song after the current one (shuffle: a random one not yet played). */
function advance(st: MusicState, ctx: MusicCtx): MusicState {
  const i = idxOf(st, st.cur);
  if (i < 0 || st.cur === null) return st;
  if (st.shuffle) {
    let done = [...st.done, st.cur];
    let left = ctx.remaining?.(st.queue, done) ?? st.queue.filter((t) => t.id !== st.cur && !done.includes(t.id));
    if (left.length === 0 && st.repeat) {
      // a new round: everything but the song that just played is fair game again
      done = [];
      left = st.queue.filter((t) => t.id !== st.cur);
      if (left.length === 0) return start(st, st.cur, ctx.now, { done });
    }
    if (left.length === 0) return finish(st, ctx.now);
    return start(st, left[ctx.rng.int(left.length)]!.id, ctx.now, { done });
  }
  const next = st.queue[i + 1] ?? (st.repeat ? st.queue[0] : undefined);
  return next ? start(st, next.id, ctx.now) : finish(st, ctx.now);
}

export type MusicAdd = { ok: true; state: MusicState; id: number } | { ok: false; code: 'music_full' };

/** Add a song at the end. An empty queue starts playing it at once. */
export function musicAdd(st: MusicState, track: Omit<MusicTrack, 'id'>, ctx: MusicCtx): MusicAdd {
  let queue = st.queue;
  let done = st.done;
  if (queue.length >= MUSIC_MAX_QUEUE) {
    // make room by dropping songs that were played already
    const i = idxOf(st, st.cur);
    const played = st.shuffle ? new Set(st.done) : new Set(queue.slice(0, Math.max(0, i)).map((t) => t.id));
    queue = queue.filter((t) => !played.has(t.id));
    done = done.filter((d) => !played.has(d));
    if (queue.length >= MUSIC_MAX_QUEUE) return { ok: false, code: 'music_full' };
  }
  const id = st.seq + 1;
  const added = { ...track, id };
  const base = { ...st, queue: [...queue, added], done, seq: id };
  if (st.cur === null) return { ok: true, id, state: { ...base, cur: id, playing: true, pos: 0, at: ctx.now } };
  return { ok: true, id, state: base };
}

/** How many songs one `music.addMany` carries: a message is at most 16 KB and a song's text up to about 300 characters. */
export const MUSIC_ADD_MANY_MAX = 20;

/** Add songs at the end, as many as the queue has room for (the first ones). `added` is how many went in. */
export function musicAddMany(
  st: MusicState,
  tracks: Omit<MusicTrack, 'id'>[],
  ctx: MusicCtx,
): { state: MusicState; added: number } {
  let state = st;
  let added = 0;
  for (const t of tracks) {
    const r = musicAdd(state, t, ctx);
    if (!r.ok) break;
    state = r.state;
    added++;
  }
  return { state, added };
}

/** Switch "add similar songs when the queue runs out" on or off. */
export const musicAuto = (st: MusicState, on: boolean): MusicState => (!!st.auto === on ? st : { ...st, auto: on });

/**
 * The queue ran out (the last song ended, was skipped or taken out) and the house asked for more by itself. Not while
 * the last song still plays: songs people add meanwhile come before anything added for them.
 */
export const musicWantsMore = (st: MusicState): boolean => !!st.auto && st.cur === null;

/** Take a song out. Taking out the current one moves on to the next (or empties the queue). */
export function musicRemove(st: MusicState, id: number, ctx: MusicCtx): MusicState {
  if (idxOf(st, id) < 0) return st;
  let s = st;
  if (id === st.cur) {
    s = st.queue.length === 1 ? finish(st, ctx.now) : advance(st, ctx);
    if (s.cur === null) return s;
  }
  return { ...s, queue: s.queue.filter((t) => t.id !== id), done: s.done.filter((d) => d !== id) };
}

/**
 * Put song `id` where song `onto` is now (drag and drop in the list: moving down it lands after `onto`, moving up
 * before it). Ids, not places: the current song may change while the drop is on its way. In order play only songs
 * still to come move, and only among those: dropped onto a song that has started or played meanwhile, a song goes
 * right after the current one, so it is never skipped.
 */
export function musicMove(st: MusicState, id: number, onto: number): MusicState {
  const from = idxOf(st, id);
  let at = idxOf(st, onto);
  if (from < 0 || at < 0 || id === onto || id === st.cur) return st;
  if (!st.shuffle) {
    const cur = idxOf(st, st.cur);
    if (from <= cur) return st;
    if (at <= cur) at = cur + 1;
  }
  if (at === from) return st;
  const queue = [...st.queue];
  const [t] = queue.splice(from, 1);
  queue.splice(at, 0, t!);
  return { ...st, queue };
}

export function musicSetPlaying(st: MusicState, on: boolean, ctx: MusicCtx): MusicState {
  if (st.cur === null || st.playing === on) return st;
  return { ...st, playing: on, pos: musicPos(st, ctx.now, ctx.listening), at: ctx.now };
}

/** The next button: always plays the next song. */
export function musicNext(st: MusicState, ctx: MusicCtx): MusicState {
  const s = advance(st, ctx);
  return s === st || s.cur === null ? s : { ...s, playing: true };
}

/** The previous button: early in a song it goes back one song, later it restarts this one. */
export function musicPrev(st: MusicState, ctx: MusicCtx): MusicState {
  if (st.cur === null) return st;
  const restart = () => start(st, st.cur!, ctx.now, { playing: true });
  if (musicPos(st, ctx.now, ctx.listening) >= MUSIC_RESTART_MS) return restart();
  const i = idxOf(st, st.cur);
  if (st.shuffle && st.done.length > 0) {
    const prev = st.done[st.done.length - 1]!;
    return start(st, prev, ctx.now, { playing: true, done: st.done.slice(0, -1) });
  }
  if (i > 0) return start(st, st.queue[i - 1]!.id, ctx.now, { playing: true });
  if (st.repeat && st.queue.length > 1) return start(st, st.queue[st.queue.length - 1]!.id, ctx.now, { playing: true });
  return restart();
}

/**
 * A listener says the song `id` ended. Only the first report moves on; later ones find another current song. A report
 * that comes within seconds of the song's start (the same song again after a repeat) is a late duplicate too.
 */
export function musicEnded(st: MusicState, id: number, ctx: MusicCtx): MusicState {
  if (st.cur !== id || !st.playing) return st;
  if (musicPos(st, ctx.now, ctx.listening) < MUSIC_MIN_PLAY_MS) return st;
  return advance(st, ctx);
}

/** A listener says the song `id` cannot be played here: it leaves the queue (so a repeat does not hit it again). */
export function musicBad(st: MusicState, id: number, ctx: MusicCtx): MusicState {
  return st.cur === id ? musicRemove(st, id, ctx) : st;
}

/** Jump to `ms` into the current song (kept inside its length when that is known). */
export function musicSeek(st: MusicState, ms: number, ctx: MusicCtx): MusicState {
  if (st.cur === null) return st;
  const t = st.queue.find((x) => x.id === st.cur);
  const max = t?.dur ? Math.max(0, t.dur * 1000 - 1000) : Number.POSITIVE_INFINITY;
  return { ...st, pos: Math.max(0, Math.min(ms, max)), at: ctx.now };
}

/**
 * Shuffle on: the songs before the current one were played in order, so the shuffled round goes on without them.
 * Shuffle off: the queue is laid out again as it was heard (the songs played this round, the current one) followed
 * by the rest in their queue order, so nothing unplayed is skipped and nothing played comes back.
 */
export function musicShuffle(st: MusicState, on: boolean): MusicState {
  if (st.shuffle === on) return st;
  const i = idxOf(st, st.cur);
  if (on) return { ...st, shuffle: true, done: i < 0 ? [] : st.queue.slice(0, i).map((t) => t.id) };
  if (i < 0) return { ...st, shuffle: false, done: [] };
  const byId = new Map(st.queue.map((t) => [t.id, t]));
  const played = st.done.filter((d) => d !== st.cur && byId.has(d)).map((d) => byId.get(d)!);
  const playedIds = new Set(played.map((t) => t.id));
  const rest = st.queue.filter((t) => t.id !== st.cur && !playedIds.has(t.id));
  return { ...st, shuffle: false, done: [], queue: [...played, st.queue[i]!, ...rest] };
}

export function musicRepeat(st: MusicState, on: boolean): MusicState {
  return st.repeat === on ? st : { ...st, repeat: on };
}

/** How far past its known length the house clock may run before the house moves on without waiting for a report. */
export const MUSIC_OVERRUN_MS = 10_000;

/**
 * When the song clock passes the song's known length by MUSIC_OVERRUN_MS (the server time), or null while the song's
 * length is not known, nothing is playing or nobody listens. Listeners report the end of a song themselves; this is for
 * when none does (their players do not play: sound blocked, a page asleep) so the clock would run on for ever.
 */
export function musicOverrunAt(st: MusicState, listening: boolean): number | null {
  if (st.cur === null || !st.playing || !listening) return null;
  const dur = st.queue.find((t) => t.id === st.cur)?.dur;
  return dur ? st.at + dur * 1000 + MUSIC_OVERRUN_MS - st.pos : null;
}

/** The length of a song, as the player reported it (only when it was not known). */
export function musicDur(st: MusicState, id: number, dur: number): MusicState {
  const t = st.queue.find((x) => x.id === id);
  if (!t || t.dur) return st;
  return { ...st, queue: st.queue.map((x) => (x.id === id ? { ...x, dur } : x)) };
}

/**
 * The video id in a pasted YouTube address (watch?v=, youtu.be/, music.youtube.com, shorts, embed, live), or null.
 * Anything else, including a bare id, is not a link.
 */
export function parseYouTubeId(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.split('/')[1] ?? null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, first, second] = url.pathname.split('/');
    if (first === 'watch') id = url.searchParams.get('v');
    else if (first === 'shorts' || first === 'embed' || first === 'live' || first === 'v') id = second ?? null;
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

/** A YouTube playlist id (PL…, UU…, OLAK5uy_…): the characters of its `list=` parameter. */
export const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,64}$/;

/**
 * The playlist id in a pasted YouTube address (`list=` on youtube.com, music.youtube.com or youtu.be), or null. A link
 * to a video inside a playlist has both: use parseYouTubeId for the video alone.
 */
export function parseYouTubePlaylistId(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  if (host !== 'youtu.be' && host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  const list = url.searchParams.get('list');
  return list && PLAYLIST_ID.test(list) ? list : null;
}

/** The little picture YouTube serves for a video. */
export const musicThumb = (vid: string) => `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;

/** 4:31 or 1:02:11 from seconds. */
export function musicClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
