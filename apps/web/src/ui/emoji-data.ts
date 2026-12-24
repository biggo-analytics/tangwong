import { signal } from '@preact/signals';
import * as v from 'valibot';
import catalogUrl from './emoji-catalog.json?url';

export const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '🔥'];

const categories = v.array(
  v.object({
    id: v.string(),
    label: v.string(),
    icon: v.string(),
    items: v.array(v.tuple([v.string(), v.string()])),
  }),
);

type EmojiCatalog = v.InferOutput<typeof categories>;

export function parseEmojiCatalog(data: unknown): EmojiCatalog {
  if (!v.is(categories, data) || !data.length) throw new Error('Invalid emoji catalog');
  return data;
}

// Share one request between pickers. The service worker caches the hashed asset after its first use.
export const emojiCatalog = signal<EmojiCatalog | null>();
let loading = false;
export async function loadEmoji() {
  if (loading || emojiCatalog.peek()) return;
  loading = true;
  emojiCatalog.value = undefined;
  try {
    const response = await fetch(catalogUrl, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error();
    emojiCatalog.value = parseEmojiCatalog(await response.json());
  } catch {
    emojiCatalog.value = null;
  } finally {
    loading = false;
  }
}

/** Every emoji of the categories that match the words typed (English or Thai), at most `limit`. */
export function searchEmoji(catalog: EmojiCatalog, query: string, limit = 80): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: string[] = [];
  for (const c of catalog)
    for (const [e, k] of c.items) if (!out.includes(e) && words.every((w) => k.includes(w) || e === w)) out.push(e);
  return out.slice(0, limit);
}

/** Put `e` first in a recents list of at most 24. */
export function pushRecent(list: string[], e: string, max = 24): string[] {
  return [e, ...list.filter((x) => x !== e)].slice(0, max);
}
