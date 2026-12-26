import type { MeetView } from '@tangwong/meeting';
import type { TeamView } from '@tangwong/protocol/team';

export type Source = {
  kind: 'งาน' | 'เอกสาร' | 'ประชุม' | 'วิธีแก้ปัญหา' | 'รับเรื่อง' | 'ลิงก์';
  title: string;
  body: string;
  at?: number;
  url?: string;
};
export function sources(view: TeamView, meeting?: MeetView) {
  const docs: Source[] = [];
  const { enabled } = view;
  if (!enabled.includes('search')) return docs;
  if (enabled.includes('work'))
    for (const t of view.tasks) {
      docs.push({
        kind: 'งาน',
        title: t.title,
        body: [t.blocker, t.remaining, t.result, enabled.includes('help') && t.help].filter(Boolean).join('\n'),
        at: t.updated,
        url: t.url,
      });
      for (const entry of t.resolutions ?? [])
        docs.push({ kind: 'วิธีแก้ปัญหา', title: entry.problem, body: [entry.result, t.title].join('\n'), at: entry.at });
    }
  // Whitelist fields, including for an admin whose view also contains private modules.
  for (const e of view.extras.entries) {
    if (!enabled.includes(e.feature)) continue;
    if (e.feature === 'knowledge')
      docs.push({ kind: 'เอกสาร', title: e.title, body: [e.category, e.body].join('\n'), url: e.link, at: e.updated });
    if (e.feature === 'support')
      docs.push({
        kind: 'รับเรื่อง',
        title: e.title,
        body: [e.body, e.reply].filter(Boolean).join('\n'),
        url: e.link,
        at: e.updated,
      });
  }
  if (enabled.includes('room'))
    for (const l of view.links) docs.push({ kind: 'ลิงก์', title: l.title, body: '', url: l.url });
  if (meeting && enabled.includes('meeting') && enabled.includes('work')) {
    for (const u of meeting.updates)
      docs.push({
        kind: 'ประชุม',
        title: `${u.day} · ${u.name}`,
        body: [u.yesterday, u.today, u.blockers].filter(Boolean).join('\n'),
        at: u.at,
      });
    for (const i of [...meeting.agenda, ...meeting.todo])
      docs.push({ kind: 'ประชุม', title: i.text, body: i.who, at: i.at });
    for (const s of meeting.history)
      if (s.blockers.length)
        docs.push({
          kind: 'ประชุม',
          title: `ปัญหาในที่ประชุม · ${s.day}`,
          body: s.blockers.map((b) => b.text).join('\n'),
          at: s.endedAt,
        });
  }
  return docs;
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const normalize = (text: string) => text.normalize('NFC').toLowerCase().trim();
export function tokens(text: string) {
  const input = normalize(text);
  if (!segmenter) return input.match(/[\p{L}\p{N}\p{M}]+/gu)?.slice(0, 160) ?? [];
  const terms: string[] = [];
  for (const part of segmenter.segment(input)) {
    if (part.isWordLike) terms.push(part.segment);
    if (terms.length >= 160) break;
  }
  return terms;
}

/** Build only from the current permitted snapshot. Changing the kind reuses tokenization,
 * but computes frequencies and related terms exclusively within that kind. */
export function prepareSources(docs: Source[]) {
  return docs.map((doc) => {
    const text = normalize(`${doc.title}\n${doc.body}`);
    const words = tokens(text);
    const tf = new Map<string, number>();
    for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1);
    return { doc, text, tf, length: words.length, title: normalize(doc.title) };
  });
}

/** BM25 with pseudo-relevance feedback. Learn related words only from repeated co-occurrences in this view. */
export function indexSources(docs: Source[]) {
  return rankSources(prepareSources(docs));
}

export function rankSources(index: ReturnType<typeof prepareSources>) {
  const df = new Map<string, number>();
  let sum = 0;
  for (const { length, tf } of index) {
    sum += length;
    for (const w of tf.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  }
  const average = sum / index.length || 1;
  const idf = (term: string) => Math.log((index.length + 1) / ((df.get(term) ?? 0) + 0.5));
  return (value: string) => {
    const q = normalize(value).slice(0, 120);
    if (!q) return [];
    const query = new Set(tokens(q));
    const weights = [...query].map((w) => ({ w, weight: idf(w) }));
    const ranked = index.map(({ doc, text, tf, length, title }) => {
      let score = text.includes(q) ? (title.includes(q) ? 8 : 4) : 0;
      for (const { w, weight } of weights) {
        const freq = tf.get(w) ?? 0;
        if (freq) score += (weight * freq * 2.2) / (freq + 1.2 * (0.25 + (0.75 * length) / average));
      }
      return { doc, tf, score, related: '' };
    });
    const order = (a: (typeof ranked)[number], b: (typeof ranked)[number]) =>
      b.score - a.score || (b.doc.at ?? 0) - (a.doc.at ?? 0);
    const direct = ranked.filter((r) => r.score > 0).sort(order);
    const co = new Map<string, number>();
    for (const hit of direct.slice(0, 5)) {
      for (const w of hit.tf.keys()) if (w.length >= 3 && !query.has(w)) co.set(w, (co.get(w) ?? 0) + 1);
    }
    const expansion = [...co]
      .filter(([w, n]) => n >= 2 && (df.get(w) ?? 0) <= index.length * 0.6)
      .sort(([a, n], [b, m]) => m * idf(b) - n * idf(a))
      .slice(0, 4);
    const similar = [];
    if (expansion.length)
      for (const row of ranked) {
        if (row.score > 0) continue;
        const words = expansion.filter(([w]) => row.tf.has(w)).map(([w]) => w);
        if (words.length) similar.push({ ...row, related: words.join(' · '), score: words.length });
      }
    return [...direct, ...similar.sort(order)].map(({ doc, related }) => {
      // Only snippets actually displayed on this page should split and normalize their bodies.
      let snippet: string | undefined;
      return {
        doc,
        related,
        get extract() {
          if (snippet !== undefined) return snippet;
          const lines = doc.body.split('\n');
          const line =
            lines.find((l) => normalize(l).includes(q)) ??
            lines.find((l) => {
              const text = normalize(l);
              return weights.some(({ w }) => text.includes(w));
            }) ??
            lines[0] ??
            '';
          const start = Math.max(0, normalize(line).indexOf(q) - 45);
          snippet = (start ? '…' : '') + line.slice(start, start + 150) + (line.length > start + 150 ? '…' : '');
          return snippet;
        },
      };
    });
  };
}
