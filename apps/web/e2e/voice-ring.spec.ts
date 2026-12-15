import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

// The reach of my voice is a still yellow line round a floor a little lighter than the rest (no running dashes).

test('the voice ring is a whole yellow line, and it is there only while the mic is on', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวงเสียง');
  const cv = a.locator('#wc');
  await expect(cv).toHaveAttribute('data-voice-ring', '');

  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect(cv).toHaveAttribute('data-voice-ring', /^-?\d+,-?\d+,\d+$/);

  // all round the ring the line's yellow is found within a pixel or two of its radius, in a few long runs: dashes would
  // be many short ones. Where the house's own walls and furniture are drawn over the floor the line is hidden, so
  // only a part of the ring is yellow.
  const ring = await a.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('#wc')!;
    const [x, y, r] = c.dataset.voiceRing!.split(',').map(Number) as [number, number, number];
    const k = devicePixelRatio;
    const g = c.getContext('2d')!;
    const yellow = (px: number, py: number) => {
      if (px < 0 || py < 0 || px >= c.width || py >= c.height) return null;
      const [R, G, B] = g.getImageData(Math.round(px), Math.round(py), 1, 1).data;
      return R! > 235 && G! > 185 && G! < 230 && B! < 130;
    };
    const N = 720;
    const found: (boolean | null)[] = [];
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      let hit: boolean | null = null;
      for (let d = -3; d <= 3 && hit !== true; d += 0.5) {
        const v = yellow((x + Math.cos(t) * (r + d)) * k, (y + Math.sin(t) * (r + d)) * k);
        if (v !== null) hit = (hit ?? false) || v;
      }
      found.push(hit);
    }
    const seen = found.filter((f) => f !== null).length;
    const lit = found.filter((f) => f === true).length;
    let runs = 0;
    for (let i = 0; i < N; i++) if (found[i] === true && found[(i + N - 1) % N] !== true) runs++;
    return { seen, lit, runs };
  });
  expect(ring.seen).toBeGreaterThan(200);
  expect(ring.lit / ring.seen).toBeGreaterThan(0.4);
  expect(ring.runs).toBeLessThan(20);

  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await expect(cv).toHaveAttribute('data-voice-ring', '');
  expect(errors).toEqual([]);
});
