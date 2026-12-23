import { effect, type ReadonlySignal, signal } from '@preact/signals';
import { type MusicTrack, musicPos, VIDEO_ID } from '@tangwong/protocol';
import type { HouseSession } from './house';
import { toast } from './store';
import { storeGet, storeSet } from './util';

/*
 * เพลงในบ้าน, this screen's part: it plays the house's current song in a YouTube player (the official IFrame Player
 * API, youtube-nocookie host) for a person who chose to listen, and keeps it at the point the house has reached.
 * Nobody who is not listening loads the API or a player. The queue itself lives in the house (HouseSession.music).
 */

/** Player states of the IFrame API. */
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;
const CUED = 5;
/** Embedding errors: not found, owner blocks embedding (two codes). The song is skipped. */
const UNPLAYABLE = new Set([100, 101, 150]);
/** More than this many seconds away from where the house is: jump back to it. */
const DRIFT_S = 2.5;
/** Music volume while someone talks (a person on the mic, or I am speaking). */
const DUCK = 0.4;
const TICK_MS = 1000;
/** Waiting for data longer than this while the house plays: the player is told to play again. */
const STUCK_MS = 3000;
/** A player that starts playing this soon after a song was loaded did so by itself, not by a click on the picture. */
const LOAD_GRACE_MS = 2000;
/** After a click on the picture asks the house to play, the player is not put back to pause for this long. */
const PLAY_ASK_MS = 3000;

export interface YTPlayer {
  loadVideoById(arg: { videoId: string; startSeconds: number }): void;
  cueVideoById(arg: { videoId: string; startSeconds: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  /** What the player shows now (it can differ from what we loaded after a click on a suggested video). */
  getVideoData?(): { video_id?: string };
  setVolume(volume: number): void;
  destroy(): void;
}
interface YTApi {
  Player: new (
    el: HTMLElement,
    opts: {
      width: number | string;
      height: number | string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events: {
        onReady: () => void;
        onStateChange: (e: { data: number }) => void;
        onError: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoading: Promise<void> | null = null;
/** Loads https://www.youtube.com/iframe_api once. A test can define window.YT first and no script is loaded. */
export function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  apiLoading ??= new Promise<void>((resolve, reject) => {
    const earlier = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      earlier?.();
      resolve();
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => {
      apiLoading = null;
      reject(new Error('youtube api'));
    };
    document.head.append(tag);
  });
  return apiLoading;
}

export type Corner = 'tl' | 'tr' | 'bl' | 'br';
const CORNERS: Corner[] = ['tl', 'tr', 'bl', 'br'];
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.7);

export class MusicPlayer {
  /** Whether I hear the music (per person; everyone starts not listening). */
  readonly listening = signal(false);
  readonly volume = signal(clamp01(storeGet<number>('tw-music-vol', 0.7)));
  /** The full music panel is open. */
  readonly panelOpen = signal(false);
  /** A menu of the map's bottom bar is open: the floating picture steps aside (hidden, still playing) while it is. */
  readonly covered = signal(false);
  readonly corner = signal<Corner>(
    ((c) => (CORNERS.includes(c) ? c : 'br'))(storeGet<Corner>('tw-music-corner', 'br')),
  );
  /** The player could not be loaded (YouTube blocked or offline). */
  readonly failed = signal(false);
  /** A video someone picked from the player's own suggestions: the add box offers it (the house song stays). */
  readonly picked = signal('');

  private yt: YTPlayer | null = null;
  private ready = false;
  private el: HTMLElement | null = null;
  private loadedVid = '';
  /** The song loaded before this one: the player may still report it for a moment after a switch. */
  private prevVid = '';
  /** When the player started waiting for data (0: it is not). */
  private bufferingSince = 0;
  /** When a song was last loaded into the player, and when I last asked the house to play by a click on the picture. */
  private loadedAt = 0;
  private playAskedAt = 0;
  private reported = '';
  private bad = '';
  private durSent = new Set<number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private stops: (() => void)[] = [];

  constructor(
    readonly house: HouseSession,
    /** Someone is talking: the music goes quieter for me. */
    private readonly talking: ReadonlySignal<boolean>,
  ) {
    house.onMusicSkip = () => {
      if (this.listening.peek()) toast('เพลงนี้เล่นนอก YouTube ไม่ได้ ข้ามไปเพลงถัดไป', 3500);
    };
    this.stops.push(
      // the house forgets who listens when my connection drops: tell it again when it is back
      effect(() => {
        if (house.status.value === 'open' && this.listening.peek()) house.send({ t: 'music.listen', on: true });
      }),
      // whatever the house or I change: bring the player in line
      effect(() => {
        house.music.value;
        house.musicWho.value;
        this.listening.value;
        this.apply();
      }),
      effect(() => {
        this.volume.value;
        this.talking.value;
        this.setVolume();
      }),
      // the browser's own media controls (and media keys): next and previous move the house queue, as in the panel
      effect(() => {
        const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
        if (!session || !this.listening.value) return;
        const step = (t: 'music.next' | 'music.prev') => () => {
          const cur = house.music.peek()?.st.cur;
          house.send({ t, ...(cur == null ? {} : { id: cur }) });
        };
        const set = (a: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
          try {
            session.setActionHandler(a, fn);
          } catch {
            // an action this browser does not know
          }
        };
        set('nexttrack', step('music.next'));
        set('previoustrack', step('music.prev'));
        return () => {
          set('nexttrack', null);
          set('previoustrack', null);
        };
      }),
    );
  }

  dispose() {
    for (const stop of this.stops) stop();
    this.house.onMusicSkip = undefined;
    this.destroy();
  }

  /** Start or stop hearing the music (this person only). */
  listen(on: boolean) {
    if (this.listening.peek() === on) return;
    this.listening.value = on;
    this.house.send({ t: 'music.listen', on });
    if (!on) this.destroy();
  }

  setVolume01(v: number) {
    this.volume.value = clamp01(v);
    storeSet('tw-music-vol', this.volume.value);
  }

  setCorner(c: Corner) {
    this.corner.value = c;
    storeSet('tw-music-corner', c);
  }

  /** The current song and where it is (seconds), by the house's clock. */
  now(): { track: MusicTrack; pos: number; playing: boolean } | null {
    const v = this.house.music.value;
    if (!v || v.st.cur === null) return null;
    const track = v.st.queue.find((t) => t.id === v.st.cur);
    if (!track) return null;
    const run = this.house.musicWho.value.length > 0;
    return { track, pos: musicPos(v.st, this.house.serverNow(), run) / 1000, playing: v.st.playing && run };
  }

  /** The element that holds the player (it moves around the screen, it is never rebuilt). Null detaches it. */
  attach(el: HTMLElement | null) {
    if (el === this.el) return;
    this.el = el;
    if (!el) return this.destroy();
    void this.boot();
  }

  private async boot() {
    if (this.yt || !this.el || !this.listening.peek()) return;
    try {
      await loadYouTubeApi();
    } catch {
      this.failed.value = true;
      return;
    }
    const host = this.el;
    if (this.yt || !host || !this.listening.peek() || !window.YT) return;
    this.failed.value = false;
    // the API replaces the element it is given by its iframe, so give it a fresh child
    const mount = document.createElement('div');
    host.replaceChildren(mount);
    this.yt = new window.YT.Player(mount, {
      width: '100%',
      height: '100%',
      host: 'https://www.youtube-nocookie.com',
      playerVars: {
        playsinline: 1,
        controls: 0,
        rel: 0,
        disablekb: 1,
        fs: 0,
        iv_load_policy: 3,
        origin: location.origin,
      },
      events: {
        onReady: () => {
          this.ready = true;
          this.setVolume();
          this.apply();
        },
        onStateChange: (e) => this.onState(e.data),
        onError: (e) => this.onError(e.data),
      },
    });
    this.timer = setInterval(() => this.apply(), TICK_MS);
  }

  private destroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    try {
      this.yt?.destroy();
    } catch {
      // already gone with its element
    }
    this.yt = null;
    this.ready = false;
    this.loadedVid = '';
    this.reported = '';
    this.bad = '';
    this.el?.replaceChildren();
  }

  private setVolume() {
    if (!this.ready) return;
    this.yt?.setVolume(Math.round(this.volume.value * 100 * (this.talking.value ? DUCK : 1)));
  }

  /** Make the player play what the house plays, from where the house is. */
  private apply() {
    const yt = this.yt;
    if (!yt || !this.ready) return;
    const me = this.house.uid;
    const cur = this.now();
    // wait until the house knows I listen: before that its clock may still be standing still
    if (cur && !this.house.musicWho.value.includes(me) && this.loadedVid) {
      // my connection was replaced (a new look is saved, the network blinked): the house forgot that I listen until my
      // "listen" arrives again. The song is still playing here, so leave it be instead of pausing and loading it anew.
      return;
    }
    if (!cur || !this.house.musicWho.value.includes(me)) {
      if (this.loadedVid) {
        yt.pauseVideo();
        this.loadedVid = '';
      }
      return;
    }
    const { track, pos } = cur;
    const want = this.house.music.value!.st.playing;
    if (this.loadedVid !== track.vid) {
      if (this.loadedVid) this.prevVid = this.loadedVid;
      this.loadedVid = track.vid;
      this.reported = '';
      this.bad = '';
      this.loadedAt = Date.now();
      const arg = { videoId: track.vid, startSeconds: pos };
      if (want) yt.loadVideoById(arg);
      else yt.cueVideoById(arg);
      return;
    }
    const state = yt.getPlayerState();
    if (state === BUFFERING) {
      // a jump can leave the player waiting with nothing to wake it (seen after a seek): give it a nudge after a while
      if (!this.bufferingSince) this.bufferingSince = Date.now();
      if (!want || Date.now() - this.bufferingSince < STUCK_MS) return;
      this.bufferingSince = Date.now();
      if (Math.abs(yt.getCurrentTime() - pos) > DRIFT_S) yt.seekTo(pos, true);
      yt.playVideo();
      return;
    }
    this.bufferingSince = 0;
    const shown = (state === PLAYING || state === PAUSED) && yt.getVideoData?.().video_id;
    if (shown && shown !== track.vid && shown !== this.prevVid && VIDEO_ID.test(shown)) {
      // a click on a suggested video inside the player: offer it in the add box and go back to the house song
      this.picked.value = shown;
      this.panelOpen.value = true;
      this.prevVid = shown;
      this.loadedVid = '';
      this.apply();
      return;
    }
    const off = yt.getCurrentTime() - pos;
    if (want) {
      // a person who paused the picture itself (a click on it) is put back in step with the house
      if (Math.abs(off) > DRIFT_S) yt.seekTo(pos, true);
      if (state === PAUSED || state === CUED || state === -1 || (state === ENDED && Math.abs(off) > DRIFT_S))
        yt.playVideo();
    } else {
      // a person who pressed play on the picture has asked the house to play: wait for its answer before pausing
      if (state === PLAYING && Date.now() - this.playAskedAt > PLAY_ASK_MS) yt.pauseVideo();
      if (Math.abs(off) > 1) yt.seekTo(pos, true);
    }
  }

  private onState(state: number) {
    const cur = this.now();
    if (!cur || cur.track.vid !== this.loadedVid) return;
    if (state === PLAYING) {
      this.reported = '';
      // playing while the house is paused, and not because a song was just loaded: a click on the picture's own play
      // button. It is the same as the play button below it, so the house plays for everyone.
      if (!this.house.music.value?.st.playing && Date.now() - this.loadedAt > LOAD_GRACE_MS) {
        this.playAskedAt = Date.now();
        this.house.send({ t: 'music.play', on: true });
      }
      const dur = Math.round(this.yt?.getDuration() ?? 0);
      if (dur > 0 && !cur.track.dur && !this.durSent.has(cur.track.id)) {
        this.durSent.add(cur.track.id);
        this.house.send({ t: 'music.dur', id: cur.track.id, dur });
      }
    }
    // one report per song and listener; the house moves on only for the first and ignores the rest
    if (state === ENDED && this.reported !== `${cur.track.id}`) {
      this.reported = `${cur.track.id}`;
      this.house.send({ t: 'music.ended', id: cur.track.id });
    }
  }

  private onError(code: number) {
    const cur = this.now();
    if (!cur || !UNPLAYABLE.has(code) || this.bad === `${cur.track.id}`) return;
    this.bad = `${cur.track.id}`;
    this.house.send({ t: 'music.bad', id: cur.track.id });
  }
}
