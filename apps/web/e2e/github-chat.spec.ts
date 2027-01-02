import { expect, type Locator, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, twoInHouse } from './helpers';

test.afterEach(closePeople);

const REPO = 'sample-org/sample-repo';

test('the owner links GitHub once and a chat room takes the repository with its own switches', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านGitHubห้องแชท', undefined, 'v1');

  // 1. the house: the owner links GitHub once and keeps a list of repositories
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  const group = a.locator('section.nsgrp').filter({ has: a.getByRole('heading', { name: 'GitHub' }) });
  // both steps are there from the start; the first button is a link to the App's install page
  // (the test server's GitHub answer names it: FAKE_INSTALL in team-connect-fake.ts)
  const install = 'https://github.com/apps/tangwong-test/installations/new';
  const allow = group.getByRole('link', { name: 'ไปติ๊กที่ GitHub' });
  await expect(allow).toHaveAttribute('href', install);
  await expect(allow).toHaveAttribute('target', '_blank');
  await expect(allow).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(group).toContainText('อนุญาตในหน้า GitHub');
  await expect(group).toContainText('เลือกเข้าบ้าน');
  // nothing to reload by hand any more
  await expect(group.getByRole('button', { name: 'โหลดรายการใหม่' })).toHaveCount(0);
  await expect(group.getByRole('button', { name: 'เพิ่ม repo' })).toHaveCount(0);
  const tab = a.context().waitForEvent('page');
  await group.getByRole('button', { name: 'ดึงรายชื่อมาเลือก' }).click();
  const provider = await tab;
  // the page GitHub comes back to closes its own tab, and the list arrives without another press
  if (!provider.isClosed()) await provider.waitForEvent('close');
  await expect(group).toContainText('เจอ repo ใหม่ 1 อัน');
  const add = group.getByRole('button', { name: 'ติ๊กอย่างน้อย 1 อัน' });
  await expect(add).toBeDisabled();
  await group.getByRole('checkbox', { name: REPO }).check();
  await group.getByRole('button', { name: 'เพิ่ม 1 repo เข้าบ้าน' }).click();
  await expect(group).toContainText(REPO);
  await expect(group).toContainText('เชื่อมแล้ว');
  await expect(group).toContainText('ยังไม่มีห้องใช้');
  // fetched again with nothing new: say so, and the way back to step 1 stays
  const again = a.context().waitForEvent('page');
  await group.getByRole('button', { name: 'ดึงรายชื่อมาเลือก' }).click();
  const second = await again;
  if (!second.isClosed()) await second.waitForEvent('close');
  await expect(group).toContainText('ดึงแล้ว ไม่มี repo ใหม่');
  await expect(allow).toBeVisible();
  await expect(group.getByRole('button', { name: 'ดึงรายชื่ออีกครั้ง' })).toBeVisible();
  await a.keyboard.press('Escape');

  // 2. a chat room hears from it
  await openChat(a);
  const chat = a.locator('.chat');
  await chat.getByRole('button', { name: 'สร้างห้องแชท' }).click();
  await chat.getByLabel('ชื่อห้อง').fill('dev');
  await chat.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await chat.getByRole('button', { name: /dev/ }).first().click();
  await chat.getByRole('button', { name: 'ตั้งค่าห้องนี้' }).click();
  const feeds = chat.getByRole('region', { name: 'ข้อความจาก GitHub' });
  await feeds.getByRole('button', { name: 'เพิ่ม repo' }).click();
  await feeds.getByRole('option', { name: REPO }).click();
  const row = feeds.locator('.ghah');
  await expect(row).toContainText('PR เปิด / merge');
  await row.click();
  // the switches and the branch dropdown (a popover, not a native select) change the one-line summary
  await feeds.getByRole('checkbox', { name: 'CI ผ่าน' }).check();
  await expect(row).toContainText('CI ผ่าน');
  await feeds.getByRole('button', { name: 'branch ที่แสดง' }).click();
  await feeds.getByRole('option', { name: /เฉพาะ main/ }).click();
  await expect(row).toContainText('เฉพาะ main');
  await expect(feeds.getByRole('button', { name: 'ลบ sample-repo ออกจากห้องนี้' })).toBeVisible();
  await expect(feeds.getByRole('button', { name: 'รับจาก repo อื่น' })).toBeVisible();

  // 3. my own bell for the room, and the owner's list now says where it is used
  await feeds.getByRole('button', { name: 'แจ้งเตือนฉันเรื่อง GitHub ของห้องนี้' }).click();
  await feeds.getByRole('option', { name: 'เฉพาะที่ไม่ผ่าน' }).click();
  await expect(feeds.getByRole('button', { name: 'แจ้งเตือนฉันเรื่อง GitHub ของห้องนี้' })).toContainText('เฉพาะที่ไม่ผ่าน');

  // 4. a person who manages nothing never sees the repository list
  await openChat(b);
  await expect(b.locator('.chat').getByRole('region', { name: 'ข้อความจาก GitHub' })).toHaveCount(0);

  // 5. taking the repository out of the room
  await feeds.getByRole('button', { name: 'ลบ sample-repo ออกจากห้องนี้' }).click();
  await expect(row).toHaveCount(0);
  // the repository goes back in, so the meeting room has a chat room with a feed to take cards from
  await feeds.getByRole('button', { name: 'เพิ่ม repo' }).click();
  await feeds.getByRole('option', { name: REPO }).click();
  // 3b. the meeting room shows cards from chosen chat rooms (several can be ticked), and filters them in its chat
  await a
    .getByRole('button', { name: 'ปิดแชท' })
    .click()
    .catch(() => undefined);
  await pickRoomItem(a.locator('.meetcard'), 'ประชุมออนไลน์');
  const meeting = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await meeting.getByRole('tab', { name: /แชท/ }).click();
  const source = meeting.getByRole('button', { name: 'แสดงการ์ดจากห้องแชท' });
  await expect(source).toContainText('ไม่แสดง');
  await source.click();
  await meeting.getByRole('option', { name: '# dev' }).click();
  await expect(source).toContainText('1 ห้อง');

  expect(errors).toEqual([]);
});

test('on the test server a chat room can post made-up news from its settings', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านข่าวตัวอย่าง', undefined, 'v1');
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  const group = a.locator('section.nsgrp').filter({ has: a.getByRole('heading', { name: 'GitHub' }) });
  const tab = a.context().waitForEvent('page');
  await group.getByRole('button', { name: 'ดึงรายชื่อมาเลือก' }).click();
  const provider = await tab;
  if (!provider.isClosed()) await provider.waitForEvent('close');
  await group.getByRole('checkbox', { name: REPO }).check();
  await group.getByRole('button', { name: 'เพิ่ม 1 repo เข้าบ้าน' }).click();
  await expect(group).toContainText('เชื่อมแล้ว');
  await a.keyboard.press('Escape');
  await openChat(a);
  const chat = a.locator('.chat');
  await chat.getByRole('button', { name: 'สร้างห้องแชท' }).click();
  await chat.getByLabel('ชื่อห้อง').fill('dev');
  await chat.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await chat.getByRole('button', { name: /dev/ }).first().click();
  await chat.getByRole('button', { name: 'ตั้งค่าห้องนี้' }).click();
  const feeds = chat.getByRole('region', { name: 'ข้อความจาก GitHub' });
  const sample = feeds.getByRole('button', { name: 'ส่งอัปเดตตัวอย่าง' });
  // nothing to post until the room hears from a repository
  await expect(sample).toHaveCount(0);
  await feeds.getByRole('button', { name: 'เพิ่ม repo' }).click();
  await feeds.getByRole('option', { name: REPO }).click();
  await sample.click();
  await expect(a.getByText('ส่งแล้ว กดยกเลิกเพื่อกลับไปดูในห้องแชท')).toBeVisible();
  await chat.getByRole('button', { name: 'ยกเลิก' }).click();
  // a PR, a deploy and a failed run: push is off until the room switches it on
  const rows = chat.locator('li.ghgroup .ghr');
  await expect(rows).toHaveCount(3);
  await expect(chat.locator('li.ghgroup')).toContainText('Search rooms by name');
  await expect(chat.locator('li.ghgroup')).toContainText('CI ล้ม');
  expect(errors).toEqual([]);
});

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท(?!ห้องประชุม)/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}

test('news from one repository come as one block of two-line rows, and a message in between starts a new block', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านข่าวGitHub', undefined, 'v1');
  const post = async (part: 1 | 2) => {
    const id = new URL(a.url()).pathname.split('/')[2];
    const res = await a.request.post(`/api/houses/${id}/github/fake-news`, {
      data: { repo: REPO, part },
    });
    expect(res.ok()).toBe(true);
  };
  // link the repository and give a chat room the feed (the same steps as in the test above)
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  const group = a.locator('section.nsgrp').filter({ has: a.getByRole('heading', { name: 'GitHub' }) });
  const tab = a.context().waitForEvent('page');
  await group.getByRole('button', { name: 'ดึงรายชื่อมาเลือก' }).click();
  const provider = await tab;
  if (!provider.isClosed()) await provider.waitForEvent('close');
  await group.getByRole('checkbox', { name: REPO }).check();
  await group.getByRole('button', { name: 'เพิ่ม 1 repo เข้าบ้าน' }).click();
  await expect(group).toContainText('เชื่อมแล้ว');
  await a.keyboard.press('Escape');
  await openChat(a);
  const chat = a.locator('.chat');
  await chat.getByRole('button', { name: 'สร้างห้องแชท' }).click();
  await chat.getByLabel('ชื่อห้อง').fill('dev');
  await chat.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await chat.getByRole('button', { name: /dev/ }).first().click();
  await chat.getByRole('button', { name: 'ตั้งค่าห้องนี้' }).click();
  const feeds = chat.getByRole('region', { name: 'ข้อความจาก GitHub' });
  await feeds.getByRole('button', { name: 'เพิ่ม repo' }).click();
  await feeds.getByRole('option', { name: REPO }).click();
  await a.keyboard.press('Escape');
  await chat.getByRole('button', { name: /dev/ }).first().click();

  await post(1);
  const blocks = chat.locator('li.ghgroup');
  await expect(blocks).toHaveCount(1);
  // the repository is named once, with how many news it holds; each news is a row of two lines
  await expect(blocks.first().locator('.ghgh')).toContainText('sample-repo');
  await expect(blocks.first().locator('.ghgh')).toContainText('2 อัปเดต');
  const rows = blocks.first().locator('.ghr');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('merge แล้ว');
  await expect(rows.first()).toContainText('PR #312 · nonwat');
  await expect(rows.nth(1)).toContainText('deploy production');
  await expect(rows.nth(1)).toContainText('สำเร็จ');
  // nothing is cut from the name: a tap shows it whole, with the links and the size of the change
  await rows.first().click();
  await expect(blocks.first()).toContainText('fix the help text of the GitHub settings page');
  await expect(blocks.first().getByRole('link', { name: 'เปิด PR' })).toHaveAttribute(
    'href',
    'https://github.com/sample-org/sample-repo/pull/312',
  );
  await expect(blocks.first()).toContainText('6 ไฟล์ +84 −51');
  // the buttons of an open row keep clear of the line under them and of the edge of the block
  await rows.nth(1).click();
  const gap = async (inner: Locator, outer: Locator, edge: 'top' | 'bottom') => {
    const i = (await inner.boundingBox())!;
    const o = (await outer.boundingBox())!;
    return edge === 'bottom' ? o.y + o.height - (i.y + i.height) : o.y - (i.y + i.height);
  };
  const prLink = blocks.first().getByRole('link', { name: 'เปิด PR' });
  const commitLink = blocks.first().getByRole('link', { name: 'ดู commit' });
  expect(await gap(prLink, rows.nth(1), 'top')).toBeGreaterThanOrEqual(10);
  expect(await gap(commitLink, blocks.first(), 'bottom')).toBeGreaterThanOrEqual(10);

  // somebody writes in between: the next news start a block of their own
  await chat.getByLabel('ข้อความ').fill('เดี๋ยวดูให้');
  await chat.getByLabel('ข้อความ').press('Enter');
  await expect(chat).toContainText('เดี๋ยวดูให้');
  await post(2);
  await expect(blocks).toHaveCount(2);
  await expect(blocks.nth(1).locator('.ghgh')).toContainText('1 อัปเดต');
  await expect(blocks.nth(1).locator('.ghr')).toContainText('e2e (webkit)');
  await expect(blocks.nth(1).locator('.ghr')).toContainText('CI ล้ม');
  expect(errors).toEqual([]);
});

test('a room that only hears from GitHub keeps all its news after a reload, and the list scrolls', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านประวัติGitHub', undefined, 'v1');
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  const group = a.locator('section.nsgrp').filter({ has: a.getByRole('heading', { name: 'GitHub' }) });
  const tab = a.context().waitForEvent('page');
  await group.getByRole('button', { name: 'ดึงรายชื่อมาเลือก' }).click();
  const provider = await tab;
  if (!provider.isClosed()) await provider.waitForEvent('close');
  await group.getByRole('checkbox', { name: REPO }).check();
  await group.getByRole('button', { name: 'เพิ่ม 1 repo เข้าบ้าน' }).click();
  await expect(group).toContainText('เชื่อมแล้ว');
  await a.keyboard.press('Escape');
  await openChat(a);
  const chat = a.locator('.chat');
  await chat.getByRole('button', { name: 'สร้างห้องแชท' }).click();
  await chat.getByLabel('ชื่อห้อง').fill('ci');
  await chat.getByRole('button', { name: 'สร้างห้อง', exact: true }).click();
  await chat.getByRole('button', { name: /ci/ }).first().click();
  await chat.getByRole('button', { name: 'ตั้งค่าห้องนี้' }).click();
  const feeds = chat.getByRole('region', { name: 'ข้อความจาก GitHub' });
  await feeds.getByRole('button', { name: 'เพิ่ม repo' }).click();
  await feeds.getByRole('option', { name: REPO }).click();
  await expect(feeds.locator('.ghah')).toBeVisible();
  const house = new URL(a.url()).pathname.split('/')[2];
  const post = async () => {
    const res = await a.request.post(`/api/houses/${house}/github/fake-news`, {
      data: { repo: REPO, part: 'sample' },
    });
    expect(res.ok()).toBe(true);
  };
  await post();
  await post();
  await post();

  // back with the chat closed: one more batch arrives live before the room is ever opened
  await a.reload();
  await expect(a.getByRole('button', { name: /^แชท(?!ห้องประชุม)/ })).toBeVisible();
  await post();
  await openChat(a);
  await chat.getByRole('button', { name: /ci/ }).first().click();
  const rows = chat.locator('li.ghgroup .ghr');
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(9);
  await expect(chat.locator('li.ghgroup')).toHaveCount(1);
  const list = chat.locator('ol').first();
  const size = () =>
    list.evaluate((el) => {
      const block = el.querySelector('li.ghgroup')!;
      return {
        over: el.scrollHeight - el.clientHeight,
        below: el.scrollHeight - el.scrollTop - el.clientHeight,
        clipped: block.scrollHeight - block.clientHeight,
      };
    });
  // the block keeps its height, the list scrolls, and it opens at the newest news
  await expect.poll(async () => (await size()).over).toBeGreaterThan(100);
  await expect.poll(async () => (await size()).below).toBeLessThan(8);
  expect((await size()).clipped).toBeLessThanOrEqual(1);
  await list.hover();
  await a.mouse.wheel(0, -20_000);
  await expect(rows.first()).toBeInViewport();
  expect(errors).toEqual([]);
});
