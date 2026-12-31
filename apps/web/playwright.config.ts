import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/** The Worker's port. `E2E_PORT=8790 pnpm e2e` lets two worktrees run their e2e side by side. */
const PORT = Number(process.env.E2E_PORT) || 8788;
// The CI lane built these locally at its checkout. Each suite still starts its own Worker and storage.
const prebuilt = process.env.GITHUB_ACTIONS === 'true' && process.env.TW_E2E_PREBUILT === '1';
if (prebuilt) {
  for (const file of ['dist/index.html', 'dist/build.json', '../worker/src/generated/kernels.wasm']) {
    if (!statSync(file).size) throw new Error(`Empty CI build output: ${file}`);
  }
}
// A different Worker entry point must not share guest limits or persisted rooms with the standard shards.
const storage = PORT === 8788 ? 'e2e' : `e2e-${PORT}`;
// Only the dedicated local SFU run uses the HTTP loopback fixture. A fresh token is shared with its test worker.
const localSfu = process.env.TW_LOCAL_SFU === '1';
if (localSfu) process.env.TW_SFU_TEST_TOKEN ??= randomUUID();
const sfuToken = process.env.TW_SFU_TEST_TOKEN;
if (localSfu && !/^[0-9a-f-]{36}$/.test(sfuToken ?? '')) throw new Error('Invalid local SFU fixture token');
const workerEntry = localSfu
  ? `test/e2e-sfu.ts --var SFU_APP_ID:e2e-local-${PORT + 1} --var SFU_APP_SECRET:${sfuToken}`
  : process.env.TW_LOCAL_MONITOR === '1'
    ? 'test/e2e-monitor.ts --var MONITOR_ACCESS_TEAM:tangwong-local-test --var MONITOR_ACCESS_AUD:local-monitor'
    : '';
const SHARED = { viewport: { width: 1360, height: 820 }, locale: 'th-TH' } as const;
/** A GitHub App key made for this run only. The fake providers (E2E_FAKE_TEAM) never check what it signs. */
const GITHUB_APP_KEY = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs8', format: 'der' })
  .toString('base64');
/** Seals the tokens of the fake providers. The same in every run, because the storage above is kept between runs. */
const TEAM_TOKEN_KEY = Buffer.from('0123456789abcdef'.repeat(2)).toString('base64');
/**
 * Web Push in e2e (ADR 0019): a P-256 key made for this run only (never written down), and E2E_FAKE_PUSH so houses may
 * send to the fake push service at /api/e2e/push/:box on the test server itself. Base64url, so the shell takes it as is.
 */
const VAPID = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  .privateKey.export({ type: 'pkcs8', format: 'der' })
  .toString('base64url');

/**
 * End-to-end: two real browser contexts (two people) against the real Worker + Durable Objects in `wrangler dev`.
 *
 * - `chrome`: the installed Google Chrome with a fake camera/microphone, so WebRTC runs without permission prompts.
 * - `webkit`: Playwright's WebKit, the engine inside Safari on macOS and every browser on iPhone.
 *   Phone tests switch to an iPhone profile there. Install it once with `pnpm --filter @tangwong/web exec playwright install webkit`.
 *
 * `pnpm e2e` runs both; `pnpm e2e --project=chrome` runs one.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  // CI: one retry, because e2e is a required check and WebKit on the runners is slow. Playwright reports a test that
  // passed only on retry as flaky; fix those rather than relying on the retry.
  retries: process.env.CI ? 1 : 0,
  // Surface failing assertions on the PR even when the trace artifact is unavailable.
  reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github']] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Record the retry on CI. Capturing every canvas frame during the first pass distorts timing on WebKit.
    trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure',
  },
  projects: [
    {
      name: 'chrome',
      use: {
        ...SHARED,
        channel: process.env.PW_CHANNEL ?? 'chrome',
        permissions: ['microphone', 'camera'],
        launchOptions: {
          args: [
            // Keep the test browser silent, including headed runs. Receivers still expose RTP counters.
            '--mute-audio',
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
    {
      name: 'webkit',
      // Desktop Safari is a 2x screen. On Linux CI (no GPU) the 1920x1600 map canvas and the page snapshots that the
      // trace takes at 2x made every frame take 1-2 s, so actions timed out. 1x is what the chrome project runs at.
      use: { ...devices['Desktop Safari'], ...SHARED, deviceScaleFactor: 1, permissions: ['microphone', 'camera'] },
    },
  ],
  webServer: {
    command: `${prebuilt ? '' : 'pnpm build && '}pnpm --filter @tangwong/worker exec wrangler dev ${workerEntry} --infer-origin-from-routes=false --port ${PORT} --ip 127.0.0.1 --persist-to ../../.wrangler/${storage} --var SESSION_SECRET:e2e-only-secret-not-for-production-0123456789 --var E2E_FAKE_YOUTUBE:1 --var E2E_FAKE_PUSH:1 --var E2E_OLD_MAP:1 --var E2E_FAKE_TEAM:1 --var MAIL_DOMAIN:tangwong.test --var E2E_FAKE_MAIL:1 --var TEAM_GITHUB_APP_ID:1 --var TEAM_GITHUB_PRIVATE_KEY:${GITHUB_APP_KEY} --var TEAM_GITHUB_CLIENT_SECRET:fake --var TEAM_TRELLO_KEY:fake --var TEAM_TOKEN_KEY:${TEAM_TOKEN_KEY} --var VAPID_PRIVATE_KEY:${VAPID}`,
    // Wrangler keeps the traces of a local Worker for its own viewer. Nobody reads them here, and when that collector
    // hung on a runner, the Worker's answers waited with it.
    env: { X_LOCAL_OBSERVABILITY: 'false' },
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
