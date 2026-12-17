import { describe, expect, it } from 'vitest';
import {
  emptyMusic,
  MAX_SPACE_MESSAGE_BYTES,
  MUSIC_ADD_MANY_MAX,
  MUSIC_MAX_QUEUE,
  MUSIC_OVERRUN_MS,
  type MusicCtx,
  type MusicState,
  musicAdd,
  musicAddMany,
  musicAuto,
  musicBad,
  musicClock,
  musicDur,
  musicEnded,
  musicMove,
  musicNext,
  musicOverrunAt,
  musicPos,
  musicPrev,
  musicRebase,
  musicRemove,
  musicRepeat,
  musicSeek,
  musicSetPlaying,
  musicShuffle,
  musicUpcoming,
  musicWantsMore,
  parseMessage,
  parseYouTubeId,
  parseYouTubePlaylistId,
  SpaceClientSchema,
  VIDEO_ID,
} from '../src/index';

const ctx = (now: number, over: Partial<MusicCtx> = {}): MusicCtx => ({
  now,
  listening: true,
  rng: { int: () => 0 },
  ...over,
});
const track = (n: number) => ({
  vid: `video${String(n).padStart(6, '0')}`,
  title: `เพลง ${n}`,
  channel: 'ช่อง',
  uid: 'u1',
  name: 'ต้น',
});
/** A queue of n songs, the first one playing since time 1000. */
function queue(n: number): MusicState {
  let st = emptyMusic();
  for (let i = 1; i <= n; i++) {
    const r = musicAdd(st, track(i), ctx(1000));
    if (!r.ok) throw new Error('full');
    st = r.state;
  }
  return st;
}
const ids = (st: MusicState) => st.queue.map((t) => t.id);

describe('adding', () => {
  it('starts the first song at once and queues the rest', () => {
    const st = queue(3);
    expect(st.cur).toBe(1);
    expect(st.playing).toBe(true);
    expect(st.at).toBe(1000);
    expect(ids(st)).toEqual([1, 2, 3]);
    expect(musicUpcoming(st).map((t) => t.id)).toEqual([2, 3]);
  });
  it('never reuses an id, even after the queue emptied', () => {
    let st = queue(1);
    st = musicRemove(st, 1, ctx(2000));
    expect(st.cur).toBeNull();
    const r = musicAdd(st, track(9), ctx(3000));
    expect(r.ok && r.id).toBe(2);
  });
  it('refuses past the limit, but drops songs already played to make room', () => {
    let st = queue(MUSIC_MAX_QUEUE);
    expect(musicAdd(st, track(500), ctx(2000)).ok).toBe(false);
    st = musicNext(st, ctx(5000));
    const r = musicAdd(st, track(500), ctx(6000));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.queue.length).toBe(MUSIC_MAX_QUEUE);
      expect(r.state.cur).toBe(2);
    }
  });
});

describe('position', () => {
  it('moves with the clock only while playing and somebody listens', () => {
    const st = queue(1);
    expect(musicPos(st, 4000, true)).toBe(3000);
    expect(musicPos(st, 4000, false)).toBe(0);
    const paused = musicSetPlaying(st, false, ctx(4000));
    expect(paused.pos).toBe(3000);
    expect(musicPos(paused, 99_000, true)).toBe(3000);
    const again = musicSetPlaying(paused, true, ctx(10_000));
    expect(musicPos(again, 12_000, true)).toBe(5000);
  });
  it('rebases so an unheard stretch is not counted', () => {
    let st = queue(1);
    // the last listener leaves at 4s; somebody comes back at 100s
    st = musicRebase(st, 4000, true);
    expect(st.pos).toBe(3000);
    st = musicRebase(st, 100_000, false);
    expect(st.pos).toBe(3000);
    expect(musicPos(st, 102_000, true)).toBe(5000);
  });
  it('is the same for a late joiner computing from the same state', () => {
    const st = queue(2);
    expect(musicPos(st, 61_000, true)).toBe(60_000);
  });
  it('jumps to a point for everyone, kept inside the song when its length is known', () => {
    const st = queue(1);
    const jumped = musicSeek(st, 90_000, ctx(5000));
    expect(musicPos(jumped, 5000, true)).toBe(90_000);
    expect(musicPos(jumped, 7000, true)).toBe(92_000);
    const known = musicDur(st, st.cur!, 200);
    expect(musicSeek(known, 500_000, ctx(5000)).pos).toBe(199_000);
    expect(musicSeek(emptyMusic(), 1000, ctx(5000))).toEqual(emptyMusic());
  });
});

describe('next, previous and ended', () => {
  it('goes through the queue in order and empties it at the end', () => {
    let st = queue(3);
    st = musicNext(st, ctx(5000));
    expect(st.cur).toBe(2);
    expect(st.pos).toBe(0);
    st = musicNext(st, ctx(6000));
    expect(st.cur).toBe(3);
    st = musicNext(st, ctx(7000));
    expect(st.cur).toBeNull();
    expect(st.queue).toEqual([]);
    expect(st.playing).toBe(false);
  });
  it('repeat loops back to the first song', () => {
    let st = musicRepeat(queue(2), true);
    st = musicNext(musicNext(st, ctx(5000)), ctx(6000));
    expect(st.cur).toBe(1);
    expect(st.queue.length).toBe(2);
    expect(st.playing).toBe(true);
  });
  it('repeat with one song restarts it', () => {
    const st = musicRepeat(queue(1), true);
    const n = musicNext(st, ctx(9000));
    expect(n.cur).toBe(1);
    expect(n.at).toBe(9000);
    expect(n.pos).toBe(0);
  });
  it('previous restarts a song that has been playing, goes back when it just began', () => {
    let st = musicNext(queue(3), ctx(5000));
    const restarted = musicPrev(st, ctx(20_000));
    expect(restarted.cur).toBe(2);
    expect(restarted.pos).toBe(0);
    expect(restarted.at).toBe(20_000);
    st = musicPrev(st, ctx(6000));
    expect(st.cur).toBe(1);
  });
  it('previous on the first song restarts it (repeat goes to the last one)', () => {
    const st = queue(3);
    expect(musicPrev(st, ctx(1500)).cur).toBe(1);
    expect(musicPrev(musicRepeat(st, true), ctx(1500)).cur).toBe(3);
  });
  it('plays on when next is pressed while paused', () => {
    const st = musicSetPlaying(queue(2), false, ctx(2000));
    expect(musicNext(st, ctx(3000)).playing).toBe(true);
  });
  it('moves on once when several listeners report the same ending', () => {
    const st = queue(3);
    const first = musicEnded(st, 1, ctx(200_000));
    expect(first.cur).toBe(2);
    // the same report arrives again (and one for a song that is not current any more)
    expect(musicEnded(first, 1, ctx(200_100))).toBe(first);
    expect(musicEnded(first, 2, ctx(200_100))).toBe(first);
  });
  it('ignores an ending reported right after the start (repeat of one song, late duplicate)', () => {
    let st = musicRepeat(queue(1), true);
    st = musicEnded(st, 1, ctx(200_000));
    expect(st.at).toBe(200_000);
    expect(musicEnded(st, 1, ctx(200_400))).toBe(st);
    expect(musicEnded(st, 1, ctx(260_000)).at).toBe(260_000);
  });
  it('ignores an ending while paused', () => {
    const st = musicSetPlaying(queue(2), false, ctx(50_000));
    expect(musicEnded(st, 1, ctx(60_000))).toBe(st);
  });
});

describe('removing and moving', () => {
  it('removes an upcoming song and leaves the current one alone', () => {
    const st = musicRemove(queue(3), 2, ctx(5000));
    expect(ids(st)).toEqual([1, 3]);
    expect(st.cur).toBe(1);
    expect(st.at).toBe(1000);
  });
  it('removing the current song plays the next', () => {
    const st = musicRemove(queue(3), 1, ctx(5000));
    expect(ids(st)).toEqual([2, 3]);
    expect(st.cur).toBe(2);
    expect(st.at).toBe(5000);
    expect(st.playing).toBe(true);
  });
  it('removing the only song empties the queue, also with repeat', () => {
    const st = musicRemove(musicRepeat(queue(1), true), 1, ctx(5000));
    expect(st.cur).toBeNull();
    expect(st.queue).toEqual([]);
  });
  it('ignores an unknown id', () => {
    const st = queue(2);
    expect(musicRemove(st, 99, ctx(5000))).toBe(st);
    expect(musicMove(st, 99, 0)).toBe(st);
  });
  it('moves a song into the place of another (up: before it, down: after it)', () => {
    const st = queue(4);
    expect(ids(musicMove(st, 4, 2))).toEqual([1, 4, 2, 3]);
    expect(ids(musicMove(st, 2, 4))).toEqual([1, 3, 4, 2]);
    expect(musicMove(st, 2, 2)).toBe(st);
    // an unknown song on either side changes nothing
    expect(musicMove(st, 3, 99)).toBe(st);
  });
  it('never moves a song before the current one, nor the current or a played song', () => {
    let st = musicNext(queue(4), ctx(5000)); // 1 played, 2 playing
    // dropped onto the current or a played song: right after the current one
    expect(ids(musicMove(st, 4, 2))).toEqual([1, 2, 4, 3]);
    expect(ids(musicMove(st, 4, 1))).toEqual([1, 2, 4, 3]);
    expect(musicMove(st, 2, 4)).toBe(st);
    expect(musicMove(st, 1, 4)).toBe(st);
    st = musicMove(st, 4, 3);
    expect(st.cur).toBe(2);
    expect(musicUpcoming(st).map((t) => t.id)).toEqual([4, 3]);
  });
  it('a drop that arrives after the song changed still plays the moved song next', () => {
    // 1 plays; someone drags 5 to the top of the list, onto 2; song 1 ends before the drop arrives
    let st = queue(5);
    st = musicNext(st, ctx(5000));
    st = musicMove(st, 5, 2);
    expect(ids(st)).toEqual([1, 2, 5, 3, 4]);
    expect(st.cur).toBe(2);
    expect(musicUpcoming(st).map((t) => t.id)).toEqual([5, 3, 4]);
  });
});

describe('shuffle', () => {
  it('plays each song once per round, then stops (or starts a new round with repeat)', () => {
    let st = musicShuffle(queue(3), true);
    const seen = [st.cur];
    // rng picks the first candidate
    st = musicNext(st, ctx(5000));
    seen.push(st.cur);
    st = musicNext(st, ctx(6000));
    seen.push(st.cur);
    expect(new Set(seen).size).toBe(3);
    expect(musicNext(st, ctx(7000)).cur).toBeNull();
    const again = musicNext(musicRepeat(st, true), ctx(7000));
    expect(again.cur).not.toBeNull();
    expect(again.cur).not.toBe(st.cur);
    expect(again.done).toEqual([]);
  });
  it('picks with the random source and never the song that just played', () => {
    const st = musicShuffle(queue(4), true);
    const last = musicNext(st, ctx(5000, { rng: { int: (n) => n - 1 } }));
    expect(last.cur).toBe(4);
    expect(musicUpcoming(last).map((t) => t.id)).toEqual([2, 3]);
  });
  it('previous goes back along the songs that were played', () => {
    let st = musicShuffle(queue(3), true);
    st = musicNext(st, ctx(5000));
    const back = musicPrev(st, ctx(5500));
    expect(back.cur).toBe(1);
    expect(back.done).toEqual([]);
  });
  it('turning it off forgets the round', () => {
    const st = musicShuffle(musicNext(musicShuffle(queue(3), true), ctx(5000)), false);
    expect(st.done).toEqual([]);
    expect(musicUpcoming(st).map((t) => t.id)).toEqual([3]);
  });
  it('turned on midway, it does not bring back the songs already played in order', () => {
    let st = musicNext(musicNext(queue(5), ctx(5000)), ctx(6000)); // 1 and 2 played, 3 playing
    st = musicShuffle(st, true);
    expect(st.done).toEqual([1, 2]);
    expect(musicUpcoming(st).map((t) => t.id)).toEqual([4, 5]);
  });
  it('turned off, every song not yet played still comes, and nothing played comes back', () => {
    // shuffle jumps from 1 to 5, then to 3
    let st = musicShuffle(queue(5), true);
    st = musicNext(st, ctx(5000, { rng: { int: (n) => n - 1 } }));
    expect(st.cur).toBe(5);
    st = musicNext(st, ctx(6000, { rng: { int: () => 1 } }));
    expect(st.cur).toBe(3);
    st = musicShuffle(st, false);
    expect(ids(st)).toEqual([1, 5, 3, 2, 4]);
    expect(st.cur).toBe(3);
    expect(st.done).toEqual([]);
    expect(musicUpcoming(st).map((t) => t.id)).toEqual([2, 4]);
    // and the rest plays in order to the end
    st = musicNext(musicNext(st, ctx(7000)), ctx(8000));
    expect(st.cur).toBe(4);
    expect(musicNext(st, ctx(9000)).cur).toBeNull();
  });
});

describe('unplayable songs and lengths', () => {
  it('drops the failing song and moves on, once', () => {
    const st = queue(3);
    const next = musicBad(st, 1, ctx(2000));
    expect(ids(next)).toEqual([2, 3]);
    expect(next.cur).toBe(2);
    expect(musicBad(next, 1, ctx(2100))).toBe(next);
  });
  it('a repeat loop does not meet the failing song again', () => {
    const st = musicBad(musicRepeat(queue(2), true), 1, ctx(2000));
    expect(musicNext(st, ctx(5000)).cur).toBe(2);
  });
  it('keeps the first length only', () => {
    const st = musicDur(queue(1), 1, 200);
    expect(st.queue[0]!.dur).toBe(200);
    expect(musicDur(st, 1, 999)).toBe(st);
  });
});

describe('links and ids', () => {
  const id = 'dQw4w9WgXcQ';
  it('finds the id in every kind of YouTube address', () => {
    for (const url of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtube.com/watch?v=${id}&t=42s&list=PL1`,
      `http://m.youtube.com/watch?v=${id}`,
      `https://music.youtube.com/watch?v=${id}&si=abc`,
      `https://youtu.be/${id}`,
      `https://youtu.be/${id}?si=xyz`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/embed/${id}`,
      `https://www.youtube-nocookie.com/embed/${id}`,
      `https://www.youtube.com/live/${id}?feature=share`,
      `youtu.be/${id}`,
      `  www.youtube.com/watch?v=${id}  `,
    ])
      expect(parseYouTubeId(url), url).toBe(id);
  });
  it('refuses anything else', () => {
    for (const text of [
      '',
      'ต่าย อรทัย',
      id,
      `https://evil.example/watch?v=${id}`,
      `https://youtube.com.evil.example/watch?v=${id}`,
      `https://www.youtube.com/watch?v=short`,
      `https://www.youtube.com/watch?v=${id}x`,
      `https://www.youtube.com/watch?v=${id.slice(0, 10)}!`,
      'https://www.youtube.com/watch',
      'https://www.youtube.com/playlist?list=PL123',
      `javascript:alert(1)//youtu.be/${id}`,
      `ftp://youtu.be/${id}`,
      `https://youtu.be/${id} and more`,
    ])
      expect(parseYouTubeId(text), text).toBeNull();
  });
  it('validates ids strictly', () => {
    expect(VIDEO_ID.test('dQw4w9WgXcQ')).toBe(true);
    expect(VIDEO_ID.test('a_b-c1d2e3f')).toBe(true);
    for (const bad of ['', 'short', 'dQw4w9WgXcQ1', 'dQw4w9WgXc!', 'dQw4w9WgXc ', 'dQw4w9WgXc\n', 'dQw4w9WgXcก'])
      expect(VIDEO_ID.test(bad), bad).toBe(false);
  });
  it('writes a clock', () => {
    expect(musicClock(0)).toBe('0:00');
    expect(musicClock(271)).toBe('4:31');
    expect(musicClock(3731)).toBe('1:02:11');
  });
});

describe('the wire messages', () => {
  const parse = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o }), 4000);
  it('accepts every music message', () => {
    const add = { t: 'music.add', vid: 'dQw4w9WgXcQ', title: 'ลูกทุ่งคนยาก', channel: 'GMM', dur: 271 };
    for (const m of [
      add,
      { ...add, channel: '', dur: undefined },
      { t: 'music.rm', id: 3 },
      { t: 'music.move', id: 3, onto: 1 },
      { t: 'music.play', on: true },
      { t: 'music.next' },
      { t: 'music.next', id: 2 },
      { t: 'music.prev' },
      { t: 'music.prev', id: 2 },
      { t: 'music.seek', ms: 1000 },
      { t: 'music.seek', ms: 1000, id: 2 },
      { t: 'music.shuffle', on: false },
      { t: 'music.repeat', on: true },
      { t: 'music.ended', id: 4 },
      { t: 'music.bad', id: 4 },
      { t: 'music.dur', id: 4, dur: 200 },
      { t: 'music.listen', on: true },
    ])
      expect(parse(m).ok, JSON.stringify(m)).toBe(true);
  });
  it('refuses bad ids, empty or control-character titles and wrong types', () => {
    const add = { t: 'music.add', vid: 'dQw4w9WgXcQ', title: 'x', channel: '' };
    expect(parse({ ...add, vid: 'nope' }).ok).toBe(false);
    expect(parse({ ...add, vid: 'dQw4w9WgXc"' }).ok).toBe(false);
    expect(parse({ ...add, title: '' }).ok).toBe(false);
    expect(parse({ ...add, title: 'a\u0007b' }).ok).toBe(false);
    expect(parse({ ...add, title: 'ก'.repeat(151) }).ok).toBe(false);
    expect(parse({ ...add, dur: 0 }).ok).toBe(false);
    expect(parse({ t: 'music.rm', id: 0 }).ok).toBe(false);
    expect(parse({ t: 'music.move', id: 1, onto: 0 }).ok).toBe(false);
    expect(parse({ t: 'music.move', id: 1 }).ok).toBe(false);
    expect(parse({ t: 'music.next', id: 0 }).ok).toBe(false);
    expect(parse({ t: 'music.seek', ms: 1000, id: 'x' }).ok).toBe(false);
    expect(parse({ t: 'music.play', on: 'yes' }).ok).toBe(false);
    expect(parse({ t: 'music.listen' }).ok).toBe(false);
  });
});

describe('parseYouTubePlaylistId', () => {
  const PL = 'PLabcdefghij_-KLMN12';
  it('finds the list in playlist, watch, music and short addresses', () => {
    for (const url of [
      `https://www.youtube.com/playlist?list=${PL}`,
      `youtube.com/playlist?list=${PL}`,
      `https://music.youtube.com/playlist?list=${PL}`,
      `https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${PL}&index=3`,
      `https://youtu.be/dQw4w9WgXcQ?list=${PL}`,
      `  https://m.youtube.com/playlist?list=${PL}  `,
    ])
      expect(parseYouTubePlaylistId(url), url).toBe(PL);
  });
  it('knows a link to a video inside a playlist is also a link to the video alone', () => {
    const url = `https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${PL}`;
    expect(parseYouTubeId(url)).toBe('dQw4w9WgXcQ');
    expect(parseYouTubePlaylistId(url)).toBe(PL);
  });
  it('says no to anything that is not a YouTube playlist address', () => {
    for (const text of [
      '',
      PL,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/playlist?list=short',
      `https://www.youtube.com/playlist?list=${PL}+bad`,
      `https://evil.example/playlist?list=${PL}`,
      `ftp://www.youtube.com/playlist?list=${PL}`,
      `https://www.youtube.com/playlist?list=${PL} two words`,
      `javascript:alert(1)?list=${PL}`,
    ])
      expect(parseYouTubePlaylistId(text), text).toBeNull();
  });
});

describe('adding many songs and the auto-continue switch', () => {
  const many = (n: number, from = 1) => Array.from({ length: n }, (_, i) => track(from + i));

  it('adds all of them, the first one starting when the queue was empty', () => {
    const r = musicAddMany(emptyMusic(), many(5), ctx(1000));
    expect(r.added).toBe(5);
    expect(r.state.queue.map((t) => t.title)).toEqual(['เพลง 1', 'เพลง 2', 'เพลง 3', 'เพลง 4', 'เพลง 5']);
    expect(r.state.cur).toBe(1);
    expect(r.state.seq).toBe(5);
  });

  it('adds only as many as there is room for, the first ones', () => {
    const r = musicAddMany(queue(MUSIC_MAX_QUEUE - 2), many(5, 500), ctx(2000));
    expect(r.added).toBe(2);
    expect(r.state.queue).toHaveLength(MUSIC_MAX_QUEUE);
    expect(r.state.queue.at(-1)!.title).toBe('เพลง 501');
  });

  it('adds none to a full queue', () => {
    const full = queue(MUSIC_MAX_QUEUE);
    const r = musicAddMany(full, many(3, 900), ctx(2000));
    expect(r.added).toBe(0);
    expect(r.state).toBe(full);
  });

  it('wants more songs only when the switch is on and the queue has run out', () => {
    const one = queue(1);
    expect(musicWantsMore(musicAuto(one, true))).toBe(false); // the last song still plays
    const ran = musicEnded(musicAuto(one, true), 1, ctx(300_000));
    expect(ran.cur).toBeNull();
    expect(musicWantsMore(ran)).toBe(true);
    expect(musicWantsMore(musicAuto(ran, false))).toBe(false);
    expect(musicWantsMore(musicAuto(queue(3), true))).toBe(false);
    expect(musicWantsMore(musicAuto(emptyMusic(), true))).toBe(true);
    expect(musicWantsMore(emptyMusic())).toBe(false);
  });

  it('leaves the state alone when the switch already is as asked', () => {
    const st = queue(1);
    expect(musicAuto(st, false)).toBe(st);
    const on = musicAuto(st, true);
    expect(musicAuto(on, true)).toBe(on);
  });

  describe('on the wire', () => {
    const parse = (o: object) =>
      parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o }), MAX_SPACE_MESSAGE_BYTES);
    const song = (n: number) => ({
      vid: `video${String(n).padStart(6, '0')}`,
      title: 'ก'.repeat(150),
      channel: 'ข'.repeat(80),
      dur: 200,
    });
    it('accepts a message of songs, and the switch', () => {
      expect(parse({ t: 'music.addMany', songs: [song(1), { vid: 'dQw4w9WgXcQ', title: 'x', channel: '' }] }).ok).toBe(
        true,
      );
      expect(parse({ t: 'music.auto', on: true }).ok).toBe(true);
    });
    it('keeps a whole message of the longest songs under the size limit', () => {
      const text = JSON.stringify({
        v: 1,
        t: 'music.addMany',
        songs: Array.from({ length: MUSIC_ADD_MANY_MAX }, (_, i) => song(i)),
      });
      expect(text.length).toBeLessThan(MAX_SPACE_MESSAGE_BYTES);
      expect(
        parse({ t: 'music.addMany', songs: Array.from({ length: MUSIC_ADD_MANY_MAX }, (_, i) => song(i)) }).ok,
      ).toBe(true);
    });
    it('refuses none, too many, and a bad song', () => {
      expect(parse({ t: 'music.addMany', songs: [] }).ok).toBe(false);
      expect(
        parse({ t: 'music.addMany', songs: Array.from({ length: MUSIC_ADD_MANY_MAX + 1 }, (_, i) => song(i)) }).ok,
      ).toBe(false);
      expect(parse({ t: 'music.addMany', songs: [{ ...song(1), vid: 'no' }] }).ok).toBe(false);
      expect(parse({ t: 'music.addMany', songs: [{ ...song(1), channel: 'a\nb' }] }).ok).toBe(false);
      expect(parse({ t: 'music.addMany' }).ok).toBe(false);
      expect(parse({ t: 'music.auto', on: 'yes' }).ok).toBe(false);
    });
  });
});

describe('musicOverrunAt', () => {
  it('is the moment the clock is 10 s past the known length, only while it runs', () => {
    const st = { ...queue(1), queue: [{ ...queue(1).queue[0]!, dur: 100 }], pos: 20_000, at: 5_000 };
    expect(musicOverrunAt(st, true)).toBe(5_000 + 80_000 + MUSIC_OVERRUN_MS);
    expect(musicOverrunAt(st, false)).toBeNull();
    expect(musicOverrunAt({ ...st, playing: false }, true)).toBeNull();
    expect(musicOverrunAt({ ...st, queue: [{ ...st.queue[0]!, dur: undefined }] }, true)).toBeNull();
    expect(musicOverrunAt(emptyMusic(), true)).toBeNull();
  });
});
