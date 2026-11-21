import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          SESSION_SECRET: 'test-secret-that-is-long-enough-for-hmac-0123456789',
          ADMIN_TOKEN: 'admin-test-token-that-is-long-enough-0123456789',
          GOOGLE_CLIENT_ID: 'google-test-client',
          GOOGLE_CLIENT_SECRET: 'google-test-secret',
          LINE_LOGIN_CHANNEL_ID: '1650000000',
          LINE_LOGIN_CHANNEL_SECRET: 'line-test-secret',
          LINE_BOT_CHANNEL_SECRET: 'line-bot-test-secret',
          LINE_BOT_ACCESS_TOKEN: 'line-bot-test-token',
        },
      },
    }),
  ],
  test: { include: ['test/**/*.test.ts'] },
});
