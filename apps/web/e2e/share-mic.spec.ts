import { expect, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('the mic can be switched inside a full-screen shared screen, and the friend sees it flip', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านไมค์ในจอเต็ม');
  await expect(a.locator('.locnear')).toContainText('ได้ยินกัน: แพรว');
  // B opens the mic first (the roster dot is red until then)
  await b.getByRole('button', { name: 'ไมค์', exact: true }).click();
  const row = a.locator('.person', { hasText: 'แพรว' }).locator('.pstat');
  await expect(row).not.toHaveClass(/\boff\b/);

  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  const pip = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect
    .poll(async () => pip.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 60_000 })
    .toBeGreaterThan(0);
  // small picture: no mic in its header
  await expect(pip.getByRole('button', { name: /ไมค์/ })).toHaveCount(0);

  await pip.getByRole('button', { name: 'เต็มจอ', exact: true }).click();
  await expect(pip).toHaveClass(/\bfs\b/);
  const mic = pip.getByRole('button', { name: 'ไมค์', exact: true });
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await expect(pip.getByText('ไมค์ปิดอยู่ คนอื่นไม่ได้ยินคุณ')).toHaveCount(0);

  await mic.click();
  const off = pip.getByRole('button', { name: 'ปิดไมค์อยู่' });
  await expect(off).toHaveAttribute('aria-pressed', 'false');
  await expect(pip.getByText('ไมค์ปิดอยู่ คนอื่นไม่ได้ยินคุณ')).toBeVisible();
  await expect(row).toHaveClass(/\boff\b/);

  await off.click();
  await expect(pip.getByRole('button', { name: 'ไมค์', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(row).not.toHaveClass(/\boff\b/);
  expect(errors).toEqual([]);
});
