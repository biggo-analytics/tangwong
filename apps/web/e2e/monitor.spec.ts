import { expect, test } from '@playwright/test';
import type { MonitorOverview } from '@tangwong/protocol';
import { reserveSignup } from './helpers';

const local = process.env.TW_LOCAL_MONITOR === '1';
const endpoint = '**/api/monitor/overview?*';
const data: MonitorOverview = {
  at: Date.now(),
  total: 21,
  linkedAccounts: 12,
  operator: false,
  operations: { incidents: [], changes: [] },
  capacity: 50,
  directoryBytes: 1048576,
  musicUnits: 0,
  musicLimit: 9000,
  flags: { reports: true, newHouses: true, musicSearch: false },
  queue: [{ category: 'bug', count: 26, oldest: Date.now() - 60000 }],
  houses: [
    {
      id: 'abcd123456',
      name: 'บ้านริมคลอง',
      onlineUsers: 42,
      online: 50,
      created: Date.now(),
      members: 70,
      daily: 49,
      banned: 2,
      active: Date.now(),
      storageBytes: 524288,
    },
  ],
  unavailable: ['missing001'],
  next: 'missing001',
};

test('the ordinary site cannot read monitor data without Access', async ({ page }) => {
  test.skip(local, 'the isolated worker simulates Access');
  await page.goto('/admin');
  await expect(page.getByRole('alert')).toContainText('ยังไม่ได้เปิดใช้งาน');
  await expect(page.locator('details')).toHaveCount(0);
});

test('monitor uses scoped totals, preserves incomplete pages, supports search and clears on denial', async ({
  page,
}) => {
  await page.route('**/api/monitor/live', (route) =>
    route.fulfill({
      json: {
        at: Date.now(),
        until: Date.now(),
        known: 1,
        sampled: 1,
        users: 42,
        homes: 1,
        connections: 50,
        rooms: 1,
        meeting: 3,
        microphones: 2,
        cameras: 1,
        shares: 1,
        games: 0,
        counts: {
          voice: 2,
          jitterMs: 20,
          voiceExpected: 18,
          voiceMissing: 2,
          voiceMissingTimed: 2,
          voiceMissingMs: 30000,
        },
      },
    }),
  );
  await page.route('**/api/monitor/houses/*', (r) =>
    r.fulfill({
      json: {
        meetingSizes: [6, 4],
        zones: { yard: 20, meeting: 10, common: 10, private: 10 },
        cohorts: [{ age: 7, returned: 2, members: 4 }],
        files: { used: 10, quota: 1024, fileCount: 1, storageBytes: 1024 },
      },
    }),
  );
  let denied = false;
  await page.route(endpoint, (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (denied) return route.fulfill({ status: 403, json: {} });
    if (query.get('after')) return route.fulfill({ json: { ...data, houses: [], next: null } });
    if (query.get('id')) return route.fulfill({ json: { ...data, houses: [], unavailable: [], next: null } });
    return route.fulfill({ json: data });
  });
  await page.goto('/admin');
  await expect(page.getByText('บ้านริมคลอง')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('missing001');
  // A reader without operator rights gets the counts only, with no way into the reports.
  await expect(page.locator('#system')).toContainText('ผู้ดูแลระบบเท่านั้นที่อ่านเนื้อหาได้');
  await expect(page.locator('#system a[href="#reports"]')).toHaveCount(0);
  await expect(page.locator('.mon-status')).toContainText('มีจุดที่ควรเฝ้าระวัง');
  await expect(page.locator('#houses').getByText('เต็ม', { exact: true })).toBeVisible();
  await expect(page.locator('#system')).toContainText('26 · เก่าสุด');
  await expect(page.locator('#incidents')).toContainText('ไม่พบเหตุผิดปกติ');
  await expect(page.getByRole('button', { name: 'พักสร้างบ้านใหม่' })).toHaveCount(0);
  await expect(page.locator('#quality .mon-metric', { hasText: 'Jitter เฉลี่ย' })).toContainText('10 ms');
  await expect(page.locator('#quality .mon-metric', { hasText: 'สายเสียงที่รับไม่ได้' })).toContainText('11%');
  await expect(page.locator('#quality .mon-metric', { hasText: 'เวลาที่ขาดเสียงเฉลี่ย' })).toContainText('15.0 วินาที');
  await page.getByRole('link', { name: 'บ้าน', exact: true }).click();
  await expect(page.locator('#houses')).toBeInViewport();
  await page.locator('.mon-houses summary').click();
  await expect(page.getByText('ระงับสมาชิก 2 บัญชี')).toBeVisible();
  await expect(page.getByText('2 / 4 (50%)')).toBeVisible();
  await expect(page.getByText(/จำนวนการเชื่อมต่อแต่ละห้อง 6 \/ 4/)).toBeVisible();
  await page.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(page.getByText('หน้า 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ถัดไป' })).toBeDisabled();
  await page.getByRole('button', { name: 'ก่อนหน้า' }).click();
  await page.getByRole('searchbox', { name: 'รหัสบ้าน' }).fill('AAAAAAAAAA');
  await page.getByRole('button', { name: 'ค้นหา', exact: true }).click();
  await expect(page.getByText('ไม่พบรหัสบ้านในทะเบียน')).toBeVisible();
  await page.getByRole('button', { name: 'ดูทั้งหมด' }).click();
  await expect(page.getByText('บ้านริมคลอง')).toBeVisible();
  await page.setViewportSize({ width: 360, height: 760 });
  expect(await page.locator('.monitor').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  denied = true;
  await page.getByRole('button', { name: 'อัปเดตข้อมูล' }).click();
  await expect(page.getByRole('alert')).toContainText('Cloudflare Access');
  await expect(page.getByText('บ้านริมคลอง')).toHaveCount(0);
});

test('the local Access issuer signs the real Worker request and only aggregate report counts reach the page', async ({
  page,
  baseURL,
}) => {
  test.skip(!local, 'run with TW_LOCAL_MONITOR=1');
  const headers = { Origin: baseURL! };
  const api = page.context().request;
  // The e2e storage outlives runs and browsers: a name of this run picks this person out of everyone kept for 7 days.
  const name = `ทดสอบ${Date.now() % 100000}`;
  await reserveSignup();
  const profile = await api.post('/api/me', {
    headers,
    data: {
      name,
      look: {
        skin: 1,
        hair: 2,
        style: 'bob',
        shirt: 3,
        pattern: 'stripe',
        lz: { body: 1, eyes: 1, outfit: 1, hair: 1, acc: -1 },
      },
    },
  });
  expect(profile.ok()).toBe(true);
  const created = await api.post('/api/houses', { headers, data: { name: 'บ้านทดสอบระบบ' } });
  const { house } = await created.json();
  const report = await api.post('/api/reports', {
    headers,
    data: { category: 'privacy', message: 'ข้อความเฉพาะเจ้าหน้าที่' },
  });
  expect(report.status()).toBe(201);
  const kept = page.waitForResponse((r) => r.url().endsWith('/api/monitor/history'));
  await page.goto('/admin');
  // The history is counts and days only: no house name, report text or identity.
  const history = await (await kept).text();
  for (const value of ['ข้อความเฉพาะเจ้าหน้าที่', 'บ้านทดสอบระบบ', house.id]) expect(history).not.toContain(value);
  const houses = page.locator('#system .mon-plot-card', { hasText: 'บ้านที่สร้างใหม่' });
  await expect(houses.locator('.mon-chart button')).toHaveCount(30);
  await expect(houses.locator('.mon-readout')).toContainText('สะสม');
  await expect(page.locator('#system .mon-plot-card', { hasText: 'เรื่องที่รอตรวจ' }).locator('.mon-keys')).toContainText(
    'ความเป็นส่วนตัว',
  );
  await page.evaluate(async (id) => {
    const ws = new WebSocket(`ws://${location.host}/api/houses/${id}/ws`);
    await new Promise<void>((resolve, reject) => {
      ws.onerror = () => reject(new Error('house socket failed'));
      ws.onmessage = (event) => {
        if (JSON.parse(event.data).t === 'welcome') resolve();
      };
    });
  }, house.id);
  await expect.poll(async () => (await (await api.get('/api/monitor/live')).json()).users).toBeGreaterThan(0);
  // The visit is now kept for the person by name; the people view asks again only on a manual update and never
  // carries a member or house id.
  const { me } = await (await profile).json();
  // Only coming into view reads the houses for the people section.
  const people = page.waitForResponse((r) => r.url().includes('/api/monitor/people?days=7'));
  await page.getByRole('link', { name: 'ผู้ใช้', exact: true }).click();
  const named = await (await people).text();
  expect(JSON.parse(named).people).toContainEqual(expect.objectContaining({ name, houses: ['บ้านทดสอบระบบ'] }));
  for (const value of [me.uid, house.id]) expect(named).not.toContain(value);
  await page.getByRole('searchbox', { name: 'ค้นหาชื่อหรือบ้าน' }).fill(name);
  await expect(page.locator('#people .mon-person .mon-who-name b')).toHaveText([name]);
  await expect(page.locator('#system .mon-cloud')).toContainText('ยังไม่ได้ตั้งค่า');
  await page.getByRole('searchbox', { name: 'รหัสบ้าน' }).fill(house.id);
  const response = page.waitForResponse((r) => r.url().includes(`overview?id=${house.id}`));
  await page.getByRole('button', { name: 'ค้นหา', exact: true }).click();
  expect(await (await response).text()).not.toContain('ข้อความเฉพาะเจ้าหน้าที่');
  // Wait for the search to replace the first page before reading the only row.
  await expect(page.locator('.mon-houses summary')).toHaveCount(1);
  await expect(page.locator('.mon-houses summary')).toContainText(house.id);
  await expect(page.locator('.mon-houses').getByText('บ้านทดสอบระบบ', { exact: true })).toBeVisible();
  await page.locator('.mon-houses summary').click();
  await expect(page.getByText('ไฟล์ที่แชร์ · 0 ไฟล์')).toBeVisible();
  await page.getByLabel('บาทต่อ GB ต่อเดือน').fill('5');
  await expect(page.getByText(/^ประมาณ .* บาท$/)).toBeVisible();
  await expect(page.locator('.mon-heat')).toContainText('ลานบ้าน');
  const trend = page.locator('#trends .mon-plot-card').first().locator('.mon-chart button');
  await expect(trend).toHaveCount(24);
  await page.locator('#trends').getByRole('button', { name: '7 วัน', exact: true }).click();
  await expect(trend).toHaveCount(28);
  await page
    .locator('#quality')
    .getByRole('button', { name: /^เวลาตอบเฉลี่ย/ })
    .click();
  await expect(page.locator('#trends .mon-plot-card h3').first()).toHaveText('เวลาตอบเฉลี่ย');
  await page.locator('#incidents').getByRole('button', { name: '7 วัน', exact: true }).click();
  await expect(page.locator('#incidents .mon-plot-card .mon-chart button')).toHaveCount(28);
  await page.setViewportSize({ width: 360, height: 760 });
  expect(await page.locator('.monitor').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('an operator can cancel, pause and restore a switch through signed requests', async ({ page }) => {
  test.skip(!local, 'uses the isolated worker');
  await page.goto('/admin');
  const pause = page.getByRole('button', { name: 'พักค้นหาเพลง' });
  const resume = page.getByRole('button', { name: 'เปิดค้นหาเพลง' });
  page.once('dialog', (d) => d.dismiss());
  await pause.click();
  await expect(pause).toBeEnabled();
  const perform = async (button: typeof pause) => {
    page.once('dialog', (d) => d.accept());
    const result = page.waitForResponse((r) => r.url().endsWith('/api/monitor/actions'));
    await button.click();
    expect((await result).status()).toBe(204);
  };
  await perform(pause);
  await expect(resume).toBeEnabled();
  await perform(resume);
  await expect(pause).toBeEnabled();
  await expect(page.locator('.mon-ops').getByRole('status')).toContainText('บันทึกแล้ว');
});
