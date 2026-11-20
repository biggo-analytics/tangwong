import { defineConfig } from '@playwright/test';

const PORT = 8788;

/**
 * End-to-end: two real browser contexts (two people) against the real Worker + Durable Objects in `wrangler dev`.
 * Uses the installed Google Chrome with fake camera/microphone so WebRTC runs without permission prompts.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: process.env.PW_CHANNEL ?? 'chrome',
    permissions: ['microphone', 'camera'],
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
    viewport: { width: 1360, height: 820 },
    locale: 'th-TH',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm build && pnpm --filter @tangwong/worker exec wrangler dev --port ${PORT} --ip 127.0.0.1 --persist-to ../../.wrangler/e2e --var SESSION_SECRET:e2e-only-secret-not-for-production-0123456789`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
