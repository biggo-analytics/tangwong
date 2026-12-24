import type { Look } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHARS } from '../src/art/chars';
import { DECOR_BY_ID } from '../src/art/decor';
import { drawPlaceIcon, LONG_HAIR_GROUPS, placeCard, ROLE_LOOK, spyCard } from '../src/art/spy-looks';
import { buildScene, loadSpyArt, SCENES } from '../src/art/spy-scenes';
import { GameCard } from '../src/games/spy/cards';
import { ctxOf, usePixelCanvas } from './pixel-canvas';

/*
 * The หาสายลับ cards a player is dealt: which scene is built for whom (and kept), and the little icon of a place. The
 * scene drawing itself (spy-scenes.ts) and the atlas loading are stood in for: here only what is asked of them matters.
 */

const atlas = { complete: true, naturalWidth: 1024, naturalHeight: 2048 } as unknown as HTMLImageElement;

vi.mock('../src/art/spy-scenes', async (real) => ({
  ...(await real<typeof import('../src/art/spy-scenes')>()),
  loadSpyArt: vi.fn(() => Promise.resolve()),
  buildScene: vi.fn((name: string) => {
    const c = document.createElement('canvas');
    c.dataset.scene = name;
    return c;
  }),
  atlases: () => ({ decor: atlas, rooms: atlas }),
}));

const look = (lz: { body: number; eyes: number; outfit: number; hair: number; acc: number }): Look => ({
  skin: 1,
  hair: 2,
  style: 'bob',
  shirt: 3,
  pattern: 'stripe',
  lz,
});
const LONG = CHARS.hair.findIndex((h) => LONG_HAIR_GROUPS.has(h.g ?? 0));
const SHORT = CHARS.hair.findIndex((h) => !LONG_HAIR_GROUPS.has(h.g ?? 0));

afterEach(() => vi.clearAllMocks());

describe('the place card', () => {
  it('builds the place with the player in the role clothes once the art is in', async () => {
    const me = look({ body: 4, eyes: 3, outfit: 9, hair: SHORT, acc: 12 });
    const cv = await placeCard('hospital', 0, me);
    expect(loadSpyArt).toHaveBeenCalledOnce();
    expect(buildScene).toHaveBeenCalledExactlyOnceWith('hospital', SCENES.hospital, {
      body: 4,
      eyes: 3,
      hair: SHORT,
      outfit: ROLE_LOOK.hospital![0]![0],
      acc: ROLE_LOOK.hospital![0]![1],
    });
    expect(cv.dataset.scene).toBe('hospital');
  });

  it('keeps each card, so the same player in the same clothes is not drawn twice', async () => {
    const me = look({ body: 1, eyes: 1, outfit: 5, hair: SHORT, acc: -1 });
    const a = placeCard('school', 1, me);
    expect(placeCard('school', 1, me)).toBe(a);
    // a role with nothing to wear looks the same as another such role: still the same card
    expect(ROLE_LOOK.school![5]).toEqual([-1, -1]);
    expect(placeCard('school', 5, me)).toBe(a);
    await a;
    expect(buildScene).toHaveBeenCalledOnce();
    // another role with other clothes, or another face, is a card of its own
    await placeCard('school', 0, me);
    await placeCard('school', 1, look({ body: 1, eyes: 2, outfit: 5, hair: SHORT, acc: -1 }));
    expect(buildScene).toHaveBeenCalledTimes(3);
  });

  it('puts long hair in the bride’s wedding and the rest in the groom’s', async () => {
    await placeCard('wedding', 2, look({ body: 1, eyes: 1, outfit: 5, hair: LONG, acc: -1 }));
    await placeCard('wedding', 2, look({ body: 1, eyes: 1, outfit: 5, hair: SHORT, acc: -1 }));
    expect(vi.mocked(buildScene).mock.calls.map((c) => [c[0], c[1]])).toEqual([
      ['wedding', SCENES.wedding],
      ['wedding-m', SCENES['wedding-m']],
    ]);
  });

  it('fails for a place that has no scene, without loading any art', async () => {
    const p = placeCard('moon', 0, null);
    await expect(p).rejects.toThrow('no scene moon');
    expect(placeCard('moon', 0, null)).toBe(p);
    expect(loadSpyArt).not.toHaveBeenCalled();
  });

  it('shares a failed request, then retries the same place and caches its picture', async () => {
    vi.mocked(loadSpyArt).mockRejectedValueOnce(new Error('rooms atlas missing'));
    const me = look({ body: 2, eyes: 2, outfit: 2, hair: SHORT, acc: -1 });
    const failed = placeCard('bank', 1, me);
    expect(placeCard('bank', 1, me)).toBe(failed);
    await expect(failed).rejects.toThrow('rooms atlas missing');
    expect(buildScene).not.toHaveBeenCalled();
    const retry = placeCard('bank', 1, me);
    expect((await retry).dataset.scene).toBe('bank');
    expect(placeCard('bank', 1, me)).toBe(retry);
    expect(loadSpyArt).toHaveBeenCalledTimes(2);
    expect(buildScene).toHaveBeenCalledOnce();
  });
});

describe('the spy card', () => {
  it('retries missing art, builds the dim room once and hands out the same picture after', async () => {
    vi.mocked(loadSpyArt).mockRejectedValueOnce(new Error('missing sheet'));
    await expect(spyCard()).rejects.toThrow('missing sheet');
    const a = spyCard();
    expect(spyCard()).toBe(a);
    expect((await a).dataset.scene).toBe('spy');
    expect(buildScene).toHaveBeenCalledExactlyOnceWith('spy', SCENES.spy);
  });
});

it('keeps the written role during an outage, retries on reveal and clears the secret even if the back fails', async () => {
  const host = document.createElement('div');
  const place = { id: 'cafe', name: 'คาเฟ่', role: 'บาริสต้า', roleIndex: 0 };
  const toggle = () =>
    act(() => {
      host.querySelector('.gc-btn')!.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', bubbles: true }));
    });
  usePixelCanvas();
  const load = vi.mocked(loadSpyArt);
  try {
    load.mockRejectedValue(new Error('offline'));
    await act(() => render(h(GameCard, { place, look: null }), host));
    const scene = host.querySelector<HTMLCanvasElement>('.spy-scene')!;
    expect(scene.dataset.ready).toBe('0');
    expect(host.textContent).toContain(place.role);
    await toggle();
    expect(host.textContent).not.toContain(place.name);
    load.mockResolvedValue(undefined);
    await toggle();
    await expect.poll(() => scene.dataset.ready).toBe('1');
    expect(ctxOf(scene).calls.at(-1)?.op).toBe('drawImage');
    load.mockRejectedValueOnce(new Error('offline again'));
    await toggle();
    expect(scene.dataset.ready).toBe('0');
    expect(ctxOf(scene).calls.at(-1)?.op).toBe('clearRect');
    expect(host.textContent).not.toContain(place.role);
  } finally {
    act(() => render(null, host));
    load.mockResolvedValue(undefined);
    vi.restoreAllMocks();
  }
});

describe('the place icon', () => {
  beforeEach(() => {
    usePixelCanvas();
  });
  afterEach(() => vi.restoreAllMocks());

  function icon(location: string) {
    const cv = document.createElement('canvas');
    cv.width = 24;
    cv.height = 24;
    drawPlaceIcon(cv, location);
    return ctxOf(cv).calls.map((c) => [c.op, ...c.args.map((a) => (typeof a === 'object' ? 'img' : a))]);
  }
  /** The piece cut from the atlas and stood in the middle of the 24 x 24 icon, its feet on the bottom row. */
  function centred(id: string) {
    const d = DECOR_BY_ID.get(id)!;
    const x = Math.floor((24 - d.w) / 2);
    const base = 24 - Math.floor((24 - d.h) / 2) - 1;
    return ['drawImage', 'img', d.x, d.y, d.w, d.h, x, base - d.h, d.w, d.h];
  }

  it('draws the piece chosen for a place, in the middle', () => {
    expect(icon('hospital')).toEqual([['clearRect', 0, 0, 24, 24], centred('clipboard')]);
    expect(icon('spy')).toEqual([['clearRect', 0, 0, 24, 24], centred('safe-small')]);
  });

  it('else picks the biggest piece of the place’s scene that fits, leaving out windows, clocks and boards', () => {
    const spec = SCENES.beach!;
    const fits = [...(spec.back ?? []), ...(spec.front ?? [])]
      .map((p) => DECOR_BY_ID.get(p.id))
      .filter((d) => d && d.w <= 24 && d.h <= 24 && !/window|clock|curtain|sign|board/.test(d.id));
    expect(fits.length).toBeGreaterThan(0);
    const drawn = icon('beach')[1]!;
    const chosen = fits.find((d) => d!.x === drawn[2] && d!.y === drawn[3])!;
    expect(drawn).toEqual(centred(chosen.id));
    for (const d of fits) expect(d!.w * d!.h).toBeLessThanOrEqual(chosen.w * chosen.h);
  });

  it('leaves the icon empty for a place with no scene', () => {
    expect(icon('moon')).toEqual([['clearRect', 0, 0, 24, 24]]);
  });
});
