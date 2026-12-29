/** Exercise only the isolated PR Worker. Never post synthetic events to a production deployment. */
import assert from 'node:assert/strict';

const target = new URL(process.argv[2]);
const name = process.env.NAME;
assert.match(name ?? '', /^pr-\d+$/);
assert.equal(target.protocol, 'https:');
assert.ok(target.hostname.startsWith(`${name}-`) && target.hostname.endsWith('.workers.dev'));

const url = new URL('/api/client-errors', target.origin);
async function check(event, expected, origin = target.origin) {
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, expected, `Unexpected report response for ${event.platform} / ${event.source}`);
  assert.equal(response.headers.has('set-cookie'), false);
}

const web = { source: 'web', code: 'script_error', platform: 'web', build: '0' };
const native = { source: 'webview', code: 'renderer_stopped', build: '0', app_version: '0.0.0' };
await check(web, 204);
for (const platform of ['android', 'windows', 'macos', 'ios']) await check({ ...native, platform }, 204);
await check({ ...native, platform: 'macos', source: 'sparkle', code: 'updater_start_failed' }, 204);
await check({ ...web, source: 'manual', code: 'unexpected_exit_reported' }, 204);
await check({ ...web, stack: 'synthetic' }, 400);
await check(web, 403, 'https://other.invalid');
await check({ ...web, code: 'x'.repeat(1025) }, 413);
console.log('Preview accepted all seven diagnostic formats and rejected invalid fields, origin and size.');
