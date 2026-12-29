import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function drag(p: Page, ink: Locator) {
  const b = (await ink.boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + i * 0.07), b.y + b.height * (0.3 + i * 0.03));
  await p.mouse.up();
}

test('dock share in the yard: the sharer has a preview with the pen; a viewer draws from the small picture', async ({
  browser,
}) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแชร์ลาน');
  await expect(a.locator('.locnear')).toContainText('ได้ยินกัน: แพรว');
  await expect(b.locator('.locnear')).toContainText('ได้ยินกัน: ต้น');

  // A shares from the dock: A gets a floating preview of their own screen
  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  const pipA = a.getByRole('region', { name: 'จอของคุณ (กำลังแชร์)' });
  const pipB = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect(pipA).toBeVisible();
  await expect(pipB).toBeVisible();
  const inkA = pipA.locator('.shv-ink');
  const inkB = pipB.locator('.shv-ink');
  await expect.poll(async () => (await inkA.boundingBox())?.width ?? 0, { timeout: 20_000 }).toBeGreaterThan(50);
  await expect.poll(async () => (await inkB.boundingBox())?.width ?? 0, { timeout: 20_000 }).toBeGreaterThan(50);

  // B finds the pen on the small picture at once (no enlarging needed) and draws on it
  await expect(pipB).not.toHaveClass(/big/);
  const penB = pipB.getByRole('button', { name: 'วาดบนจอ' });
  await expect(penB).toBeEnabled();
  await penB.click();
  await expect(penB).toHaveAttribute('aria-pressed', 'true');
  await expect(pipB.getByRole('button', { name: 'เส้นชั่วคราว' })).toBeVisible();
  await pipB.getByRole('button', { name: 'สี 4' }).click();
  await pipB.getByRole('button', { name: 'เส้นชั่วคราว' }).click(); // fades after ~10 s
  await drag(b, inkB);
  await expect(inkB).toHaveAttribute('data-strokes', '1');
  await expect(inkA).toHaveAttribute('data-seen', '1');
  await expect(inkA).toHaveAttribute('data-strokes', '1');

  // the pen button is inside the window for both (not hidden behind the dock or off-screen)
  for (const [pg, pip] of [
    [a, pipA],
    [b, pipB],
  ] as const) {
    const bb = (await pip.getByRole('button', { name: 'วาดบนจอ' }).boundingBox())!;
    const vp = pg.viewportSize()!;
    expect(bb.y + bb.height).toBeLessThanOrEqual(vp.height);
    expect(bb.x).toBeGreaterThanOrEqual(0);
  }

  // the sharer's own preview has the pen, colours, clear and the "let others draw" switch
  await expect(pipA.getByRole('button', { name: 'วาดบนจอ' })).toBeVisible();
  await expect(pipA.getByRole('button', { name: 'ลบทั้งหมด' })).toBeVisible();
  await pipA.getByLabel('ให้คนอื่นวาดได้').uncheck();
  await expect(pipB.getByRole('button', { name: 'วาดบนจอ' })).toBeDisabled();
  await pipA.getByLabel('ให้คนอื่นวาดได้').check();
  await expect(pipB.getByRole('button', { name: 'วาดบนจอ' })).toBeEnabled();
  await pipA.getByRole('button', { name: 'วาดบนจอ' }).click();
  await pipA.getByRole('button', { name: 'สี 2' }).click();
  await drag(a, inkA);
  await expect(inkB).toHaveAttribute('data-seen', '1');
  await expect(inkB).toHaveAttribute('data-strokes', /^[12]$/);

  // stopping the share removes the preview
  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  await expect(pipA).toHaveCount(0);
  expect(errors).toEqual([]);
});
