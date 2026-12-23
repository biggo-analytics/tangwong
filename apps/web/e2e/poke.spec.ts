import { expect, type Page, test } from '@playwright/test';
import { closePeople, gamesTab, me, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

async function third(browser: Parameters<typeof twoInHouse>[0], a: Page, errors: string[]) {
  const c = await person(await browser.newContext(), errors);
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  await c.goto(invite);
  await onboard(c, 'มะลิ');
  await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  return c;
}

const unmutedAudio = (p: Page) =>
  p.evaluate(() => [...document.querySelectorAll<HTMLAudioElement>('.rtc-audio audio')].filter((a) => !a.muted).length);
const allAudio = (p: Page) => p.evaluate(() => document.querySelectorAll('.rtc-audio audio').length);

test('focus mode: accepting a one-to-one talk lets A hear only B, and hanging up deafens again', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโฟกัสคุย');
  const c = await third(browser, a, errors);
  await expect(a.locator('.person-btn', { hasText: 'มะลิ' })).toBeVisible();
  const hearA = a.locator('#wc');
  await expect(hearA).toHaveAttribute('data-hearing', /^\d+,\d+$/);

  // A goes into focus mode: hears nobody
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.getByRole('button', { name: /โฟกัส/ }).first().click();
  await expect(hearA).toHaveAttribute('data-hearing', '');

  // B's request is visible while A is browsing the games. Only accepting lets A hear B.
  const gallery = await gamesTab(a);
  await b.locator('.person-btn', { hasText: 'ต้น' }).click();
  await b.getByRole('button', { name: 'คุยกับคนนี้' }).click();
  await expect(a.getByText('แพรว ชวนคุยส่วนตัว').first()).toBeVisible();
  await expect(gallery).toBeHidden();
  await expect(hearA).toHaveAttribute('data-hearing', '');
  await a.getByRole('button', { name: 'รับ', exact: true }).click();
  await expect(hearA).toHaveAttribute('data-hearing', /^\d+$/);
  const hearing = await hearA.getAttribute('data-hearing');
  // C is nearby but silent for A; once audio links exist, exactly B's is unmuted
  await expect.poll(() => unmutedAudio(a), { timeout: 20_000 }).toBe(1);
  expect(await allAudio(a)).toBeLessThanOrEqual(1);

  // hang up: back to full deafen
  await a.getByRole('button', { name: 'วางสาย' }).click();
  await expect(hearA).toHaveAttribute('data-hearing', '');
  await expect.poll(() => unmutedAudio(a)).toBe(0);
  expect(hearing).toMatch(/^\d+$/);
  void c;
  expect(errors).toEqual([]);
});

test('focus mode: starting a talk (A asks, B accepts) lets A hear B', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านโฟกัสชวน');
  await a.getByRole('button', { name: /^สถานะ:/ }).click();
  await a.getByRole('button', { name: /โฟกัส/ }).first().click();
  await expect(a.locator('#wc')).toHaveAttribute('data-hearing', '');
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'คุยกับคนนี้' }).click();
  await b.getByRole('button', { name: 'รับ', exact: true }).click();
  await expect(a.locator('#wc')).toHaveAttribute('data-hearing', /^\d+$/);
  expect(errors).toEqual([]);
});

test('poke: B hears the chime and sees the card even in focus mode, taps เดินไปหา and no private talk opens; a second poke is refused', async ({
  browser,
}) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเรียก');
  // B is in focus mode: the poke must still get through
  await b.getByRole('button', { name: /^สถานะ:/ }).click();
  await b.getByRole('button', { name: /โฟกัส/ }).first().click();
  await expect(b.locator('#wc')).toHaveAttribute('data-hearing', '');

  // watch the real audio: every note of the ring is an oscillator, and the context must be running when it starts
  await b.evaluate(() => {
    const w = window as unknown as { __notes: string[] };
    w.__notes = [];
    const make = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (this: AudioContext) {
      w.__notes.push(this.state);
      return make.call(this);
    };
  });

  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'เรียก', exact: true }).click();
  await expect(a.getByText('เรียก แพรว แล้ว')).toBeVisible();

  const card = b.locator('.pokebar');
  await expect(card).toContainText('ต้น เรียกคุณ');
  // the ring is really played: its four notes (then the next burst) start on a running audio context
  await expect
    .poll(() => b.evaluate(() => (window as unknown as { __notes: string[] }).__notes.length))
    .toBeGreaterThanOrEqual(4);
  expect(await b.evaluate(() => (window as unknown as { __notes: string[] }).__notes.slice(0, 4))).toEqual([
    'running',
    'running',
    'running',
    'running',
  ]);
  await expect(b.locator('body')).toHaveAttribute('data-last-sfx', 'chime');
  // the call keeps ringing (a repeating ringtone) until B answers
  await expect(b.locator('body')).toHaveAttribute('data-ringing', '1');
  // a touch, a key press or a click elsewhere does not silence it: only answering (or the time running out) does
  await b.locator('#wc').click({ position: { x: 5, y: 5 } });
  await b.keyboard.press('Shift');
  await expect(b.locator('body')).toHaveAttribute('data-ringing', '1');

  // a second poke within 30 s is refused (client message and the server's rule agree)
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'เรียก', exact: true }).click();
  await expect(a.getByText(/เรียกได้อีกครั้งใน \d+ วินาที/).first()).toBeVisible();
  await expect(b.locator('body')).toHaveAttribute('data-sfx-count', '1');

  // there is no talk in the card: it only offers walking over and "got it"
  await expect(card.getByRole('button', { name: 'คุยเลย' })).toHaveCount(0);
  await card.getByRole('button', { name: 'เดินไปหา' }).click();
  await expect(card).toHaveCount(0);
  await expect(b.locator('body')).not.toHaveAttribute('data-ringing', '1');
  // and nothing opened a private talk, for either of them
  await a.waitForTimeout(800);
  await expect(a.locator('.talkbar')).toHaveCount(0);
  await expect(b.locator('.talkbar')).toHaveCount(0);
  await expect(b.locator('#wc')).toHaveAttribute('data-hearing', '');
  expect(errors).toEqual([]);
});

test('poke: "รับทราบ" tells the poker, and the notice is kept', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเรียกรอ');
  const gallery = await gamesTab(b);
  await a.locator('.person-btn', { hasText: 'แพรว' }).click();
  await a.getByRole('button', { name: 'เรียก', exact: true }).click();
  await expect(b.locator('.pokebar')).toContainText('ต้น เรียกคุณ');
  await expect(gallery).toBeHidden();
  await b.locator('.pokebar').getByRole('button', { name: 'รับทราบ' }).click();
  await expect(b.locator('.pokebar')).toHaveCount(0);
  await expect(a.getByText('แพรว รับทราบแล้ว').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('poke: "เดินไปหา" from another room takes the room shortcut, then walks up to the caller', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านเดินไปหา');
  const cvA = a.locator('#wc');
  const cvB = b.locator('#wc');
  // A connected socket can precede the first world frame on WebKit.
  await expect(cvB).toHaveAttribute('data-zone', /.+/);
  const zoneB = await cvB.getAttribute('data-zone');
  if (!zoneB) throw new Error('The caller left the map before choosing the destination');
  // A goes to another room first (a click on that room's card in the list)
  const other = a.locator(`.side-scroll [data-room]:not([data-room="${zoneB}"])`).first();
  const target = await other.getAttribute('data-room');
  if (!target) throw new Error('No alternate room on the map');
  await other.locator('h3, b, .rname, header').first().click();
  await expect(cvA).toHaveAttribute('data-zone', target);
  expect(target).not.toBe(zoneB);

  // B calls A from B's own room; A walks over
  await b.locator('.person-btn', { hasText: 'ต้น' }).click();
  await b.getByRole('button', { name: 'เรียก', exact: true }).click();
  await a.locator('.pokebar').getByRole('button', { name: 'เดินไปหา' }).click();
  await expect(cvA).toHaveAttribute('data-zone', zoneB);
  await expect
    .poll(async () => {
      const [ax, ay] = await me(cvA);
      const [bx, by] = await me(cvB);
      return Math.hypot(ax - bx, ay - by);
    })
    .toBeLessThan(40);
  expect(errors).toEqual([]);
});
