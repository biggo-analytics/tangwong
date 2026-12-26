import { type DummyState, findKnock, type KnockPlan, RANK_LABELS, SUIT_CODES } from '@tangwong/games';
import { compileBrowserWasm } from '../../lib/browser-wasm';
import type { HintKernels } from '../../lib/generated/hint';
import hintUrl from '../../lib/generated/hint.wasm?url';

let active: HintKernels | undefined;
let loading: Promise<void> | undefined;

/** Only a seated player needs the hint. Never wait for a download during a turn. */
export function prepareHint() {
  loading ??= compileBrowserWasm(hintUrl)
    .then((module) => {
      const api = new WebAssembly.Instance(module).exports as unknown as HintKernels;
      if (typeof api.dummy_hint === 'function') active = api;
    })
    .catch(() => {
      // Stay on the reference solver in this tab if the asset is missing or blocked.
    });
  return loading;
}

const codes = Array.from({ length: 60 }, (_, i) => {
  const rank = i >> 2;
  return RANK_LABELS[rank === 14 ? 1 : rank]! + SUIT_CODES[i & 3]!;
});
const ids = new Map(codes.map((c, i) => [c, i]));

/** undefined asks for a reference retry. null is a valid, completed search with no solution. */
export function compiledHint(api: HintKernels, s: DummyState, seat: number): KnockPlan | null | undefined {
  const player = s.seats[seat];
  if (!player || s.phase !== 'play' || s.turn !== seat) return null;
  const base = api.buffer_ptr();
  const scratch = () => new Uint8Array(api.memory.buffer, base, 256);
  try {
    const input = scratch();
    let pos = 0;
    input[pos++] = player.hand.length;
    for (const c of player.hand) input[pos++] = ids.get(c) ?? 0;
    input[pos++] = s.pile.length;
    for (const x of s.pile) input[pos++] = ids.get(x.c) ?? 0;
    for (const m of s.melds) {
      input[pos++] = m.cards.length;
      for (const c of m.cards) input[pos++] = ids.get(c) ?? 0;
    }
    input[pos++] = 0;
    const size = api.dummy_hint(pos, Number(s.step === 'play'));
    const out = scratch().subarray(0, size);
    if (size === 1 && out[0] === 0) return null;
    if (out[0] !== 1) return undefined;
    let i = 1;
    const read = () => codes[out[i++]!]!;
    const list = () => Array.from({ length: out[i++]! }, read);
    const last = read();
    const at = out[i++]!;
    const pick = at === 255 ? undefined : { at, with: list() };
    const melds = Array.from({ length: out[i++]! }, list);
    const layoffs = Array.from({ length: out[i++]! }, () => ({ meld: out[i++]!, cards: list() }));
    if (i !== size) return undefined;
    return { ...(pick ? { pick } : {}), melds, layoffs, last };
  } finally {
    // A search can grow memory, detaching the original view.
    scratch().fill(0);
  }
}

export function knockHint(s: DummyState, seat: number): KnockPlan | null {
  if (active) {
    try {
      const plan = compiledHint(active, s, seat);
      if (plan !== undefined) return plan;
    } catch {
      active = undefined;
    }
  }
  return findKnock(s, seat);
}
