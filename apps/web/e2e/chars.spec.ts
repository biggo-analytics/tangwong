import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('layered character: pick parts, a housemate sees it drawn, switching back to the old style removes it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านตัวละคร');
  const cvA = a.locator('#wc');
  const cvB = b.locator('#wc');
  await expect(cvA).toHaveAttribute('data-lz', '0');
  await expect(cvB).toHaveAttribute('data-lz', '0');

  const openEditor = async () => {
    await a.getByRole('button', { name: /^สถานะ:/ }).click();
    await a.getByRole('button', { name: /แต่งตัวละคร/ }).click();
    await expect(a.getByRole('dialog')).toBeVisible();
  };

  await openEditor();
  const dlg = a.getByRole('dialog');
  await expect(dlg.getByText('LimeZu (limezu.itch.io)')).toBeVisible();
  await dlg.getByRole('button', { name: 'ตัวละครแบบใหม่' }).click();
  const tab = (n: string) => dlg.getByRole('tab', { name: n, exact: true }).click();
  await expect(dlg.getByRole('tab')).toHaveCount(5);
  // the stage turns through 4 directions and is a whole-number 6x of the 16x32 frame
  const stage = dlg.locator('.lze-stage-cv');
  expect(await stage.boundingBox()).toMatchObject({ width: 96, height: 192 });
  await expect(stage).toHaveAttribute('data-dir', '3');
  await dlg.getByRole('button', { name: 'หมุนขวา' }).click();
  await expect(stage).toHaveAttribute('data-dir', '0');
  // eight ready-made sets
  await expect(dlg.getByRole('button', { name: /^แบบสำเร็จ/ })).toHaveCount(8);
  await tab('ผิว');
  await dlg.getByRole('button', { name: 'ผิว 3', exact: true }).click();
  await tab('ตา');
  await dlg.getByRole('button', { name: 'ตา 2', exact: true }).click();
  await tab('ชุด');
  await dlg.getByRole('button', { name: 'ชุด 5', exact: true }).click();
  await tab('ผม');
  await dlg.getByRole('button', { name: 'ผม 7', exact: true }).click();
  await tab('ประดับ');
  await dlg.getByRole('button', { name: 'ประดับ หมวกแก๊ป', exact: true }).click();
  await dlg.getByRole('button', { name: 'สี 2', exact: true }).last().click();
  await dlg.getByRole('button', { name: 'บันทึก' }).click();
  await expect(dlg).toBeHidden();

  // what was saved
  const look = await a.evaluate(async () => {
    const r = await fetch('/api/me');
    return ((await r.json()) as { me: { look: { lz?: Record<string, number> } } }).me.look;
  });
  expect(look.lz).toMatchObject({ body: 2, eyes: 1 });
  expect(look.lz!.acc).toBeGreaterThanOrEqual(0);

  // both maps draw A (and A's own map draws A) with the layered sprite once its parts have loaded
  await expect(cvB).toHaveAttribute('data-lz', '1', { timeout: 15000 });
  await expect(cvB).toHaveAttribute('data-lz-names', 'ต้น');
  await expect(cvA).toHaveAttribute('data-lz', '1', { timeout: 15000 });

  // the part files really came from the pack folder
  const res = await a.request.get('/chars/hair/Hairstyle_07_01.png');
  expect(res.ok()).toBe(true);

  // back to the old style
  await openEditor();
  await a.getByRole('dialog').getByRole('button', { name: 'แบบเดิม' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'บันทึก' }).click();
  await expect(cvB).toHaveAttribute('data-lz', '0', { timeout: 15000 });
  await expect(cvA).toHaveAttribute('data-lz', '0');
  expect(errors).toEqual([]);
});
