import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function mixer(page: Page) {
  await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  await page.getByRole('button', { name: /^ปรับความดังเสียง/ }).click();
  return page.getByRole('dialog', { name: 'ปรับความดังเสียง' });
}

test('each kind of sound has its own volume, kept on this device only', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านปรับเสียง');
  const m = await mixer(a);
  const ROWS = ['เสียงเพื่อน', 'เพลงในบ้าน', 'เสียงเกมและเอฟเฟกต์', 'แชทส่วนตัว', 'แชทบ้าน', 'เสียงเรียกสาย', 'ชวนเล่นเกม'];
  await expect(m.getByRole('slider')).toHaveCount(7);
  for (const [i, name] of ROWS.entries()) await expect(m.getByRole('slider').nth(i)).toHaveAccessibleName(name);
  // friends: normal (50%); the music: its own 70%; every sound row starts at 50%
  await expect(m.getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('50');
  for (const name of ROWS.slice(2)) await expect(m.getByRole('slider', { name })).toHaveValue('50');
  await expect(m.getByText('ปกติ')).toHaveCount(1);
  // only the four alert rows choose their sound
  await expect(m.getByRole('button', { name: /^(แชทส่วนตัว|แชทบ้าน|เสียงเรียกสาย|ชวนเล่นเกม):/ })).toHaveCount(4);
  await expect(m.getByRole('button', { name: /^เสียงเกมและเอฟเฟกต์:/ })).toHaveCount(0);

  await m.getByRole('slider', { name: 'เสียงเพื่อน' }).fill('40');
  await m.getByRole('slider', { name: 'เพลงในบ้าน' }).fill('20');
  await m.getByRole('slider', { name: 'เสียงเกมและเอฟเฟกต์' }).fill('60');
  await m.getByRole('slider', { name: 'แชทส่วนตัว' }).fill('0');
  await m.getByRole('slider', { name: 'แชทบ้าน' }).fill('30');
  await m.getByRole('slider', { name: 'เสียงเรียกสาย' }).fill('100');
  await m.getByRole('slider', { name: 'ชวนเล่นเกม' }).fill('80');
  await expect(m.getByText('40%')).toBeVisible();

  // the picker: a list of the one library, kept open while a slider moves and after choosing
  const ringPick = m.getByRole('button', { name: /^เสียงเรียกสาย:/ });
  await expect(ringPick).toContainText('กริ่งมือถือ (สั่นรัว)');
  await ringPick.click();
  const list = m.getByRole('listbox', { name: 'เสียงเรียกสาย' });
  await expect(list.getByRole('option')).toHaveCount(8);
  await expect(list.getByRole('option', { name: 'กริ่งมือถือ (สั่นรัว)' })).toHaveAttribute('aria-selected', 'true');
  await expect(list.getByRole('button', { name: 'ฟัง กริ่งโทรศัพท์' })).toBeVisible();
  await list.getByRole('button', { name: 'ฟัง กริ่งโทรศัพท์' }).click();
  await expect(list).toBeVisible();
  await m.getByRole('slider', { name: 'เสียงเรียกสาย' }).fill('90');
  await expect(list).toBeVisible();
  await list.getByRole('option', { name: 'เคาะประตู' }).click();
  await expect(list).toBeVisible();
  await expect(ringPick).toContainText('เคาะประตู');
  // Escape closes the list only, the dialog stays; pressing the button again also closes it
  await a.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(m).toBeVisible();
  await ringPick.click();
  await expect(list).toBeVisible();
  await ringPick.click();
  await expect(list).toHaveCount(0);
  // the keyboard: arrows move, Enter chooses
  await m.getByRole('button', { name: /^ชวนเล่นเกม:/ }).click();
  await a.keyboard.press('ArrowDown');
  await a.keyboard.press('Enter');
  await expect(m.getByRole('button', { name: /^ชวนเล่นเกม:/ })).toContainText('กริ่งนุ่ม (เสียงเดิม)');
  // a press outside closes it
  await m.getByRole('heading', { name: 'ปรับความดังเสียง' }).click();
  await expect(m.getByRole('listbox')).toHaveCount(0);
  await m.getByRole('button', { name: 'เสร็จแล้ว' }).click();

  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  const again = await mixer(a);
  await expect(again.getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('40');
  await expect(again.getByRole('slider', { name: 'เพลงในบ้าน' })).toHaveValue('20');
  await expect(again.getByRole('slider', { name: 'เสียงเกมและเอฟเฟกต์' })).toHaveValue('60');
  await expect(again.getByRole('slider', { name: 'แชทส่วนตัว' })).toHaveValue('0');
  await expect(again.getByRole('slider', { name: 'แชทบ้าน' })).toHaveValue('30');
  await expect(again.getByRole('slider', { name: 'เสียงเรียกสาย' })).toHaveValue('90');
  await expect(again.getByRole('slider', { name: 'ชวนเล่นเกม' })).toHaveValue('80');
  await expect(again.getByRole('button', { name: /^เสียงเรียกสาย:/ })).toContainText('เคาะประตู');
  await expect(again.getByRole('button', { name: /^ชวนเล่นเกม:/ })).toContainText('กริ่งนุ่ม (เสียงเดิม)');
  await again.getByRole('button', { name: 'คืนค่าเดิม' }).click();
  await expect(again.getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('50');
  await expect(again.getByRole('slider', { name: 'เสียงเรียกสาย' })).toHaveValue('50');
  await expect(again.getByRole('slider', { name: 'เพลงในบ้าน' })).toHaveValue('70');
  await expect(again.getByRole('button', { name: /^เสียงเรียกสาย:/ })).toContainText('กริ่งมือถือ (สั่นรัว)');
  await expect(again.getByRole('button', { name: /^ชวนเล่นเกม:/ })).toContainText('กริ่งโทรศัพท์');
  // the slider rows keep 20px from the modal's edges, even on a narrow phone
  for (const width of [360, 390, 1280]) {
    await a.setViewportSize({ width, height: 800 });
    const label = await again.locator('.vmix label span').first().boundingBox();
    const pct = await again.locator('.vmix output').first().boundingBox();
    const dialog = await again.boundingBox();
    expect(label!.x - dialog!.x).toBeGreaterThanOrEqual(20);
    expect(dialog!.x + dialog!.width - (pct!.x + pct!.width)).toBeGreaterThanOrEqual(20);
  }

  // another person's browser is not touched
  await expect((await mixer(b)).getByRole('slider', { name: 'เสียงเพื่อน' })).toHaveValue('50');
  expect(errors).toEqual([]);
});
