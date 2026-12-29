import { expect, type Page, test } from '@playwright/test';
import { closePeople, person, pickSection, twoInHouse } from './helpers';

test.afterEach(closePeople);

const PHONE = { width: 390, height: 844 };
const SMALL = { width: 320, height: 568 };
const DESKTOP = { width: 1360, height: 820 };

/** Open one of the house's groups: from the rail on a desktop, from the drawer on a phone. */
async function group(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: /^เมนูบ้าน/ }).filter({ visible: true });
  if (!(await page.locator('nav.rail').isVisible())) {
    const side = page.locator('#house-side');
    if (!/\bopen\b/.test((await side.getAttribute('class')) ?? ''))
      await page
        .getByRole('button', { name: /^เมนูบ้าน:/ })
        .first()
        .click();
  }
  await nav.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.locator('.modal-wrap.full .p-bar')).toBeVisible();
}

/** What is wrong with the open panel: a × away from the corner, a flattened row of tabs, or a page wider than the screen. */
const faults = (page: Page) =>
  page.locator('.modal-wrap.full').evaluate((wrap) => {
    const out: string[] = [];
    const bar = wrap.querySelector('.p-bar')!.getBoundingClientRect();
    const close = wrap.querySelector('.p-close')!.getBoundingClientRect();
    if (bar.right - close.right > 20) out.push(`× is ${Math.round(bar.right - close.right)}px from the corner`);
    for (const row of wrap.querySelectorAll('[role=tablist]')) {
      const { height } = row.getBoundingClientRect();
      if (height && height < 28) out.push(`${row.className} is ${Math.round(height)}px tall`);
    }
    const wide = document.documentElement.scrollWidth - innerWidth;
    if (wide > 0) out.push(`the page is ${wide}px too wide`);
    return out;
  });

test('every section keeps its × in the corner and its tabs whole, on a phone and on a desktop', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านจัดหน้า');
  for (const size of [PHONE, SMALL, DESKTOP]) {
    await a.setViewportSize(size);
    // the boards first: their style sheet stays loaded, and must not touch the bars of the other sections
    for (const [name, sections] of [
      ['งาน', ['งาน', 'บอร์ด']],
      ['เล่น', ['วงเกม', 'ลีก', 'กิจกรรม']],
      ['นัด', ['ประชุม', 'นัดวง']],
      ['สมาชิก', []],
    ] as const) {
      await group(a, name);
      for (const section of sections.length ? sections : [null]) {
        if (section) await pickSection(a, section);
        await expect.poll(() => faults(a), { message: `${name} ${section ?? ''} ${size.width}` }).toEqual([]);
      }
      await a.locator('.modal-wrap.full .p-close').click();
      await expect(a.locator('.modal-wrap.full')).toHaveCount(0);
    }
  }
  expect(errors).toEqual([]);
});

test('the how-to-play tabs keep their names on a phone, and the games show their covers', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวิธีเล่น');
  await a.setViewportSize(PHONE);
  await a
    .getByRole('button', { name: /^เมนูบ้าน:/ })
    .first()
    .click();
  await a.getByRole('button', { name: 'วิธีเล่น' }).filter({ visible: true }).click();
  const help = a.getByRole('dialog', { name: 'วิธีเล่น' });
  for (const name of ['เริ่มต้น', 'คุยกัน', 'บ้านและห้อง', 'เกม'])
    await expect(help.getByRole('tab', { name }).getByText(name, { exact: true })).toBeVisible();
  await help.getByRole('button', { name: 'ปิด', exact: true }).click();
  await a.setViewportSize(DESKTOP);
  await a.locator('.dock').getByRole('button', { name: 'ตั้งวง' }).click();
  const games = a.getByRole('dialog', { name: 'เกม', exact: true });
  const cards = games.locator('.gm-card');
  await expect(cards.first()).toBeVisible();
  // a cover each, drawn wide enough to see
  await expect(games.locator('.gm-art svg')).toHaveCount(await cards.count());
  expect(
    await games
      .locator('.gm-art svg')
      .evaluateAll((all) => Math.min(...all.map((s) => s.getBoundingClientRect().height))),
  ).toBeGreaterThan(60);
  expect(errors).toEqual([]);
});

test('the pages outside a house share one header and fit the smallest phone', async ({ browser }) => {
  const errors: string[] = [];
  const ctx = await browser.newContext({ viewport: SMALL, locale: 'th-TH' });
  const p = await person(ctx, errors);
  for (const path of ['/privacy', '/pricing', '/updates'])
    for (const size of [SMALL, { width: 568, height: 320 }, DESKTOP]) {
      await p.setViewportSize(size);
      await p.goto(path);
      const home = p.getByRole('link', { name: 'ตั้งวง หน้าแรก' });
      await expect(home).toBeVisible();
      await expect(p.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      const main = p.getByRole('main');
      expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    }
  await p.getByRole('link', { name: 'ตั้งวง หน้าแรก' }).click();
  await expect(p).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});
