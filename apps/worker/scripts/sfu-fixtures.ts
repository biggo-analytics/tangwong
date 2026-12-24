import type { SfuKind, SfuSource } from '@tangwong/protocol';

const kinds: SfuKind[] = ['mic', 'cam', 'screen'];

export function subscriptions(peers: number, count: number) {
  const sources: SfuSource[] = Array.from({ length: count }, (_, i) => ({
    sid: 65535 - (i % (peers - 1)),
    kind: kinds[Math.floor(i / (peers - 1))]!,
    rev: 37 + i,
  }));
  const requested = sources.map(({ sid, kind }) => ({ sessionId: `publisher-${sid}`, trackName: kind }));
  const actual = requested.slice().reverse();
  const mids = actual.map((_, i) => String(1000 + i));
  const remove = mids.filter((_, i) => i % 2 === 0).reverse();
  return { sources, requested, actual, mids, remove };
}

type Batch = ReturnType<typeof subscriptions>;

export function previousSubscription({ sources, requested, actual, mids, remove }: Batch) {
  if (new Set(sources.map(({ sid, kind }) => `${sid}/${kind}`)).size !== sources.length) throw Error('duplicate');
  const byName = new Map<string, string>();
  if (requested.length > 1)
    for (let i = 0; i < actual.length; i++) {
      const t = actual[i]!;
      byName.set(`${t.sessionId}/${t.trackName}`, mids[i]!);
    }
  const ordered = requested.length === 1 ? mids : requested.map((t) => byName.get(`${t.sessionId}/${t.trackName}`)!);
  if (new Set(remove).size !== remove.length || !remove.every((mid) => mids.includes(mid))) throw Error('invalid trim');
  return { ordered, retained: mids.filter((mid) => !remove.includes(mid)) };
}

export function indexedSubscription({ sources, requested, actual, mids, remove }: Batch) {
  const keys = new Set<number>();
  const slots = new Map<string, number>();
  const positions = new Uint8Array(3 * requested.length);
  for (let i = 0; i < requested.length; i++) {
    const { sid, kind } = sources[i]!;
    const code = kinds.indexOf(kind);
    keys.add(sid * 4 + code);
    const id = requested[i]!.sessionId;
    const slot = slots.get(id) ?? slots.size;
    if (slot === slots.size) slots.set(id, slot);
    positions[slot * 3 + code] = i + 1;
  }
  if (keys.size !== sources.length) throw Error('duplicate');
  const ordered = new Array<string>(mids.length);
  for (let i = 0; i < actual.length; i++) {
    const { sessionId, trackName } = actual[i]!;
    const key = slots.get(sessionId)! * 3 + kinds.indexOf(trackName);
    const pos = positions[key];
    if (!pos) throw Error('invalid response');
    ordered[pos - 1] = mids[i]!;
    positions[key] = 0;
  }
  const skip = new Set(remove);
  const retained = mids.filter((mid) => !skip.has(mid));
  if (mids.length - retained.length !== remove.length) throw Error('invalid trim');
  return { ordered, retained };
}
