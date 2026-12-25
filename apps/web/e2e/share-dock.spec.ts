import { expect, test } from '@playwright/test';
import { closePeople, skipScreenShareOnLinuxWebkit, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('an enlarged shared screen stays above the dock in a short window', async ({ browser }) => {
  skipScreenShareOnLinuxWebkit();
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านจอไม่บังปุ่ม');
  await b.setViewportSize({ width: 1130, height: 610 });
  await expect(a.locator('.locnear')).toContainText('ได้ยินกัน: แพรว');
  await a.getByRole('button', { name: 'แชร์จอ', exact: true }).click();
  const pip = b.getByRole('region', { name: 'จอของ ต้น' });
  await expect
    .poll(async () => pip.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 60_000 })
    .toBeGreaterThan(0);
  await pip.getByRole('button', { name: 'ขยาย' }).click();
  const dock = (await b.locator('.dock').boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await pip.boundingBox())!;
      return box.y + box.height - dock.y;
    })
    .toBeLessThanOrEqual(0);
  // the mic button can be pressed while the picture is big
  await b.getByRole('button', { name: 'ไมค์', exact: true }).click({ trial: true });
  expect(errors).toEqual([]);
});
