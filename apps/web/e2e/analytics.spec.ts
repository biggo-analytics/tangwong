import { expect, test } from '@playwright/test';

// The app's service worker would fetch cross-origin scripts itself, out of reach of page.route in WebKit, and the stub
// below must stand in for every request to Google.
test.use({ serviceWorkers: 'block' });

/**
 * Google Analytics (ADR 0029) under the real CSP. The Worker of this run has no Measurement ID, so the session answer
 * is given one here, and gtag.js is a stub: the test never contacts Google.
 */
test('gtag.js loads under the CSP and sees only cleaned page addresses', async ({ page }) => {
  const loaded: string[] = [];
  const blocked: string[] = [];
  await page.route('**/api/me', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), analytics: { id: 'G-E2ETEST01' } } });
  });
  await page.route('https://www.googletagmanager.com/**', (route) => {
    loaded.push(route.request().url());
    return route.fulfill({ contentType: 'text/javascript', body: 'window.__gtag = (window.dataLayer || []).length;' });
  });
  await page.route(/^https:\/\/([\w-]+\.)*google(-analytics)?\.com\//, (route) => {
    blocked.push(route.request().url());
    return route.abort();
  });
  const csp: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(m.text())) csp.push(m.text());
  });
  await page.goto('/h/abcd123456?invite=e2e-secret-token');
  await expect
    .poll(() => page.evaluate(() => (window as { __gtag?: number }).__gtag ?? 0), { timeout: 15_000 })
    .toBeGreaterThan(0);
  expect(loaded).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-E2ETEST01']);
  const layer = await page.evaluate(() =>
    JSON.stringify((window.dataLayer ?? []).map((call) => Array.from(call as ArrayLike<unknown>))),
  );
  expect(layer).toContain('/h/:house');
  expect(layer).toContain('"allow_google_signals":false');
  expect(layer).not.toMatch(/abcd123456|e2e-secret-token/);
  expect(csp).toEqual([]);
  expect(blocked).toEqual([]);
});

test('the admin monitor never loads Google Analytics', async ({ page }) => {
  const loaded: string[] = [];
  await page.route('https://www.googletagmanager.com/**', (route) => {
    loaded.push(route.request().url());
    return route.abort();
  });
  await page.goto('/admin');
  await expect(page.locator('.monitor')).toBeVisible();
  expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);
  expect(loaded).toEqual([]);
});
