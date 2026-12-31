import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

/** Web Push (ADR 0019): a fresh P-256 key for every run, made here, so no private key is ever written down. */
const VAPID_PRIVATE_KEY = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  .privateKey.export({ type: 'pkcs8', format: 'der' })
  .toString('base64url');

/** FCM (ADR 0019): a fresh RSA service account key for every run. Nothing here is a real Google account. */
const FCM_SERVICE_ACCOUNT = JSON.stringify({
  type: 'service_account',
  project_id: 'tangwong-test',
  client_email: 'push@tangwong-test.iam.gserviceaccount.com',
  private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }),
});

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        // The web tests rebuild dist concurrently. Keep SPA routing but never scan the changing build in each pool.
        assets: { directory: './test/assets' },
        // Keep speech tests entirely in workerd. Byte zero of synthetic PCM selects the fixture.
        serviceBindings: { SPEECH: 'test-speech' },
        workers: [
          {
            name: 'test-speech',
            modules: true,
            script: `export default {
              async fetch(request) {
                if (new URL(request.url).pathname === '/summarize') {
                  const { format, clips } = await request.json();
                  if (format !== 'recap' || clips.length !== 1 || clips[0].text !== 'ทดสอบระบบเสร็จแล้ว') return new Response(null, {status: 503});
                  return Response.json({partial:false, recap: [{clips: [1], kind: 'done', text: clips[0].text}]});
                }
                if (request.method !== 'POST' || new URL(request.url).pathname !== '/transcribe' ||
                    request.headers.get('content-type') !== 'application/octet-stream' ||
                    ['cookie','authorization','x-meeting-room','x-meeting-session','x-meeting-asr','x-tw-uid'].some(k => request.headers.has(k)))
                  return new Response(null, {status: 400});
                const pcm = new Uint8Array(await request.arrayBuffer());
                if (pcm[0] === 1) return new Response(null, {status: 503});
                if (pcm[0] === 2) return Response.json({text: null});
                if (pcm[0] === 3) return Response.json({text: '   '});
                if (pcm[0] === 4) return Response.json({text: request.headers.get('x-speech-engine') ?? 'Paxa'});
                return Response.json({text: '  ทดสอบ ' + pcm.length + '  '});
              }
            }`,
          },
        ],
        // Wrangler's local runtime supplies an empty tag. Inject a tagged deployment for these tests.
        versionMetadata: 'TEST_RUNTIME_VERSION',
        bindings: {
          CF_VERSION_METADATA: { id: 'test-version', tag: 'test-tag', timestamp: '2026-01-01T00:00:00Z' },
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
          FCM_SERVICE_ACCOUNT,
          // a house may be asked for with the old map (the test seam of POST /api/houses)
          E2E_OLD_MAP: '1',
          // mails are kept in the mail office, where /api/e2e/mail reads them (ADR 0055); none is sent
          MAIL_DOMAIN: 'tangwong.test',
          E2E_FAKE_MAIL: '1',
        },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    // a test here takes well under a second, but a busy CI runner has needed ten times that to start its first one
    testTimeout: 20_000,
    coverage: {
      // The tests run inside workerd, where V8 coverage cannot be collected; istanbul instruments the code instead.
      provider: 'istanbul',
      include: ['src/**/*.ts'],
      // Close to what the tests reach today, so coverage can only go up. Raise these when it does.
      thresholds: { lines: 96, functions: 95, statements: 92, branches: 85 },
    },
  },
});
