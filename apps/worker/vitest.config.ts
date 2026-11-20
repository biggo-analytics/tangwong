import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: { bindings: { SESSION_SECRET: 'test-secret-that-is-long-enough-for-hmac-0123456789' } },
    }),
  ],
  test: { include: ['test/**/*.test.ts'] },
});
