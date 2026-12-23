import { signal } from '@preact/signals';
import type { MusicState, MusicTrack, MusicView } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnStatus, HouseSession, OutMsg } from '../src/lib/house';
import { MusicPlayer } from '../src/lib/music';
import { toasts } from '../src/lib/store';

/** Player states of the IFrame API, as the module reads them. */
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;

type Opts = {
  host?: string;
  playerVars?: Record<string, string | number>;
  events: { onReady: () => void; onStateChange: (e: { data: number }) => void; onError: (e: { data: number }) => void };
};

/** Just enough of YT.Player to see what the music player asks of it. */
class FakePlayer {
  static all: FakePlayer[] = [];
  state = -1;
  time = 0;
  dur = 0;
  vid = '';
  volume = -1;
  destroyed = false;
  calls: string[] = [];
  constructor(
    readonly el: HTMLElement,
    readonly opts: Opts,
  ) {
    FakePlayer.all.push(this);
  }
  loadVideoById(a: { videoId: string; startSeconds: number }) {
    this.calls.push(`load ${a.videoId} ${a.startSeconds}`);
    this.vid = a.videoId;
    this.time = a.startSeconds;
  }
  cueVideoById(a: { videoId: string; startSeconds: number }) {
    this.calls.push(`cue ${a.videoId} ${a.startSeconds}`);
    this.vid = a.videoId;
    this.time = a.startSeconds;
  }
  playVideo() {
    this.calls.push('play');
  }
  pauseVideo() {
    this.calls.push('pause');
  }
  seekTo(s: number) {
    this.calls.push(`seek ${s}`);
    this.time = s;
  }
  getCurrentTime() {
    return this.time;
  }
  getDuration() {
    return this.dur;
  }
  getPlayerState() {
    return this.state;
  }
  getVideoData() {
    return { video_id: this.vid };
  }
  setVolume(v: number) {
    this.volume = v;
  }
  destroy() {
    this.destroyed = true;
  }
  ready() {
    this.opts.events.onReady();
  }
  report(state: number) {
    this.state = state;
    this.opts.events.onStateChange({ data: state });
  }
  fail(code: number) {
    this.opts.events.onError({ data: code });
  }
}

const VID_A = 'aaaaaaaaaaa';
const VID_B = 'bbbbbbbbbbb';
const track = (id: number, vid: string, dur?: number): MusicTrack => ({
  id,
  vid,
  title: `song ${id}`,
  channel: 'ch',
  uid: 'ux',
  name: 'ต้น',
  ...(dur ? { dur } : {}),
});
const NOW = 1_000_000;
function view(st: Partial<MusicState>): MusicView {
  return {
    st: {
      queue: [track(1, VID_A), track(2, VID_B, 200)],
      cur: 1,
      playing: true,
      pos: 30_000,
      at: NOW - 10_000,
      shuffle: false,
      repeat: false,
      seq: 2,
      done: [],
      ...st,
    },
    now: NOW,
  };
}

function setup(uid = 'me') {
  const sent: OutMsg[] = [];
  const house = {
    uid,
    status: signal<ConnStatus>('open'),
    music: signal<MusicView | null>(null),
    musicWho: signal<string[]>([]),
    onMusicSkip: undefined as (() => void) | undefined,
    send: (m: OutMsg) => sent.push(m),
    serverNow: () => Date.now(),
  };
  const talking = signal(false);
  const player = new MusicPlayer(house as unknown as HouseSession, talking);
  return { house, sent, talking, player };
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** A listener with the player built and ready, in the house's list of listeners. */
async function listening(st: Partial<MusicState> = {}) {
  const s = setup();
  s.house.music.value = view(st);
  s.player.listen(true);
  const el = document.createElement('div');
  s.player.attach(el);
  await flush();
  const yt = FakePlayer.all.at(-1)!;
  yt.ready();
  s.house.musicWho.value = ['me'];
  return { ...s, el, yt };
}

beforeEach(() => {
  localStorage.clear();
  FakePlayer.all = [];
  window.YT = { Player: FakePlayer as never };
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete window.YT;
  delete window.onYouTubeIframeAPIReady;
  toasts.value = [];
});

describe('MusicPlayer: settings', () => {
  it('starts not listening, with the stored volume and corner, and falls back on bad stored values', () => {
    localStorage.setItem('tw-music-vol', '0.25');
    localStorage.setItem('tw-music-corner', '"tl"');
    const a = setup().player;
    expect(a.listening.value).toBe(false);
    expect(a.volume.value).toBe(0.25);
    expect(a.corner.value).toBe('tl');

    localStorage.setItem('tw-music-vol', '"loud"');
    localStorage.setItem('tw-music-corner', '"middle"');
    const b = setup().player;
    expect(b.volume.value).toBe(0.7);
    expect(b.corner.value).toBe('br');
  });

  it('clamps and remembers the volume and the corner', () => {
    const { player } = setup();
    player.setVolume01(1.8);
    expect(player.volume.value).toBe(1);
    player.setVolume01(-3);
    expect(player.volume.value).toBe(0);
    player.setVolume01(0.4);
    expect(localStorage.getItem('tw-music-vol')).toBe('0.4');
    player.setCorner('tr');
    expect(player.corner.value).toBe('tr');
    expect(localStorage.getItem('tw-music-corner')).toBe('"tr"');
  });
});

describe('MusicPlayer: listening', () => {
  it('tells the house when I start and stop listening, once each, and again after a reconnect', () => {
    const { player, sent, house } = setup();
    player.listen(true);
    player.listen(true);
    expect(sent).toEqual([{ t: 'music.listen', on: true }]);
    // the connection drops and comes back: the house forgot, so it is told again
    house.status.value = 'retrying';
    house.status.value = 'open';
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ t: 'music.listen', on: true });
    player.listen(false);
    expect(sent.at(-1)).toEqual({ t: 'music.listen', on: false });
    house.status.value = 'retrying';
    house.status.value = 'open';
    expect(sent).toHaveLength(3);
  });

  it('works out the current song and its position by the house clock, standing still while nobody listens', () => {
    const { player, house } = setup();
    expect(player.now()).toBeNull();
    house.music.value = view({ cur: null });
    expect(player.now()).toBeNull();
    house.music.value = view({ cur: 9 });
    expect(player.now()).toBeNull();
    house.music.value = view({});
    expect(player.now()).toEqual({ track: track(1, VID_A), pos: 30, playing: false });
    house.musicWho.value = ['ux'];
    expect(player.now()).toEqual({ track: track(1, VID_A), pos: 40, playing: true });
  });

  it('builds no player for someone who does not listen', async () => {
    const { player } = setup();
    const el = document.createElement('div');
    player.attach(el);
    await flush();
    expect(FakePlayer.all).toHaveLength(0);
  });

  it('only says a song was skipped to someone who listens', () => {
    const { player, house } = setup();
    house.onMusicSkip!();
    expect(toasts.value).toEqual([]);
    player.listen(true);
    house.onMusicSkip!();
    expect(toasts.value.map((t) => t.text)).toEqual(['เพลงนี้เล่นนอก YouTube ไม่ได้ ข้ามไปเพลงถัดไป']);
    player.dispose();
    expect(house.onMusicSkip).toBeUndefined();
  });
});

describe('MusicPlayer: keeping the player in step with the house', () => {
  it('builds a nocookie player in a fresh child of the host and sets the volume when it is ready', async () => {
    const s = setup();
    s.house.music.value = view({});
    s.player.listen(true);
    const el = document.createElement('div');
    el.append(document.createElement('span'));
    s.player.attach(el);
    s.player.attach(el);
    await flush();
    expect(FakePlayer.all).toHaveLength(1);
    const yt = FakePlayer.all[0]!;
    expect(yt.opts.host).toBe('https://www.youtube-nocookie.com');
    expect(yt.opts.playerVars).toMatchObject({ playsinline: 1, controls: 0, rel: 0, fs: 0 });
    expect(el.children).toHaveLength(1);
    expect(el.firstElementChild).toBe(yt.el);
    expect(el.firstElementChild?.tagName).toBe('DIV');
    yt.ready();
    expect(yt.volume).toBe(70);
    // the house does not count me as a listener yet: nothing is loaded
    expect(yt.calls).toEqual([]);
  });

  it('loads the house song at the house position once the house knows I listen', async () => {
    const { yt } = await listening();
    expect(yt.calls).toEqual([`load ${VID_A} 40`]);
  });

  it('cues instead of playing when the house has the music paused', async () => {
    const { yt } = await listening({ playing: false });
    expect(yt.calls).toEqual([`cue ${VID_A} 30`]);
  });

  it('seeks back when the player drifts more than 2.5 s, and plays again after a click paused it', async () => {
    const { yt } = await listening();
    yt.state = PLAYING;
    yt.calls = [];
    vi.advanceTimersByTime(1000);
    // 41 s by the house, 40 s in the player: close enough
    expect(yt.calls).toEqual([]);
    yt.time = 30;
    vi.advanceTimersByTime(1000);
    expect(yt.calls).toEqual(['seek 42']);
    yt.state = PAUSED;
    yt.calls = [];
    vi.advanceTimersByTime(1000);
    expect(yt.calls).toEqual(['play']);
  });

  it('pauses and holds the house position while the house is paused', async () => {
    const { yt, house } = await listening();
    yt.state = PLAYING;
    yt.time = 47;
    yt.calls = [];
    house.music.value = view({ playing: false, pos: 45_000, at: NOW });
    expect(yt.calls).toEqual(['pause', 'seek 45']);
  });

  it('nudges a player that waits for data too long while the house plays', async () => {
    const { yt } = await listening();
    yt.state = BUFFERING;
    yt.calls = [];
    vi.advanceTimersByTime(3000);
    expect(yt.calls).toEqual([]);
    vi.advanceTimersByTime(1000);
    // it has been waiting for 3 s: play again (and jump back, as it is now 4 s behind)
    expect(yt.calls).toEqual(['seek 44', 'play']);
  });

  it('switches songs when the house moves on', async () => {
    const { yt, house } = await listening();
    yt.state = PLAYING;
    yt.calls = [];
    house.music.value = view({ cur: 2, pos: 0, at: NOW });
    expect(yt.calls).toEqual([`load ${VID_B} 0`]);
  });

  it('keeps playing when the house forgets me for a moment (a new connection) and I am back', async () => {
    const { yt, house } = await listening();
    yt.state = PLAYING;
    yt.calls = [];
    // my old connection is gone and the new one has not said "listen" yet
    house.musicWho.value = [];
    vi.advanceTimersByTime(1000);
    expect(yt.calls).toEqual([]);
    house.musicWho.value = ['me'];
    expect(yt.calls).toEqual([]);
  });

  it('tells the house again that I listen after every kind of reconnect (wake, a saved look, a lost network)', async () => {
    const { house, sent } = await listening();
    for (const gap of ['connecting', 'retrying', 'closed'] as const) {
      sent.length = 0;
      house.status.value = gap;
      house.musicWho.value = [];
      expect(sent).toEqual([]);
      house.status.value = 'open';
      expect(sent).toEqual([{ t: 'music.listen', on: true }]);
      house.musicWho.value = ['me'];
    }
  });

  it('pauses when the queue is emptied', async () => {
    const { yt, house } = await listening();
    yt.state = PLAYING;
    yt.calls = [];
    house.music.value = view({ cur: null });
    expect(yt.calls.at(-1)).toBe('pause');
  });

  it('plays the house music when I press play on the picture while the house is paused', async () => {
    const { yt, house, sent } = await listening({ playing: false, pos: 5000, at: NOW });
    yt.report(5);
    vi.advanceTimersByTime(4000);
    yt.calls = [];
    sent.length = 0;
    // a click on the picture itself: the player starts playing on its own
    yt.report(PLAYING);
    expect(sent).toEqual([{ t: 'music.play', on: true }]);
    // until the house answers, the next tick does not pause it again
    vi.advanceTimersByTime(1000);
    expect(yt.calls).not.toContain('pause');
    // the house answers: it plays on
    house.music.value = view({ playing: true, pos: 5000, at: NOW + 4000 });
    vi.advanceTimersByTime(1000);
    expect(yt.calls).not.toContain('pause');
  });

  it('does not ask the house to play when the player starts by itself right after loading a song', async () => {
    const { yt, house, sent } = await listening({ playing: false, pos: 5000, at: NOW });
    sent.length = 0;
    yt.report(PLAYING);
    expect(sent).toEqual([]);
    expect(house.music.value!.st.playing).toBe(false);
  });

  it('offers a video picked from the player suggestions and goes back to the house song', async () => {
    const { yt, player } = await listening();
    yt.state = PLAYING;
    yt.vid = 'ccccccccccc';
    yt.calls = [];
    vi.advanceTimersByTime(1000);
    expect(player.picked.value).toBe('ccccccccccc');
    expect(player.panelOpen.value).toBe(true);
    expect(yt.calls).toEqual([`load ${VID_A} 41`]);
  });

  it('ducks the music while someone talks', async () => {
    const { yt, talking, player } = await listening();
    talking.value = true;
    expect(yt.volume).toBe(28);
    player.setVolume01(0.5);
    expect(yt.volume).toBe(20);
    talking.value = false;
    expect(yt.volume).toBe(50);
  });

  it('reports a song length once, and the end of a song once per song', async () => {
    const { yt, sent } = await listening();
    sent.length = 0;
    yt.dur = 187.4;
    yt.report(PLAYING);
    yt.report(PLAYING);
    expect(sent).toEqual([{ t: 'music.dur', id: 1, dur: 187 }]);
    yt.report(ENDED);
    yt.report(ENDED);
    expect(sent.slice(1)).toEqual([{ t: 'music.ended', id: 1 }]);
  });

  it('does not report the length of a song the house already knows, nor events of another song', async () => {
    const { yt, sent, house } = await listening({ cur: 2, pos: 0, at: NOW });
    sent.length = 0;
    yt.dur = 199;
    yt.report(PLAYING);
    expect(sent).toEqual([]);
    // the house moved on to a song the player has not loaded yet: its events are not about the new one
    house.musicWho.value = [];
    house.music.value = view({ cur: 1 });
    yt.report(ENDED);
    expect(sent).toEqual([]);
  });

  it('reports a song YouTube will not embed, once, and ignores other errors', async () => {
    const { yt, sent } = await listening();
    sent.length = 0;
    yt.fail(5);
    expect(sent).toEqual([]);
    yt.fail(150);
    yt.fail(101);
    expect(sent).toEqual([{ t: 'music.bad', id: 1 }]);
  });

  it('takes the player down when I stop listening or the host goes away', async () => {
    const { yt, player, el, sent } = await listening();
    player.listen(false);
    expect(yt.destroyed).toBe(true);
    expect(el.children).toHaveLength(0);
    expect(sent.at(-1)).toEqual({ t: 'music.listen', on: false });
    yt.calls = [];
    vi.advanceTimersByTime(5000);
    expect(yt.calls).toEqual([]);

    const again = await listening();
    again.player.attach(null);
    expect(again.yt.destroyed).toBe(true);
    again.player.dispose();
  });
});

describe('loading the YouTube API', () => {
  it('adds the script once, and says the player failed when it cannot load', async () => {
    delete window.YT;
    const added: HTMLScriptElement[] = [];
    vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
      added.push(...(nodes as HTMLScriptElement[]));
    });
    const s = setup();
    s.house.music.value = view({});
    s.player.listen(true);
    s.player.attach(document.createElement('div'));
    await flush();
    expect(added.map((t) => t.src)).toEqual(['https://www.youtube.com/iframe_api']);
    added[0]!.onerror!(new Event('error'));
    await flush();
    expect(s.player.failed.value).toBe(true);

    // the next try adds the script again; the API calls back when it is ready, and an earlier callback still runs
    const earlier = vi.fn();
    window.onYouTubeIframeAPIReady = earlier;
    const t = setup();
    t.house.music.value = view({});
    t.player.listen(true);
    t.player.attach(document.createElement('div'));
    await flush();
    expect(added).toHaveLength(2);
    window.YT = { Player: FakePlayer as never };
    window.onYouTubeIframeAPIReady!();
    await flush();
    expect(earlier).toHaveBeenCalledOnce();
    expect(FakePlayer.all).toHaveLength(1);
    expect(t.player.failed.value).toBe(false);
  });
});

describe('the browser media controls', () => {
  it('next and previous move the house queue while I listen, and are released when I stop', () => {
    const handlers = new Map<string, MediaSessionActionHandler | null>();
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: { setActionHandler: (a: string, fn: MediaSessionActionHandler | null) => handlers.set(a, fn) },
    });
    const s = setup();
    s.house.music.value = view({});
    expect(handlers.get('nexttrack')).toBeUndefined();
    s.player.listen(true);
    handlers.get('nexttrack')!({ action: 'nexttrack' });
    handlers.get('previoustrack')!({ action: 'previoustrack' });
    expect(s.sent.filter((m) => m.t === 'music.next' || m.t === 'music.prev')).toEqual([
      { t: 'music.next', id: 1 },
      { t: 'music.prev', id: 1 },
    ]);
    s.player.listen(false);
    expect(handlers.get('nexttrack')).toBeNull();
    expect(handlers.get('previoustrack')).toBeNull();
    s.player.dispose();
    Reflect.deleteProperty(navigator, 'mediaSession');
  });
});
