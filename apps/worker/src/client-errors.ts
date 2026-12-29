import type { Context } from 'hono';
import * as v from 'valibot';
import { type App, body, fail } from './http';

// The public endpoint accepts a small vocabulary, never arbitrary messages, URLs or stack traces.
// Keep this separate from user-authored support reports and from trusted server failures.
const version = v.pipe(v.string(), v.regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/));
const client = {
  platform: v.picklist(['web', 'macos', 'ios', 'android', 'windows']),
  app_version: v.optional(version),
  build: v.pipe(v.string(), v.regex(/^\d{1,13}$/)),
};
const report = v.variant('source', [
  v.strictObject({
    ...client,
    source: v.literal('web'),
    code: v.picklist(['script_error', 'unhandled_rejection', 'render_failed', 'chunk_failed']),
  }),
  v.strictObject({
    ...client,
    source: v.literal('manual'),
    code: v.literal('unexpected_exit_reported'),
  }),
  v.strictObject({
    ...client,
    source: v.literal('webview'),
    platform: v.picklist(['macos', 'ios', 'android', 'windows']),
    app_version: version,
    code: v.picklist(['navigation_failed', 'renderer_stopped', 'http_failed', 'initialization_failed']),
  }),
  v.strictObject({
    ...client,
    source: v.literal('sparkle'),
    platform: v.literal('macos'),
    app_version: version,
    code: v.literal('updater_start_failed'),
  }),
]);

export async function clientError(c: Context<App>) {
  if (!c.req.header('Origin') || new URL(c.req.url).search) throw fail(400, 'bad_report');
  const event = await body(c, report).catch(() => {
    throw fail(400, 'bad_report');
  });
  const paused = c.env.CLIENT_ERRORS_DISABLED?.split(',').map((value) => value.trim());
  if (paused?.includes('all') || paused?.includes(event.platform)) return c.body(null, 410);
  // Do not promote untrusted client input to console.error / Worker Issues.
  console.log({ msg: 'client_error', ...event });
  return c.body(null, 204);
}
