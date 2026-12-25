import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const REPO = 'sample-org/sample-repo';

test('the owner links GitHub once and a chat room takes the repository with its own switches', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านGitHubห้องแชท', undefined, 'v1');

  // 1. the house: the owner links GitHub once and keeps a list of repositories
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  const group = a.locator('section.nsgrp').filter({ has: a.getByRole('heading', { name: 'GitHub' }) });
  await group.getByRole('button', { name: 'เพิ่ม repo' }).click();
  const tab = a.context().waitForEvent('page');
  await group.getByRole('link', { name: 'เปิด GitHub เพื่ออนุญาต' }).click();
  const provider = await tab;
  await expect(provider.locator('body')).toContainText('ยืนยันกับ GitHub แล้ว');
  await provider.close();
  await group.getByRole('button', { name: 'อนุญาตที่ GitHub แล้ว ดู repo ที่เพิ่มได้' }).click();
  await group.getByRole('checkbox', { name: REPO }).check();
  await group.getByRole('button', { name: 'เพิ่มที่เลือก' }).click();
  await expect(group).toContainText(REPO);
  await expect(group).toContainText('เชื่อมแล้ว');
  await expect(group).toContainText('ยังไม่มีห้องใช้');
  await a.keyboard.press('Escape');

  // 2. a chat room hears from it
  await openChat(a);
  const chat = a.locator('.chat');
  await chat.getByRole('button', { name: 'สร้างห้องแชต' }).click();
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
  await feeds.getByRole('option', { name: 'เฉพาะที่ล้ม' }).click();
  await expect(feeds.getByRole('button', { name: 'แจ้งเตือนฉันเรื่อง GitHub ของห้องนี้' })).toContainText('เฉพาะที่ล้ม');

  // 4. a person who manages nothing never sees the repository list
  await openChat(b);
  await expect(b.locator('.chat').getByRole('region', { name: 'ข้อความจาก GitHub' })).toHaveCount(0);

  // 5. taking the repository out of the room
  await feeds.getByRole('button', { name: 'ลบ sample-repo ออกจากห้องนี้' }).click();
  await expect(row).toHaveCount(0);
  expect(errors).toEqual([]);
});

async function openChat(p: Page) {
  await p.getByRole('button', { name: /^แชท/ }).click();
  await expect(p.locator('.chat').getByLabel('ข้อความ')).toBeVisible();
}
