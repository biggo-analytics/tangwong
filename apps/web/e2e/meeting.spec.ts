import { expect, type Page, test } from '@playwright/test';
import { closePeople, pickRoomItem, twoInHouse } from './helpers';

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

  // A comes in from the rail (the online meeting is the first choice), B from the card; both talk
  await a.getByRole('button', { name: 'ประชุม', exact: true }).click();
  const roomA = a.getByRole('region', { name: 'ห้องประชุม', exact: true });
  await expect(roomA).toBeVisible();
  await expect(a.locator('.meetcard')).toContainText('1/8');
  await pickRoomItem(b.locator('.meetcard'), 'ประชุมออนไลน์');
  const roomB = b.getByRole('region', { name: 'ห้องประชุม', exact: true });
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

  // A picks the order by tapping names: แพรว first, then ต้น; the numbers show, and a second tap takes one out
  const order = roomA.locator('.su-order');
  await order.getByRole('button', { name: 'แพรว', exact: true }).click();
  await order.getByRole('button', { name: 'ต้น', exact: true }).click();
  await expect(order.getByRole('button', { name: 'แพรว ลำดับที่ 1' })).toBeVisible();
  await expect(order.getByRole('button', { name: 'ต้น ลำดับที่ 2' })).toBeVisible();
  await order.getByRole('button', { name: 'ต้น ลำดับที่ 2' }).click();
  await expect(order.getByRole('button', { name: 'ต้น', exact: true })).toBeVisible();
  await order.getByRole('button', { name: 'ต้น', exact: true }).click();
  // ...then drags ต้น above แพรว (ต้น 1, แพรว 2) and back again (แพรว 1, ต้น 2): the usual order would be ต้น first
  const drag = async (name: string, onto: string) => {
    // Keep both rows in view. Each hover waits for a stable, unobstructed button at its current position.
    await order.locator('ul').scrollIntoViewIfNeeded();
    await order.getByRole('button', { name, exact: true }).hover();
    await a.mouse.down();
    try {
      await order.getByRole('button', { name: onto, exact: true }).hover();
      await expect(order.locator('li.drag .no')).toHaveText('1');
    } finally {
      await a.mouse.up();
    }
    // OrderPicker clears its drag state after the click. Don't let that cleanup cancel the next drag.
    await expect(order.locator('li.drag')).toHaveCount(0);
  };
  await drag('ต้น ลำดับที่ 2', 'แพรว ลำดับที่ 1');
  await expect(order.getByRole('button', { name: 'ต้น ลำดับที่ 1' })).toBeVisible();
  await expect(order.getByRole('button', { name: 'แพรว ลำดับที่ 2' })).toBeVisible();
  await drag('แพรว ลำดับที่ 2', 'ต้น ลำดับที่ 1');
  await expect(order.getByRole('button', { name: 'แพรว ลำดับที่ 1' })).toBeVisible();
  await expect(order.getByRole('button', { name: 'ต้น ลำดับที่ 2' })).toBeVisible();

  // A runs the standup in the picked order: แพรว speaks first
  await roomA.getByLabel('สุ่มลำดับ').uncheck();
  await roomA.getByRole('button', { name: /เริ่ม Daily standup \(2 คน\)/ }).click();
  await expect(roomB.locator('.su-now')).toContainText('แพรว (คุณ)');
  await expect(roomA.locator('.su-now')).toContainText('เขียนเทสต์ห้องประชุม');
  await expect(b.locator('.meetcard')).toContainText('ตาพูดคนที่ 1/2');
  await roomA.getByRole('button', { name: 'คนถัดไป' }).click();
  await expect(roomA.locator('.su-now')).toContainText('ต้น (คุณ)');
  await roomB.getByRole('button', { name: 'จบสแตนด์อัป' }).click();
  const summary = roomA.locator('.su-sum').first();
  await expect(summary).toContainText('จับเวลา 2 จาก 2 คิว');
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
  const canvas = roomA.locator('.meet-board canvas');
  // Wait for a stable, unobstructed drawing surface before measuring the stroke.
  await canvas.hover({ position: { x: 40, y: 40 } });
  const box = (await canvas.boundingBox())!;
  await a.mouse.down();
  for (let i = 1; i <= 12; i++) await a.mouse.move(box.x + 40 + i * 15, box.y + 40 + i * 8);
  await a.mouse.up();
  await expect.poll(() => inked(a)).toBeGreaterThan(50);
  await roomB.getByRole('tab', { name: 'ไวท์บอร์ด' }).click();
  await expect.poll(() => inked(b)).toBeGreaterThan(50);

  // the meeting chat: B writes, A gets a badge, opens the chat tab and answers
  await roomB.getByRole('button', { name: /^แชทห้องประชุม/ }).click();
  await roomB.getByLabel('ข้อความถึงทุกคนในห้อง').fill('สไลด์อยู่ในไดรฟ์ทีม');
  await roomB.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(roomA.getByRole('button', { name: 'แชทห้องประชุม (1 ข้อความใหม่)' })).toBeVisible();
  await roomA.getByRole('tab', { name: /แชท/ }).click();
  await expect(roomA.locator('.mchat-list')).toContainText('สไลด์อยู่ในไดรฟ์ทีม');
  await roomA.getByLabel('ข้อความถึงทุกคนในห้อง').fill('รับทราบ');
  await roomA.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(roomB.locator('.mchat-list li', { hasText: 'รับทราบ' })).toBeVisible();

  // B leaves through the door: A is alone again, and B is back on the map with the room card
  await roomB.getByRole('button', { name: 'ออกจากห้อง' }).click();
  await expect(roomB).toHaveCount(0);
  await expect(roomA).toContainText('1 คนในห้อง');
  await expect(b.locator('.meetcard')).toContainText('1/8');

  // A switches to sitting in the room: the map with the meeting panel beside it, then back again
  await roomA.getByRole('button', { name: 'ในห้อง', exact: true }).click();
  await expect(roomA).toHaveCount(0);
  const hud = a.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await expect(hud).toBeVisible();
  await expect(a.locator('#wc')).toBeVisible();
  await hud.getByRole('button', { name: 'ออนไลน์', exact: true }).click();
  await expect(roomA).toBeVisible();

  expect(errors).toEqual([]);
});

test('sit in the meeting room on the map: panel, standup marks, chat, whiteboard, walking out', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านนั่งทำงาน');

  // both choose to sit in the room: no full-screen meeting, the map stays, the panel floats beside it
  await pickRoomItem(a.locator('.meetcard'), 'นั่งในห้อง');
  await pickRoomItem(b.locator('.meetcard'), 'นั่งในห้อง');
  const hudA = a.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  const hudB = b.getByRole('region', { name: 'ห้องประชุม (ในห้อง)' });
  await expect(hudA).toBeVisible();
  await expect(hudB).toBeVisible();
  await expect(a.getByRole('region', { name: 'ห้องประชุม', exact: true })).toHaveCount(0);
  await expect(hudA).toContainText('2 คน');
  await expect(a.locator('.loc b')).toHaveText('ห้องประชุม');
  // sitting in to work does not switch the microphone on by itself
  await expect(
    a.getByRole('toolbar', { name: 'แถบควบคุม' }).getByRole('button', { name: 'ไมค์', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false');

  // the room is one private zone: each hears the other wherever they sit
  await expect(a.locator('.locnear')).toHaveText('ได้ยินกัน: แพรว');
  await expect(b.locator('.locnear')).toHaveText('ได้ยินกัน: ต้น');

  // the standup and a raised hand from the panel
  await hudB.getByRole('button', { name: 'ยกมือ' }).click();
  await expect(hudA.locator('.hud-hands')).toHaveText('1');
  await hudA.getByLabel('สุ่มลำดับ').uncheck();
  await hudA.getByRole('button', { name: /เริ่ม Daily standup \(2 คน\)/ }).click();
  await expect(hudB.locator('.su-now')).toContainText('ต้น');

  // chat and whiteboard from the panel
  await hudB.getByRole('tab', { name: /แชท/ }).click();
  await hudB.getByLabel('ข้อความถึงทุกคนในห้อง').fill('ทำงานเงียบ ๆ กันนะ');
  await hudB.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await hudA.getByRole('tab', { name: /แชท/ }).click();
  await expect(hudA.locator('.mchat-list')).toContainText('ทำงานเงียบ ๆ กันนะ');
  await hudA.getByRole('button', { name: 'ไวท์บอร์ด' }).click();
  const board = a.getByRole('region', { name: 'ไวท์บอร์ดห้องประชุม' });
  await expect(board.locator('canvas')).toBeVisible();
  await board.getByRole('button', { name: 'ปิดไวท์บอร์ด' }).click();
  await expect(board).toHaveCount(0);

  // the panel folds away and opens again
  await hudA.getByRole('button', { name: 'พับแผงห้องประชุม' }).click();
  await expect(hudA.locator('.hud-turn')).toContainText('ตาพูด');
  await hudA.getByRole('button', { name: 'กางแผงห้องประชุม' }).click();

  // walking out of the door ends the meeting view
  await hudB.getByRole('button', { name: 'ออก' }).click();
  await expect(hudB).toHaveCount(0);
  await expect(b.locator('.loc b')).not.toHaveText('ห้องประชุม');
  await expect(hudA).toContainText('1 คน');
  expect(errors).toEqual([]);
});
