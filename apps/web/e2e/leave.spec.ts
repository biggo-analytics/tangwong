import { expect, type Page, test } from '@playwright/test';
import { TH_HOLIDAYS } from '@tangwong/protocol/holidays';
import { closePeople, goToDay, openCalendar, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** `n` days after a date, as yyyy-mm-dd. */
const later = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A Monday far enough ahead for the advance rule; the house works on it and on the day after it. */
function monday() {
  const off = new Set(Object.values(TH_HOLIDAYS).flatMap((days) => days.map((h) => h.day)));
  let day = later(new Date().toISOString().slice(0, 10), 14);
  while (new Date(day).getUTCDay() !== 1 || off.has(day) || off.has(later(day, 1))) day = later(day, 1);
  return day;
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** Pick a day (yyyy-mm-dd) in the month grid of the row named `label`, paging to its month first. */
async function pickDay(p: Page, label: string, iso: string) {
  await p.getByRole('button', { name: label, exact: true }).click();
  const dlg = p.getByRole('dialog');
  const title = `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(0, 4)) + 543}`;
  for (let i = 0; i < 24 && !(await dlg.getByText(title, { exact: true }).count()); i++)
    await dlg.getByRole('button', { name: 'เดือนถัดไป' }).click();
  await dlg.getByRole('button', { name: `${Number(iso.slice(8))} ${title}`, exact: true }).click();
}

async function openLeave(p: Page) {
  await p.getByRole('button', { name: 'อื่น ๆ' }).first().click();
  await p.getByRole('button', { name: /ฟอร์มและคำขอ/ }).click();
  await expect(p.locator('.lv')).toBeVisible();
}

/** The owner opens the window and lets everybody ask for leave. */
async function turnOn(p: Page) {
  await openLeave(p);
  await p.getByRole('tab', { name: 'กฎวันลา' }).click();
  await p.getByRole('checkbox', { name: 'เปิดใช้ฟอร์มลาในบ้านนี้' }).check();
  await p.getByRole('button', { name: 'บันทึกกฎวันลา' }).click();
  await expect(p.locator('.toast', { hasText: 'บันทึกกฎวันลาแล้ว' })).toBeVisible();
}

test('the owner turns the leave form on, a member asks, the owner approves and the member sees it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลา');
  await turnOn(a);
  await a.getByRole('tab', { name: 'ขอลา' }).click();
  await expect(a.getByText('วันลาที่เหลือปี')).toBeVisible();
  await a.keyboard.press('Escape');

  // the member now has the row; the form is for ordinary days
  await openLeave(b);
  const day = monday();
  await pickDay(b, 'วันเริ่ม', day);
  await expect(b.getByRole('button', { name: 'วันสุดท้าย' })).toContainText(String(Number(day.slice(8))));
  // with no reason the button is shut and the form says why
  await expect(b.getByRole('button', { name: 'ส่งคำขอ' })).toBeDisabled();
  await expect(b.getByRole('status').filter({ hasText: 'ยังไม่ได้กรอกเหตุผล' })).toBeVisible();
  await b.getByLabel('เหตุผล').fill('ไปงานแต่ง');
  await expect(b.getByText(/นับเป็น 1 วัน/)).toBeVisible();
  await b.getByRole('button', { name: 'ส่งคำขอ' }).click();
  await expect(b.locator('.toast', { hasText: 'ส่งคำขอแล้ว รอ' })).toBeVisible();
  await expect(b.locator('.lvcard', { hasText: 'รออนุมัติ' })).toBeVisible();

  // nobody leads a team, so the owner decides. The window opens on what waits, and the reason is there for them
  await openLeave(a);
  await expect(a.getByRole('tab', { name: 'รออนุมัติ 1' })).toHaveAttribute('aria-selected', 'true');
  await expect(a.locator('.lvcard', { hasText: 'ไปงานแต่ง' })).toBeVisible();
  await a.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await expect(a.locator('.toast', { hasText: 'อนุมัติคำขอของ' })).toBeVisible();
  await expect(b.locator('.lvcard.ok')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a request goes back for a change, is sent again, approved with a word and taken back', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านใบลา');
  await turnOn(a);

  // two days, with a document
  await openLeave(b);
  const day = monday();
  await pickDay(b, 'วันเริ่ม', day);
  await pickDay(b, 'วันสุดท้าย', later(day, 1));
  await b.getByLabel('เหตุผล').fill('กลับบ้าน');
  const paper = { name: 'ticket.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };
  await b.getByLabel('ไฟล์เอกสาร').setInputFiles(paper);
  await expect(b.getByRole('link', { name: /ticket\.pdf/ })).toBeVisible();
  await b.getByRole('button', { name: 'ส่งคำขอ' }).click();
  await b.locator('.lvopen').click();
  await expect(b.getByText('รอ ต้น (เจ้าของบ้าน)')).toBeVisible();

  // a notice brings the owner to what waits. It goes back with a word, never without one
  await a.goto(`${new URL(a.url()).pathname}?leave=inbox`);
  await a.locator('.lvopen').click();
  await expect(a.getByRole('link', { name: /ticket\.pdf/ })).toBeVisible();
  await a.getByRole('button', { name: 'ส่งกลับให้แก้ไข' }).click();
  await expect(a.locator('.toast', { hasText: 'เขียนก่อนว่าต้องแก้อะไร' })).toBeVisible();
  await a.getByLabel('ข้อความถึง แพรว').fill('วันที่สองมีประชุม');
  await a.getByRole('button', { name: 'ส่งกลับให้แก้ไข' }).click();
  await expect(a.getByText('รอ แพรว แก้ไขแล้วส่งใหม่')).toBeVisible();

  // the member makes it one day and sends it again; the document stays on it
  await expect(b.getByRole('status').filter({ hasText: 'วันที่สองมีประชุม' })).toBeVisible();
  await b.getByRole('button', { name: 'แก้ไขแล้วส่งใหม่' }).click();
  await pickDay(b, 'วันสุดท้าย', day);
  await expect(b.getByText(/นับเป็น 1 วัน/)).toBeVisible();
  await b.getByRole('button', { name: 'บันทึกและส่งใหม่' }).click();
  await expect(b.getByRole('button', { name: 'เตือนผู้อนุมัติ' })).toBeVisible();
  await expect(b.getByRole('link', { name: /ticket\.pdf/ })).toBeVisible();

  // the page the owner left open has it again
  await a.getByLabel('ข้อความถึง แพรว').fill('เดินทางปลอดภัย');
  await a.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await expect(a.locator('.lvtop .lvpill')).toHaveText('อนุมัติแล้ว');
  await expect(b.locator('.lvtop .lvpill')).toHaveText('อนุมัติแล้ว');
  await expect(b.getByText('เดินทางปลอดภัย')).toBeVisible();

  // leave that has not begun is the member's to take back
  await b.getByRole('button', { name: 'ยกเลิกวันลา' }).click();
  await b.getByRole('button', { name: 'กดอีกครั้งเพื่อยืนยัน' }).click();
  await expect(b.locator('.lvtop .lvpill')).toHaveText('ยกเลิกแล้ว');
  expect(errors).toEqual([]);
});

/** Pick one line of a list in the leave window. */
async function choose(p: Page, label: string, option: string | RegExp) {
  await p.getByRole('button', { name: label, exact: true }).click();
  await p.getByRole('option', { name: option }).click();
}

test('two hours of leave are asked for from the calendar, agreed to and shown there to both', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลาเป็นชั่วโมง');
  await turnOn(a);
  await a.keyboard.press('Escape');

  // a day of the member's calendar, and two hours of it
  const day = monday();
  const calB = await openCalendar(b);
  await (await goToDay(calB, day)).click({ position: { x: 14, y: 14 } });
  await calB.locator('.cal-daypop').getByRole('button', { name: 'ขอลา' }).click();
  await expect(b.getByRole('button', { name: 'วันเริ่ม' })).toHaveText(new RegExp(`\\b${Number(day.slice(8))} `));
  await choose(b, 'ช่วงเวลา', /ระบุเวลา/);
  await choose(b, 'ตั้งแต่เวลา', '10:00');
  await choose(b, 'ถึงเวลา', '12:00');
  await expect(b.getByText(/นับเป็น 2 ชม\./)).toBeVisible();
  await b.getByLabel('เหตุผล').fill('ไปธนาคาร');
  await b.getByRole('button', { name: 'ส่งคำขอ' }).click();
  await expect(b.locator('.toast', { hasText: 'ส่งคำขอแล้ว รอ' })).toBeVisible();
  await b.keyboard.press('Escape');

  // the owner finds the question in the same place, and goes from it to the request
  const calA = await openCalendar(a);
  await goToDay(calA, day);
  await calA.locator('.cal-bar', { hasText: 'แพรว ขอลาพักร้อน' }).click();
  await expect(a.locator('.cal-detail')).toContainText('รอคุณอนุมัติ');
  await expect(a.locator('.cal-detail')).toContainText('10:00–12:00 น.');
  await a.getByRole('button', { name: 'ตรวจใบลา' }).click();
  await a.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await expect(a.locator('.lvtop .lvpill')).toHaveText('อนุมัติแล้ว');
  await a.keyboard.press('Escape');

  // agreed: the same two hours for everybody, and what kind of leave it is only for the one who takes it
  for (const [p, text] of [
    [a, '10:00แพรว ลา'],
    [b, '10:00แพรว ลาพักร้อน'],
  ] as const) {
    const cal = await openCalendar(p);
    await goToDay(cal, day);
    await expect(cal.locator('.cal-bar[data-l="leave"]')).toHaveText(text);
  }
  expect(errors).toEqual([]);
});

/** The house works today, whatever day that is: on every weekday, and a public holiday of today is taken out. */
async function workToday(p: Page) {
  await p.getByRole('button', { name: /วันทำงานของบ้าน/ }).click();
  for (const name of ['วันเสาร์', 'วันอาทิตย์']) await p.getByRole('button', { name, exact: true }).click();
  await p.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(p.locator('.toast', { hasText: 'บันทึกวันทำงานแล้ว' })).toBeVisible();
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const holiday = TH_HOLIDAYS[Number(today.slice(0, 4))]?.find((h) => h.day === today);
  if (!holiday) return;
  await p.getByRole('button', { name: /วันหยุดบริษัท/ }).click();
  const date = p.locator('.lvd', { hasText: `${Number(today.slice(8))}${MONTHS[Number(today.slice(5, 7)) - 1]}` });
  const row = p.locator('.lvhol', { has: date, hasText: holiday.short }).first();
  await row.getByRole('button', { name: `ลบ ${holiday.short}` }).click();
  await expect(p.locator('.toast', { hasText: `ลบ ${holiday.short} แล้ว` })).toBeVisible();
  await p.getByRole('button', { name: 'กฎวันลา' }).click();
}

test('a holiday and leave of today stand over the rooms, at the meeting room and beside the person', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านหยุดวันนี้');
  await turnOn(a);
  await workToday(a);

  await openLeave(b);
  await choose(b, 'ประเภทการลา', /^ลาป่วย/);
  await b.getByLabel('เหตุผล').fill('ไม่สบาย');
  await b.getByRole('button', { name: 'แจ้งลา' }).click();
  await expect(b.locator('.toast', { hasText: 'แจ้งลาแล้ว' })).toBeVisible();
  await expect(a.locator('.pinfo', { hasText: 'แพรว' }).first().locator('.offm')).toHaveText('ลาวันนี้');
  await expect(a.locator('.offl')).toHaveText('วันนี้ลา 1 คนแพรว');

  // the owner closes the house for today: one sign for both of them at once
  await a.getByRole('button', { name: /วันหยุดบริษัท/ }).click();
  await a.getByRole('button', { name: 'เพิ่มวันหยุด' }).click();
  await a.getByLabel('ชื่อวันหยุด').fill('วันเกิดบริษัท');
  await a.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  await expect(a.locator('.toast', { hasText: 'เพิ่มวันหยุดแล้ว' })).toBeVisible();
  for (const p of [a, b]) {
    await p.keyboard.press('Escape');
    await expect(p.locator('.offl')).toHaveText('วันนี้วันหยุดวันเกิดบริษัท');
    await expect(p.locator('.prow-n', { hasText: 'ห้องประชุม' }).locator('.offm')).toHaveText('วันหยุด');
  }
  // the line leads to the day in the calendar
  await b.locator('.offl').click();
  await expect(b.locator('.cal-cell.today')).toHaveClass(/\bhol\b/);
  await expect(b.locator('.cal-bar[data-l="holiday"]', { hasText: 'วันเกิดบริษัท' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the owner imports holidays from a CSV, sets the year start and opens who is away', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวันหยุด');
  await openLeave(a);
  await a.getByRole('tab', { name: 'กฎวันลา' }).click();
  await a.getByRole('button', { name: /วันหยุดบริษัท/ }).click();
  // the public holidays of a year that has been announced are there from the start
  const year = new Date(Date.now() + 7 * 3_600_000).getUTCFullYear();
  await expect(a.locator('.lvhol')).toHaveCount(TH_HOLIDAYS[year]?.length ?? 0);
  await a.getByRole('button', { name: /นำเข้าจาก CSV/ }).click();
  await expect(a.locator('.lvcode')).toContainText('2027-01-01,วันขึ้นปีใหม่');
  // a heading row, a Gregorian row, a Buddhist row, one nobody can read and a day twice
  const csv = `วันที่,ชื่อ\n${year + 1}-08-08,วันตั้งบริษัท\n09/08/${year + 544},วันเที่ยวบริษัท\nเมษา,ผิด\n${year + 1}-08-08,ซ้ำ\n`;
  await a.locator('input[type=file]').setInputFiles({ name: 'h.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(a.getByRole('status').filter({ hasText: 'จะเพิ่ม 2 วัน' })).toBeVisible();
  // the preview shows the file's own text, and the same day twice counts as a repeat
  await expect(a.getByRole('cell', { name: `09/08/${year + 544}`, exact: true })).toBeVisible();
  await expect(a.getByRole('status').filter({ hasText: 'ซ้ำ 1 · อ่านไม่ได้ 1' })).toBeVisible();
  await expect(a.getByRole('cell', { name: 'ซ้ำ ข้าม' })).toBeVisible();
  await a.getByRole('button', { name: 'นำเข้า 2 วัน' }).click();
  await expect(a.locator('.toast', { hasText: 'นำเข้าวันหยุดแล้ว 2 วัน' })).toBeVisible();
  await expect(a.getByText('วันเที่ยวบริษัท')).toBeVisible();
  await a.getByRole('button', { name: 'กฎวันลา' }).click();

  // the year start and the carry over
  await a.getByRole('button', { name: /ปีเริ่มนับ/ }).click();
  await a.getByRole('button', { name: /1 ตุลาคม/ }).click();
  await a.getByRole('checkbox', { name: 'ยกไปปีหน้า' }).check();
  await a.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(a.locator('.toast', { hasText: 'บันทึกปีเริ่มนับแล้ว' })).toBeVisible();

  // the export page shows the first rows of the file; nobody has asked for leave yet
  await a.getByRole('button', { name: /ส่งออก/ }).click();
  await expect(a.getByText('ตัวอย่างไฟล์ (3 แถวแรก)')).toBeVisible();
  await expect(a.getByText('ยังไม่มีการลาในช่วงนี้')).toBeVisible();
  await a.getByRole('button', { name: 'กฎวันลา' }).click();

  // who is away: the owner sees the page, with no reason on it
  await a.getByRole('tab', { name: 'ใครลาบ้าง' }).click();
  await expect(a.getByText('คุณเห็นทุกคนในบ้าน')).toBeVisible();
  await expect(a.getByText('เดือนนี้ไม่มีใครลา')).toBeVisible();
  expect(errors).toEqual([]);
});
