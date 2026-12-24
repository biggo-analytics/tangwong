// Deterministic inputs and independent reference implementations for workerd and Node.
import { emptyMusic, type MusicState, type Vote } from '@tangwong/protocol';
import { type Counters, WINDOW } from '../src/metrics';
import { baselineLookup, type Highlight } from '../src/reports-rust';

export function excerpts(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    topic: ((i * 13) % 5) - 1,
    at: Math.floor(i / 3),
    text: 'a'.repeat(1 + ((i * 37) % 107)),
  }));
}

export function originalHighlights(clips: Highlight[]) {
  const sorted = [...clips].sort((a, b) => Math.min(80, b.text.length) - Math.min(80, a.text.length));
  const picked = [0, 1, 2, 3].flatMap((topic) => sorted.find((c) => c.topic === topic) ?? []);
  for (const c of sorted) {
    if (picked.length >= 3) break;
    if ((!picked.length || c.topic >= 0) && !picked.includes(c)) picked.push(c);
  }
  return picked.slice(0, 3).sort((a, b) => a.at - b.at);
}

export function historyBins(n: number, every: number) {
  const bins = new Map<number, Counters>();
  for (let i = 0; i < n; i++) {
    if (i % 17 === 4) continue;
    const http = 20 + (i % 37);
    bins.set((n - i) * WINDOW, { http, httpMs: http * (i % every === 0 ? 1200 : 120) });
  }
  return bins;
}

export function adaptiveBaselines(bins: Map<number, Counters>) {
  const lookup = baselineLookup(bins);
  const results = new Map<number, number>();
  for (const [at, { http = 0, httpMs = 0 }] of bins) {
    if (http < 20 || httpMs / http < 500) continue;
    const baseline = lookup(at, httpMs / http);
    if (baseline !== undefined) results.set(at, baseline);
  }
  return results;
}

export function originalBaselines(bins: Map<number, Counters>) {
  const results = new Map<number, number>();
  for (const [at, { http = 0, httpMs = 0 }] of bins) {
    if (http < 20 || httpMs / http < 500) continue;
    let n = 0,
      ms = 0;
    for (let t = at - 12 * WINDOW; t < at; t += WINDOW) {
      n += bins.get(t)?.http ?? 0;
      ms += bins.get(t)?.httpMs ?? 0;
    }
    if (n >= 50 && httpMs / http > (2 * ms) / n) results.set(at, ms / n);
  }
  return results;
}

export function ballots(n: number, options = 10): Extract<Vote, { type: 'choice' }> {
  return {
    type: 'choice',
    id: 1,
    uid: 'owner',
    name: 'Owner',
    title: 'Poll',
    at: 1,
    closeAt: 2,
    closedAt: 2,
    multi: true,
    named: false,
    options: Array.from({ length: options }, (_, i) => ({ id: i + 1, name: String(i + 1) })),
    ballots: Array.from({ length: n }, (_, i) => ({
      uid: `u${i}`,
      name: `p${i}`,
      picks: [...new Set([1 + (i % options), 1 + ((i + 3) % options)])],
    })),
  };
}

export function shuffled(n: number, played: number): MusicState {
  const queue = Array.from({ length: n }, (_, i) => ({
    id: 2 ** 34 + i * 257,
    vid: 'abcdefghijk',
    title: '',
    channel: '',
    uid: 'u',
    name: '',
  }));
  return {
    ...emptyMusic(),
    queue,
    done: queue.slice(0, played).map((t) => t.id),
    cur: queue[played]!.id,
    shuffle: true,
    playing: true,
  };
}
