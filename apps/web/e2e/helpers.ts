import { type Browser, type BrowserContext, expect, type Locator, type Page, test } from '@playwright/test';
import { reserveGuest } from './signup-window';

/** Record every connection so tests can check that voice and video really connected. */
function trackPeers(macWebKit: boolean) {
  const peers: RTCPeerConnection[] = [];
  Object.assign(window, { __pcs: peers });
  // macOS WebKit peers on one machine can gather LAN candidates but receive no ICE checks on that
  // interface. Target their real UDP ports over loopback in local tests. ICE, DTLS and RTP stay real.
  const loopback = macWebKit && location.hostname === '127.0.0.1';
  const PC = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends PC {
    constructor(options?: RTCConfiguration) {
      super(loopback ? { ...options, iceServers: [] } : options);
      peers.push(this);
    }

    override addIceCandidate(candidate?: RTCIceCandidateInit | null) {
      const fields = loopback ? candidate?.candidate?.split(' ') : undefined;
      if (fields?.[6] !== 'typ' || fields[7] !== 'host' || fields[2]?.toLowerCase() !== 'udp')
        return super.addIceCandidate(candidate);
      fields[4] = fields[4]?.includes(':') ? '::1' : '127.0.0.1';
      const init = candidate instanceof RTCIceCandidate ? candidate.toJSON() : candidate;
      return super.addIceCandidate({ ...init, candidate: fields.join(' ') });
    }
  };
}

const open = new Set<BrowserContext>();

/**
 * Skip a screen-share test in Linux WebKit (the CI runner). WebKit there cannot capture a screen at all:
 * getDisplayMedia rejects with NotAllowedError ("not allowed by the user agent or the platform"), so a share never
 * starts. Safari runs only on Apple devices; these tests run in Chrome on CI, and in WebKit on a Mac.
 */
export function skipScreenShareOnLinuxWebkit() {
  test.skip(
    test.info().project.name === 'webkit' && process.platform === 'linux',
    'Linux WebKit cannot capture a screen (getDisplayMedia: NotAllowedError); runs in Chrome and in Mac WebKit',
  );
}

/** Where I stand (map px). The map writes it on its first frame, which a slow browser may not have drawn yet. */
export async function me(cv: Locator) {
  let at = await cv.getAttribute('data-me');
  if (at === null) {
    await expect(cv).toHaveAttribute('data-me', /,/);
    at = await cv.getAttribute('data-me');
  }
  return at!.split(',').map(Number) as [number, number];
}

async function standAt(cv: Locator, axis: 'x' | 'y') {
  return (await me(cv))[axis === 'x' ? 0 : 1];
}

// WebKit may not paint a single movement frame during a short, fixed key press.
export async function standUp(cv: Locator, key: 'ArrowLeft' | 'ArrowDown') {
  const { keyboard } = cv.page();
  await keyboard.down(key);
  try {
    await expect(cv).toHaveAttribute('data-sitting', '0');
  } finally {
    await keyboard.up(key);
  }
}

/** Hold Shift and a direction until the target is reached or time runs out. Some tests deliberately walk against a wall. */
export async function walk(
  page: Page,
  cv: Locator,
  key: string,
  until: (x: number, y: number) => boolean,
  ms = 30_000,
) {
  await page.keyboard.down('Shift');
  await page.keyboard.down(key);
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < ms) {
      const [x, y] = await me(cv);
      if (until(x, y)) return;
      await page.waitForTimeout(80);
    }
  } finally {
    await page.keyboard.up(key);
    await page.keyboard.up('Shift');
  }
}

/** Read my position until it stops changing (the last step has finished), at most `ms`. */
async function settledAt(page: Page, cv: Locator, axis: 'x' | 'y', ms = 2000) {
  const t0 = Date.now();
  let v = await standAt(cv, axis);
  for (;;) {
    await page.waitForTimeout(100);
    const nv = await standAt(cv, axis);
    if (nv === v || Date.now() - t0 > ms) return nv;
    v = nv;
  }
}

/**
 * Walk until I stand at lo..hi (map px) on one axis: sideways (x, the default) to line up with a doorway or a chair
 * before walking up into it, or up and down (y) to stand in a lane between furniture.
 *
 * Walking "until the position passes a mark" lets go of the key one position read after the mark, and a read takes
 * 150-400 ms in a slow browser (Linux WebKit on CI): 20-50 px at a run, more than a doorway lets through (16 px between
 * the jambs, 10 px of feet), so the next walk hits the wall beside it. So this runs only while far off, lets go well
 * before the mark, and finishes with short steps at a walk: a little longer while a step does not move me (a busy
 * browser may handle the key down and up in one go), shorter after one went past.
 */
export async function lineUp(page: Page, cv: Locator, lo: number, hi: number, axis: 'x' | 'y' = 'x', ms = 30_000) {
  const t0 = Date.now();
  let hold = 60;
  let v = await settledAt(page, cv, axis);
  while (v < lo || v > hi) {
    if (Date.now() - t0 > ms) throw new Error(`lineUp: at ${axis} ${v} after ${ms} ms, wanted ${lo}..${hi}`);
    const up = v < lo;
    const key = axis === 'x' ? (up ? 'ArrowRight' : 'ArrowLeft') : up ? 'ArrowDown' : 'ArrowUp';
    if ((up ? lo - v : v - hi) > 64) {
      await page.keyboard.down('Shift');
      await page.keyboard.down(key);
      try {
        while (Date.now() - t0 < ms) {
          const nv = await standAt(cv, axis);
          if (up ? nv >= lo - 48 : nv <= hi + 48) break;
          await page.waitForTimeout(20);
        }
      } finally {
        await page.keyboard.up(key);
        await page.keyboard.up('Shift');
      }
      v = await settledAt(page, cv, axis);
      continue;
    }
    await page.keyboard.down(key);
    await page.waitForTimeout(hold);
    await page.keyboard.up(key);
    const nv = await settledAt(page, cv, axis);
    if (nv === v) hold = Math.min(hold * 2, 480);
    else if (up ? nv > hi : nv < lo) hold = Math.max(Math.round(hold / 2), 15);
    v = nv;
  }
}

/**
 * A map v2 house spawns inside the under-house (360, 100), left of the whisper room, whose wall blocks a walk sideways there. To reach a
 * doorway on the land above the back wall, go up through the entrance (x 336..384) first, then sideways on the land. v1: nothing to do.
 */
export async function upThroughEntrance(page: Page, cv: Locator) {
  if (DEFAULT_MAP !== 'v2' || (await standAt(cv, 'y')) < 40) return;
  await lineUp(page, cv, 350, 370);
  await lineUp(page, cv, -10, -2, 'y');
}

const ACTIVITY_GROUPS = {
  เพื่อน: ['ชวนตั้งวง', 'โหวต', 'ของฝาก', 'ภารกิจ', 'ถ่ายรูปหมู่', 'เรื่องที่พลาด', 'แคปซูลเวลา'],
  ออฟฟิศ: ['พื้นที่ทีม', 'งานของฉัน', 'ทำงานด้วยกัน', 'ขอความช่วยเหลือ', 'จองห้อง', 'เวทีสัมมนา'],
  บ้าน: ['แต่งห้องของฉัน', 'ลิฟต์และบันได', 'สัตว์เลี้ยง', 'สวน', 'อากาศ', 'ปฏิทินเทศกาล', 'เทศกาล', 'ของใช้', 'ตู้เกม', 'ตู้เสื้อผ้า'],
};

/**
 * Open the "กิจกรรมในบ้าน" dialog (if it is not open) and go to one activity: back to the cards, pick its
 * category tab, then its card. Returns the dialog.
 */
export async function openActivity(page: Page, label: string): Promise<Locator> {
  const modal = page.getByRole('dialog', { name: 'กิจกรรมในบ้าน' });
  if (!(await modal.isVisible())) {
    const launcher = page.getByRole('button', { name: 'กิจกรรมในบ้าน', exact: true }).filter({ visible: true }).first();
    await expect(launcher.or(page.getByRole('navigation', { name: /^เมนูบ้าน/ })).first()).toBeVisible();
    if (await launcher.isVisible()) await launcher.click();
    else await openSection(page, 'เล่น', 'กิจกรรม');
  }
  await expect(modal).toBeVisible();
  const back = modal.getByRole('button', { name: 'กลับ', exact: true });
  if (await back.isVisible()) await back.click();
  const group = Object.entries(ACTIVITY_GROUPS).find(([, items]) => items.includes(label))?.[0];
  if (!group) throw new Error(`unknown activity ${label}`);
  await modal.getByRole('tab', { name: new RegExp(`^${group}`) }).click();
  await modal.getByRole('button', { name: new RegExp(`^${label}( ใหม่ \\d+)?$`) }).click();
  return modal;
}

/** Close every person's browser after a test, so idle pages (WebRTC, the map's render loop) never pile up. */
export async function closePeople() {
  await Promise.all([...open].map((c) => c.close().catch(() => {})));
  open.clear();
}

/**
 * Which first-house map a house made in a test gets. The specs were written for the first house's old map (the built-in meeting room
 * beside the house, its spawn and furniture), which every existing house keeps, so a house made here is a map v1 house unless the test asks
 * for 'v2' (what a real new house gets): `person(ctx, errors, 'v2')`, `twoInHouse(..., 'v2')`, or `E2E_MAP=v2` for a whole run.
 * The e2e server (E2E_OLD_MAP) lets POST /api/houses ask for the old map; every request of the page carries the header `x-e2e-map: v1`.
 * A v2 page asks the same way for the office wing (`x-e2e-plan`), which the v2 specs were written for; `newPlan` leaves it out, so
 * that the houses the page makes are what a real new house is (ADR 0047).
 */
export type E2EMap = 'v1' | 'v2';
export const DEFAULT_MAP: E2EMap = process.env.E2E_MAP === 'v2' ? 'v2' : 'v1';

export async function person(
  ctx: BrowserContext,
  errors: string[],
  map: E2EMap = DEFAULT_MAP,
  newPlan = false,
): Promise<Page> {
  open.add(ctx);
  // the welcome tour (tw-tour-seen) would cover a first visit's map: every test starts as someone who has seen it.
  // The tour's own spec removes the key again.
  // The same goes for the New Year countdown, which every house shows from 29 December to 2 January: a test must not
  // depend on the day it runs. Its own spec turns it on again.
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('tw-tour-seen', 'true');
      localStorage.setItem('tw-new-year', '"off"');
    } catch {}
  });
  await ctx.addInitScript(
    trackPeers,
    process.platform === 'darwin' && ctx.browser()?.browserType().name() === 'webkit',
  );
  // a header, not a rewritten body: WebKit ignores route.continue({ postData })
  if (map === 'v1') await ctx.setExtraHTTPHeaders({ 'x-e2e-map': 'v1' });
  else if (!newPlan) await ctx.setExtraHTTPHeaders({ 'x-e2e-plan': 'office-wing' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  return page;
}

export const reserveSignup = () => reserveGuest(test.info().project.outputDir);

export async function onboard(page: Page, name: string) {
  await page.getByLabel('ชื่อที่เพื่อนเรียก').fill(name);
  await reserveSignup();
  const [created] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/me') && r.request().method() === 'POST'),
    page.getByRole('button', { name: /^เข้าบ้าน$/ }).click(),
  ]);
  expect(created.status(), 'POST /api/me during guest setup').toBe(200);
}

/** A new profile's house list expands above the footer after its first fetch. */
export async function onboardAtHome(page: Page, name: string) {
  await onboard(page, name);
  await expect(page.getByRole('heading', { name: 'ยังไม่มีบ้าน' })).toBeVisible();
}

/** Two people in one fresh house: A owns it, B joined through an invite link. */
export async function twoInHouse(
  browser: Browser,
  errors: string[],
  houseName = 'บ้านก๊วนทดสอบ',
  /** A script both people's pages run before the app loads (a test seam, such as a fake YouTube player). */
  initScript?: string,
  map: E2EMap = DEFAULT_MAP,
  /** A map v2 house starts with the office wing; most specs want bare land and the map's own spawn, so it is taken back unless asked. */
  keepWing = false,
) {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  if (initScript) {
    await ctxA.addInitScript(initScript);
    await ctxB.addInitScript(initScript);
  }
  const a = await person(ctxA, errors, map);
  const b = await person(ctxB, errors, map);
  await a.goto('/');
  await onboard(a, 'ต้น');
  await a.getByLabel('ชื่อบ้าน').fill(houseName);
  await a.getByRole('button', { name: 'ต่อไป', exact: true }).click();
  await a.getByRole('button', { name: 'สร้างบ้าน' }).click();
  await expect(a.getByText('เชื่อมต่อแล้ว')).toBeVisible();
  const invite = await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const r = await fetch(`/api/houses/${id}/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return ((await r.json()) as { url: string }).url;
  });
  await b.goto(invite);
  await onboard(b, 'แพรว');
  // The second context can still be loading and opening its first socket on a busy CI runner.
  await expect(b.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30000 });
  if (map === 'v2' && !keepWing) await removeWing(a, b);
  return { a, b, invite };
}

/**
 * A new map v2 house starts with the whole office wing placed. A spec that places the plan itself (or needs bare land) takes it
 * back first: room.unplan over a second connection of the owner, then waits until the layout shows no rooms.
 */
export async function removeWing(a: Page, ...others: Page[]) {
  await a.evaluate(async () => {
    const id = location.pathname.split('/')[2];
    const ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/houses/${id}/ws`);
    await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
    ws.send(JSON.stringify({ v: 1, t: 'room.unplan', plan: 'office-wing' }));
    await new Promise((ok) => setTimeout(ok, 800));
    ws.close();
  });
  await expect(a.locator('#wc')).toHaveAttribute('data-rooms', '0');
  await expect(a.locator('#wc')).toHaveAttribute('data-land', '0');
  // everybody comes in again, now at the map's own spawn (they arrived at the wing's junction, which is gone with it)
  for (const p of [a, ...others]) {
    await p.reload();
    await expect(p.getByText('เชื่อมต่อแล้ว')).toBeVisible();
    await expect(p.locator('#wc')).toHaveAttribute('data-rooms', '0');
  }
}

/**
 * The map's view ("left,top,scale" in data-view) once the camera stands still: unchanged over 3 painted frames. A slow
 * browser paints only some frames, and the skipped ones are quick and leave data-view as it was, so waiting a fixed
 * time or a few frames can take a view that the next paint changes, and a click then lands beside its tile.
 */
export async function settledView(cv: Locator): Promise<string> {
  return cv.evaluate(
    (el) =>
      new Promise<string>((ok) => {
        const t0 = performance.now();
        let last = el.getAttribute('data-view');
        let same = 0;
        const tick = () => {
          if (el.getAttribute('data-painted') !== '0') {
            const v = el.getAttribute('data-view');
            same = v === last ? same + 1 : 0;
            last = v;
          }
          if (same >= 3 || performance.now() - t0 > 20_000) ok(last ?? '');
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

/** Wait for a valid painted preview and send exactly one placement, even if the server reply is slow. */
export async function placeDecorOnce(
  page: Page,
  { before = 0, top = 0.3, clearance = 0 }: { before?: number; top?: number; clearance?: number } = {},
): Promise<[number, number]> {
  const cv = page.locator('#wc');
  await expect(cv).toHaveAttribute('data-placing', '1');
  await expect(cv).toHaveAttribute('data-decor', String(before));
  await settledView(cv);
  const box = (await cv.boundingBox())!;
  // A tall piece in front can intercept a later double click on a chair or bed.
  const others = clearance
    ? `${(await cv.getAttribute('data-legacy-screen')) ?? ''};${(await cv.getAttribute('data-decor-screen')) ?? ''}`
    : '';
  const centers = [...others.matchAll(/:(-?\d+),(-?\d+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
  for (let i = 0; i < 80; i++) {
    const x = box.x + box.width * (0.25 + (0.5 * ((i * 7) % 10)) / 10);
    const y = box.y + box.height * (top + (0.4 * ((i * 3 + Math.floor(i / 10)) % 10)) / 10);
    if (centers.some((p) => Math.hypot(p.x - x, p.y - y) < clearance)) continue;
    if (!(await cv.evaluate((el, point) => document.elementFromPoint(point.x, point.y) === el, { x, y }))) continue;
    await page.mouse.move(x, y);
    await settledView(cv);
    if ((await cv.getAttribute('data-decor-ghost')) !== 'ok') continue;
    await page.mouse.click(x, y);
    await expect(cv).toHaveAttribute('data-decor', String(before + 1));
    // The acknowledgement updates the count before the next paint publishes clickable coordinates.
    await expect
      .poll(async () => {
        const positions = (await cv.getAttribute('data-decor-screen')) ?? '';
        return positions.split(';').filter((entry) => /:-?\d+,-?\d+$/.test(entry)).length;
      })
      .toBe(before + 1);
    return [x, y];
  }
  throw new Error('No unobstructed spot with a valid decor preview');
}

/**
 * Opens one of the owner's tools beside the "ห้อง" heading. Someone allowed more than one sees a "จัดการ ▾" menu;
 * someone allowed only one sees that tool as the button itself.
 */
export async function houseTool(p: Page, name: 'แต่งบ้าน' | 'แต่งพื้นที่นี้' | 'สร้างห้อง' | 'จัดวง') {
  // On desktop, the owner tools live in the room panel even when it is folded away.
  const rooms = p
    .getByRole('navigation', { name: 'เมนูบ้าน', exact: true })
    .getByRole('button', { name: 'ห้อง', exact: true });
  if ((await rooms.isVisible()) && (await rooms.getAttribute('aria-pressed')) === 'false') await rooms.click();
  const menu = p.getByRole('button', { name: 'จัดการ ▾' });
  const direct = p.getByRole('button', { name, exact: true });
  await expect(menu.or(direct).first()).toBeVisible();
  if (await menu.isVisible()) {
    await menu.click();
    await p.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click();
  } else await direct.click();
}

/** The window of the areas beside the house (ADR 0053). */
export async function openAreas(p: Page) {
  await p.getByRole('button', { name: /^พื้นที่ของบ้าน/ }).click();
  return p.getByRole('dialog', { name: 'พื้นที่ของบ้าน' });
}

/** The owner adds an area from one of the ready-made starts; the window is back at its list. */
export async function addArea(p: Page, start: string, door?: string) {
  const list = await openAreas(p);
  await list.getByRole('button', { name: 'เพิ่มพื้นที่ใหม่' }).click();
  const form = p.getByRole('dialog', { name: 'เพิ่มพื้นที่ใหม่' });
  await form.getByRole('radio', { name: start, exact: true }).check();
  if (door) await form.getByRole('radio', { name: door, exact: true }).check();
  await form.getByRole('button', { name: 'สร้างพื้นที่' }).click();
  await expect(list).toBeVisible();
  return list;
}

/** The bottom position is also .me while empty. Wait for the seated player in the server view. */
export async function expectPokSeat(root: Page | Locator) {
  await expect(root.locator('.seat.me:not(.empty)')).toBeVisible();
}

/** The dealer decides once unless the dealt cards settle the round immediately. */
export async function playPokRound(page: Page) {
  const table = page.getByRole('region', { name: 'วงป๊อกเด้ง' });
  await table.getByRole('button', { name: /นั่งลงเล่น/ }).click();
  await expectPokSeat(table);
  await table.getByRole('button', { name: 'เติมบอท' }).first().click();
  await table.getByRole('button', { name: 'เซียน', exact: true }).click();
  await expect(table.locator('.seat .role.bot')).toBeVisible();
  await table.getByRole('button', { name: 'เริ่มแจกไพ่' }).click();
  const stand = table.getByRole('button', { name: 'ไม่จั่ว' });
  const next = table.getByRole('button', { name: 'แจกตาต่อไป' });
  await expect(stand.or(next)).toBeVisible({ timeout: 25_000 });
  if (await stand.isVisible()) await stand.click();
  await expect(next).toBeVisible();
}

/** Open one of the nav groups from the rail or the drawer and, if named, one of the sections in its bar. */
export async function openSection(page: Page, group: 'เล่น' | 'นัด' | 'งาน' | 'สมาชิก', section?: string) {
  await page
    .getByRole('navigation', { name: /^เมนูบ้าน/ })
    .getByRole('button', { name: new RegExp(`^${group}`) })
    .click();
  const bar = page.locator('.modal-wrap.full .p-bar');
  await expect(bar).toBeVisible();
  if (section) await pickSection(page, section);
}

/** Switch section in the open group's bar: the segmented switch, or the phone's popover. */
export async function pickSection(page: Page, section: string) {
  const bar = page.locator('.modal-wrap.full .p-bar');
  const named = new RegExp(`^${section}`);
  const tab = bar.getByRole('tab', { name: named });
  const menu = bar.locator('.p-pop > button');
  await expect(tab.or(menu).filter({ visible: true })).toBeVisible();
  if (await tab.isVisible()) return tab.click();
  if (named.test(await menu.innerText())) return;
  await menu.click();
  await bar.getByRole('menuitemradio', { name: named }).click();
}

/** Open the calendar, and wait until the house has told what is in it. */
export async function openCalendar(page: Page): Promise<Locator> {
  await openSection(page, 'นัด', 'ปฏิทิน');
  const cal = page.locator('.cal');
  await expect(cal.locator('.cal-view')).toHaveAttribute('aria-busy', 'false');
  return cal;
}

/** Go on by month in the open calendar until this day (yyyy-mm-dd) is in view. */
export async function goToDay(cal: Locator, day: string): Promise<Locator> {
  const cell = cal.locator(`.cal-cell[data-day="${day}"]:not(.out), .cal-dday[data-day="${day}"]:not(.out)`);
  for (let i = 0; i < 3 && !(await cell.count()); i++) await cal.getByRole('button', { name: 'ถัดไป' }).click();
  await expect(cal.locator('.cal-view')).toHaveAttribute('aria-busy', 'false');
  return cell;
}

/** นัด → ประชุม → the way in the card offers first. */
export async function joinMeeting(page: Page) {
  await openSection(page, 'นัด', 'ประชุม');
  await page.getByRole('dialog', { name: 'ประชุม', exact: true }).locator('[data-meet-join]').first().click();
}

/** Open the game tables from the desktop rail or the phone's open house drawer. */
export async function gamesTab(page: Page) {
  const gallery = page.getByRole('dialog', { name: 'วงเกม', exact: true });
  await page
    .getByRole('navigation', { name: /^เมนูบ้าน/ })
    .getByRole('button', { name: /^เล่น/ })
    .click();
  await expect(gallery).toBeVisible();
  return gallery;
}

/** Open the ⋯ menu of a room card in the side panel (the meeting room's "นั่งในห้อง" / "ประชุมออนไลน์" live there). */
export async function openRoomMenu(card: Locator): Promise<void> {
  const more = card.getByRole('button', { name: 'เมนูของห้อง' });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
}

/** Pick one item from a room card's ⋯ menu. */
export async function pickRoomItem(card: Locator, name: string): Promise<void> {
  await openRoomMenu(card);
  await card.getByRole('menuitem', { name, exact: true }).click();
}
