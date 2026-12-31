import { expect, type Page, test } from '@playwright/test';
import { onboardAtHome } from './helpers';

test('a normal reload repairs HTML cached as the entry script and stylesheet without signing out', async ({ page }) => {
  await page.goto('/');
  await onboardAtHome(page, 'ฟ้า');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);

  const shell = await page.evaluate(async () => {
    const name = (await caches.keys()).find((key) => key.startsWith('tangwong-'));
    if (!name) throw new Error('Missing installed shell');
    const cache = await caches.open(name);
    const js = document.querySelector<HTMLScriptElement>('script[type="module"][src^="/assets/"]')!.src;
    const css = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href^="/assets/"]')!.href;
    const html = await cache.match('/');
    if (html?.status !== 200) throw new Error('Missing precached index');
    for (const url of [js, css]) {
      if (!(await cache.match(url))) throw new Error('Missing precached entry asset');
      // A deployment can briefly serve the previous index with status 200 at the new asset URL.
      await cache.put(url, html.clone());
    }
    return { name, js, css };
  });
  const types = () =>
    page.evaluate(async ({ name, js, css }) => {
      const cache = await caches.open(name);
      return Promise.all([js, css].map(async (url) => (await cache.match(url))?.headers.get('content-type')));
    }, shell);
  expect(await types()).toEqual([expect.stringMatching(/^text\/html/i), expect.stringMatching(/^text\/html/i)]);

  const profile = page.getByRole('button', { name: 'ฟ้า · เมนูบัญชี' });
  await page.reload();
  await expect(profile).toBeVisible();
  await expect.poll(types).toEqual([expect.stringMatching(/javascript/i), expect.stringMatching(/^text\/css/i)]);
  await page.reload();
  await expect(profile).toBeVisible();
});

test.describe('first visit without a service worker', () => {
  test.use({ serviceWorkers: 'block' });
  const html = {
    contentType: 'text/html',
    headers: { 'X-Content-Type-Options': 'nosniff' },
    body: '<!doctype html><title>Previous release</title>',
  };

  test('recovers the entry once and opens a lazy page at the original URL', async ({ page }) => {
    let navigations = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navigations++;
    });
    await page.route(/\/assets\/index-[\w-]+\.js$/, (route) => route.fulfill(html), { times: 1 });
    const path = '/pricing?invite=example&view=team#features';
    await page.goto(path);
    await expect(page.locator('main.pricing')).toBeVisible();
    await expect(page.locator('#startup')).toBeHidden();
    await expect(page).toHaveURL(path);
    expect(navigations).toBe(2);
  });

  test('retries only the stylesheet when the app has already started', async ({ page }) => {
    const requests: string[] = [];
    await page.route(/\/assets\/index-[\w-]+\.css(?:\?.*)?$/, (route) => {
      requests.push(route.request().url());
      return requests.length <= 2 ? route.fulfill(html) : route.continue();
    });
    await page.goto('/');
    await expect(page.locator('main.welcome')).toBeVisible();
    await expect(page.locator('#root')).toHaveCSS('position', 'fixed');
    expect(requests).toHaveLength(3);
    expect(requests[2]).toMatch(/\.css\?retry=\d+$/);
  });

  test('opens by itself when the files of an update arrive a few seconds later', async ({ page }) => {
    let asked = 0;
    await page.route(/\/assets\/index-[\w-]+\.js$/, (route) => (++asked > 3 ? route.continue() : route.fulfill(html)));
    await page.goto('/pricing');
    await expect(page.locator('#startup [role="status"]')).toContainText('ตั้งวงอาจกำลังอัปเดตอยู่');
    await expect(page.locator('main.pricing')).toBeVisible();
    // the page's script, two early tries, the try that found it and the page again
    expect(asked).toBe(5);
    // (cleared once the page has loaded, which can be a moment after the app shows)
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('tw-startup-retry'))).toBeNull();
  });

  /** Let the waits between the tries pass at once, until the page gives up. */
  const giveUp = async (page: Page) => {
    await expect(async () => {
      await page.clock.fastForward(20_000);
      await expect(page.locator('#startup [role="status"]')).toContainText('เปิดตั้งวงไม่ได้', { timeout: 500 });
    }).toPass({ timeout: 30_000 });
  };

  test('comes to an end when the page never starts although every try finds its files', async ({ page }) => {
    let scripts = 0;
    await page.route(/\/assets\/index-[\w-]+\.js$/, (route) => {
      if (route.request().resourceType() !== 'script') return route.continue();
      scripts++;
      return route.fulfill(html);
    });
    await page.clock.install();
    await page.goto('/');
    await giveUp(page);
    // the page as it came and at most once for each of the six tries (a try that takes too long ends without a reload)
    const tried = scripts;
    expect(tried).toBeGreaterThan(1);
    expect(tried).toBeLessThanOrEqual(7);
    // and it stays there
    await page.clock.fastForward(60_000);
    await page.waitForTimeout(300);
    expect(scripts).toBe(tried);
  });

  test('keeps a manual retry available when the entry script still returns HTML', async ({ page }) => {
    let scripts = 0;
    let recovered = false;
    await page.route(/\/assets\/index-[\w-]+\.js(?:\?.*)?$/, (route) => {
      if (route.request().resourceType() === 'script') scripts++;
      return recovered ? route.continue() : route.fulfill(html);
    });
    await page.clock.install();
    await page.goto('/');
    await giveUp(page);
    const startup = page.locator('#startup');
    const retry = startup.getByRole('link', { name: 'ลองอีกครั้ง' });
    await expect(startup).toBeVisible();
    await expect(retry).toBeVisible();
    expect(scripts, 'no reload while a file is missing').toBe(1);
    recovered = true;
    await retry.click();
    await expect(page.locator('main.welcome')).toBeVisible();
    await expect(startup).toBeHidden();
    expect(scripts).toBe(2);
  });
});
