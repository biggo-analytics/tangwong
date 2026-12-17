import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** The element at the middle of `sel` is `sel` itself (or inside it): nothing is drawn over it. */
const onTop = (p: Page, sel: string) =>
  p.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  }, sel);

/** The card is big and sits in the middle of the area it floats over, not in a small bar at the top. */
const bigInMiddle = (p: Page, sel: string) =>
  p.evaluate((s) => {
    const el = document.querySelector(s);
    const box = (el?.closest('.livebar') as HTMLElement | null)?.offsetParent?.getBoundingClientRect();
    const r = el?.getBoundingClientRect();
    if (!r || !box) return false;
    const dx = r.left + r.width / 2 - (box.left + box.width / 2);
    const dy = r.top + r.height / 2 - (box.top + box.height / 2);
    return r.width >= 300 && r.height >= 120 && Math.abs(dx) < 40 && Math.abs(dy) < 80;
  }, sel);

test('a poke reaches B on top of the full-screen house call', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเรียกในคอล');
  await b.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click();
  await expect(b.getByRole('region', { name: 'คอลทั้งบ้าน' })).toBeVisible();

  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'เรียก', exact: true }).click();
  await expect(b.locator('.pokebar')).toContainText('ต้น อยากคุยด้วย');
  await expect.poll(() => onTop(b, '.pokebar .lpill')).toBe(true);
  expect(await bigInMiddle(b, '.pokebar .lpill')).toBe(true);
  expect(errors).toEqual([]);
});

test('a request for a private talk reaches B on top of the full-screen house call', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านชวนคุยในคอล');
  await b.getByRole('button', { name: 'คอลรวมทั้งบ้าน' }).click();
  await expect(b.getByRole('region', { name: 'คอลทั้งบ้าน' })).toBeVisible();

  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'คุยกับคนนี้' }).first().click();
  await expect(b.locator('.talkbar')).toContainText('ต้น ชวนคุยส่วนตัว');
  await expect.poll(() => onTop(b, '.talkbar .lpill')).toBe(true);
  expect(await bigInMiddle(b, '.talkbar .lpill')).toBe(true);
  expect(errors).toEqual([]);
});
