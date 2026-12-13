/**
 * Alternative wrangler dev entry for the local SFU test only. Even a misconfigured test key cannot
 * reach the real provider. Never route production traffic or real credentials through the fixture.
 */

export * from '../src/index';
export { default } from '../src/index';

const originalFetch = globalThis.fetch;
globalThis.fetch = ((input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== 'rtc.live.cloudflare.com') return originalFetch(input, init);
  const target = /^\/v1\/apps\/e2e-local-(\d{1,5})(\/sessions\/.*)$/.exec(url.pathname);
  if (!target || typeof input !== 'string') throw new Error('Only local SFU sessions are available');
  return originalFetch(`http://127.0.0.1:${target[1]}/v1/apps/e2e-local${target[2]}`, init);
}) as typeof fetch;
