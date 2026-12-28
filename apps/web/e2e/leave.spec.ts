import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/** A weekday far enough ahead for the advance rule, as yyyy-mm-dd. */
function monday(weeks = 2) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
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

test('the owner turns the leave form on, a member asks, the owner approves and the member sees it', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลา');
  await openLeave(a);
  await a.getByRole('tab', { name: 'กฎวันลา' }).click();
  await a.getByRole('checkbox', { name: 'เปิดใช้ฟอร์มลาในบ้านนี้' }).check();
  await a.getByRole('button', { name: 'บันทึกกฎวันลา' }).click();
  await expect(a.locator('.toast', { hasText: 'บันทึกกฎวันลาแล้ว' })).toBeVisible();
  await a.getByRole('tab', { name: 'ขอลา' }).click();
  await expect(a.getByText('วันลาที่เหลือปี')).toBeVisible();
  await a.keyboard.press('Escape');

  // the member now has the row; the form is for ordinary days
  await openLeave(b);
  const day = monday();
  await pickDay(b, 'วันเริ่ม', day);
  await expect(b.getByRole('button', { name: 'วันสุดท้าย' })).toContainText(String(Number(day.slice(8))));
  // with no reason the button is shut and the box says why
  await expect(b.getByRole('button', { name: 'ส่งคำขอ' })).toBeDisabled();
  await expect(b.getByRole('status').filter({ hasText: 'ยังไม่ได้กรอกเหตุผล' })).toBeVisible();
  await b.getByLabel('เหตุผล').fill('ไปงานแต่ง');
  await expect(b.getByText(/นับเป็น 1 วัน/)).toBeVisible();
  await b.getByRole('button', { name: 'ส่งคำขอ' }).click();
  await expect(b.locator('.toast', { hasText: 'ส่งคำขอแล้ว รอ' })).toBeVisible();
  await expect(b.locator('.lvcard', { hasText: 'รออนุมัติ' })).toBeVisible();

  // nobody leads a team, so the owner decides; the reason is there for them
  await a.getByRole('button', { name: 'อื่น ๆ' }).first().click();
  await a.getByRole('button', { name: /ฟอร์มและคำขอ/ }).click();
  await a.getByRole('tab', { name: /รออนุมัติ/ }).click();
  await expect(a.locator('.lvcard', { hasText: 'ไปงานแต่ง' })).toBeVisible();
  await a.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await expect(a.locator('.toast', { hasText: 'อนุมัติคำขอของ' })).toBeVisible();
  await expect(b.locator('.lvcard.ok')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the owner imports holidays from a CSV, sets the year start and opens who is away', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านวันหยุด');
  await openLeave(a);
  await a.getByRole('tab', { name: 'กฎวันลา' }).click();
  await a.getByRole('button', { name: /วันหยุดบริษัท/ }).click();
  await expect(a.getByText('ยังไม่มีวันหยุด')).toBeVisible();
  await a.getByRole('button', { name: /นำเข้าจาก CSV/ }).click();
  await expect(a.locator('.lvcode')).toContainText('2027-01-01,วันขึ้นปีใหม่');
  // a heading row, a Gregorian row, a Buddhist row, one nobody can read and a day twice
  const csv = 'วันที่,ชื่อ\n2027-01-01,วันขึ้นปีใหม่\n13/04/2570,วันสงกรานต์\nเมษา,ผิด\n2027-01-01,ซ้ำ\n';
  await a.locator('input[type=file]').setInputFiles({ name: 'h.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(a.getByRole('status').filter({ hasText: 'จะเพิ่ม 2 วัน' })).toBeVisible();
  // the preview shows the file's own text, and the same day twice counts as a repeat
  await expect(a.getByRole('cell', { name: '13/04/2570', exact: true })).toBeVisible();
  await expect(a.getByRole('status').filter({ hasText: 'ซ้ำ 1 · อ่านไม่ได้ 1' })).toBeVisible();
  await expect(a.getByRole('cell', { name: 'ซ้ำ ข้าม' })).toBeVisible();
  await a.getByRole('button', { name: 'นำเข้า 2 วัน' }).click();
  await expect(a.locator('.toast', { hasText: 'นำเข้าวันหยุดแล้ว 2 วัน' })).toBeVisible();
  await expect(a.getByText('วันสงกรานต์')).toBeVisible();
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
