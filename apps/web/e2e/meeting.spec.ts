import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const connected = (p: Page) =>
  p.waitForFunction(
    () => (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.some((pc) => pc.connectionState === 'connected'),
    null,
    { timeout: 20_000 },
  );

/** Pixels drawn on the meeting whiteboard (the canvas is transparent until someone draws). */
const inked = (p: Page) =>
  p.locator('.meet-board canvas').evaluate((cv: HTMLCanvasElement) => {
    const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
    return n;
  });

test('two teammates hold a daily standup in the meeting room', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านทีมประชุม');

  // A walks in from the rail, B from the card in the side panel; both sit at the table and talk
  await a.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const roomA = a.getByRole('region', { name: 'ห้องประชุม' });
  await expect(roomA).toBeVisible();
  await expect(a.locator('.meetcard')).toContainText('1/8');
  await b.locator('.meetcard').getByRole('button', { name: 'เข้าห้อง' }).click();
  const roomB = b.getByRole('region', { name: 'ห้องประชุม' });
  await expect(roomA.locator('.vt', { hasText: 'แพรว' })).toBeVisible();
  await expect(roomB.locator('.vt', { hasText: 'ต้น' })).toBeVisible();
  await expect(roomA).toContainText('2 คนในห้อง');
  await Promise.all([connected(a), connected(b)]);

  // B raises a hand; A sees it on B's tile
  await roomB.getByRole('button', { name: 'ยกมือ' }).click();
  await expect(roomA.locator('.vt', { hasText: 'แพรว' }).locator('.vhand')).toBeVisible();
  await roomB.getByRole('button', { name: 'เอามือลง' }).click();
  await expect(roomA.locator('.vhand')).toHaveCount(0);

  // B writes an update before the standup
  await roomB.getByLabel('ทำอะไรไปแล้ว').fill('ทำหน้าตั้งค่า');
  await roomB.getByLabel('วันนี้จะทำอะไร').fill('เขียนเทสต์ห้องประชุม');
  await roomB.getByLabel('ติดอะไรไหม').fill('รอรีวิวโค้ด');
  await roomB.getByRole('button', { name: 'บันทึกอัปเดต' }).click();
  await expect(roomA.locator('.su-card', { hasText: 'แพรว' })).toContainText('รอรีวิวโค้ด');

  // A runs the standup in arrival order
  await roomA.getByLabel('สุ่มลำดับ').uncheck();
  await roomA.getByRole('button', { name: /เริ่ม Daily standup \(2 คน\)/ }).click();
  await expect(roomB.locator('.su-now')).toContainText('ต้น');
  await expect(b.locator('.meetcard')).toContainText('ตาพูดคนที่ 1/2');
  await roomA.getByRole('button', { name: 'คนถัดไป' }).click();
  await expect(roomA.locator('.su-now')).toContainText('แพรว');
  await expect(roomA.locator('.su-now')).toContainText('เขียนเทสต์ห้องประชุม');
  await expect(roomB.locator('.su-now')).toContainText('แพรว (คุณ)');
  await roomB.getByRole('button', { name: 'จบสแตนด์อัป' }).click();
  const summary = roomA.locator('.su-sum').first();
  await expect(summary).toContainText('2 คนพูด');
  await expect(summary.locator('.su-blockers')).toContainText('รอรีวิวโค้ด');

  // agenda and action items are shared
  await roomA.getByRole('tab', { name: 'งาน' }).click();
  await roomA.getByPlaceholder(/งานที่ต้องทำ/).fill('ส่งสรุปสปรินต์');
  await roomA.getByPlaceholder('ใครทำ').fill('แพรว');
  await roomA.getByRole('button', { name: 'เพิ่ม' }).click();
  await roomB.getByRole('tab', { name: /งาน/ }).click();
  const item = roomB.locator('.ml-items li', { hasText: 'ส่งสรุปสปรินต์' });
  await expect(item).toContainText('แพรว · ต้น');
  await item.getByRole('checkbox').check();
  await expect(roomA.locator('.ml-items li.done', { hasText: 'ส่งสรุปสปรินต์' })).toBeVisible();

  // the meeting whiteboard: A draws, B sees it
  await roomA.getByRole('tab', { name: 'ไวท์บอร์ด' }).click();
  const box = (await roomA.locator('.meet-board canvas').boundingBox())!;
  await a.mouse.move(box.x + 40, box.y + 40);
  await a.mouse.down();
  for (let i = 1; i <= 12; i++) await a.mouse.move(box.x + 40 + i * 15, box.y + 40 + i * 8);
  await a.mouse.up();
  await expect.poll(() => inked(a)).toBeGreaterThan(50);
  await roomB.getByRole('tab', { name: 'ไวท์บอร์ด' }).click();
  await expect.poll(() => inked(b)).toBeGreaterThan(50);

  // B leaves through the door: A is alone again, and B is back on the map with the room card
  await roomB.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(roomB).toHaveCount(0);
  await expect(roomA).toContainText('1 คนในห้อง');
  await expect(b.locator('.meetcard')).toContainText('1/8');

  // A minimises: still in the room, with a bar to reopen it
  await roomA.getByRole('button', { name: 'ย่อห้องประชุม' }).click();
  await expect(a.locator('.lpill', { hasText: 'ห้องประชุม' })).toBeVisible();
  await a.getByRole('button', { name: 'เปิดห้องประชุม' }).click();
  await expect(roomA).toBeVisible();

  expect(errors).toEqual([]);
});
