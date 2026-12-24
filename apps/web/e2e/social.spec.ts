import { expect, type Page, test } from '@playwright/test';
import { closePeople, openActivity, twoInHouse } from './helpers';

test.afterEach(closePeople);
const panel = (page: Page) => page.getByRole('dialog', { name: 'กิจกรรมในบ้าน' });
const select = async (page: Page, tab: string) => {
  const modal = await openActivity(page, tab);
  await expect(modal.locator('.social-pane')).toBeVisible();
  return modal.locator('.social-pane');
};

test('a house invitation opens a game, a group poll creates one event and catchup displays it', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const poll = await select(a, 'โหวต');
  await poll.getByRole('button', { name: '＋ สร้างใหม่' }).click();
  await poll.getByRole('button', { name: 'เวลานัด' }).click();
  await poll.getByLabel('หัวข้อนัด').fill('ทริปของบ้าน');
  await poll.getByRole('button', { name: 'สร้างโหวต' }).click();
  const ballot = await select(b, 'โหวต');
  await ballot.getByRole('button', { name: 'เปิด', exact: true }).click();
  await ballot.locator('article button[aria-pressed]').first().click();
  await expect(ballot.getByText('ว่างมากที่สุด', { exact: true })).toBeVisible();
  await poll.getByRole('button', { name: 'ลงนัด', exact: true }).click();
  await poll.getByRole('button', { name: 'ยืนยันลงนัด' }).click();
  await expect(ballot.locator('article')).toHaveCount(0);
  const summary = await select(b, 'เรื่องที่พลาด');
  await expect(summary.getByText(/ทริปของบ้าน/)).toBeVisible();
  await panel(b).getByRole('button', { name: 'ปิด', exact: true }).click();
  const quick = await select(a, 'ชวนตั้งวง');
  await quick.getByRole('button', { name: 'ชวนคนในบ้าน' }).click();
  await expect(quick.getByText(/ขาดอีก/)).toBeVisible();
  await b.getByRole('button', { name: 'เข้าวงเลย', exact: true }).click();
  await expect(b.locator('.tview')).toBeVisible();
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});

test('private gifts, shared camera, mission and unopened capsule survive leaving the screen', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors);
  const gifts = await select(a, 'ของฝาก');
  await gifts.locator('select').selectOption({ label: 'แพรว' });
  await gifts.getByLabel('ข้อความแนบ').fill('พักดื่มกาแฟกัน');
  await gifts.getByRole('button', { name: 'ส่งของฝาก' }).click();
  const received = await select(b, 'ของฝาก');
  await received.getByRole('button', { name: 'เปิดของฝาก' }).click();
  await expect(received.getByText('พักดื่มกาแฟกัน')).toBeVisible();
  const camera = await select(a, 'ถ่ายรูปหมู่');
  await camera.getByRole('button', { name: 'ตั้งกล้องชวนเพื่อน' }).click();
  const friend = await select(b, 'ถ่ายรูปหมู่');
  await friend.getByRole('button', { name: 'กระโดด' }).click();
  await friend.getByRole('button', { name: 'ร่วมถ่ายรูป' }).click();
  await expect(camera.locator('figcaption')).toContainText('แพรว');
  await camera.getByRole('button', { name: 'นับถอยหลัง 5 วินาที' }).click();
  await expect(friend.getByRole('button', { name: 'ลบรูป', exact: true })).toBeVisible({ timeout: 20_000 });
  const missions = await select(b, 'ภารกิจ');
  await expect(missions.getByText(/ปลดล็อกแล้ว.*คืนดาวตก/)).toBeVisible();
  const timed = await select(a, 'แคปซูลเวลา');
  await timed.getByLabel('ข้อความในแคปซูล').fill('จดหมายวันหน้า');
  await timed.getByRole('button', { name: 'ปิดผนึกแคปซูล' }).click();
  await expect(timed.getByText(/รอเปิด/)).toBeVisible();
  await b.reload();
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const later = await select(b, 'แคปซูลเวลา');
  await expect(later.getByText(/รอเปิด/)).toBeVisible();
  await expect(later.getByText('จดหมายวันหน้า')).toHaveCount(0);
  await expect((await select(b, 'ถ่ายรูปหมู่')).locator('figcaption')).toContainText('ต้น');
  expect(errors.filter((e) => !/404|Failed to load resource/.test(e))).toEqual([]);
});
