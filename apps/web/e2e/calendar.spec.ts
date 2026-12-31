import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, openSection, pickSection, twoInHouse } from './helpers';

test.afterEach(closePeople);

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** `n` days after a date, as yyyy-mm-dd. */
const later = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
/** A Wednesday at least a week ahead, with the days round it and the next Wednesday in the same month. */
function wednesday() {
  let day = later(today(), 7);
  while (new Date(day).getUTCDay() !== 3 || Number(day.slice(8)) < 4 || Number(day.slice(8)) > 21) day = later(day, 1);
  return day;
}
/** "6 ม.ค." */
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Open the calendar, and wait until the house has told what is in it. */
async function openCalendar(p: Page): Promise<Locator> {
  await openSection(p, 'นัด', 'ปฏิทิน');
  const cal = p.locator('.cal');
  await expect(cal.locator('.cal-view')).toHaveAttribute('aria-busy', 'false');
  return cal;
}
/** Go on by month until the day is in view. */
async function goTo(cal: Locator, day: string) {
  const cell = cal.locator(`.cal-cell[data-day="${day}"]:not(.out), .cal-dday[data-day="${day}"]:not(.out)`);
  for (let i = 0; i < 3 && !(await cell.count()); i++) await cal.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(cal.locator('.cal-view')).toHaveAttribute('aria-busy', 'false');
  return cell;
}
/** A new entry that starts from a day of the month. Bars lie over the middle of a day, its number is free. */
async function newOn(cal: Locator, day: string): Promise<Locator> {
  await (await goTo(cal, day)).click({ position: { x: 14, y: 14 } });
  await cal.locator('.cal-daypop').getByRole('button', { name: 'นัดใหม่' }).click();
  const form = cal.page().locator('.cal-form');
  await expect(form).toBeVisible();
  return form;
}
const pick = async (form: Locator, label: string, option: string | RegExp) => {
  await form.getByRole('button', { name: label, exact: true }).click();
  await form.getByRole('option', { name: option }).click();
};
/** Drag with the mouse, in steps like a hand. */
async function carry(p: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++)
    await p.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6);
}

test('two friends make an appointment: invited, answered, moved with the mouse and called off', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปฏิทิน');
  const day = wednesday();
  const calA = await openCalendar(a);
  const form = await newOn(calA, day);
  await expect(form.getByRole('button', { name: 'วันที่', exact: true })).toContainText(short(day));

  // without a name there is nothing to save
  await form.getByRole('button', { name: 'บันทึก' }).click();
  await expect(form.getByRole('alert')).toHaveText('ใส่ชื่อนัดก่อน');
  await form.getByLabel('ชื่อ', { exact: true }).fill('ประชุมทีม');
  await pick(form, 'เวลาเริ่ม', '10:00');
  await pick(form, 'ชวน', 'แพรว');
  await form.getByLabel('สถานที่หรือลิงก์').fill('ห้องใหญ่ ชั้น 2');
  await form.getByRole('button', { name: 'บันทึก' }).click();
  await expect(a.locator('.toast', { hasText: 'สร้างนัดและแจ้งทุกคนแล้ว' })).toBeVisible();
  const bar = calA.locator('.cal-bar', { hasText: 'ประชุมทีม' });
  await expect(bar).toContainText('10:00');

  // the bell tells who is invited, and leads to it
  await b.getByRole('button', { name: 'แจ้งเตือน', exact: true }).click();
  await b.locator('.bp-item', { hasText: 'ประชุมทีม' }).click();
  const detail = b.locator('.cal-detail');
  await expect(detail).toContainText('10:00–11:00 น.');
  await expect(detail).toContainText('ห้องใหญ่ ชั้น 2');
  await expect(detail).toContainText('คุณจะมาไหม');
  // somebody else's appointment is not theirs to change
  await expect(detail.getByRole('button', { name: 'แก้ไข' })).toHaveCount(0);
  await detail.getByRole('button', { name: 'มา', exact: true }).click();
  await expect(b.locator('.toast', { hasText: 'ตอบแล้วว่าจะมา' })).toBeVisible();
  await expect(detail).toContainText('คำตอบของคุณ');

  // the one who made it sees the answer
  await bar.click();
  await expect(a.locator('.cal-who .yes')).toHaveText('แพรว จะมา');
  await a.keyboard.press('Escape');

  // in the week it is carried to the day after, two hours later
  await calA.getByRole('tab', { name: 'สัปดาห์' }).click();
  const box = calA.locator('.cal-box[data-l="meet"]', { hasText: 'ประชุมทีม' });
  await box.scrollIntoViewIfNeeded();
  const at = (await box.boundingBox())!;
  const col = (await calA.locator(`.cal-col[data-day="${day}"]`).boundingBox())!;
  const from = { x: at.x + at.width / 2, y: at.y + 12 };
  await carry(a, from, { x: from.x + col.width, y: from.y + 96 });
  await expect(calA.locator('.cal-box.aim')).toHaveText('12:00–13:00 น.');
  await a.mouse.up();
  await expect(
    a.locator('.toast', { hasText: `ย้าย “ประชุมทีม” ไป ${short(later(day, 1))} 12:00–13:00 น. แล้ว` }),
  ).toBeVisible();
  await expect(calA.locator(`.cal-col[data-day="${later(day, 1)}"] .cal-box`, { hasText: 'ประชุมทีม' })).toBeVisible();

  // the other page follows, and its answer has to be given again for the new time
  await expect(detail).toContainText('12:00–13:00 น.');
  await expect(detail).toContainText('คุณจะมาไหม');

  // called off: it is gone for both
  await box.click();
  await a.locator('.cal-detail').getByRole('button', { name: 'ลบ' }).click();
  await a.locator('.cal-detail').getByRole('button', { name: 'ลบเลย' }).click();
  await expect(a.locator('.toast', { hasText: 'ลบ “ประชุมทีม” แล้ว' })).toBeVisible();
  await expect(box).toHaveCount(0);
  await expect(detail).toHaveCount(0);
  await expect(b.locator('.cal-bar', { hasText: 'ประชุมทีม' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('something that repeats is changed for one time or for all, and a time that suits both is found', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านนัดซ้ำ');
  const day = wednesday();
  const cal = await openCalendar(a);
  const form = await newOn(cal, day);
  await form.getByLabel('ชื่อ', { exact: true }).fill('ซิงก์งาน');
  await pick(form, 'ซ้ำ', /^ทุกสัปดาห์/);
  // the days it really falls on, worked out in Rust
  await expect(form.locator('.cal-next span').first()).toContainText(short(day));
  await expect(form.locator('.cal-next span').nth(1)).toContainText(short(later(day, 7)));
  await form.getByRole('checkbox', { name: 'ชวนทั้งบ้าน' }).check();
  await form.getByRole('button', { name: 'บันทึก' }).click();
  const bars = cal.locator('.cal-bar', { hasText: 'ซิงก์งาน' });
  await expect(bars.nth(1)).toBeVisible();

  // one time gets another name; the first ones keep theirs
  await bars.first().click();
  await a.locator('.cal-detail').getByRole('button', { name: 'แก้ไข' }).click();
  await a.getByRole('button', { name: /^เฉพาะครั้งนี้/ }).click();
  await expect(form.getByRole('button', { name: 'ซ้ำ', exact: true })).toHaveCount(0);
  await form.getByLabel('ชื่อ', { exact: true }).fill('ซิงก์งานกับลูกค้า');
  await form.getByRole('button', { name: 'บันทึก' }).click();
  await expect(a.locator('.toast', { hasText: 'บันทึกแล้ว' })).toBeVisible();
  await expect(cal.locator('.cal-bar', { hasText: 'ซิงก์งานกับลูกค้า' })).toHaveCount(1);

  // the search for a time knows that both are busy then
  const calB = await openCalendar(b);
  const other = await newOn(calB, day);
  await other.getByLabel('ชื่อ', { exact: true }).fill('คุยเรื่องงบ');
  await pick(other, 'ชวน', 'ต้น');
  await other.getByRole('button', { name: 'หาเวลาที่ว่างตรงกัน' }).click();
  await expect(other.locator('.cal-lines .clash')).toHaveCount(2);
  await other.locator('.cal-slots button', { hasText: 'ว่างทุกคน' }).first().click();
  await expect(other.locator('.cal-lines .clash')).toHaveCount(0);
  await other.getByRole('button', { name: 'บันทึก' }).click();
  await expect(b.locator('.toast', { hasText: 'สร้างนัดและแจ้งทุกคนแล้ว' })).toBeVisible();

  // all of the repeating one goes at once
  await cal.locator('.cal-bar', { hasText: 'ซิงก์งานกับลูกค้า' }).click();
  await a.locator('.cal-detail').getByRole('button', { name: 'ลบ' }).click();
  await a.getByRole('button', { name: /^ทุกครั้ง/ }).click();
  await expect(cal.locator('.cal-bar', { hasText: 'ซิงก์งาน' })).toHaveCount(0);
  await expect(cal.locator('.cal-bar', { hasText: 'คุยเรื่องงบ' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('on a phone the days are dots over a list, and an important date is there for everybody', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านวันสำคัญ');
  await a.setViewportSize({ width: 390, height: 844 });
  await a
    .getByRole('button', { name: /^เมนูบ้าน:/ })
    .first()
    .click();
  const day = wednesday();
  const cal = await openCalendar(a);
  // a week has no room here
  await expect(cal.getByRole('tab')).toHaveText(['เดือน', 'วัน', 'รายการ']);
  await (await goTo(cal, day)).click();
  await cal.getByRole('button', { name: 'เพิ่มในวันนี้' }).click();
  const form = a.locator('.cal-form');
  await form.getByRole('button', { name: 'วันสำคัญ' }).click();
  await form.getByLabel('ชื่อ', { exact: true }).fill('ส่งงานลูกค้า');
  await form.getByRole('button', { name: 'บันทึก' }).click();
  await expect(cal.locator('.cal-dayl .cal-row', { hasText: 'ส่งงานลูกค้า' })).toBeVisible();
  // nothing sticks out of the page
  expect(await a.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await cal.locator('.cal-dayl .cal-row', { hasText: 'ส่งงานลูกค้า' }).click();
  await expect(a.locator('.cal-detail.sheet')).toContainText('วันสำคัญ');
  await a.locator('.cal-detail').getByRole('button', { name: 'ปิด' }).click();
  await expect(a.locator('.cal-detail')).toHaveCount(0);

  // the same day for the other one, in the list of the next weeks
  const calB = await openCalendar(b);
  await calB.getByRole('tab', { name: 'รายการ' }).click();
  await expect(calB.locator('.cal-list .cal-row', { hasText: 'ส่งงานลูกค้า' })).toBeVisible();
  // and it can be left out of what they see
  await b.locator('.cal-layer[data-l="day"] input').uncheck();
  await expect(calB.locator('.cal-list .cal-row', { hasText: 'ส่งงานลูกค้า' })).toHaveCount(0);
  await calB.getByRole('button', { name: 'แสดงทั้งหมด' }).click();
  await expect(calB.locator('.cal-list .cal-row', { hasText: 'ส่งงานลูกค้า' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('my calendar goes along to other programs: a file of one appointment and an address of my own', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านลิงก์ปฏิทิน');
  const day = wednesday();
  const cal = await openCalendar(a);
  const form = await newOn(cal, day);
  await form.getByLabel('ชื่อ', { exact: true }).fill('พบหมอ');
  await form.getByRole('button', { name: 'บันทึก' }).click();
  await cal.locator('.cal-bar', { hasText: 'พบหมอ' }).click();
  const [download] = await Promise.all([
    a.waitForEvent('download'),
    a.locator('.cal-detail').getByRole('link', { name: 'ไฟล์ .ics' }).click(),
  ]);
  const file = readFileSync(await download.path(), 'utf8');
  expect(file).toContain('BEGIN:VEVENT');
  expect(file).toContain('SUMMARY:พบหมอ');
  await a.keyboard.press('Escape');

  await cal.getByRole('button', { name: 'เชื่อมกับปฏิทินอื่น และตั้งค่า' }).click();
  await form.getByRole('button', { name: 'สร้างลิงก์ของฉัน' }).click();
  const address = await form.getByLabel('ลิงก์ปฏิทินของฉัน').inputValue();
  // the address alone is enough, as for a program without a session. Here the page asks its own server for it
  const path = new URL(address).pathname;
  const feed = await a.request.get(path);
  expect(feed.status()).toBe(200);
  expect(await feed.text()).toContain('SUMMARY:พบหมอ');
  // the old address stops at once
  await form.getByRole('button', { name: 'ปิดลิงก์' }).click();
  await form.getByRole('button', { name: 'ปฏิทินที่เพิ่มไว้จะหยุด ยืนยัน' }).click();
  await expect(form.getByRole('button', { name: 'สร้างลิงก์ของฉัน' })).toBeVisible();
  expect((await a.request.get(path)).status()).toBe(404);

  // how leave is shown is a setting of the house, and only its owner has it here
  await pick(form, 'วันลาของคนอื่น', /^ชื่อ และประเภทการลา/);
  await expect(a.locator('.toast', { hasText: 'บันทึกให้ทั้งบ้านแล้ว' })).toBeVisible();
  await a.keyboard.press('Escape');
  await pickSection(a, 'นัดวง');
  await expect(a.locator('.sched-form')).toBeVisible();
  expect(errors).toEqual([]);
});
