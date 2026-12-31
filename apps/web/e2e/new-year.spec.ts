import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** Midnight in Bangkok between 31 December 2026 and 1 January 2027. */
const MIDNIGHT = Date.UTC(2026, 11, 31, 17);
const HOUR = 3_600_000;

/**
 * The house's clock follows the page's own clock from the moment the house has answered, so moving that one moves the
 * countdown, on any day of the year. The clock goes on from there. A time set before that answer would be lost with it.
 */
async function setClock(page: Page, when: number) {
  await expect(page.getByText('เชื่อมต่อแล้ว')).toBeAttached();
  await page.evaluate((ms) => {
    const w = window as unknown as { RealDate?: DateConstructor; realFetch?: typeof fetch };
    w.RealDate ??= Date;
    // the countdown measures its clock against the server's, so that one tells the same time. Answered in the page:
    // WebKit does not let a test route the requests of a page that a service worker controls
    w.realFetch ??= window.fetch.bind(window);
    const ask = w.realFetch;
    window.fetch = (input, init) =>
      input === '/api/time' ? Promise.resolve(Response.json({ now: Date.now() })) : ask(input, init);
    const Real = w.RealDate;
    const shift = ms - Real.now();
    window.Date = class extends Real {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [Real.now() + shift]) as [number]));
      }
      static override now() {
        return Real.now() + shift;
      }
    } as DateConstructor;
    document.dispatchEvent(new Event('visibilitychange'));
  }, when);
}

const board = (page: Page) => page.getByRole('region', { name: 'นับถอยหลังสู่ปีใหม่ 2570' });
const moment = (page: Page) => page.locator('.ny-moment');
const show = (page: Page) =>
  page.addInitScript(() => {
    if (localStorage.getItem('tw-new-year') === '"off"') localStorage.removeItem('tw-new-year');
  });

/** The names of the page's own buttons that this part of the countdown lies over. */
const covers = (page: Page, what: string) =>
  page.evaluate((selector) => {
    const mine = document.querySelector(selector)!.getBoundingClientRect();
    return [...document.querySelectorAll('.world button, .world select, .side-tab')]
      .filter(
        (el) => !el.closest('.ny-board, .ny-pill') && (el as HTMLElement).checkVisibility({ visibilityProperty: true }),
      )
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width &&
          r.left < mine.right - 1 &&
          r.right > mine.left + 1 &&
          r.top < mine.bottom - 1 &&
          r.bottom > mine.top + 1
        );
      })
      .map((el) => el.getAttribute('aria-label') ?? el.textContent);
  }, what);

test('two people count down together, light fireworks for each other and see midnight at the same moment', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเคาท์ดาวน์');
  for (const page of [a, b]) {
    await show(page);
    await page.reload();
    await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  }
  // a day in the middle of the year has no countdown
  await setClock(a, Date.UTC(2027, 5, 10));
  await expect(a.locator('.ny-board, .ny-pill')).toHaveCount(0);

  await Promise.all([a, b].map((page) => setClock(page, MIDNIGHT - 28 * HOUR)));
  for (const page of [a, b]) {
    await expect(board(page)).toBeVisible();
    await expect(board(page).getByRole('timer')).toHaveAccessibleName(/^เหลือ 1 วัน [34] ชั่วโมง \d+ นาที$/);
    // the map below stays in reach
    await expect(board(page)).toHaveCSS('pointer-events', 'none');
  }
  const seconds = board(a).locator('.ny-flip').last().locator('b').first();
  const before = await seconds.textContent();
  await expect(seconds).not.toHaveText(before!);

  // a firework goes up on both screens and is gone a few seconds later
  await expect(a.locator('.ny-sky')).toHaveCount(0);
  await board(a).getByRole('button', { name: 'จุดพลุ' }).click();
  await Promise.all([a, b].map((page) => expect(page.locator('.ny-sky')).toBeVisible()));
  await Promise.all([a, b].map((page) => expect(page.locator('.ny-sky')).toHaveCount(0)));

  // folding it is one person's own choice
  await board(b).getByRole('button', { name: 'ย่อกระดานนับถอยหลัง' }).click();
  await expect(b.locator('.ny-pill')).toContainText('ปีใหม่ 2570');
  await expect(board(a)).toBeVisible();
  // the owner has one button more in the top row: it stays in reach beside either of them
  expect(await covers(a, '.ny-sign')).toEqual([]);
  await board(a).getByRole('button', { name: 'ย่อกระดานนับถอยหลัง' }).click();
  await expect(a.locator('.ny-pill')).toBeVisible();
  expect(await covers(a, '.ny-pill')).toEqual([]);
  await a.locator('.ny-pill').click();

  // a preview stays on this screen
  await board(a).getByRole('button', { name: 'ดูตัวอย่างเที่ยงคืน' }).click();
  await expect(moment(a)).toBeVisible();
  await expect(moment(b)).toHaveCount(0);
  await a.keyboard.press('Escape');
  await expect(moment(a)).toHaveCount(0);

  // the real one arrives by itself, also for somebody who has folded the board
  await Promise.all([a, b].map((page) => setClock(page, MIDNIGHT - 9_000)));
  await Promise.all([a, b].map((page) => expect(moment(page)).toHaveAttribute('data-phase', 'ten')));
  await Promise.all(
    [a, b].map((page) =>
      expect(page.getByRole('status').filter({ hasText: 'สวัสดีปีใหม่ 2570' })).toBeVisible({ timeout: 20_000 }),
    ),
  );
  await moment(a).getByRole('button', { name: 'ข้าม' }).click();
  await expect(moment(a)).toHaveCount(0);
  await expect(moment(b)).toBeVisible();
  await setClock(b, MIDNIGHT + 2 * HOUR);
  await expect(moment(b)).toHaveCount(0);
  await expect(b.locator('.ny-pill')).toHaveText('สวัสดีปีใหม่ 2570');
  await expect(a.getByRole('region', { name: 'สวัสดีปีใหม่ 2570' })).toContainText('ขอให้ทุกคนในบ้านนี้มีแต่เรื่องดี ๆ');
  await setClock(a, Date.UTC(2027, 0, 2, 17, 1));
  await expect(a.locator('.ny-board, .ny-pill')).toHaveCount(0);

  // the owner of a house that never chose a festival can end it for everybody at once
  await Promise.all([a, b].map((page) => setClock(page, MIDNIGHT - 5 * HOUR)));
  await expect(board(a)).toBeVisible();
  await expect(b.locator('.ny-pill')).toBeVisible();
  await a.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await a.getByRole('button', { name: /^เพิ่มเติม/ }).click();
  await a.getByRole('button', { name: /^เทศกาลของบ้าน/ }).click();
  const panel = a.getByRole('dialog', { name: 'เทศกาลของบ้าน' });
  await panel.getByRole('button', { name: 'ปิดเทศกาลทั้งบ้าน', exact: true }).click();
  await expect(panel).toContainText('ปิดไว้ทั้งบ้าน');
  await Promise.all([a, b].map((page) => expect(page.locator('.ny-board, .ny-pill')).toHaveCount(0)));
  expect(errors).toEqual([]);
});

test('on a phone the countdown leaves every other button free', async ({ browser }) => {
  const errors: string[] = [];
  const { b } = await twoInHouse(browser, errors, 'บ้านจอเล็ก');
  await b.setViewportSize({ width: 390, height: 780 });
  await show(b);
  await b.reload();
  await expect(b.locator('.loc b')).toBeVisible();
  await setClock(b, MIDNIGHT - 5 * HOUR);
  const pill = b.locator('.ny-pill');
  await expect(pill).toBeVisible();
  expect(await covers(b, '.ny-pill')).toEqual([]);
  await pill.click();
  await expect(board(b)).toBeVisible();
  await board(b).evaluate((el) => Promise.all(el.getAnimations().map((x) => x.finished)));
  expect(await covers(b, '.ny-sign')).toEqual([]);
  const box = (await board(b).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  // somebody who wants less motion gets the time without a moving picture
  await b.emulateMedia({ reducedMotion: 'reduce' });
  await expect(board(b).getByRole('button', { name: 'จุดพลุ' })).toHaveCount(0);
  await expect(board(b).getByRole('timer')).toBeVisible();
  // the simple view is full of controls: there the time has a line of its own above them
  await b.getByLabel('มุมมองบ้าน').selectOption('simple');
  await expect(b.locator('.simple-view')).toBeVisible();
  await expect(pill).toContainText('ปีใหม่ 2570');
  expect(await covers(b, '.ny-pill')).toEqual([]);
  expect(errors).toEqual([]);
});
