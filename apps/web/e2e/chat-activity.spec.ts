import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}
const msg = (p: Page, text: string) => p.locator('.chat ol > li', { hasText: text });

test('@mention picker, highlight, notification toast beside the panel, and the activity feed with filters', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านกิจกรรม');
  // A has the chat closed to start with, so the toast and the bell are what tells them
  await openChat(b);
  const chatB = b.locator('.chat');

  // typing @ lists people; picking one inserts @name
  const box = chatB.getByLabel('ข้อความ');
  await box.click();
  await box.pressSequentially('ช่วยดูหน่อย @ต');
  const pick = b.getByRole('listbox', { name: 'เลือกคนที่จะกล่าวถึง' });
  await expect(pick).toBeVisible();
  await expect(pick.getByRole('option')).toHaveCount(1);
  await pick.getByRole('option', { name: /ต้น/ }).click();
  await expect(box).toHaveValue('ช่วยดูหน่อย @ต้น ');
  await box.pressSequentially('ด้วยนะ');
  await box.press('Enter');
  // rendered as a highlighted mention
  await expect(msg(b, 'ช่วยดูหน่อย').locator('.mention')).toHaveText('@ต้น');

  // A: a toast names the mention, the bell has an entry, the dock badge counts it
  await expect(a.locator('#toasts')).toContainText('กล่าวถึงคุณ');
  await a.getByRole('button', { name: /^แชท/ }).click();
  const chatA = a.locator('.chat');
  await expect(msg(a, 'ช่วยดูหน่อย').locator('.mention.me')).toHaveText('@ต้น');
  // the activity row has a badge
  await expect(chatA.getByRole('button', { name: /^กิจกรรม/ }).locator('.cbadge')).toContainText('1');

  // A writes something; B reacts to it
  await chatA.getByLabel('ข้อความ').fill('ข้อความของต้นเอง');
  await chatA.getByLabel('ข้อความ').press('Enter');
  await msg(b, 'ข้อความของต้นเอง').click({ button: 'right' });
  await b.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'เพิ่มรีแอ็กชัน' }).click();
  await b.getByRole('dialog', { name: 'เลือกอีโมจิ' }).getByRole('button', { name: '👍' }).first().click();
  await expect(chatA.getByRole('button', { name: /^กิจกรรม/ }).locator('.cbadge')).toContainText('2');
  await chatA.getByRole('button', { name: /^กิจกรรม/ }).click();
  await expect(chatA.locator('.orow').first()).toContainText('ตอบ 👍');
  await expect(chatA.locator('.orow.isnew')).toHaveCount(2);
  await a.waitForTimeout(500);
  // the dock badge is cleared once the feed has been opened
  await expect(chatA.getByRole('button', { name: /^กิจกรรม/ }).locator('.cbadge')).toHaveCount(0);

  // filters
  await chatA.getByRole('button', { name: /^กล่าวถึง/ }).click();
  await expect(chatA.locator('.orow')).toHaveCount(1);
  await expect(chatA.locator('.orow')).toContainText('กล่าวถึงคุณ');
  await chatA.getByRole('button', { name: /^รีแอ็กชัน/ }).click();
  await expect(chatA.locator('.orow')).toHaveCount(1);
  await chatA.getByRole('button', { name: /^ตอบในเธรด/ }).click();
  await expect(chatA.locator('.orow')).toHaveCount(0);
  await chatA.getByRole('button', { name: /^ทั้งหมด/ }).click();

  // click jumps to the message
  await chatA.locator('.orow', { hasText: 'กล่าวถึงคุณ' }).click();
  await expect(chatA.getByPlaceholder('ข้อความถึง # ห้องรวม')).toBeVisible();
  await expect(msg(a, 'ช่วยดูหน่อย')).toHaveClass(/flash/);
  expect(errors).toEqual([]);
});

test('a toast while the chat is open stays beside the panel and never covers its search box', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทอสต์');
  await openChat(a);
  await openChat(b);
  // B mentions A in the room that A is not looking at: A is on the house room, so use a private message instead
  await b.locator('.chat').getByRole('button', { name: 'คุยส่วนตัวกับคนใหม่' }).click();
  await b.locator('.chat').getByLabel('ค้นหาชื่อเพื่อน').fill('ต้น');
  await b.locator('.chat').getByRole('button', { name: /ต้น/ }).click();
  await b.locator('.chat').getByLabel('ข้อความ').fill('ข้อความส่วนตัวถึงต้น');
  await b.locator('.chat').getByLabel('ข้อความ').press('Enter');
  await expect(a.locator('#toasts .toast').first()).toBeVisible();
  await a.waitForTimeout(500);
  const toast = (await a.locator('#toasts .toast').first().boundingBox())!;
  const panel = (await a.locator('.chat').boundingBox())!;
  const search = (await a.locator('.chat').getByLabel('ค้นหาแชท').boundingBox())!;
  expect(toast.x + toast.width).toBeLessThanOrEqual(panel.x + 2);
  expect(toast.x + toast.width).toBeLessThanOrEqual(search.x);
  expect(errors).toEqual([]);
});

test('mention arrows keep the selected person visible until Enter or Escape', async ({ browser }) => {
  const errors: string[] = [];
  const { a, invite } = await twoInHouse(browser, errors);
  const other = await person(await browser.newContext(), errors);
  await other.goto(invite);
  await onboard(other, 'ผู้ทดสอบ');
  await expect(other.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await openChat(a);
  const box = a.locator('.chat').getByLabel('ข้อความ', { exact: true });
  const list = a.getByRole('listbox', { name: 'เลือกคนที่จะกล่าวถึง' });
  await box.fill('@');
  const names = list.getByRole('option');
  await expect(names).toHaveCount(3);
  // Limit the visible area to one row as on a phone with its keyboard open.
  await list.evaluate((el) => {
    el.style.maxHeight = '62px';
  });
  const last = names.last();
  await box.press('ArrowUp');
  await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(box).toHaveAttribute('aria-activedescendant', (await last.getAttribute('id')) ?? '');
  await box.press('ArrowDown');
  await expect(names.first()).toHaveAttribute('aria-selected', 'true');
  await box.press('Escape');
  await expect(list).toBeHidden();
  await expect(box).toBeFocused();
  await box.fill('');
  await box.pressSequentially('@');
  await box.press('ArrowDown');
  const second = names.nth(1);
  await expect(second).toHaveAttribute('aria-selected', 'true');
  const name = await second.evaluate((el) => el.childNodes[1]?.textContent);
  await box.press('Enter');
  await expect(box).toHaveValue(`@${name} `);
  await expect(list).toBeHidden();
  expect(errors).toEqual([]);
});

test('@ทุกคน is the first choice, arrows move the list, and everyone in the room is told', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทุกคน');
  await openChat(b);
  const box = b.locator('.chat').getByLabel('ข้อความ');
  await box.click();
  await box.pressSequentially('ประกาศ @');
  const pick = b.getByRole('listbox', { name: 'เลือกคนที่จะกล่าวถึง' });
  await expect(pick.getByRole('option').first()).toContainText('ทุกคน');
  await expect(pick.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await box.press('ArrowDown');
  await expect(pick.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
  await box.press('ArrowUp');
  await expect(pick.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await box.press('Enter');
  await expect(box).toHaveValue('ประกาศ @ทุกคน ');
  await box.pressSequentially('มาประชุม');
  await box.press('Enter');
  // A had the chat closed: the toast tells them, like a mention
  await expect(a.locator('#toasts')).toContainText('กล่าวถึงทุกคน');
  await a.getByRole('button', { name: /^แชท/ }).click();
  await expect(msg(a, 'มาประชุม').locator('.mention')).toHaveText('@ทุกคน');
  expect(errors).toEqual([]);
});

test('a muted room stays quiet for a mention, and the setting is kept by the server across a reload', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเสียงห้อง');
  await openChat(b);
  const chatB = b.locator('.chat');
  await chatB.getByRole('button', { name: 'การแจ้งเตือนของห้องนี้' }).click();
  await b.getByRole('menuitemradio', { name: 'ปิดเสียง 1 ชั่วโมง' }).click();
  await expect(chatB.getByRole('button', { name: 'การแจ้งเตือนของห้องนี้' })).toHaveAttribute('title', /ปิดเสียงถึง/);

  // A mentions B in the muted room: no toast on B's screen (A's own message is still delivered)
  await openChat(a);
  const box = a.locator('.chat').getByLabel('ข้อความ');
  await box.click();
  await box.pressSequentially('ว่าไง @แ');
  await a.getByRole('listbox', { name: 'เลือกคนที่จะกล่าวถึง' }).getByRole('option').first().click();
  await box.pressSequentially('ห้องเงียบ');
  await box.press('Enter');
  await expect(msg(b, 'ห้องเงียบ')).toBeVisible();
  await expect(b.locator('#toasts')).not.toContainText('กล่าวถึงคุณ');

  // the choice survives a reload: it is on the server
  await b.reload();
  await openChat(b);
  await expect(b.locator('.chat').getByRole('button', { name: 'การแจ้งเตือนของห้องนี้' })).toHaveAttribute(
    'title',
    /ปิดเสียงถึง/,
  );
  expect(errors).toEqual([]);
});

test('each day of messages starts with a date line; it says today, then yesterday after midnight, and is not read as a message', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแยกวัน');
  await openChat(a);
  await openChat(b);
  const box = b.locator('.chat').getByLabel('ข้อความ', { exact: true });
  await box.fill('ข้อความแรกของเรา');
  await box.press('Enter');
  await expect(msg(a, 'ข้อความแรกของเรา')).toBeVisible();

  const lineA = a.locator('.chat ol').getByRole('separator');
  await expect(lineA).toHaveCount(1);
  await expect(lineA).toHaveAccessibleName('วันนี้');
  await expect(a.locator('.chat li.dayline.today b')).toHaveText('วันนี้');
  // the divider is not a message, so a message-only count stays the same
  await expect(a.locator('.chat ol > li[data-mid]')).toHaveCount(1);

  // a second message the same day makes no second line
  await box.fill('อีกข้อความ');
  await box.press('Enter');
  await expect(msg(a, 'อีกข้อความ')).toBeVisible();
  await expect(lineA).toHaveCount(1);

  // A's clock moves past midnight without a reload: today's line becomes "yesterday"
  // (exactly to a minute past the next local midnight: a fixed 25 hours skips two days when the test runs after 23:00)
  const untilMidnight = await a.evaluate(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 1).getTime() - n.getTime();
  });
  await a.clock.install({ time: new Date() });
  await a.clock.fastForward(untilMidnight);
  // the tab wakes up (the timer set before the fake clock was a real one)
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(lineA).toHaveAccessibleName('เมื่อวาน');
  await expect(a.locator('.chat li.dayline.today')).toHaveCount(0);
  await expect(lineA).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('the date pill keeps readable text against its background in the day and the night theme', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านป้ายอ่านออก');
  await openChat(a);
  const box = a.locator('.chat').getByLabel('ข้อความ', { exact: true });
  await box.fill('ข้อความสำหรับป้าย');
  await box.press('Enter');
  const pill = a.locator('.chat li.dayline.today b');
  await expect(pill).toHaveText('วันนี้');
  const contrast = () =>
    pill.evaluate((el) => {
      const lum = (css: string) => {
        const c = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
        c.fillStyle = '#000';
        c.fillStyle = css;
        c.fillRect(0, 0, 1, 1);
        const [r, g, b] = Array.from(c.getImageData(0, 0, 1, 1).data).map((v) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
      };
      const st = getComputedStyle(el);
      const [hi, lo] = [lum(st.color), lum(st.backgroundColor)].sort((x, y) => y - x);
      return ((hi as number) + 0.05) / ((lo as number) + 0.05);
    });
  for (const mode of ['day', 'night']) {
    await a.evaluate((m) => document.documentElement.setAttribute('data-mode', m), mode);
    expect(await contrast(), `contrast of the pill in the ${mode} theme`).toBeGreaterThan(4.5);
  }
  expect(errors).toEqual([]);
});

test('edit my own message: from the menu and with the up arrow; the other person sees it marked as edited', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านแก้ข้อความ');
  await openChat(a);
  await openChat(b);
  const boxA = a.locator('.chat').getByLabel('ข้อความ', { exact: true });
  await boxA.fill('ประชุมสามโมง');
  await boxA.press('Enter');
  await expect(msg(b, 'ประชุมสามโมง')).toBeVisible();
  // only the writer has the edit item
  await msg(b, 'ประชุมสามโมง').click({ button: 'right' });
  await expect(b.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'แก้ไข' })).toHaveCount(0);
  await b.keyboard.press('Escape');

  // A: the menu, then save
  await msg(a, 'ประชุมสามโมง').click({ button: 'right' });
  await a.getByRole('dialog', { name: 'เมนูข้อความ' }).getByRole('button', { name: 'แก้ไข' }).click();
  const edit = a.getByLabel('แก้ข้อความ');
  await expect(edit).toHaveValue('ประชุมสามโมง');
  await edit.fill('ประชุมสี่โมง');
  await a.locator('.editbox').getByRole('button', { name: 'บันทึก' }).click();
  await expect(msg(b, 'ประชุมสี่โมง')).toContainText('(แก้ไขแล้ว)');
  await expect(msg(a, 'ประชุมสี่โมง')).toContainText('(แก้ไขแล้ว)');
  await expect(msg(b, 'ประชุมสามโมง')).toHaveCount(0);

  // the up arrow in an empty box opens the last message; Escape closes without a change
  await boxA.focus();
  await boxA.press('ArrowUp');
  await expect(a.getByLabel('แก้ข้อความ')).toHaveValue('ประชุมสี่โมง');
  await a.getByLabel('แก้ข้อความ').press('Escape');
  await expect(a.getByLabel('แก้ข้อความ')).toHaveCount(0);
  expect(errors).toEqual([]);
});
