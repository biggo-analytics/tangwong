import { type Browser, expect, type Page, test } from '@playwright/test';
import type { Mesh } from '../src/lib/rtc';
import { closePeople, lineUp, me, onboard, person, pickRoomItem } from './helpers';

test.use({ trace: 'off' });
test.afterEach(closePeople);

type Member = { page: Page; sid: number };
type Pair = readonly [Member, Member];

async function joinTen(browser: Browser, errors: string[]) {
  const pages: Page[] = [];
  let invite: string | undefined;
  for (let i = 0; i < 10; i++) {
    const page = await person(
      await browser.newContext({
        viewport: { width: 1220, height: 765 },
        deviceScaleFactor: 1,
        serviceWorkers: 'block',
      }),
      errors,
      'v1',
    );
    await page.addInitScript(() => {
      localStorage.setItem('tw-voicecheck', '1');
      // All ten clients are local. Keep Chrome's simulated microphones and real peer connections.
      const PC = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends PC {
        constructor(options?: RTCConfiguration) {
          super({ ...options, iceServers: [] });
        }
      };
    });
    await page.goto(invite ?? '/');
    await onboard(page, `เสียง${i + 1}`);
    if (!i) {
      await page.getByLabel('ชื่อบ้าน').fill('บ้านกลุ่มสิบคน');
      await page.getByRole('button', { name: 'ต่อไป', exact: true }).click();
      await page.getByRole('button', { name: 'สร้างบ้าน' }).click();
    }
    await expect(page.getByText('เชื่อมต่อแล้ว')).toBeVisible({ timeout: 30_000 });
    if (!i)
      invite = await page.evaluate(async () => {
        const response = await fetch(`/api/houses/${location.pathname.split('/')[2]}/invite`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        return ((await response.json()) as { url: string }).url;
      });
    pages.push(page);
  }
  return Promise.all(
    pages.map(async (page) => {
      const box = page.locator('.voice-check');
      await expect(box).toContainText(/sid=[1-9]\d*/);
      return { page, sid: Number((await box.textContent())!.match(/sid=(\d+)/)![1]) };
    }),
  );
}

async function enterPantry(people: Member[]) {
  const owner = people[0]!.page;
  const socket = await owner.evaluateHandle(async () => {
    const ws = new WebSocket(
      `${location.origin.replace('http', 'ws')}/api/houses/${location.pathname.split('/')[2]}/ws`,
    );
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('Could not open layout socket'));
    });
    return ws;
  });
  try {
    await socket.evaluate((ws) => ws.send(JSON.stringify({ v: 1, t: 'land.add', x: 59, y: 0, w: 64, h: 30 })));
    await expect(owner.locator('#wc')).toHaveAttribute('data-land', '1');
    await socket.evaluate((ws) => ws.send(JSON.stringify({ v: 1, t: 'room.prefab', prefab: 'pantry', x: 62, y: 14 })));
    await expect(owner.locator('#wc')).toHaveAttribute('data-rooms', '1');
  } finally {
    await socket.evaluate((ws) => ws.close());
    await socket.dispose();
  }
  await Promise.all(
    people.map(async ({ page }) => {
      await page.locator('[data-shared] .prow-n b').click();
      await expect(page.locator('#wc')).toHaveAttribute('data-zone', 'rm1');
    }),
  );
}

const meeting = (page: Page) => page.getByRole('region', { name: 'ห้องประชุม', exact: true });
const mic = (page: Page, online: boolean) =>
  (online ? meeting(page) : page.getByRole('toolbar', { name: 'แถบควบคุม' })).getByRole('button', {
    name: 'ไมค์',
    exact: true,
  });

async function setMics(pair: Pair, on: boolean, online = false) {
  await Promise.all(
    pair.map(async ({ page }) => {
      const button = mic(page, online);
      await expect(button).toHaveAttribute('aria-pressed', String(!on));
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', String(on), { timeout: 30_000 });
    }),
  );
}

async function farthest(people: Member[]): Promise<Pair> {
  const positions = await Promise.all(people.map(({ page }) => me(page.locator('#wc'))));
  let distance = -1;
  let pair: Pair = [people[0]!, people[1]!];
  for (const [i, [x, y]] of positions.entries()) {
    for (let j = i + 1; j < positions.length; j++) {
      const [a, b] = positions[j]!;
      const d = Math.hypot(x - a, y - b);
      if (d >= distance) {
        distance = d;
        pair = [people[i]!, people[j]!];
      }
    }
  }
  expect(distance).toBeGreaterThan(0);
  return pair;
}

async function checkAudio(people: Member[], speakers: readonly Member[], expected: number) {
  const paths = people.flatMap((listener, i) =>
    speakers.filter((s) => s !== listener).map((s) => ({ i, speaker: s.sid })),
  );
  expect(paths).toHaveLength(expected);
  const sample = () =>
    Promise.all(
      people.map(({ page }) =>
        page.evaluate(() => (window as unknown as { __voiceCheck: Mesh['check'] }).__voiceCheck()),
      ),
    );
  // Wait for negotiation, then require both RTP counters to advance again in three independent windows.
  for (let windowIndex = 0; windowIndex < 4; windowIndex++) {
    const before = await sample();
    await expect
      .poll(
        async () => {
          const now = await sample();
          return paths.flatMap(({ i, speaker }) => {
            const from = before[i]!.find((r) => r.sid === speaker);
            const to = now[i]!.find((r) => r.sid === speaker);
            return to?.state === 'connected' &&
              !to.muted &&
              !to.paused &&
              to.volume > 0 &&
              to.bytes > (from?.bytes ?? 0) &&
              to.energy > (from?.energy ?? 0)
              ? []
              : [`speaker ${people.findIndex((p) => p.sid === speaker) + 1} → listener ${i + 1}`];
          });
        },
        { timeout: windowIndex ? 8_000 : 30_000, intervals: [500, 800, 1000] },
      )
      .toEqual([]);
  }
}

if (process.env.TW_LARGE_VOICE === '1')
  test('ten-person mesh carries two and four simultaneous microphones across movement, meeting and departure', async ({
    browser,
  }, info) => {
    test.skip(info.project.name !== 'chrome', 'Uses simulated Chrome microphones');
    test.setTimeout(240_000);
    const errors: string[] = [];
    const people = await joinTen(browser, errors);
    await enterPantry(people);
    const ordered = [...people].sort((a, b) => a.sid - b.sid);
    const speakers: Pair = [ordered[8]!, ordered[9]!];
    await setMics(speakers, true);
    await test.step('shared room, 18/18', () => checkAudio(people, speakers, 18));
    await Promise.all(
      ordered.map(async ({ page }, i) => {
        const cv = page.locator('#wc');
        const [x, y] = await me(cv);
        if (i < 8) await lineUp(page, cv, y + 5, y + 25, 'y');
        else if (i === 8) await lineUp(page, cv, x + 7, x + 50);
        else await lineUp(page, cv, x - 50, x - 7);
        await expect(cv).toHaveAttribute('data-zone', 'rm1');
      }),
    );
    await test.step('shared room after movement, 18/18', () => checkAudio(people, speakers, 18));
    await setMics(speakers, false);

    // Take seats in order and switch views from inside, so joining never enables a third microphone.
    for (const { page } of people) {
      await pickRoomItem(page.locator('[data-meet-card="meet"]'), 'นั่งในห้อง');
      await expect(page.locator('#wc')).toHaveAttribute('data-zone', 'meet');
    }
    await Promise.all(
      people.map(async ({ page }) => {
        await page
          .getByRole('region', { name: 'ห้องประชุม (ในห้อง)' })
          .getByRole('button', { name: 'ออนไลน์', exact: true })
          .click();
        await expect(meeting(page)).toContainText('10 คนในห้อง');
        await expect(mic(page, true)).toHaveAttribute('aria-pressed', 'false');
      }),
    );
    const pair = await farthest(people);
    await setMics(pair, true, true);
    await test.step('meeting with the two most distant speakers, 18/18', () => checkAudio(people, pair, 18));
    const listeners = people.filter((p) => !pair.includes(p));
    const extra: Pair = [listeners[0]!, listeners[1]!];
    await setMics(extra, true, true);
    const four = [...pair, ...extra];
    await test.step('four meeting microphones, 36/36', () => checkAudio(people, four, 36));
    const leaving = listeners[2]!;
    await leaving.page.context().close();
    const nine = people.filter((p) => p !== leaving);
    await Promise.all(nine.map(({ page }) => expect(meeting(page)).toContainText('9 คนในห้อง')));
    await test.step('four microphones after one listener leaves, 32/32', () => checkAudio(nine, four, 32));
    await setMics(extra, false, true);
    await test.step('meeting after two microphones mute, 16/16', () => checkAudio(nine, pair, 16));
    expect(errors).toEqual([]);
  });
