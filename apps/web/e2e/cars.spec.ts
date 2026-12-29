import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, me, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** A plot south of the first house and a small car on it, over a second connection of the owner. */
async function lotWithCar(page: Page) {
  await page.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ v: 1, t: 'land.add', x: 8, y: 28, w: 32, h: 20 }));
    ws.send(JSON.stringify({ v: 1, t: 'decor.add', item: 'car-1', x: 315, y: 640 }));
    await new Promise((ok) => setTimeout(ok, 500));
    ws.close();
  });
}

/** Walk down the garden path to where the car stands. */
async function toCar(page: Page, cv: Locator) {
  await page.keyboard.down('ArrowDown');
  try {
    await expect.poll(async () => (await me(cv))[1]).toBeGreaterThan(610);
  } finally {
    await page.keyboard.up('ArrowDown');
  }
}

const carAt = async (cv: Locator) =>
  ((await cv.getAttribute('data-cars')) ?? '').split(':')[1]?.split(',').map(Number) ?? [];

/** Both screens show the car standing at one place. */
async function parked(cv: Locator, cvB: Locator): Promise<number[]> {
  let last = '';
  await expect(async () => {
    const now = (await carAt(cv)).join();
    const same = now === last && now === (await carAt(cvB)).join();
    last = now;
    expect(same).toBe(true);
  }).toPass({ intervals: [400] });
  return last.split(',').map(Number);
}

async function hold(page: Page, key: string, until: () => Promise<void>) {
  await page.keyboard.down(key);
  try {
    await until();
  } finally {
    await page.keyboard.up(key);
  }
}

test('two people share a car: get in, drive, hand over the wheel, and it stays where it was left', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านมีรถ');
  const cv = a.locator('#wc');
  const cvB = b.locator('#wc');
  await lotWithCar(a);
  await expect(cv).toHaveAttribute('data-land', '1');
  await expect(cvB).toHaveAttribute('data-land', '1');
  await toCar(a, cv);
  await toCar(b, cvB);

  // the first one in drives
  await expect(a.locator('.car-near')).toContainText('ว่าง 2 จาก 2 ที่');
  await a.getByRole('button', { name: 'ขึ้นรถ' }).click();
  await expect(a.locator('.car-card')).toContainText(/ที่นั่ง\s*1\/2/);
  await expect(b.locator('.car-near')).toContainText('ว่าง 1 จาก 2 ที่');
  await b.keyboard.press('KeyE');
  await expect(b.locator('.car-talk')).toContainText('คุยกันในรถ 2 คน');
  await expect(cv).toHaveAttribute('data-private', '1');
  await expect(cvB).toHaveAttribute('data-private', '1');
  await expect(a.locator('.loc')).toContainText('ได้ยินกันในรถ: แพรว');

  // driving: the other screen sees the car move, and it stays when the key is let go
  const [x0] = await carAt(cv);
  await hold(a, 'ArrowRight', () => expect.poll(async () => (await carAt(cvB))[0]).toBeGreaterThan(x0! + 80));
  await parked(cv, cvB);

  // the driver gets out; the passenger takes the wheel
  await expect(async () => {
    await a.keyboard.press('KeyE');
    await expect(a.locator('.car-card')).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await expect(cv).toHaveAttribute('data-private', '0');
  await expect(b.locator('.car-card')).toContainText(/ที่นั่ง\s*1\/2/);
  await b.getByRole('button', { name: 'ที่คนขับ' }).click();
  await expect(b.locator('.car-seat').first()).toHaveClass(/\bme\b/);
  const [, y1] = await carAt(cvB);
  await hold(b, 'ArrowDown', () => expect.poll(async () => (await carAt(cv))[1]).toBeGreaterThan(y1! + 40));
  const left = await parked(cvB, cv);
  expect(left[2]).toBe(1);

  // out, and after a reload the car is where it was left
  await expect(async () => {
    await b.getByRole('button', { name: 'ลงรถ' }).click({ timeout: 500 });
    await expect(b.locator('.car-card')).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await expect(cv).toHaveAttribute('data-cars', '');
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await expect(cv).toHaveAttribute('data-decor', '1');
  expect(errors).toEqual([]);
});
