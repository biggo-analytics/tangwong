import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

const connected = (p: Page) =>
  p.waitForFunction(
    () => (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.some((pc) => pc.connectionState === 'connected'),
    null,
    { timeout: 20_000 },
  );

const attr = async (l: Locator, name: string) => Number(await l.getAttribute(name));

/** Drag a stroke across the middle of the shared picture. */
async function drag(p: Page, ink: Locator) {
  const b = (await ink.boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + i * 0.07), b.y + b.height * (0.3 + i * 0.03));
  await p.mouse.up();
}

test('everyone can draw on a shared screen in the meeting room; strokes fade; the sharer can turn others off', async ({
  browser,
}) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปากกา');
  await a.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const roomA = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await b.locator('.meetcard').getByRole('button', { name: 'ประชุมออนไลน์' }).click();
  const roomB = b.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(roomA.locator('.vt', { hasText: 'แพรว' })).toBeVisible();
  await Promise.all([connected(a), connected(b)]);

  // A shares the (fake) screen; B sees it large on the stage
  await roomA.getByRole('button', { name: 'แชร์จอ' }).click();
  const inkA = roomA.locator('.shv-ink');
  const inkB = roomB.locator('.shv-ink');
  await expect(roomB.locator('.stag', { hasText: 'จอของ ต้น' })).toBeVisible();
  await expect.poll(async () => (await inkB.boundingBox())?.width ?? 0, { timeout: 20_000 }).toBeGreaterThan(50);
  await expect.poll(async () => (await inkA.boundingBox())?.width ?? 0, { timeout: 20_000 }).toBeGreaterThan(50);

  // B turns the pen on and draws: A sees the stroke over their own preview
  const penB = roomB.getByRole('button', { name: 'ปากกา' });
  await expect(penB).toHaveAttribute('aria-pressed', 'false');
  await penB.click();
  await expect(penB).toHaveAttribute('aria-pressed', 'true');
  await drag(b, inkB);
  await expect(inkB).toHaveAttribute('data-strokes', '1');
  await expect(inkA).toHaveAttribute('data-seen', '1');
  await expect(inkA).toHaveAttribute('data-strokes', '1');

  // the ink fades by itself, like a laser pointer (about 1.5 s after each point)
  await expect(inkA).toHaveAttribute('data-strokes', '0', { timeout: 12_000 });
  await expect(inkB).toHaveAttribute('data-strokes', '0');

  // A draws too, and B's "clear" only removes B's own ink
  const penA = roomA.getByRole('button', { name: 'ปากกา' });
  await penA.click();
  await drag(a, inkA);
  await expect(inkB).toHaveAttribute('data-seen', '1');
  await drag(b, inkB);
  await expect(inkA).toHaveAttribute('data-seen', '2');
  await roomB.getByRole('button', { name: 'ลบที่ฉันวาด' }).click();
  // B's own stroke goes at once on both screens; A's may still be glowing (laser ink fades by itself)
  await expect.poll(() => attr(inkB, 'data-strokes')).toBeLessThanOrEqual(1);
  await expect.poll(() => attr(inkA, 'data-strokes')).toBeLessThanOrEqual(1);

  // Escape turns the pen off
  await b.keyboard.press('Escape');
  await expect(penB).toHaveAttribute('aria-pressed', 'false');
  await expect(inkB).toHaveAttribute('data-pen', 'off');
  await expect(inkA).toHaveAttribute('data-strokes', '0', { timeout: 12_000 });

  // A turns drawing off for others: B can no longer use the pen and nothing reaches A
  await penB.click();
  await expect(penB).toHaveAttribute('aria-pressed', 'true');
  await roomA.getByLabel('ให้คนอื่นวาดได้').uncheck();
  await expect(penB).toBeDisabled();
  await expect(penB).toHaveAttribute('aria-pressed', 'false');
  const seen = await attr(inkA, 'data-seen');
  await drag(b, inkB);
  await b.waitForTimeout(800);
  expect(await attr(inkA, 'data-seen')).toBe(seen);
  await expect(inkB).toHaveAttribute('data-strokes', '0');
  // A still draws
  await drag(a, inkA);
  await expect(inkA).toHaveAttribute('data-strokes', '1');

  expect(errors).toEqual([]);
});
