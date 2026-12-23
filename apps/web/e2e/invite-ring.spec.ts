import { expect, type Page, test } from '@playwright/test';
import { closePeople, onboard, person, twoInHouse } from './helpers';

test.afterEach(closePeople);

/**
 * A test seam: every note the ring plays is an oscillator (its context state is noted when it starts), and the ring
 * played from a file is an audio element with a blob source. `suspended` makes every audio context refuse to run, as a
 * browser does until the person has touched the page.
 */
const spy = (suspended: boolean) => `(() => {
  const w = window;
  w.__ring = { osc: [], files: 0 };
  const make = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () {
    w.__ring.osc.push(this.state);
    return make.call(this);
  };
  if (${suspended}) {
    Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' });
    AudioContext.prototype.resume = () => new Promise(() => {});
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (this.loop && String(this.src).startsWith('blob:')) w.__ring.files++;
    return play.call(this);
  };
})();`;

const heard = (p: Page) => p.evaluate(() => (window as unknown as { __ring: { osc: string[]; files: number } }).__ring);

/** What the ring has done so far, then waits for it to do more (a note on a running context, or the file). */
async function rings(p: Page, suspended: boolean, before: { osc: string[]; files: number }) {
  if (suspended) {
    await expect.poll(async () => (await heard(p)).files).toBeGreaterThan(before.files);
    expect((await heard(p)).osc).toEqual([]);
  } else {
    await expect.poll(async () => (await heard(p)).osc.length).toBeGreaterThanOrEqual(before.osc.length + 4);
    expect((await heard(p)).osc.slice(before.osc.length, before.osc.length + 4)).toEqual([
      'running',
      'running',
      'running',
      'running',
    ]);
  }
  return heard(p);
}

for (const suspended of [false, true]) {
  test(`every invite card rings${suspended ? ', from a file while the audio context cannot run' : ' on a running context'}`, async ({
    browser,
  }) => {
    const errors: string[] = [];
    const { a, b, invite } = await twoInHouse(browser, errors, 'บ้านเสียงเรียก', spy(suspended));
    const c = await person(await browser.newContext(), errors);
    await c.goto(invite);
    await onboard(c, 'มะลิ');
    await expect(c.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
    await expect(a.locator('.person-btn', { hasText: 'มะลิ' })).toBeVisible();
    let before = await heard(b);
    expect(before.osc).toEqual([]);

    // a private talk: the card rings, and stops once B answers
    await a.locator('.person-btn', { hasText: 'แพรว' }).click();
    await a.getByRole('button', { name: 'คุยกับคนนี้' }).click();
    await expect(b.locator('.callcard')).toContainText('ต้น ชวนคุยส่วนตัว');
    before = await rings(b, suspended, before);
    await expect(b.locator('body')).toHaveAttribute('data-ringing', '1');
    await b.getByRole('button', { name: 'ไม่สะดวก' }).click();
    await expect(b.locator('body')).not.toHaveAttribute('data-ringing', '1');

    // a group invite
    await a.locator('.person-btn', { hasText: 'แพรว' }).click();
    await a.getByRole('button', { name: 'ชวนคุยกลุ่ม' }).click();
    const dlg = a.getByRole('dialog', { name: 'คุยกลุ่ม' });
    await dlg.getByRole('checkbox', { name: 'มะลิ' }).check();
    await dlg.getByRole('button', { name: 'ชวน', exact: true }).click();
    await expect(b.getByText('ต้น ชวนคุยกลุ่ม')).toBeVisible();
    before = await rings(b, suspended, before);
    await expect(b.locator('body')).toHaveAttribute('data-ringing', '1');
    await b.getByRole('button', { name: 'ไม่ใช่ตอนนี้' }).click();
    await expect(b.locator('body')).not.toHaveAttribute('data-ringing', '1');

    // a poke
    await a.locator('.person-btn', { hasText: 'แพรว' }).click();
    await a.getByRole('button', { name: 'เรียก', exact: true }).click();
    await expect(b.locator('.pokebar')).toContainText('ต้น เรียกคุณ');
    await rings(b, suspended, before);
    expect(errors).toEqual([]);
  });
}
