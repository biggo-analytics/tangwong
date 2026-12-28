import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('existing houses retain access and only the owner can open the plan panel', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทดสอบ');
  for (const page of [a, b]) await page.getByRole('button', { name: 'อื่น ๆ', exact: true }).click();
  // one plan entry per person: the owner has the plan row (behind เพิ่มเติม), a member has the price link in the bottom row
  await expect(a.getByRole('button', { name: /แพ็กเกจและราคา/ })).toHaveCount(0);
  await expect(b.getByRole('button', { name: /แพ็กเกจและราคา/ })).toBeVisible();
  await b.getByRole('button', { name: /^เพิ่มเติม/ }).click();
  await expect(b.getByRole('button', { name: /แพ็กเกจและการใช้งาน/ })).toHaveCount(0);
  await a.getByRole('button', { name: /^เพิ่มเติม/ }).click();
  await a.getByRole('button', { name: /แพ็กเกจและการใช้งาน/ }).click();
  const panel = a.getByRole('dialog', { name: 'แพ็กเกจของบ้าน' });
  await expect(panel.getByRole('heading', { name: 'สิทธิ์เดิม · Full Option' })).toBeVisible();
  await expect(panel).toContainText('ทุกห้องเลือกใช้เครื่องมือได้ครบ');
  await expect(panel).not.toContainText('Free');
  await expect(panel.getByRole('button', { name: 'เลือกแพ็กเกจและส่วนเสริม' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'เริ่มทดลอง Lite' })).toHaveCount(0);
  await expect(panel.getByRole('link', { name: 'เทียบแพ็กเกจทั้งหมด' })).toHaveAttribute('href', '/pricing');
  expect(errors).toEqual([]);
});
