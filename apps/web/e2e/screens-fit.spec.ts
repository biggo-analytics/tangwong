import { expect, type Page, test } from '@playwright/test';
import { closePeople, houseTool, person, pickSection, twoInHouse } from './helpers';

test.afterEach(closePeople);

const PHONE = { width: 390, height: 844 };
const SMALL = { width: 320, height: 568 };
const SIDEWAYS = { width: 568, height: 320 };
const DESKTOP = { width: 1360, height: 820 };

/** A phone keeps the house's groups and rooms in a drawer; on a desktop they are always there. */
async function drawer(page: Page) {
  if (await page.locator('nav.rail').isVisible()) return;
  const side = page.locator('#house-side');
  if (!/\bopen\b/.test((await side.getAttribute('class')) ?? ''))
    await page
      .getByRole('button', { name: /^เมนูบ้าน:/ })
      .first()
      .click();
}

/** Open one of the house's groups: from the rail on a desktop, from the drawer on a phone. */
async function group(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: /^เมนูบ้าน/ }).filter({ visible: true });
  await drawer(page);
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
      ['นัด', ['ปฏิทิน', 'ประชุม', 'นัดวง']],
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

test('on the smallest phones names, buttons and lists are whole', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านจอเล็ก');
  const close = async () => {
    await a.locator('.modal-wrap.full .p-close').click();
    await expect(a.locator('.modal-wrap.full')).toHaveCount(0);
  };
  for (const size of [SMALL, SIDEWAYS]) {
    await a.setViewportSize(size);
    await drawer(a);
    // no name runs out of its button in the drawer
    const names = a.locator('.side-nav button');
    await expect(names).toHaveCount(5);
    expect(await names.evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1).length)).toBe(0);
    // the member list shows the people in full: on a short screen the section scrolls, not a slit of a list
    await group(a, 'สมาชิก');
    const people = a.locator('.members.roster');
    await expect(people.getByText('แพรว')).toBeVisible();
    expect(await people.evaluate((el) => el.clientHeight - Math.min(el.scrollHeight, 120))).toBeGreaterThanOrEqual(0);
    if (size === SIDEWAYS) expect(await people.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThan(2);
    await close();
    // the league keeps to the screen, and each row is one row: every cell is as tall as the next
    await group(a, 'เล่น');
    await pickSection(a, 'ลีก');
    const table = a.locator('.ltable');
    await expect(table).toContainText('แพรว');
    expect(
      await table.evaluate((t) => {
        const wide = t.getBoundingClientRect().right - innerWidth;
        const rows = [...t.querySelectorAll('tbody tr')].map((r) =>
          [...r.children].filter((c) => c.clientHeight).map((c) => Math.round(c.getBoundingClientRect().height)),
        );
        return { wide: wide > 0, uneven: rows.some((r) => new Set(r).size > 1) };
      }),
    ).toEqual({ wide: false, uneven: false });
    await close();
    // the note form: its buttons are one height
    await group(a, 'งาน');
    await pickSection(a, 'บอร์ด');
    const tools = a.locator('.bc-tools > .btn');
    await expect(tools.first()).toBeVisible();
    const tall = await tools.evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height));
    expect(Math.max(...tall) - Math.min(...tall)).toBeLessThan(6);
    await close();
  }
  // a phone on its side gives the chat the whole width
  await a.locator('.dock').getByRole('button', { name: /^แชท/ }).click();
  const chat = a.locator('.chat');
  await expect(chat).toBeVisible();
  await expect
    .poll(() => chat.evaluate((el) => [el.getBoundingClientRect().left, innerWidth - el.getBoundingClientRect().right]))
    .toEqual([0, 0]);
  expect(errors).toEqual([]);
});

test('a building tool beside the map leaves the dock and the bell in view, and a menu closes a friend’s card', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านแต่งไม่บัง');
  /** The parts of the map's own controls that lie under the open tool, or under each other beside it. */
  const under = () =>
    a.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const out = ['.dock', '.topr'].filter((s) => box(s).right > box('.decor').left + 1);
      return box('.loc').right > box('.topr').left ? [...out, '.loc'] : out;
    });
  for (const size of [DESKTOP, { width: 1024, height: 768 }]) {
    await a.setViewportSize(size);
    for (const tool of ['สร้างห้อง', 'แต่งบ้าน'] as const) {
      await houseTool(a, tool);
      await expect(a.locator('.decor')).toBeVisible();
      await expect.poll(under, { message: `${tool} ${size.width}` }).toEqual([]);
      if (tool === 'สร้างห้อง') {
        // the brush sizes stay inside the card of their tool
        await a.locator('.decor').getByRole('button', { name: 'เพิ่มที่ดิน' }).click();
        const rows = a.locator('.build-modes');
        await expect(rows).toHaveCount(2);
        expect(await rows.evaluateAll((all) => all.filter((r) => r.scrollWidth > r.clientWidth + 1).length)).toBe(0);
      }
      await a.locator('.decor').getByRole('button', { name: 'เสร็จ', exact: true }).click();
      await expect(a.locator('.decor')).toHaveCount(0);
    }
  }
  // a phone shows a friend's card in the middle: a menu of the dock takes its place
  await a.setViewportSize(PHONE);
  await drawer(a);
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  const talk = a.getByRole('button', { name: 'คุยกับคนนี้' });
  await expect(talk).toBeVisible();
  await a.locator('.dock').getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  const menu = a.locator('.more-menu');
  await expect(menu).toBeVisible();
  await expect(talk).toHaveCount(0);
  // one level down, the title stands beside its arrow
  await menu.getByRole('button', { name: /^เพิ่มเติม/ }).click();
  const back = menu.getByRole('button', { name: 'เพิ่มเติม ย้อนกลับ' });
  await expect(back).toBeVisible();
  expect(
    await back.evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el);
      const arrow = el.querySelector('svg')!.getBoundingClientRect();
      return Math.round(words.getBoundingClientRect().right - arrow.right);
    }),
  ).toBeLessThan(90);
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
