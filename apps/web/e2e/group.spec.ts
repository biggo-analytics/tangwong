import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

const connectedPcs = (p: Page) =>
  p.evaluate(
    () =>
      (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.filter((pc) => pc.connectionState === 'connected')
        .length,
  );

test('group talk: invite two, one joins one declines; members hear only each other; leaving ends it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านคุยกลุ่ม');
  // a third person joins the same way B did
  const c = await person(await browser.newContext(), errors);
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  await c.goto(invite);
  await onboard(c, 'มะลิ');
  await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(a.locator('.person-btn', { hasText: 'มะลิ' })).toBeVisible();

  // A picks B (from the person menu) and C in the dialog
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'ชวนคุยกลุ่ม' }).click();
  const dlg = a.getByRole('dialog', { name: 'คุยกลุ่ม' });
  await expect(dlg.getByText('เลือกแล้ว 1/7')).toBeVisible();
  await dlg.getByRole('checkbox', { name: 'มะลิ' }).check();
  await expect(dlg.getByText('เลือกแล้ว 2/7')).toBeVisible();
  await dlg.getByRole('button', { name: 'ชวน', exact: true }).click();

  // both are asked; B joins, C says not now
  await expect(b.getByText('ต้น ชวนคุยกลุ่ม')).toBeVisible();
  await expect(c.getByText('ต้น ชวนคุยกลุ่ม')).toBeVisible();
  await b.getByRole('button', { name: 'เข้าร่วม' }).click();
  await c.getByRole('button', { name: 'ไม่ใช่ตอนนี้' }).click();

  // the bar lists the members; the whole house sees the group marker
  const barA = a.locator('.grpbar');
  const barB = b.locator('.grpbar');
  await expect(barA).toContainText('แพรว');
  await expect(barB).toContainText('ต้น');
  await expect(barA.getByRole('button', { name: 'ชวนเพิ่ม' })).toBeVisible();
  await expect(c.locator('.grpbar')).toHaveCount(0);
  const marks = /^\d+:\d+,\d+:\d+$/;
  for (const p of [a, b, c]) await expect(p.locator('#wc')).toHaveAttribute('data-grp-marks', marks);

  // hearing: A and B hear exactly each other and connect for audio; C hears nobody and has no connection
  await expect(a.locator('#wc')).toHaveAttribute('data-hearing', /^\d+$/);
  await expect(b.locator('#wc')).toHaveAttribute('data-hearing', /^\d+$/);
  await expect(c.locator('#wc')).toHaveAttribute('data-hearing', '');
  await expect.poll(() => connectedPcs(a), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(() => connectedPcs(b), { timeout: 20_000 }).toBeGreaterThan(0);
  expect(await connectedPcs(c)).toBe(0);

  // B leaves: the group ends for everyone
  await barB.getByRole('button', { name: 'ออกจากกลุ่ม' }).click();
  await expect(barA).toHaveCount(0);
  await expect(barB).toHaveCount(0);
  for (const p of [a, b, c]) await expect(p.locator('#wc')).toHaveAttribute('data-grp-marks', '');
  expect(errors).toEqual([]);
});
