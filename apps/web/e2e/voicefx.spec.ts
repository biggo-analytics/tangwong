import { expect, type Page, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

/**
 * The id of the audio track I send on my first open connection (the raw mic, or the effect's output).
 * A connection the app dropped and made again (a lost offer restarts it) stays in `__pcs`, and Chrome still reports its
 * senders with their old live track after `close()`, so closed ones are skipped; otherwise this can read the raw mic
 * from a dead connection and never see the effect.
 */
const sentAudio = (p: Page) =>
  p.evaluate(() => {
    const pcs = (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs;
    for (const pc of pcs.filter((x) => x.connectionState !== 'closed'))
      for (const s of pc.getSenders())
        if (s.track?.kind === 'audio' && s.track.readyState === 'live') return s.track.id;
    return '';
  });

const hearsAudio = (p: Page) =>
  p.waitForFunction(
    () =>
      (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs.some(
        (pc) =>
          pc.connectionState !== 'closed' &&
          pc.getReceivers().some((r) => r.track.kind === 'audio' && r.track.readyState === 'live'),
      ),
    null,
    { timeout: 20_000 },
  );

test('voice changer: the effect goes out on my mic, friends see its badge, and the choice survives a reload', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเปลี่ยนเสียง');
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await hearsAudio(b);
  await expect.poll(() => sentAudio(a)).not.toBe('');
  const plain = await sentAudio(a);

  await a.locator('.side-links').getByRole('button', { name: 'ตั้งค่าเสียง' }).click();
  const pop = a.getByRole('dialog', { name: 'ตั้งค่าเสียงและกล้อง' });
  const effects = pop.getByRole('group', { name: 'เปลี่ยนเสียง' });
  await expect(effects.getByRole('button', { name: 'ปกติ', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await pop.getByRole('button', { name: /หุ่นยนต์/ }).click();
  await expect(pop.getByRole('button', { name: /หุ่นยนต์/ })).toHaveAttribute('aria-pressed', 'true');
  // the friend sees the badge next to my name, and still receives my audio
  const mine = b.locator('.people .person', { hasText: 'ต้น' });
  await expect(mine.locator('.fxbadge')).toContainText('หุ่นยนต์');
  await hearsAudio(b);
  // what I send is now the effect's output, not the raw mic
  await expect.poll(() => sentAudio(a)).not.toBe(plain);

  // back to normal: the badge goes and the raw mic goes out again
  await effects.getByRole('button', { name: 'ปกติ', exact: true }).click();
  await expect(mine.locator('.fxbadge')).toHaveCount(0);
  await expect.poll(() => sentAudio(a)).toBe(plain);

  // the choice is remembered on this device
  await pop.getByRole('button', { name: /วิทยุ/ }).click();
  await expect(mine.locator('.fxbadge')).toContainText('วิทยุ');
  await a.reload();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  await a.locator('.side-links').getByRole('button', { name: 'ตั้งค่าเสียง' }).click();
  await expect(a.getByRole('dialog', { name: 'ตั้งค่าเสียงและกล้อง' }).getByRole('button', { name: /วิทยุ/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(errors).toEqual([]);
});

test('strong noise suppression swaps the microphone track and keeps the call connected', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านลดเสียง');
  await a.getByRole('button', { name: 'ไมค์', exact: true }).click();
  await hearsAudio(b);
  await expect.poll(() => sentAudio(a)).not.toBe('');
  const plain = await sentAudio(a);
  await a.locator('.side-links').getByRole('button', { name: 'ตั้งค่าเสียง' }).click();
  const pop = a.getByRole('dialog', { name: 'ตั้งค่าเสียงและกล้อง' });
  const noise = pop.getByRole('group', { name: 'ตัดเสียงรบกวน' });
  const strong = noise.getByRole('button', { name: 'แรง', exact: true });
  await expect(noise.getByRole('button', { name: 'ปกติ' })).toHaveAttribute('aria-pressed', 'true');
  await strong.click();
  await expect
    .poll(async () => {
      const track = await sentAudio(a);
      return !!track && track !== plain;
    })
    .toBe(true);
  await expect(strong).toHaveAttribute('aria-pressed', 'true');
  await expect(noise).toContainText('พัดลม แอร์ คีย์บอร์ด และเสียงรถ');
  await hearsAudio(b);
  const filtered = await sentAudio(a);
  const off = noise.getByRole('button', { name: 'ปิดการตัดเสียงรบกวน' });
  await off.click();
  await expect
    .poll(async () => {
      const track = await sentAudio(a);
      return !!track && track !== filtered;
    })
    .toBe(true);
  await expect(off).toHaveAttribute('aria-pressed', 'true');
  await hearsAudio(b);
  await pop.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(pop).toHaveCount(0);
  expect(errors).toEqual([]);
});
