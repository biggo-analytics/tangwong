import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyDummy,
  code,
  createDummy,
  type DummyAction,
  type DummyState,
  type DummyView,
  dummyBotStep,
  findKnock,
  freshDeck,
  seededRng,
  stateFromView,
  viewDummy,
} from '@tangwong/games';
import { expect, it, vi } from 'vitest';
import { compiledHint, knockHint, prepareHint } from '../src/games/dummy/hint';
import type { HintKernels } from '../src/lib/generated/hint';

const binary = readFileSync(join(__dirname, '../src/lib/generated/hint.wasm'));
const api = new WebAssembly.Instance(new WebAssembly.Module(binary)).exports as unknown as HintKernels;

function game(n: number, seed: number) {
  const ctx = { rng: seededRng(seed), now: 1000 };
  let s = createDummy();
  const step = (a: DummyAction) => {
    const r = applyDummy(s, a, ctx);
    if (!r.ok) throw Error(r.code);
    s = r.state;
  };
  for (let i = 0; i < n; i++)
    step({ t: 'sit', seat: i, id: `p${i}`, name: `P${i}`, bot: (['easy', 'bold', 'hard'] as const)[(i + seed) % 3]! });
  step({ t: 'start', id: 'p0' });
  return { state: () => s, step, ctx };
}
function seeded(n: number) {
  const views: DummyView[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    const g = game(n, seed);
    while (g.state().phase === 'play') {
      const s = g.state();
      const id = s.seats[s.turn!]!.id;
      views.push(viewDummy(s, id));
      const move = dummyBotStep(s, g.ctx);
      if (!move) throw Error('no action');
      g.step(move);
    }
  }
  return views;
}
// Stress only: 11-card hand, 8 pile cards, many overlapping sets/runs but two unmatched high cards.
// Allocate all 52 distinct cards, as in a two-seat game after seven draws/discards.
function heavy() {
  const base = game(2, 1).state();
  const hand = '2S 2H 2D 3S 3H 3D 4S 4H 4D QH AS'.split(' ');
  const pile = '2C 3C 4C 5C 5D 5H 5S 6S'.split(' ');
  const rest = freshDeck()
    .map(code)
    .filter((c) => !hand.includes(c) && !pile.includes(c));
  if (rest.length !== 33) throw Error('bad fixture');
  const s: DummyState = {
    ...base,
    turn: 1,
    turnNo: 7,
    step: 'take',
    stock: rest.slice(11),
    seats: base.seats.map((x, i) => x && { ...x, hand: i === 1 ? hand : rest.slice(0, 11) }),
    head: pile[0]!,
    pile: pile.map((c, i) => ({ c, by: i === 0 ? -1 : (i - 1) % 2, open: true, mi: false })),
  };
  return viewDummy(s, 'p1');
}

it('matches the reference plan from the public view throughout complete seeded hands', () => {
  const views = [2, 3, 4].flatMap(seeded);
  let plans = 0;
  for (const view of [...views, heavy()]) {
    const state = stateFromView(view);
    const plan = compiledHint(api, state, view.you!);
    expect(plan).toEqual(findKnock(state, view.you!, 8));
    if (plan) plans++;
  }
  expect(plans).toBeGreaterThan(0);
  expect(views.length).toBeGreaterThan(800);
}, 30000);

it('checks the eighth pile position and clears the scratch area, including on invalid input', () => {
  const view = heavy();
  const state = stateFromView(view);
  const seat = view.you!;
  state.pile = '2D 5C 6C 7C 8C 9C 10C JC'.split(' ').map((c, i) => ({ ...state.pile[i]!, c }));
  state.seats[seat]!.hand = ['2S', '2H', 'AS'];
  const expected = findKnock(state, seat);
  expect(expected?.pick?.at).toBe(0);
  expect(findKnock(state, seat, 7)).toBeNull();
  for (const step of ['take', 'last'] as const) {
    state.step = step;
    expect(compiledHint(api, state, seat)).toEqual(expected);
  }
  expect(compiledHint(api, state, 0)).toBeNull();
  const clean = () => new Uint8Array(api.memory.buffer, api.buffer_ptr(), 256).every((x) => x === 0);
  expect(clean()).toBe(true);
  state.seats[seat]!.hand.push('AS');
  expect(compiledHint(api, state, seat)).toBeUndefined();
  expect(clean()).toBe(true);
});

it('uses the reference while cold or offline, with at most one download per tab', async () => {
  const view = heavy();
  const state = stateFromView(view);
  const expected = findKnock(state, view.you!);
  const fetch = vi.fn().mockRejectedValue(new Error('offline'));
  vi.stubGlobal('fetch', fetch);
  try {
    expect(knockHint(state, view.you!)).toEqual(expected);
    expect(fetch).not.toHaveBeenCalled();
    await Promise.all([prepareHint(), prepareHint()]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(knockHint(state, view.you!)).toEqual(expected);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('installs the standalone solver once, with the same output after a memory growth', async () => {
  vi.resetModules();
  const { prepareHint, knockHint } = await import('../src/games/dummy/hint');
  const fetch = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => Uint8Array.from(binary).buffer });
  vi.stubGlobal('fetch', fetch);
  try {
    const view = heavy();
    const state = stateFromView(view);
    const seat = view.you!;
    state.step = 'play';
    state.seats[seat]!.hand = ['8S', '9S', '10S', 'AH'];
    const expected = findKnock(state, seat);
    expect(expected?.last).toBe('AH');
    await prepareHint();
    expect(fetch).toHaveBeenCalledOnce();
    expect(knockHint(state, seat)).toEqual(expected);
    const grow = {
      ...api,
      dummy_hint(size: number, step: number) {
        api.memory.grow(1);
        return api.dummy_hint(size, step);
      },
    };
    expect(compiledHint(grow, state, seat)).toEqual(expected);
    expect(new Uint8Array(api.memory.buffer, api.buffer_ptr(), 256).every((x) => x === 0)).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
