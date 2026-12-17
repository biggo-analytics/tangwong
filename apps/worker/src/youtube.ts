import { MUSIC_CHANNEL_MAX, MUSIC_MAX_QUEUE, MUSIC_TITLE_MAX, type MusicVideo, VIDEO_ID } from '@tangwong/protocol';
import { providerJson } from './upstream';

/** What the house needs to queue a song. */
type VideoInfo = MusicVideo;

/** A source that could not be asked (network, quota): not the same as "no such video". */
export const DOWN = 'down' as const;

const SEARCH_MAX = 8;

/** Search needs a YouTube Data API key; e2e swaps the whole thing for fixed answers (see env.d.ts). */
export const searchEnabled = (env: Env) => Boolean(env.YOUTUBE_API_KEY) || Boolean(env.E2E_FAKE_YOUTUBE);

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
/** The Data API returns titles with HTML entities ("&amp;", "&#39;"). */
export const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isInteger(n) && n > 31 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** Text from outside, made safe for the queue: no control characters, one line, cut to length. */
const clean = (s: unknown, max: number) =>
  typeof s === 'string'
    ? decodeEntities(s)
        .replace(/\p{Cc}/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/** "PT1H2M11S" to seconds (0 for anything else, a live stream's "P0D" included). */
export function isoSeconds(iso: string): number {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

const getJson = (url: string) => providerJson(url, { headers: { Accept: 'application/json' } });

/**
 * Title and channel of a video through YouTube's oEmbed (no key needed). null: no such video, or the owner does not
 * let it play outside YouTube (oEmbed answers 401 then).
 */
export async function lookupVideo(env: Env, vid: string): Promise<VideoInfo | null | typeof DOWN> {
  if (!VIDEO_ID.test(vid)) return null;
  if (env.E2E_FAKE_YOUTUBE) return { vid, title: `เพลงทดสอบ ${vid}`, channel: 'ช่องทดสอบ' };
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}`;
    const { status, data } = await getJson(url);
    if (status === 401 || status === 403 || status === 404) return null;
    const o = data as { title?: unknown; author_name?: unknown } | null;
    if (status !== 200 || !o) return DOWN;
    const title = clean(o.title, MUSIC_TITLE_MAX);
    return title ? { vid, title, channel: clean(o.author_name, MUSIC_CHANNEL_MAX) } : DOWN;
  } catch {
    return DOWN;
  }
}

/** Songs that match some words: Data API v3 search (embeddable videos only), lengths from one videos call. */
export async function searchVideos(env: Env, q: string): Promise<VideoInfo[] | typeof DOWN> {
  if (env.E2E_FAKE_YOUTUBE)
    return [1, 2, 3].map((n) => ({
      vid: `fakeVideo0${n}`,
      title: `${q} เพลงที่ ${n}`,
      channel: 'ช่องทดสอบ',
      dur: 180 + n * 31,
    }));
  const key = env.YOUTUBE_API_KEY;
  if (!key) return DOWN;
  try {
    const search = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: String(SEARCH_MAX),
      q,
      key,
    });
    const found = await getJson(`https://www.googleapis.com/youtube/v3/search?${search}`);
    const items = (found.data as { items?: { id?: { videoId?: string }; snippet?: Record<string, unknown> }[] } | null)
      ?.items;
    if (found.status !== 200 || !Array.isArray(items)) return DOWN;
    const out: VideoInfo[] = [];
    for (const it of items) {
      if (out.length === SEARCH_MAX) break;
      const vid = it?.id?.videoId;
      const title = clean(it?.snippet?.title, MUSIC_TITLE_MAX);
      if (typeof vid === 'string' && VIDEO_ID.test(vid) && title)
        out.push({ vid, title, channel: clean(it.snippet?.channelTitle, MUSIC_CHANNEL_MAX) });
    }
    if (out.length === 0) return out;
    // lengths are a nicety: a failed call just leaves them out
    try {
      const det = new URLSearchParams({ part: 'contentDetails', id: out.map((o) => o.vid).join(','), key });
      const r = await getJson(`https://www.googleapis.com/youtube/v3/videos?${det}`);
      const list = (r.data as { items?: { id?: string; contentDetails?: { duration?: string } }[] } | null)?.items;
      if (r.status === 200 && Array.isArray(list))
        for (const d of list) {
          const duration = d?.contentDetails?.duration;
          if (typeof duration !== 'string') continue;
          const secs = isoSeconds(duration);
          const hit = out.find((o) => o.vid === d.id);
          if (hit && Number.isSafeInteger(secs) && secs > 0) hit.dur = secs;
        }
    } catch {
      // no lengths
    }
    return out;
  } catch {
    return DOWN;
  }
}

/** A playlist: the Data API gives its items 50 at a time, a page costs one quota unit. */
const PLAYLIST_PAGE = 50;

/**
 * The songs of a playlist (the first `max`, in order), through the Data API key the house already uses for search, at
 * about 1 quota unit a page (a search costs 100). Videos that are private, deleted or not allowed to play outside
 * YouTube are left out. null: no such playlist, or it is private (and a "mix", which YouTube makes up per viewer, has no
 * items to read). e2e: `PLfake<N>` is a playlist of N songs, anything starting `PLprivate` is not there.
 */
export async function playlistVideos(
  env: Env,
  list: string,
  max = MUSIC_MAX_QUEUE,
): Promise<{ videos: VideoInfo[]; total: number } | null | typeof DOWN> {
  if (env.E2E_FAKE_YOUTUBE) {
    if (list.startsWith('PLprivate')) return null;
    const n = Math.min(300, Number(/(\d+)$/.exec(list)?.[1] ?? 3));
    const all = Array.from({ length: n }, (_, i) => ({
      vid: `fakePlay${String(i + 1).padStart(3, '0')}`,
      title: `เพลงในรายการ ${i + 1}`,
      channel: 'ช่องทดสอบ',
      dur: 150 + i,
    }));
    return { videos: all.slice(0, max), total: n };
  }
  const key = env.YOUTUBE_API_KEY;
  if (!key) return DOWN;
  try {
    const out: VideoInfo[] = [];
    let total = 0;
    let page = '';
    // a playlist of 5,000 songs would need 100 pages: read only as many as the queue could take
    for (let i = 0; i < Math.ceil(max / PLAYLIST_PAGE) + 1 && out.length < max; i++) {
      const q = new URLSearchParams({
        part: 'snippet',
        maxResults: String(PLAYLIST_PAGE),
        playlistId: list,
        // only what is used: a page with every picture address would be over the size the provider reader accepts
        fields:
          'nextPageToken,pageInfo/totalResults,items/snippet(title,channelTitle,videoOwnerChannelTitle,resourceId/videoId)',
        key,
      });
      if (page) q.set('pageToken', page);
      const r = await getJson(`https://www.googleapis.com/youtube/v3/playlistItems?${q}`);
      if (r.status === 404 || r.status === 403) return null;
      const data = r.data as {
        items?: { snippet?: Record<string, unknown> }[];
        nextPageToken?: string;
        pageInfo?: { totalResults?: number };
      } | null;
      if (r.status !== 200 || !data || !Array.isArray(data.items)) return DOWN;
      total = data.pageInfo?.totalResults ?? total;
      for (const it of data.items) {
        const sn = it?.snippet;
        const res = sn?.resourceId as { videoId?: unknown } | undefined;
        const vid = res?.videoId;
        const title = clean(sn?.title, MUSIC_TITLE_MAX);
        // a deleted or private video keeps its place in the list with a stand-in title
        if (typeof vid !== 'string' || !VIDEO_ID.test(vid) || !title || /^(Private|Deleted) video$/.test(title))
          continue;
        if (out.length < max)
          out.push({ vid, title, channel: clean(sn?.videoOwnerChannelTitle ?? sn?.channelTitle, MUSIC_CHANNEL_MAX) });
      }
      page = data.nextPageToken ?? '';
      if (!page) break;
    }
    if (out.length === 0) return { videos: out, total };
    // lengths, and who may not be played outside YouTube: one call for 50 songs. Failing leaves the list as it is.
    const kept: VideoInfo[] = [];
    try {
      for (let i = 0; i < out.length; i += PLAYLIST_PAGE) {
        const chunk = out.slice(i, i + PLAYLIST_PAGE);
        const det = new URLSearchParams({ part: 'contentDetails,status', id: chunk.map((o) => o.vid).join(','), key });
        const r = await getJson(`https://www.googleapis.com/youtube/v3/videos?${det}`);
        const items = (
          r.data as {
            items?: { id?: string; contentDetails?: { duration?: string }; status?: { embeddable?: boolean } }[];
          } | null
        )?.items;
        if (r.status !== 200 || !Array.isArray(items)) {
          kept.push(...chunk);
          continue;
        }
        const info = new Map(items.map((d) => [d.id, d]));
        for (const o of chunk) {
          const d = info.get(o.vid);
          // not in the answer: private or gone. Present but not embeddable: it could not play here.
          if (!d || d.status?.embeddable === false) continue;
          const secs = typeof d.contentDetails?.duration === 'string' ? isoSeconds(d.contentDetails.duration) : 0;
          kept.push(Number.isSafeInteger(secs) && secs > 0 ? { ...o, dur: secs } : o);
        }
      }
    } catch {
      return { videos: out, total };
    }
    return { videos: kept, total };
  } catch {
    return DOWN;
  }
}
