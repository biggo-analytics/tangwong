import { env, runInDurableObject } from 'cloudflare:test';
import { type MusicState, musicPos, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { DOWN, decodeEntities, isoSeconds, lookupVideo, playlistVideos, searchVideos } from '../src/youtube';
import { api, connect, inviteAndJoin, json, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;
const V1 = 'dQw4w9WgXcQ';
const V2 = 'aaaaaaaaaa2';
const V3 = 'aaaaaaaaaa3';

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านเพลง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  const wb = await cb.next('welcome');
  return { a, b, house, path, ca, cb, wa, wb };
}
type Crew = Awaited<ReturnType<typeof crew>>;
const song = (vid: string, title = `เพลง ${vid}`) => ({ t: 'music.add', vid, title, channel: 'ช่อง' });
const latest = async (c: Crew['ca'], pred?: (m: Extract<M, { t: 'music' }>) => boolean) => c.next('music', pred);

/** Make the current song look as if it has played for `ms` already. */
async function playedFor(houseId: string, ms: number) {
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(houseId)), (_o, state) => {
    const sql = state.storage.sql;
    const st = JSON.parse(sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'music'").one().v) as MusicState;
    sql.exec("UPDATE kv SET v = ? WHERE k = 'music'", JSON.stringify({ ...st, pos: 0, at: Date.now() - ms }));
  });
}

it('welcomes a person with an empty queue and nobody listening', async () => {
  const { wa } = await crew();
  expect(wa.music?.st).toMatchObject({ queue: [], cur: null, playing: false });
  expect(wa.musicWho).toEqual([]);
});

it('shows a song one person adds to both, with who added it, and starts it', async () => {
  const x = await crew();
  x.ca.send(song(V1, 'ลูกทุ่งคนยาก'));
  for (const c of [x.ca, x.cb]) {
    const m = await latest(c);
    expect(m.st.queue).toHaveLength(1);
    expect(m.st.queue[0]).toMatchObject({ vid: V1, title: 'ลูกทุ่งคนยาก', uid: x.a.uid, name: 'ต้น' });
    expect(m.st.cur).toBe(m.st.queue[0]!.id);
    expect(m.st.playing).toBe(true);
    expect(Math.abs(m.now - Date.now())).toBeLessThan(5000);
  }
});

it('lets anyone remove, move, pause and use next, shuffle and repeat', async () => {
  const x = await crew();
  for (const v of [V1, V2, V3]) x.ca.send(song(v));
  await x.cb.next('music', (m) => m.st.queue.length === 3);
  const q = (
    await (async () => {
      x.cb.send({ t: 'music.move', id: 3, onto: 2 });
      return x.cb.next('music', (m) => m.st.queue[1]?.id === 3);
    })()
  ).st.queue;
  expect(q.map((t) => t.id)).toEqual([1, 3, 2]);
  x.cb.send({ t: 'music.rm', id: 3 });
  expect((await x.ca.next('music', (m) => m.st.queue.length === 2)).st.queue.map((t) => t.id)).toEqual([1, 2]);
  x.cb.send({ t: 'music.play', on: false });
  expect((await x.ca.next('music', (m) => !m.st.playing)).st.cur).toBe(1);
  x.cb.send({ t: 'music.shuffle', on: true });
  expect((await x.ca.next('music', (m) => m.st.shuffle)).st.shuffle).toBe(true);
  x.cb.send({ t: 'music.repeat', on: true });
  expect((await x.ca.next('music', (m) => m.st.repeat)).st.repeat).toBe(true);
  x.cb.send({ t: 'music.next' });
  const n = await x.ca.next('music', (m) => m.st.cur === 2);
  expect(n.st.playing).toBe(true);
});

it('advances once when both listeners report the same ending, and the state survives a reload', async () => {
  const x = await crew();
  x.ca.send(song(V1));
  x.ca.send(song(V2));
  await x.cb.next('music', (m) => m.st.queue.length === 2);
  // both listen (a listener is the one who reports an ending), then the song has played for a minute
  x.ca.send({ t: 'music.listen', on: true });
  x.cb.send({ t: 'music.listen', on: true });
  await x.cb.next('music.who', (m) => m.uids.length === 2);
  await playedFor(x.house.id, 60_000);
  x.ca.send({ t: 'music.ended', id: 1 });
  x.cb.send({ t: 'music.ended', id: 1 });
  const m = await x.cb.next('music', (mm) => mm.st.cur === 2);
  await sleep(150);
  // exactly one move: no second message that would have taken the queue past song 2
  expect(x.cb.msgs.filter((mm) => mm.t === 'music' && (mm.st.cur === null || mm.st.cur > 2))).toHaveLength(0);
  expect(x.cb.msgs.filter((mm) => mm.t === 'music' && mm.st.cur === 2)).toHaveLength(0);
  expect(m.st.queue.map((t) => t.id)).toEqual([1, 2]);
  const late = await connect<M>(x.path, x.a.cookie);
  const w = await late.next('welcome');
  expect(w.music?.st.cur).toBe(2);
});

it('ignores an ending reported for a song that is not current', async () => {
  const x = await crew();
  x.ca.send(song(V1));
  x.ca.send(song(V2));
  await x.cb.next('music', (m) => m.st.queue.length === 2);
  x.cb.send({ t: 'music.listen', on: true });
  await x.cb.next('music.who');
  await playedFor(x.house.id, 60_000);
  x.cb.send({ t: 'music.ended', id: 2 });
  await sleep(150);
  expect(x.ca.msgs.filter((m) => m.t === 'music' && m.st.cur === 2)).toHaveLength(0);
});

it('skips a song that cannot be played, tells everyone, and drops it from the queue', async () => {
  const x = await crew();
  x.ca.send(song(V1));
  x.ca.send(song(V2));
  await x.cb.next('music', (m) => m.st.queue.length === 2);
  x.ca.send({ t: 'music.bad', id: 1 });
  x.cb.send({ t: 'music.bad', id: 1 });
  const m = await x.cb.next('music', (mm) => mm.skip === 1);
  expect(m.st.cur).toBe(2);
  expect(m.st.queue.map((t) => t.id)).toEqual([2]);
  await sleep(150);
  expect(x.cb.msgs.filter((mm) => mm.t === 'music' && mm.skip)).toHaveLength(0);
});

it('answers a full queue with an error to the one who asked', async () => {
  const x = await crew();
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(x.house.id)), (_o, state) => {
    const queue = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      vid: `aaaaaaaa${String(i).padStart(3, '0')}`,
      title: `เพลง ${i}`,
      channel: '',
      uid: x.a.uid,
      name: 'ต้น',
    }));
    const st: MusicState = {
      queue,
      cur: 1,
      playing: true,
      pos: 0,
      at: Date.now(),
      shuffle: false,
      repeat: false,
      seq: 100,
      done: [],
    };
    state.storage.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('music', ?)", JSON.stringify(st));
  });
  x.cb.send(song(V1));
  expect((await x.cb.next('error')).code).toBe('music_full');
});

it('rejects a bad video id or a missing title', async () => {
  const x = await crew();
  x.ca.send({ ...song('nope') });
  expect((await x.ca.next('error')).code).toBe('bad_message');
  x.ca.send({ ...song(V1, '') });
  expect((await x.ca.next('error')).code).toBe('bad_message');
});

it('lists who listens, and the song clock stands still while nobody does', async () => {
  const x = await crew();
  x.ca.send(song(V1));
  const first = await x.cb.next('music');
  // nobody listens yet: the position does not move on
  await sleep(300);
  expect(musicPos(first.st, Date.now(), false)).toBe(0);
  x.cb.send({ t: 'music.listen', on: true });
  const who = await x.ca.next('music.who');
  expect(who.uids).toEqual([x.b.uid]);
  // first listener: the clock is rebased to now (the idle stretch is not counted)
  const rebased = await x.ca.next('music', (m) => m.st.at > first.st.at);
  expect(rebased.st.pos).toBe(0);
  x.ca.send({ t: 'music.listen', on: true });
  expect((await x.cb.next('music.who', (m) => m.uids.length === 2)).uids.sort()).toEqual([x.a.uid, x.b.uid].sort());
  x.cb.send({ t: 'music.listen', on: false });
  expect((await x.ca.next('music.who', (m) => m.uids.length === 1)).uids).toEqual([x.a.uid]);
  // the last one leaves by closing the page: the clock is rebased again and the list empties
  x.ca.ws.close();
  expect((await x.cb.next('music.who', (m) => m.uids.length === 0)).uids).toEqual([]);
  const stopped = await x.cb.next('music', (m) => m.st.at > rebased.st.at);
  expect(stopped.st.playing).toBe(true);
  const late = await connect<M>(x.path, x.b.cookie);
  expect((await late.next('welcome')).musicWho).toEqual([]);
});

it('keeps a song a member queued after they leave and erase their things, without their name', async () => {
  const x = await crew();
  x.cb.send(song(V1));
  await x.ca.next('music');
  const res = await api(`/api/houses/${x.house.id}/forget-me`, { method: 'POST', body: {}, cookie: x.b.cookie });
  expect(res.status).toBe(200);
  const m = await x.ca.next('music');
  expect(m.st.queue[0]).toMatchObject({ vid: V1, uid: '', name: '' });
});

// ---- the HTTP side: lookup and search ----
afterEach(() => vi.restoreAllMocks());

it('turns a pasted link into a song through oEmbed, and says so when the video is not available', async () => {
  const seen: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    seen.push(url);
    return url.includes(V1)
      ? Response.json({ title: 'ลูกทุ่งคนยาก &amp; เพื่อน\n', author_name: 'GMM Grammy' })
      : Response.json({}, { status: 401 });
  });
  const r = await lookupVideo({} as Env, V1);
  expect(r).toEqual({ vid: V1, title: 'ลูกทุ่งคนยาก & เพื่อน', channel: 'GMM Grammy' });
  expect(seen[0]).toContain('https://www.youtube.com/oembed');
  expect(await lookupVideo({} as Env, V2)).toBeNull();
  expect(await lookupVideo({} as Env, 'bad id')).toBeNull();
});

it('reports YouTube being down apart from a missing video', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  expect(await lookupVideo({} as Env, V1)).toBe(DOWN);
  expect(await searchVideos({ YOUTUBE_API_KEY: 'k' } as Env, 'x')).toBe(DOWN);
});

it('searches embeddable videos with the key, adds lengths, and drops what is not a valid id', async () => {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    urls.push(url.toString());
    if (url.pathname.endsWith('/search'))
      return Response.json({
        items: [
          { id: { videoId: V1 }, snippet: { title: 'ดอกหญ้า &#39;ในป่าปูน&#39;', channelTitle: 'GMM' } },
          { id: { videoId: 'bad' }, snippet: { title: 'x', channelTitle: 'y' } },
          { id: { videoId: V2 }, snippet: { title: 'เพลงสอง', channelTitle: 'ช่อง' } },
        ],
      });
    return Response.json({ items: [{ id: V1, contentDetails: { duration: 'PT1H2M11S' } }] });
  });
  const r = await searchVideos({ YOUTUBE_API_KEY: 'secret-key' } as Env, 'ต่าย อรทัย');
  expect(r).toEqual([
    { vid: V1, title: "ดอกหญ้า 'ในป่าปูน'", channel: 'GMM', dur: 3731 },
    { vid: V2, title: 'เพลงสอง', channel: 'ช่อง' },
  ]);
  const s = new URL(urls[0]!);
  expect(s.searchParams.get('type')).toBe('video');
  expect(s.searchParams.get('videoEmbeddable')).toBe('true');
  expect(s.searchParams.get('maxResults')).toBe('8');
  expect(s.searchParams.get('q')).toBe('ต่าย อรทัย');
});

it('reads lengths and entities', () => {
  expect(isoSeconds('PT4M31S')).toBe(271);
  expect(isoSeconds('PT45S')).toBe(45);
  expect(isoSeconds('P0D')).toBe(0);
  expect(decodeEntities('a &amp; b &lt;i&gt; &#x41; &#66; &nope;')).toBe('a & b <i> A B &nope;');
});

it('answers the lookup endpoint for members only, and refuses a bad id', async () => {
  const x = await crew();
  const out = await signup('คนนอก');
  expect((await api(`/api/houses/${x.house.id}/music/lookup?v=${V1}`, { cookie: out.cookie })).status).toBe(403);
  expect((await api(`/api/houses/${x.house.id}/music/lookup?v=nope`, { cookie: x.a.cookie })).status).toBe(400);
  expect((await api(`/api/houses/${x.house.id}/music/lookup`, { cookie: x.a.cookie })).status).toBe(400);
});

it('says search is off without a key, and answers no results', async () => {
  const x = await crew();
  const r = await json<{ on: boolean; results: unknown[] }>(
    api(`/api/houses/${x.house.id}/music/search?q=${encodeURIComponent('ต่าย')}`, { cookie: x.a.cookie }),
  );
  expect(r).toEqual({ on: false, results: [] });
  expect((await api(`/api/houses/${x.house.id}/music/search`, { cookie: x.b.cookie })).status).toBe(200);
});

it('bounds search results even when the provider ignores maxResults and skips malformed rows', async () => {
  const result = (videoId: unknown) => ({ id: { videoId }, snippet: { title: 'เพลง' } });
  const ids = Array.from({ length: 12 }, (_, n) => String(n).padStart(11, '0'));
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ items: [null, result(12345678901), ...ids.map(result)] }))
    .mockResolvedValueOnce(Response.json({ items: [null, { id: ids[0], contentDetails: { duration: 'PT1M' } }] }));
  const found = await searchVideos({ YOUTUBE_API_KEY: 'test' } as Env, 'query');
  expect(found).toHaveLength(8);
  expect(found[0]).toMatchObject({ vid: ids[0], dur: 60 });
  expect(new URL(String(fetch.mock.calls[1]![0])).searchParams.get('id')).toBe(ids.slice(0, 8).join(','));
});

const PL = 'PLabcdefghij_-KLMN12';
const item = (vid: string, title: string, owner = 'ช่อง') => ({
  snippet: { title, videoOwnerChannelTitle: owner, resourceId: { videoId: vid } },
});

it('reads a playlist: pages, titles, lengths, and leaves out private, deleted and not-embeddable videos', async () => {
  const urls: URL[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    urls.push(url);
    if (url.pathname.endsWith('/playlistItems')) {
      return url.searchParams.get('pageToken')
        ? Response.json({ items: [item(V3, 'เพลงสาม')], pageInfo: { totalResults: 4 } })
        : Response.json({
            items: [
              item(V1, 'เพลง &amp; หนึ่ง'),
              item('aaaaaaaaaa4', 'Private video'),
              item('aaaaaaaaaa5', 'Deleted video'),
              item('bad', 'bad id'),
              item(V2, 'ห้ามฝัง'),
            ],
            nextPageToken: 'next',
            pageInfo: { totalResults: 4 },
          });
    }
    return Response.json({
      items: [
        { id: V1, contentDetails: { duration: 'PT3M' }, status: { embeddable: true } },
        { id: V2, contentDetails: { duration: 'PT2M' }, status: { embeddable: false } },
        { id: V3, contentDetails: { duration: 'PT1M5S' }, status: { embeddable: true } },
      ],
    });
  });
  const r = await playlistVideos({ YOUTUBE_API_KEY: 'secret-key' } as Env, PL);
  expect(r).toEqual({
    total: 4,
    videos: [
      { vid: V1, title: 'เพลง & หนึ่ง', channel: 'ช่อง', dur: 180 },
      { vid: V3, title: 'เพลงสาม', channel: 'ช่อง', dur: 65 },
    ],
  });
  const first = urls[0]!;
  expect(first.searchParams.get('playlistId')).toBe(PL);
  expect(first.searchParams.get('maxResults')).toBe('50');
  expect(urls[1]!.searchParams.get('pageToken')).toBe('next');
});

it('stops reading a long playlist once the queue could not take more', async () => {
  const calls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    calls.push(url.pathname);
    if (url.pathname.endsWith('/playlistItems'))
      return Response.json({
        items: Array.from({ length: 50 }, (_, i) => item(`v${String(calls.length * 100 + i).padStart(10, '0')}`, 'x')),
        nextPageToken: 'more',
        pageInfo: { totalResults: 5000 },
      });
    return Response.json({ items: [] });
  });
  const r = await playlistVideos({ YOUTUBE_API_KEY: 'k' } as Env, PL, 60);
  expect(r).not.toBe(DOWN);
  expect(calls.filter((c) => c.endsWith('/playlistItems'))).toHaveLength(2);
});

it('tells a missing or private playlist from YouTube being down', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch');
  fetch.mockResolvedValueOnce(Response.json({ error: {} }, { status: 404 }));
  expect(await playlistVideos({ YOUTUBE_API_KEY: 'k' } as Env, PL)).toBeNull();
  fetch.mockResolvedValueOnce(Response.json({ error: {} }, { status: 403 }));
  expect(await playlistVideos({ YOUTUBE_API_KEY: 'k' } as Env, PL)).toBeNull();
  fetch.mockResolvedValueOnce(Response.json({ error: {} }, { status: 500 }));
  expect(await playlistVideos({ YOUTUBE_API_KEY: 'k' } as Env, PL)).toBe(DOWN);
  fetch.mockRejectedValueOnce(new Error('offline'));
  expect(await playlistVideos({ YOUTUBE_API_KEY: 'k' } as Env, PL)).toBe(DOWN);
  expect(await playlistVideos({} as Env, PL)).toBe(DOWN);
});

it('keeps a playlist whose lengths cannot be read', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    return url.pathname.endsWith('/playlistItems')
      ? Response.json({ items: [item(V1, 'เพลงหนึ่ง')] })
      : Response.json({}, { status: 500 });
  });
  expect(await playlistVideos({ YOUTUBE_API_KEY: 'k' } as Env, PL)).toEqual({
    total: 0,
    videos: [{ vid: V1, title: 'เพลงหนึ่ง', channel: 'ช่อง' }],
  });
});

it('answers the playlist endpoint for members only, and refuses a bad id', async () => {
  const x = await crew();
  const out = await signup('คนนอก');
  expect((await api(`/api/houses/${x.house.id}/music/playlist?list=${PL}`, { cookie: out.cookie })).status).toBe(403);
  expect((await api(`/api/houses/${x.house.id}/music/playlist?list=no`, { cookie: x.a.cookie })).status).toBe(400);
  expect((await api(`/api/houses/${x.house.id}/music/playlist`, { cookie: x.a.cookie })).status).toBe(400);
  // no key in the tests: YouTube "cannot be asked"
  expect((await api(`/api/houses/${x.house.id}/music/playlist?list=${PL}`, { cookie: x.a.cookie })).status).toBe(502);
});

it('adds a playlist of songs at once and starts the first, telling the others, as many as fit', async () => {
  const x = await crew();
  const songs = Array.from({ length: 5 }, (_, i) => ({
    vid: `aaaaaaaa${String(i).padStart(3, '0')}`,
    title: `เพลง ${i + 1}`,
    channel: 'ช่อง',
    dur: 100 + i,
  }));
  x.ca.send({ t: 'music.addMany', songs });
  for (const c of [x.ca, x.cb]) {
    const m = await latest(c, (m) => m.st.queue.length === 5);
    expect(m.st.queue.map((t) => t.title)).toEqual(songs.map((s) => s.title));
    expect(m.st.queue.every((t) => t.uid === x.a.uid && t.name === 'ต้น')).toBe(true);
    expect(m.st.cur).toBe(m.st.queue[0]!.id);
    expect(m.st.queue[2]!.dur).toBe(102);
  }
  // and only what the queue has room for goes in; with no room at all it says so
  const batch = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      vid: `bbbbbb${String(from + i).padStart(5, '0')}`,
      title: 'ก',
      channel: '',
    }));
  // the five above and 85 more make 90
  for (let at = 0; at < 85; at += 20) x.ca.send({ t: 'music.addMany', songs: batch(at, Math.min(20, 85 - at)) });
  await latest(x.ca, (m) => m.st.queue.length === 90);
  x.ca.send({ t: 'music.addMany', songs: batch(1000, 20) });
  expect((await latest(x.ca, (m) => m.st.queue.length === 100)).st.queue).toHaveLength(100);
  x.ca.send({ t: 'music.addMany', songs: batch(2000, 5) });
  expect((await x.ca.next('error')).code).toBe('music_full');
});
