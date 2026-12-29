import { deflateSync } from 'node:zlib';
import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('a picture in the chat opens in the viewer, not a new tab', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านดูรูป');
  const pages: string[] = [];
  a.context().on('page', (p) => pages.push(p.url()));
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chat = a.locator('.chat');
  await chat.locator('input[type=file]').setInputFiles([
    { name: 'หนึ่ง.png', mimeType: 'image/png', buffer: PNG },
    { name: 'สอง.png', mimeType: 'image/png', buffer: PNG },
  ]);
  await chat.getByRole('button', { name: 'ส่ง' }).click();
  const imgs = chat.locator('ol a.fmsg.img');
  await expect(imgs).toHaveCount(2);

  const dialog = a.getByRole('dialog', { name: 'ดูรูป' });
  await imgs.first().click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('1/2')).toBeVisible();
  expect(pages).toEqual([]);
  await expect(dialog.getByRole('link', { name: 'ดาวน์โหลด' })).toHaveAttribute('href', /\/files\/[^/?]+\?v=2&dl=1$/);
  await expect(dialog.getByRole('button', { name: 'รูปก่อนหน้า' })).toHaveCount(0);

  await a.keyboard.press('ArrowRight');
  await expect(dialog.getByText('2/2')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'รูปถัดไป' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'รูปก่อนหน้า' }).click();
  await expect(dialog.getByText('1/2')).toBeVisible();

  await a.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(imgs.first()).toBeFocused();

  // a click on the dark backdrop closes it, a click on the picture does not
  await imgs.nth(1).click();
  await expect(dialog.getByText('2/2')).toBeVisible();
  await dialog.locator('img').click();
  await expect(dialog).toBeVisible();
  await a.locator('.imgv').click({ position: { x: 4, y: 300 } });
  await expect(dialog).toBeHidden();
  await expect(imgs.nth(1)).toBeFocused();

  // the close button
  await imgs.first().click();
  await dialog.getByRole('button', { name: 'ปิด' }).click();
  await expect(dialog).toBeHidden();
  expect(pages).toEqual([]);
  expect(errors).toEqual([]);
});

/** A plain grey picture of the given size (no game graphics). */
function grey(w: number, h: number) {
  const crc = (b: Buffer) => {
    let t = 0xffffffff;
    for (const x of b) {
      let c = (t ^ x) & 0xff;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t = (t >>> 8) ^ c;
    }
    return (t ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = 2;
  const row = Buffer.alloc(1 + w * 3, 0x80);
  row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [
  { name: 'desktop', width: 1590, height: 812 },
  { name: 'phone', width: 390, height: 800 },
]) {
  test(`the picture always fits under the top bar (${size.name})`, async ({ browser }) => {
    const errors: string[] = [];
    let a: Page;
    if (size.name === 'phone') {
      a = await person(await browser.newContext({ viewport: size, locale: 'th-TH' }), errors);
      await a.goto('/');
      await onboard(a, 'ต้น');
      await a.getByLabel('ชื่อบ้าน').fill('บ้านพอดีจอ');
      await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
      await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
      await expect(a.getByText('เชื่อมต่อแล้ว')).toBeAttached();
      await a.getByRole('button', { name: 'แชท', exact: true }).click();
    } else {
      ({ a } = await twoInHouse(browser, errors, 'บ้านพอดีจอ'));
      await a.setViewportSize(size);
      await a.getByRole('button', { name: /^แชท/ }).click();
    }
    const chat = a.locator('.chat');
    if (size.name === 'phone') await chat.getByRole('button', { name: /ห้องรวม/ }).click();
    await chat.locator('input[type=file]').setInputFiles([
      { name: 'wide.png', mimeType: 'image/png', buffer: grey(3200, 1200) },
      { name: 'tall.png', mimeType: 'image/png', buffer: grey(600, 2400) },
      { name: 'small.png', mimeType: 'image/png', buffer: grey(40, 30) },
    ]);
    await chat.getByRole('button', { name: 'ส่ง' }).click();
    const imgs = chat.locator('ol a.fmsg.img');
    await expect(imgs).toHaveCount(3);
    const dialog = a.getByRole('dialog', { name: 'ดูรูป' });
    await imgs.first().click();
    await expect(dialog).toBeVisible();
    const natural: [number, number][] = [
      [3200, 1200],
      [600, 2400],
      [40, 30],
    ];
    for (const [i, [w, h]] of natural.entries()) {
      if (i > 0) await a.keyboard.press('ArrowRight');
      await expect(dialog.getByText(`${i + 1}/3`)).toBeVisible();
      const img = dialog.locator('img');
      await expect(img).toHaveJSProperty('complete', true);
      // wait for the fade-in to finish: the rect is only final once it stops growing
      await expect
        .poll(async () => {
          const r = await img.boundingBox();
          const bar = await dialog.locator('.imgv-head').boundingBox();
          if (!r || !bar) return 'missing';
          const inside =
            r.x >= -0.5 &&
            r.y >= bar.y + bar.height - 0.5 &&
            r.x + r.width <= size.width + 0.5 &&
            r.y + r.height <= size.height + 0.5;
          // never larger than the real picture
          return inside && r.width <= w + 0.5 && r.height <= h + 0.5 ? 'fits' : JSON.stringify(r);
        })
        .toBe('fits');
    }
    expect(errors).toEqual([]);
  });
}
