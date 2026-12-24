import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('hearts, comments, a reply and deleting on a board note', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโน้ตสังคม');
  await a.getByRole('button', { name: 'บอร์ด' }).click();
  await a.getByPlaceholder('เขียนโน้ตแปะบอร์ด').fill('ใครว่างคืนนี้');
  await a.getByRole('button', { name: 'แปะโน้ต' }).click();
  await a.keyboard.press('Escape');

  // B hearts it: A sees the count and who
  await b.getByRole('button', { name: 'บอร์ด' }).click();
  const cardB = b.locator('.bc', { hasText: 'ใครว่างคืนนี้' });
  await cardB.getByRole('button', { name: 'ให้หัวใจ' }).click();
  await expect(cardB.getByRole('button', { name: 'เอาหัวใจออก' })).toHaveAttribute('aria-pressed', 'true');
  await a.getByRole('button', { name: 'บอร์ด' }).click();
  const cardA = a.locator('.bc', { hasText: 'ใครว่างคืนนี้' });
  await cardA.getByRole('button', { name: '1 คน' }).click();
  await expect(cardA.locator('.bs-who li')).toHaveCount(1);

  // B comments, A gets a notice and replies
  await cardB.getByRole('button', { name: /ความคิดเห็น 0/ }).click();
  await cardB.getByRole('textbox', { name: 'ความคิดเห็น' }).fill('ว่างครับ');
  await cardB.getByRole('button', { name: 'ส่ง' }).click();
  await expect(cardA.getByRole('button', { name: /ความคิดเห็น 1/ })).toBeVisible();
  // A closes the board and taps the bell notice: the board opens on that note with its thread open
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'แจ้งเตือน' }).click();
  await a.getByRole('button', { name: /ความคิดเห็นในโน้ตของคุณ/ }).click();
  await expect(cardA.getByRole('button', { name: /ความคิดเห็น 1/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(cardA.locator('.bs-c', { hasText: 'ว่างครับ' })).toBeVisible();
  await cardA.getByRole('button', { name: 'ตอบกลับ' }).click();
  await cardA.getByRole('textbox', { name: 'ตอบกลับ' }).fill('งั้นสองทุ่ม');
  await cardA
    .locator('form', { has: a.getByRole('textbox', { name: 'ตอบกลับ' }) })
    .getByRole('button', { name: 'ส่ง' })
    .click();
  await expect(cardB.locator('.bs-c.re', { hasText: 'งั้นสองทุ่ม' })).toBeVisible();

  // B deletes the comment that has a reply: it stays as "deleted"
  await cardB.locator('.bs-c', { hasText: 'ว่างครับ' }).getByRole('button', { name: 'ลบ' }).first().click();
  await expect(cardB.getByText('ความคิดเห็นถูกลบ')).toBeVisible();
  await expect(cardB.getByText('ว่างครับ')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a link from a comment notification (?note=) opens the board with that note and its thread', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลิงก์โน้ต');
  await a.getByRole('button', { name: 'บอร์ด' }).click();
  await a.getByPlaceholder('เขียนโน้ตแปะบอร์ด').fill('นัดกินข้าวปีใหม่');
  await a.getByRole('button', { name: 'แปะโน้ต' }).click();
  await a.keyboard.press('Escape');
  await b.getByRole('button', { name: 'บอร์ด' }).click();
  const cardB = b.locator('.bc', { hasText: 'นัดกินข้าวปีใหม่' });
  await cardB.getByRole('button', { name: /ความคิดเห็น 0/ }).click();
  await cardB.getByRole('textbox', { name: 'ความคิดเห็น' }).fill('ว่างค่ะ');
  await cardB.getByRole('button', { name: 'ส่ง' }).click();
  // A opens the house from the notification link: the first note of a new house is number 1
  await a.goto(`${new URL(a.url()).pathname}?note=1`);
  const cardA = a.locator('.bc', { hasText: 'นัดกินข้าวปีใหม่' });
  await expect(cardA.getByRole('button', { name: /ความคิดเห็น 1/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(cardA.locator('.bs-c', { hasText: 'ว่างค่ะ' })).toBeVisible();
  await expect(a).not.toHaveURL(/note=/);
  expect(errors).toEqual([]);
});
