import { beforeAll, describe, expect, it } from 'vitest';
import manifest from '../../../art.manifest?raw';
import { DECOR, DECOR_BY_ID, ensurePacks } from '../src/art/decor';

// The pack pieces (src/art/pack/<group>.json, written by tangwong-art/tools/pack_items.py, pack_animals.py and pack_exteriors.py) read
// their sizes from these lists, not from the private pictures, so these checks hold with placeholder art too.
/** [id, x, y, w, h, flags, th, en, category, other views as [x, y, w, h]] */
type Row = [
  string,
  number,
  number,
  number,
  number,
  string,
  string,
  string,
  string,
  [number, number, number, number][]?,
];
type Group = { sheet: [number, number]; items: Row[] };
const load = (m: Record<string, { default: unknown }>) =>
  Object.fromEntries(Object.entries(m).map(([f, v]) => [f.replace(/^.*\/|\.json$/g, ''), v.default]));
const WEB = load(import.meta.glob('../src/art/pack/*.json', { eager: true })) as Record<string, Group>;
const SERVER = load(import.meta.glob('../../../packages/protocol/src/pack/*.json', { eager: true })) as Record<
  string,
  unknown
>;
const GROUPS = Object.entries(WEB).filter(([name]) => name !== 'crop-growth');
/** The size of a group's picture at the commit in art.lock. */
const pictureSize = (name: string) =>
  new RegExp(`^apps/web/src/art/pack/${name}\\.png (\\d+) (\\d+)$`, 'm').exec(manifest)?.slice(1).map(Number);

describe('the pack pieces', () => {
  beforeAll(() => ensurePacks());

  it('are every list in the folder, on both sides', () => {
    expect(GROUPS.length).toBeGreaterThanOrEqual(24);
    expect(Object.keys(SERVER).sort()).toEqual(Object.keys(WEB).sort());
  });

  it('have ids that are unique across every group and the catalog', () => {
    const ids = GROUPS.flatMap(([, g]) => g.items.map((r) => r[0]));
    expect(new Set(ids).size).toBe(ids.length);
    expect(DECOR.length).toBeGreaterThan(ids.length);
    expect(new Set(DECOR.map((d) => d.id)).size).toBe(DECOR.length);
  });

  for (const [name, g] of GROUPS) {
    it(`${name}: the house server's sizes are the web client's`, () => {
      expect(SERVER[name]).toEqual(
        Object.fromEntries(
          g.items.map(([id, , , w, h, f, , , , v]) => [
            id,
            v?.length ? [w, h, f, v.map((r) => [r[2], r[3]])] : [w, h, f],
          ]),
        ),
      );
    });

    // A new picture comes with art.lock and its list with the code: one without the other draws the wrong pieces.
    it(`${name}: the list was written for the picture that art.lock brings`, () => {
      expect(g.sheet).toEqual(pictureSize(name));
    });

    it(`${name}: every piece is on its sheet, apart from the others, with a Thai and an English name`, () => {
      const [sw, sh] = g.sheet;
      const items = g.items;
      expect(items.length).toBeGreaterThan(5);
      for (const [id, x, y, w, h, fl, th, en] of items) {
        expect(id, id).toMatch(/^[a-z0-9-]{1,40}$/);
        expect('sfn', id).toContain(fl);
        expect(th.length && en.length, id).toBeTruthy();
        const d = DECOR_BY_ID.get(id)!;
        expect(d, id).toMatchObject({ x, y, w, h, th, en });
        expect(d.own?.w, id).toBe(sw);
      }
      // every picture of every piece (the main one and each other view) is on the sheet and apart from the rest
      const rects = items.flatMap(
        ([id, x, y, w, h, , , , , v]) =>
          [[id, x, y, w, h], ...(v ?? []).map((r) => [id, ...r])] as [string, number, number, number, number][],
      );
      for (const [id, x, y, w, h] of rects) {
        expect(x + w, id).toBeLessThanOrEqual(sw);
        expect(y + h, id).toBeLessThanOrEqual(sh);
      }
      rects.sort((p, q) => p[2] - q[2]);
      for (let i = 0; i < rects.length; i++)
        for (let j = i + 1; j < rects.length && rects[j]![2] < rects[i]![2] + rects[i]![4]; j++) {
          const [a, ax, ay, aw, ah] = rects[i]!;
          const [b, bx, by, bw, bh] = rects[j]!;
          const apart = ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay;
          expect(apart, `${a} and ${b} overlap on the sheet`).toBe(true);
        }
    });
  }
});
