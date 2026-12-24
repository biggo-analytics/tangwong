import { initialSocial } from '@tangwong/protocol';

export function availability(polls: number, slots: number, voters: number) {
  const state = initialSocial();
  state.polls = Array.from({ length: polls }, (_, i) => ({
    id: i + 1,
    name: 'host',
    uid: `p${i}`,
    title: 'time',
    at: 1,
    slots: Array.from({ length: slots }, (_, j) => ({
      time: 200 + 10 * i + j,
      voters: Array.from({ length: voters }, (_, k) => `p${(k + 9 * i + 3 * j) % 160}`),
    })),
  }));
  return state;
}

export function recipients(n: number) {
  return Array.from({ length: n }, (_, i) => ({ p: { uid: `p${i}` } }));
}

/** Repeated times, some identical keys both inside and across sources, exact IDs above 32 bits. */
export function itemSources(n: number, newest: boolean) {
  return [n, Math.ceil(n / 2), Math.ceil(n / 4)].map((size, source) =>
    Array.from({ length: size }, (_, i) => {
      const index = (newest ? size - 1 - i : i) * (1 << source);
      return { at: 1_800_000_000_000 + Math.floor(index / 8), id: 2 ** 40 + Math.floor(index / 2), source, i };
    }),
  );
}
