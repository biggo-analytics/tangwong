import { expect, test } from '@playwright/test';
import { closePeople, onboard, person } from './helpers';

test.afterEach(closePeople);

async function firstHouse(page: import('@playwright/test').Page, name: string) {
  await page.goto('/');
  await onboard(page, 'ต้นทดสอบ');
  await page.getByLabel('ชื่อบ้าน').fill(name);
  await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(page.locator('.loc b')).toBeVisible();
}

test('a first visit shows the five-step tour once, and the menu replays it', async ({ context }) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  // this person has not seen it yet (the helper marks everyone as having seen it)
  // (only on the first load of the page: a reload must find the key the tour wrote)
  await page.addInitScript(() => {
    if (sessionStorage.getItem('tour-test')) return;
    sessionStorage.setItem('tour-test', '1');
    localStorage.removeItem('tw-tour-seen');
  });
  await firstHouse(page, 'บ้านทดสอบทัวร์');
  const tour = page.getByRole('dialog', { name: 'ทัวร์แนะนำบ้าน' });
  await expect(tour).toBeVisible();
  await expect(tour.locator('.tour-steps i')).toHaveCount(5);
  await expect(tour.getByRole('heading', { name: 'ยินดีต้อนรับสู่บ้าน' })).toBeVisible();
  // the "next" button has the focus from the first step, and the rings of both buttons stay inside the card
  const nextBtn = tour.getByRole('button', { name: 'ต่อไป' });
  await expect(nextBtn).toBeFocused();
  const ringInside = async (btn: typeof nextBtn) => {
    const r = await btn.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const t = el.closest('.tour-tip')!.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const out = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
      return {
        shown: cs.outlineStyle !== 'none',
        gap: Math.min(
          b.left - out - t.left,
          t.right - (b.right + out),
          b.top - out - t.top,
          t.bottom - (b.bottom + out),
        ),
      };
    });
    expect(r.shown).toBe(true);
    expect(r.gap).toBeGreaterThanOrEqual(4);
  };
  await ringInside(nextBtn);
  await page.keyboard.press('Shift+Tab');
  await expect(tour.getByRole('button', { name: 'ข้าม' })).toBeFocused();
  await ringInside(tour.getByRole('button', { name: 'ข้าม' }));
  await page.keyboard.press('Tab');
  await expect(nextBtn).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(tour.getByRole('button', { name: 'ข้าม' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(nextBtn).toBeFocused();
  for (let i = 0; i < 4; i++) await tour.getByRole('button', { name: 'ต่อไป' }).click();
  await expect(tour.getByRole('heading', { name: 'กิจกรรมในบ้าน' })).toBeVisible();
  const start = tour.getByRole('button', { name: 'เริ่มเลย' });
  await expect(start).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(start).toBeFocused();
  await start.click();
  await expect(tour).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('tw-tour-seen'))).toBe('true');

  // another visit: nothing
  await page.reload();
  await expect(page.locator('.loc b')).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(tour).toHaveCount(0);

  // the “อื่น ๆ” menu plays it again, and ข้าม closes it
  await page.getByRole('button', { name: 'อื่น ๆ' }).click();
  await page.getByRole('button', { name: /^เพิ่มเติม/ }).click();
  await page.getByRole('button', { name: /ดูทัวร์แนะนำอีกครั้ง/ }).click();
  await expect(tour).toBeVisible();
  await tour.getByRole('button', { name: 'ข้าม' }).click();
  await expect(tour).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the tour stays away from a person who has seen it', async ({ context }) => {
  const errors: string[] = [];
  const page = await person(context, errors);
  await firstHouse(page, 'บ้านไม่มีทัวร์');
  await page.waitForTimeout(2500);
  await expect(page.getByRole('dialog', { name: 'ทัวร์แนะนำบ้าน' })).toHaveCount(0);
});

for (const [name, width, height, touch] of [
  ['desktop', 1280, 800, false],
  ['phone', 390, 844, true],
] as const)
  test(`each tour step lights what its words are about on a ${name}, also after a resize`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
      baseURL: test.info().project.use.baseURL,
    });
    const errors: string[] = [];
    const page = await person(context, errors);
    await page.addInitScript(() => localStorage.removeItem('tw-tour-seen'));
    await firstHouse(page, 'บ้านวัดกรอบ');
    const tour = page.getByRole('dialog', { name: 'ทัวร์แนะนำบ้าน' });
    await expect(tour.getByRole('heading', { name: 'ยินดีต้อนรับสู่บ้าน' })).toBeVisible();
    await tour.getByRole('button', { name: 'ต่อไป' }).click();
    await expect(tour.getByRole('heading', { name: 'ห้องต่าง ๆ' })).toBeVisible();

    // a wide screen lights the whole room list with the card beside it; a phone lights the ☰ that opens the list
    const measure = () =>
      page.evaluate(() => {
        const rect = (e: Element) => e.getBoundingClientRect();
        const holds = (a: DOMRect, b: DOMRect) =>
          a.left <= b.left + 1 && a.top <= b.top + 1 && a.right >= b.right - 1 && a.bottom >= b.bottom - 1;
        const spot = rect(document.querySelector('.tour-spot')!);
        const tip = rect(document.querySelector('.tour-tip')!);
        const menu = rect(document.querySelector('.menu-btn')!);
        const list = menu.width
          ? [menu]
          : [...document.querySelectorAll('.side-h, .side-scroll .room-block[data-room]')].map(rect);
        return {
          holdsAll: list.every((r) => holds(spot, r)),
          // no looser than the frame's own margin
          tight: spot.height <= Math.max(...list.map((r) => r.bottom)) - Math.min(...list.map((r) => r.top)) + 16,
          clearOfCard: tip.left >= spot.right || tip.top >= spot.bottom || tip.bottom <= spot.top,
          tipOnScreen: tip.top >= 0 && tip.bottom <= innerHeight && tip.left >= 0 && tip.right <= innerWidth,
          rooms: list.length,
        };
      });
    // polled as one: the frame slides from the last step's box to this one
    const fits = async (words: string) => {
      await expect(tour.locator('.tour-tip p')).toContainText(words);
      await expect.poll(measure).toMatchObject({ holdsAll: true, tight: true, clearOfCard: true, tipOnScreen: true });
    };
    const list = touch ? 'แตะ ☰' : 'ห้องในบ้านอยู่ตรงนี้';
    await fits(list);
    if (!touch) expect((await measure()).rooms).toBeGreaterThan(2);
    await page.setViewportSize({ width: width - 60, height: height - 40 });
    await fits(list);
    if (!touch) {
      // narrowed past the rail, then wide again: the frame and its words follow
      await page.setViewportSize({ width: 800, height });
      await fits('คลิก ☰');
      await page.setViewportSize({ width, height });
      await fits(list);
    }

    // the other steps ring the controls they name
    for (const [heading, selector] of [
      ['ไมค์และกล้อง', '.dock [aria-label^="ไมค์"]'],
      ['แชทและกระดิ่ง', '.dock [aria-label^="แชท"]'],
      ['กิจกรรมในบ้าน', touch ? '.small-activities' : '.rail [data-tour="activities"]'],
    ] as const) {
      await tour.getByRole('button', { name: 'ต่อไป' }).click();
      await expect(tour.getByRole('heading', { name: heading })).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate((s) => {
            const spot = document.querySelector('.tour-spot')!.getBoundingClientRect();
            const el = document.querySelector(s)!.getBoundingClientRect();
            return (
              spot.left <= el.left + 1 &&
              spot.top <= el.top + 1 &&
              spot.right >= el.right - 1 &&
              spot.bottom >= el.bottom - 1
            );
          }, selector),
        )
        .toBe(true);
    }
    expect(errors).toEqual([]);
  });
