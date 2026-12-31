import { expect, test } from '@playwright/test';
import { closePeople, onboard, openSection, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

test('temporary guest waits, is admitted to the separate meeting, then loses access', async ({ browser }) => {
  const errors: string[] = [];
  const { a } = await twoInHouse(browser, errors, 'บ้านแขก', undefined, 'v1');
  await openSection(a, 'นัด', 'ประชุม');
  await a.getByRole('button', { name: 'เปิดห้องรอแขก' }).first().click();
  const host = a.locator('.visit-room');
  const url = await host.getByLabel('ลิงก์แขกชั่วคราว').inputValue();
  expect(url).toMatch(/\?visit=[0-9a-f-]{36}$/);
  const b = await person(await browser.newContext(), errors, 'v1');
  await b.goto(url);
  await onboard(b, 'มาลี');
  await expect(b.getByText('ส่งคำขอแล้ว รอเจ้าภาพรับเข้าวง')).toBeVisible();
  await expect(b.getByLabel('ข้อความถึงวงแขก')).toHaveCount(0);
  await host.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await b.getByLabel('ข้อความถึงวงแขก').fill('เสียงจากแขก');
  await b.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(host.getByRole('log')).toContainText('มาลี · เสียงจากแขก');
  await expect(host.locator('video')).toHaveCount(0);
  await b.getByRole('button', { name: 'เปิดกล้อง' }).click();
  await expect(host.locator('video')).toBeVisible({ timeout: 15000 });
  await expect
    .poll(() => host.locator('video').evaluate((v) => (v as HTMLVideoElement).videoWidth), { timeout: 20000 })
    .toBeGreaterThan(0);
  await b.getByRole('button', { name: 'ปิดกล้อง' }).click();
  await expect(host.locator('video')).toHaveCount(0);
  await host.getByRole('button', { name: 'นำออก' }).click();
  await expect(b.getByRole('alert')).toContainText('สิ้นสุด');
  expect(errors).toEqual([]);
});

test('record, preview and stage locally, then send and play in the other browser', async ({ browser, browserName }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านคลิป', undefined, 'v1');
  for (const p of [a, b]) await p.getByRole('button', { name: 'แชท', exact: true }).click();
  const before: string[] = [];
  a.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/files?')) before.push(r.url());
  });
  await a.getByRole('button', { name: 'อัดคลิป', exact: true }).click();
  const audio = await a.evaluate(() => typeof MediaRecorder === 'undefined');
  if (audio) {
    expect(browserName).toBe('webkit');
    await a.getByRole('button', { name: 'เริ่มอัดเสียง' }).click();
  } else {
    await a.getByLabel('สิ่งที่ต้องการอัด').selectOption('camera');
    await a.getByRole('button', { name: 'เริ่มอัด' }).click();
  }
  await expect(a.getByText(/กำลังอัด · เหลือ 5/)).toBeVisible();
  await a.getByRole('button', { name: 'หยุดอัด' }).click();
  await expect(a.getByLabel('ตัวอย่างคลิป')).toBeVisible();
  await a.getByRole('button', { name: 'แนบคลิป' }).click();
  await expect(a.locator('.chat .cchip')).toHaveCount(1);
  expect(before).toHaveLength(0);
  await a.locator('.chat').getByRole('button', { name: 'ส่ง', exact: true }).click();
  await b.locator('.chat').getByRole('button', { name: 'เล่นคลิป' }).click();
  const player = b.locator(audio ? '.clip-modal audio' : '.clip-modal video');
  await expect(player).toBeVisible();
  if (audio) await expect.poll(() => player.evaluate((v) => (v as HTMLAudioElement).duration)).toBeGreaterThan(0);
  else await expect.poll(() => player.evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
  expect(before).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('start goal takes the new owner to their work inbox', async ({ browser }) => {
  const errors: string[] = [];
  const a = await person(await browser.newContext(), errors, 'v1');
  await a.goto('/');
  await onboard(a, 'เมย์');
  await a.getByRole('button', { name: 'ดูงานของฉัน', exact: true }).click();
  await a.getByLabel('ชื่อบ้าน').fill('บ้านงาน');
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByRole('region', { name: 'รวมงานที่ยังเปิด' })).toBeVisible();
  expect(errors).toEqual([]);
});
