import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

/** Web Push (ADR 0019): a fresh P-256 key for every run, made here, so no private key is ever written down. */
const VAPID_PRIVATE_KEY = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  .privateKey.export({ type: 'pkcs8', format: 'der' })
  .toString('base64url');

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        // The web tests rebuild dist concurrently. Keep SPA routing but never scan the changing build in each pool.
        assets: { directory: './test/assets' },
        bindings: {
          SESSION_SECRET: 'test-secret-that-is-long-enough-for-hmac-0123456789',
          ADMIN_TOKEN: 'admin-test-token-that-is-long-enough-0123456789',
          GOOGLE_CLIENT_ID: 'google-test-client',
          GOOGLE_CLIENT_SECRET: 'google-test-secret',
          LINE_LOGIN_CHANNEL_ID: '1650000000',
          LINE_LOGIN_CHANNEL_SECRET: 'line-test-secret',
          MICROSOFT_CLIENT_ID: 'microsoft-test-client',
          MICROSOFT_CLIENT_SECRET: 'microsoft-test-secret',
          FACEBOOK_APP_ID: 'facebook-test-app',
          FACEBOOK_APP_SECRET: 'facebook-test-secret',
          DISCORD_CLIENT_ID: 'discord-test-client',
          DISCORD_CLIENT_SECRET: 'discord-test-secret',
          GITHUB_CLIENT_ID: 'github-test-client',
          GITHUB_CLIENT_SECRET: 'github-test-secret',
          LINE_BOT_CHANNEL_SECRET: 'line-bot-test-secret',
          LINE_BOT_ACCESS_TOKEN: 'line-bot-test-token',
          SFU_APP_ID: 'test-only',
          SFU_APP_SECRET: randomUUID(),
          VAPID_PRIVATE_KEY,
          // a house may be asked for with the old map (the test seam of POST /api/houses)
          E2E_OLD_MAP: '1',
        },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      // The tests run inside workerd, where V8 coverage cannot be collected; istanbul instruments the code instead.
      provider: 'istanbul',
      include: ['src/**/*.ts'],
      // Close to what the tests reach today, so coverage can only go up. Raise these when it does.
      thresholds: { lines: 96, functions: 95, statements: 92, branches: 85 },
    },
  },
});
