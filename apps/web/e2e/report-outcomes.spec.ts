import { expect, test } from '@playwright/test';
import type { MonitorOverview, MyReport } from '@tangwong/protocol';
import { onboardAtHome } from './helpers';

const overview: MonitorOverview = {
  at: Date.now(),
  total: 0,
  linkedAccounts: 0,
  operator: true,
  operations: { incidents: [], changes: [] },
  capacity: 50,
  directoryBytes: 1024,
  musicUnits: 0,
  musicLimit: 9000,
  flags: { reports: true, newHouses: true, musicSearch: true },
  queue: [],
  houses: [],
  unavailable: [],
  next: null,
};
const svg = (text: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#59c"/><text x="20" y="120">${text}</text></svg>`;
const report = (id: string, images: number) => ({
  id,
  category: 'privacy',
  message: `ข้อความตัวอย่าง ${id}`,
  created: Date.now() - 3600_000,
  images,
});

test('an operator reads the waiting reports, opens a picture, pages on and closes one with a result and a reply', async ({
  page,
}) => {
  const closed: { id: string; body: unknown; origin: string | undefined }[] = [];
  const asked: string[] = [];
  let waiting = [report('aaaaaaaaaaaaaaa1', 2), report('aaaaaaaaaaaaaaa2', 0)];
  const queue: MonitorOverview['queue'] = [{ category: 'privacy', count: 3, oldest: Date.now() - 3600_000 }];
  await page.route('**/api/monitor/overview?*', (route) => route.fulfill({ json: { ...overview, queue } }));
  await page.route('**/api/monitor/reports?*', (route) => route.fulfill({ status: 404, json: {} }));
  await page.route(/\/api\/monitor\/reports(\?.*)?$/, (route) => {
    const after = new URL(route.request().url()).searchParams.get('after') ?? '';
    asked.push(after);
    if (after) return route.fulfill({ json: { reports: [report('aaaaaaaaaaaaaaa3', 1)], next: null, pending: 3 } });
    return route.fulfill({
      json: { reports: waiting, next: waiting.length ? '1.aaaaaaaaaaaaaaa2' : null, pending: 3 },
    });
  });
  await page.route('**/api/monitor/reports/*/images/*', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: svg(route.request().url().slice(-1)) }),
  );
  await page.route('**/api/monitor/reports/*/close', async (route) => {
    const id = route.request().url().split('/').at(-2) ?? '';
    closed.push({
      id,
      body: route.request().postDataJSON(),
      origin: (await route.request().headerValue('origin')) ?? undefined,
    });
    waiting = waiting.filter((r) => r.id !== id);
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin');
  const section = page.locator('#reports');
  await expect(section.getByRole('heading', { name: 'รายงานจากผู้ใช้' })).toBeVisible();
  await expect(page.locator('#system').getByRole('link', { name: 'ความเป็นส่วนตัว' })).toHaveAttribute('href', '#reports');
  await page.getByRole('link', { name: 'อ่านและปิดเรื่องที่ส่วนรายงานจากผู้ใช้' }).click();
  await expect(section).toBeInViewport();
  const first = section.getByRole('article', { name: 'รายงาน aaaaaaaaaaaaaaa1' });
  await expect(first).toContainText('ความเป็นส่วนตัว');
  await expect(first).toContainText('ข้อความตัวอย่าง aaaaaaaaaaaaaaa1');
  await expect(first.locator('.mon-shot')).toHaveCount(2);
  await expect(section.getByRole('article', { name: 'รายงาน aaaaaaaaaaaaaaa2' }).locator('.mon-shot')).toHaveCount(0);

  await first.getByRole('button', { name: /เปิดรูปที่ 1/ }).click();
  const viewer = page.getByRole('dialog', { name: /จาก 2/ });
  await expect(viewer.getByRole('img')).toHaveAttribute('src', '/api/monitor/reports/aaaaaaaaaaaaaaa1/images/0');
  await viewer.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(viewer.getByRole('img')).toHaveAttribute('src', '/api/monitor/reports/aaaaaaaaaaaaaaa1/images/1');
  await viewer.getByRole('button', { name: 'ปิด' }).click();
  await expect(viewer).toBeHidden();

  await section.getByRole('button', { name: 'หน้าถัดไป' }).click();
  await expect(section.getByRole('article', { name: 'รายงาน aaaaaaaaaaaaaaa3' })).toBeVisible();
  expect(asked.at(-1)).toBe('1.aaaaaaaaaaaaaaa2');
  await section.getByRole('button', { name: 'ก่อนหน้า' }).click();

  await first.getByRole('button', { name: 'แก้แล้ว / ปิดเรื่อง' }).click();
  const confirm = page.getByRole('dialog', { name: /ปิดเรื่อง aaaaaaaaaaaaaaa1/ });
  await confirm.getByLabel('ไม่ดำเนินการ').check();
  await confirm.getByRole('textbox', { name: /ข้อความถึงผู้แจ้ง/ }).fill('ขออภัย ตอนนี้ยังไม่อยู่ในแผน');
  expect(closed).toEqual([]); // nothing is sent before the one confirmation
  await confirm.getByRole('button', { name: 'ปิดเรื่องและลบข้อความ' }).click();
  await expect(section.getByRole('status')).toContainText('ปิดเรื่อง aaaaaaaaaaaaaaa1 แล้ว');
  await expect(first).toHaveCount(0);
  expect(closed).toHaveLength(1);
  expect(closed[0]).toMatchObject({
    id: 'aaaaaaaaaaaaaaa1',
    body: { status: 'wontfix', reply: 'ขออภัย ตอนนี้ยังไม่อยู่ในแผน' },
    origin: new URL(page.url()).origin,
  });
});

// a 1x1 PNG: the page redraws any picture as a JPEG before it is sent
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test('an operator attaches up to two pictures to the reply and they go with the closing in one request', async ({
  page,
}) => {
  let sent: { type: string; body: string } | null = null;
  await page.route('**/api/monitor/overview?*', (route) => route.fulfill({ json: overview }));
  await page.route(/\/api\/monitor\/reports(\?.*)?$/, (route) =>
    route.fulfill({ json: { reports: [report('cccccccccccccc01', 0)], next: null, pending: 1 } }),
  );
  await page.route('**/api/monitor/reports/*/close', async (route) => {
    const req = route.request();
    sent = {
      type: (await req.headerValue('content-type')) ?? '',
      body: req.postDataBuffer()?.toString('latin1') ?? '',
    };
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin');
  await page.locator('#reports').getByRole('button', { name: 'แก้แล้ว / ปิดเรื่อง' }).click();
  const confirm = page.getByRole('dialog', { name: /ปิดเรื่อง cccccccccccccc01/ });
  await expect(confirm.getByText('แนบแล้ว 0 / 2 รูป')).toBeVisible();
  await confirm.locator('input[type=file]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: png },
    { name: 'b.png', mimeType: 'image/png', buffer: png },
    { name: 'c.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(confirm.getByText('แนบแล้ว 2 / 2 รูป')).toBeVisible(); // the third is left out
  await expect(confirm.locator('.mon-thumb')).toHaveCount(2);
  await expect(confirm.getByRole('button', { name: 'แนบรูป' })).toBeDisabled();
  await confirm.getByRole('button', { name: 'ลบรูป' }).first().click();
  await expect(confirm.getByText('แนบแล้ว 1 / 2 รูป')).toBeVisible();
  await expect(confirm.getByRole('button', { name: 'แนบรูป' })).toBeEnabled();
  await confirm.getByRole('textbox', { name: /ข้อความถึงผู้แจ้ง/ }).fill('ดูรูปประกอบ');
  await confirm.getByRole('button', { name: 'ปิดเรื่องและลบข้อความ' }).click();
  await expect(page.locator('#reports').getByRole('status')).toContainText('ปิดเรื่อง cccccccccccccc01 แล้ว');
  expect(sent).not.toBeNull();
  const { type, body } = sent as unknown as { type: string; body: string };
  expect(type).toContain('multipart/form-data');
  expect(body).toContain('name="meta"');
  expect(body.match(/name="image"/g)).toHaveLength(1);
  expect(body).toContain('image/jpeg');
});

test('a picture still being shrunk never lands in the reply to another report', async ({ page }) => {
  // hold the shrinking back until the other report is open
  await page.addInitScript(() => {
    const real = window.createImageBitmap;
    const held = new Promise<void>((go) => Object.assign(window, { letGo: go }));
    window.createImageBitmap = ((file: Blob) => held.then(() => real(file))) as typeof real;
  });
  await page.route('**/api/monitor/overview?*', (route) => route.fulfill({ json: overview }));
  await page.route(/\/api\/monitor\/reports(\?.*)?$/, (route) =>
    route.fulfill({
      json: { reports: [report('cccccccccccccc01', 0), report('cccccccccccccc02', 0)], next: null, pending: 2 },
    }),
  );
  await page.goto('/admin');
  const section = page.locator('#reports');
  const open = (id: string) =>
    section.getByRole('article', { name: `รายงาน ${id}` }).getByRole('button', { name: 'แก้แล้ว / ปิดเรื่อง' });
  await open('cccccccccccccc01').click();
  const first = page.getByRole('dialog', { name: /ปิดเรื่อง cccccccccccccc01/ });
  await first.locator('input[type=file]').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }]);
  await expect(first.getByRole('button', { name: 'แนบรูป' })).toBeDisabled(); // at work on it
  await first.getByRole('button', { name: 'ยกเลิก' }).click();
  await open('cccccccccccccc02').click();
  const second = page.getByRole('dialog', { name: /ปิดเรื่อง cccccccccccccc02/ });
  await page.evaluate(() => (window as unknown as { letGo: () => void }).letGo());
  await expect(second.getByRole('button', { name: 'แนบรูป' })).toBeEnabled();
  await expect(second.getByText('แนบแล้ว 0 / 2 รูป')).toBeVisible();
  await expect(second.locator('.mon-thumb')).toHaveCount(0);
});

test('an operator pastes pictures into the closing dialog; plain text still pastes normally', async ({ page }) => {
  await page.route('**/api/monitor/overview?*', (route) => route.fulfill({ json: overview }));
  await page.route(/\/api\/monitor\/reports(\?.*)?$/, (route) =>
    route.fulfill({ json: { reports: [report('cccccccccccccc01', 0)], next: null, pending: 1 } }),
  );
  await page.goto('/admin');
  await page.locator('#reports').getByRole('button', { name: 'แก้แล้ว / ปิดเรื่อง' }).click();
  const confirm = page.getByRole('dialog', { name: /ปิดเรื่อง cccccccccccccc01/ });
  await expect(confirm.getByText(/หรือวางรูปด้วย (⌘|Ctrl)V/)).toBeVisible();
  const paste = (target: string, kind: 'image' | 'text') =>
    confirm.locator(target).evaluate(
      (el, [what, b64]) => {
        const dt = new DataTransfer();
        if (what === 'image') {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          dt.items.add(new File([bytes], 'shot.png', { type: 'image/png' }));
        } else dt.setData('text/plain', 'hello');
        const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
        return ev.defaultPrevented;
      },
      [kind, png.toString('base64')] as const,
    );
  expect(await paste('textarea', 'text')).toBe(false); // text is not intercepted
  expect(await paste('textarea', 'image')).toBe(true); // while typing in the box
  await expect(confirm.getByText('แนบแล้ว 1 / 2 รูป')).toBeVisible();
  expect(await paste('fieldset', 'image')).toBe(true); // elsewhere in the dialog
  await expect(confirm.getByText('แนบแล้ว 2 / 2 รูป')).toBeVisible();
  await paste('textarea', 'image');
  await expect(confirm.getByText('แนบได้ไม่เกิน 2 รูป')).toBeVisible();
  await expect(confirm.locator('.mon-thumb')).toHaveCount(2);
});

test.describe('the reporter side', () => {
  test.use({ serviceWorkers: 'block' });
  const mine = (...reports: Partial<MyReport>[]) =>
    reports.map((r, i) => ({
      id: `bbbbbbbbbbbbbbb${i}`,
      category: 'bug',
      status: 'open',
      reply: '',
      created: Date.now() - 7200_000,
      closed: null,
      ...r,
    })) as MyReport[];

  test('the list shows only in its own tab, the team reply is plain text and the dot clears once it was seen', async ({
    page,
  }) => {
    let reports: MyReport[] = [];
    let asked = 0;
    await page.route('**/api/reports/mine', (route) => {
      asked++;
      return route.fulfill({ json: { reports } });
    });
    await page.goto('/');
    await onboardAtHome(page, 'ผู้แจ้ง');
    const open = page.getByRole('button', { name: /^แจ้งปัญหาหรือเสนอไอเดีย/ });
    const dialog = page.getByRole('dialog', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' });
    const tabNew = dialog.getByRole('tab', { name: 'แจ้งเรื่องใหม่' });
    const tabMine = dialog.getByRole('tab', { name: /^เรื่องที่ฉันแจ้ง/ });

    // never reported: the form shows no list, and the other tab says so
    await open.click();
    await expect(dialog.getByRole('textbox', { name: 'รายละเอียด' })).toBeVisible();
    await expect(dialog.locator('.support-mine, .support-empty')).toHaveCount(0);
    await tabMine.click();
    await expect(dialog.getByText('ยังไม่เคยแจ้งเรื่อง')).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'รายละเอียด' })).toHaveCount(0);
    await tabNew.click();
    await expect(dialog.getByText('ยังไม่เคยแจ้งเรื่อง')).toHaveCount(0);

    // a report closed by the team: a dot on the button after a reload, one fetch for the page load
    reports = mine(
      { status: 'fixed', reply: 'แก้แล้ว <b>ลองใหม่</b>\nบรรทัดสอง', closed: Date.now() - 600_000 },
      { id: 'bbbbbbbbbbbbbbb9' },
    );
    await page.reload();
    await expect(page.getByRole('heading', { name: 'ยังไม่มีบ้าน' })).toBeVisible();
    await expect(open.locator('.support-dot')).toHaveText('1');
    const loads = asked;
    await open.click();
    await expect(dialog.getByRole('tab', { name: /^เรื่องที่ฉันแจ้ง/ }).locator('.support-dot')).toHaveText('1');
    await expect(dialog.locator('.support-mine')).toHaveCount(0); // the form tab never shows the list
    await dialog.getByRole('tab', { name: /^เรื่องที่ฉันแจ้ง/ }).click();
    const items = dialog.locator('.support-item');
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText('แก้แล้ว');
    await expect(items.first().locator('.support-reply')).toContainText('<b>ลองใหม่</b>');
    await expect(items.first().locator('.support-reply b')).toHaveCount(0);
    await expect(items.last()).toContainText('รอดำเนินการ');
    await expect(dialog.getByRole('textbox', { name: 'รายละเอียด' })).toHaveCount(0);
    await expect(dialog.locator('.support-dot')).toHaveCount(0);
    expect(asked - loads).toBe(1); // opening the tab fetches the list once, and nothing polls

    // seen: after a reload the same result is no news
    await page.reload();
    await expect(open).toBeVisible();
    await expect(open.locator('.support-dot')).toHaveCount(0);
  });

  test('pictures the team attached to the reply show under it and open in a new tab', async ({ page }) => {
    const id = 'bbbbbbbbbbbbbbb0';
    await page.route('**/api/reports/mine', (route) =>
      route.fulfill({
        json: { reports: mine({ status: 'fixed', reply: 'ดูรูป', closed: Date.now() - 600_000, replyImages: 2 }) },
      }),
    );
    await page.route('**/api/reports/*/reply-images/*', (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body: svg(route.request().url().slice(-1)) }),
    );
    await page.goto('/');
    await onboardAtHome(page, 'ผู้แจ้งรูป');
    await page.getByRole('button', { name: /^แจ้งปัญหาหรือเสนอไอเดีย/ }).click();
    const dialog = page.getByRole('dialog', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' });
    await dialog.getByRole('tab', { name: /^เรื่องที่ฉันแจ้ง/ }).click();
    const links = dialog.locator('.support-replyshots a');
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute('href', `/api/reports/${id}/reply-images/0`);
    await expect(links.first()).toHaveAttribute('target', '_blank');
    await expect(links.first().locator('img')).toHaveAttribute('src', `/api/reports/${id}/reply-images/0`);
    await expect(dialog).toContainText('รูปจากทีมงาน 2 รูป');
    const [one, two] = await links.evaluateAll((l) => l.map((a) => a.getBoundingClientRect().toJSON()));
    expect(two.top).toBe(one.top); // side by side, not one above the other
  });

  test('a report sent from the form is listed as waiting, without its text', async ({ page }) => {
    await page.goto('/');
    await onboardAtHome(page, 'ผู้แจ้งจริง');
    await page.getByRole('button', { name: /^แจ้งปัญหาหรือเสนอไอเดีย/ }).click();
    const dialog = page.getByRole('dialog', { name: 'แจ้งปัญหาหรือเสนอไอเดีย' });
    await dialog.getByRole('textbox', { name: 'รายละเอียด' }).fill('ข้อความที่ไม่ควรกลับมาแสดง');
    await dialog.getByRole('button', { name: 'ส่งรายงาน' }).click();
    await expect(dialog.getByRole('status')).toContainText('รับเรื่องแล้ว');
    await dialog.getByRole('tab', { name: /^เรื่องที่ฉันแจ้ง/ }).click();
    const item = dialog.locator('.support-item');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('รอดำเนินการ');
    await expect(item).not.toContainText('ข้อความที่ไม่ควรกลับมาแสดง');
  });
});
