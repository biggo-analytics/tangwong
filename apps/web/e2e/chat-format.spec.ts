import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}

test('toolbar and shortcuts format the text; Markdown renders safely; search and links read the raw text', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านรูปแบบ');
  await openChat(a);
  await openChat(b);
  const chatA = a.locator('.chat');
  const chatB = b.locator('.chat');
  const box = chatA.getByLabel('ข้อความ');

  // toolbar on a selection, and shortcuts
  await box.fill('สวัสดี');
  await box.press('ControlOrMeta+a');
  await chatA.getByRole('button', { name: 'ตัวหนา' }).click();
  await expect(box).toHaveValue('**สวัสดี**');
  await box.press('ControlOrMeta+a');
  await box.press('Control+Shift+x');
  await expect(box).toHaveValue('~~**สวัสดี**~~');
  await box.fill('คำ');
  await box.press('ControlOrMeta+a');
  await box.press('Control+i');
  await expect(box).toHaveValue('*คำ*');
  await box.fill('บรรทัด');
  await box.press('ControlOrMeta+a');
  await chatA.getByRole('button', { name: 'รายการตัวเลข' }).click();
  await expect(box).toHaveValue('1. บรรทัด');
  await box.press('ControlOrMeta+a');
  await chatA.getByRole('button', { name: 'บล็อกโค้ด' }).click();
  await expect(box).toHaveValue('```\n1. บรรทัด\n```');
  await box.fill('');
  await a.waitForTimeout(500);

  // Shift+Enter is a new line, Enter sends
  await box.fill('บรรทัดแรก');
  await box.press('Shift+Enter');
  await box.pressSequentially('บรรทัดสอง');
  await expect(box).toHaveValue('บรรทัดแรก\nบรรทัดสอง');
  await box.press('Enter');
  await expect(chatB.locator('ol .md', { hasText: 'บรรทัดสอง' }).locator('br')).toHaveCount(1);

  // a message with every format, plus things that must stay text
  const text = [
    '**หนา** *เอียง* ~~ขีดฆ่า~~ `โค้ด`',
    '> อ้างอิงข้อความ',
    '- ข้อแรก',
    '- ข้อสอง',
    '1. หนึ่ง',
    '2. สอง',
    '```',
    'const x = 1 < 2;',
    '```',
    '[คู่มือ](https://docs.google.com/document/d/abc/edit) [อันตราย](javascript:alert(1))',
    '<script>window.__pwn = 1</script> <img src=x onerror="window.__pwn = 2">',
  ].join('\n');
  await box.fill(text);
  await box.press('Enter');
  const msg = chatB.locator('ol .md', { hasText: 'อ้างอิงข้อความ' });
  await expect(msg.locator('strong')).toHaveText('หนา');
  await expect(msg.locator('em')).toHaveText('เอียง');
  await expect(msg.locator('s')).toHaveText('ขีดฆ่า');
  await expect(msg.locator('.icode')).toHaveText('โค้ด');
  await expect(msg.locator('blockquote')).toHaveText('อ้างอิงข้อความ');
  await expect(msg.locator('ul li')).toHaveCount(2);
  await expect(msg.locator('ol li')).toHaveCount(2);
  await expect(msg.locator('pre code')).toHaveText('const x = 1 < 2;');
  const link = msg.locator('a[href^="https://docs.google.com"]');
  await expect(link).toHaveText('คู่มือ');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expect(link).toHaveAttribute('target', '_blank');
  // the dangerous link is not a link; markup is shown as text and nothing ran
  await expect(msg.locator('a')).toHaveCount(1);
  await expect(msg).toContainText('[อันตราย](javascript:alert(1))');
  await expect(msg).toContainText('<script>window.__pwn = 1</script>');
  await expect(msg.locator('script, img')).toHaveCount(0);
  expect(await b.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
  await b.waitForTimeout(500);

  // search and the links tab read the raw text
  await chatB.getByLabel('ค้นหาแชท').fill('อ้างอิง');
  await expect(chatB.locator('.sres .shit')).toHaveCount(1);
  await chatB.getByLabel('ค้นหาแชท').fill('');
  await chatB.getByRole('tab', { name: 'ไฟล์และลิงก์' }).click();
  await expect(chatB.locator('.lrow .ficon', { hasText: 'Doc' })).toHaveCount(1);

  // a long message with code stays whole (the limit is 4000 characters)
  await chatB.getByRole('tab', { name: 'ข้อความ' }).click();
  await chatB.getByLabel('ข้อความ').fill(`${'ก'.repeat(1500)}\n\`\`\`\n${'x'.repeat(1500)}\n\`\`\``);
  await chatB.getByLabel('ข้อความ').press('Enter');
  await expect(chatA.locator('ol .md pre code', { hasText: 'xxxxxxxxxx' })).toBeVisible();
  expect(errors).toEqual([]);
});
