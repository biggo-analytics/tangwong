# Worker security review

This is a code review with local workerd regression tests. Live service configuration, external OAuth providers and production traffic require separate verification.

## Session lifecycle

- A signed cookie has a random login ID and an absolute 365-day expiry. Changing the profile preserves both. Existing v1 cookies derive a stable login ID from their signed payload. Two identical legacy cookies represent the same login.
- `POST /api/logout` revokes the current login. `POST /api/logout/all` revokes every login issued through that time and ends every AI connection of the account ([ADR 0036](adr/0036-mcp-read-only.en.md)). Send JSON `{}` to either route. Both clear session and OAuth cookies. A successful OAuth exchange replaces the prior device login. Its callback must match the browser session that began the flow.
- Both administrator and self-service account erasure remove reports, linked accounts, the saved profile and AI connections, then revoke existing logins. Per-house erasure comes first: `POST /api/me/erase-houses` erases one house per call, including houses the person left or was removed from, and account erasure answers `houses_pending` until none remains. An owner must hand over or delete the house before that. Complete it before a guest account loses its only credential, which is this browser.
- Each valid authenticated API request or new socket upgrade checks an indexed marker through the existing ACCOUNTS binding. The HMAC of the account ID selects one of 4,096 session shards, separate from the global sign-in directory. A missing or unavailable store fails closed. Ordinary reads create no login records. Public information, automatic error reports, signed deliveries (LINE, GitHub, Trello and the Slack shortcut), administrator bearer-token routes and the monitor behind Cloudflare Access bypass user authentication. `/mcp` accepts only the access tokens of AI connections.
- Revocation records store a keyed digest, a login ID or account-wide marker, cutoff and expiry. An alarm batches cleanup up to a day after the affected cookies expire. Monitor alarm failures and latency. Deploy versions that understand these markers on every traffic path, including rollbacks.

## Other controls

- Writes require an eligible origin and content type. Browser socket upgrades require an explicit origin. House and table upgrades require a session, a rate check and membership. Forwarded requests contain only selected headers. OAuth and file upload limits run before provider calls and upload buffering respectively.
- The native apps sign in through the system browser. A ticket or code lives 90 seconds, works once, is bound to the session and the PKCE challenge of the app that asked, and is stored only encrypted ([apple-auth.ts](../apps/worker/src/apple-auth.ts), used by the Mac, iPhone, Android and Windows apps).
- One account is in a house from one device and one tab at a time. A second one is refused or, when the person asks, replaces the first. Clients that send no device ID are not counted.
- LINE checks its signature and parses bounded event batches. Group-specific pseudonymous rate keys limit code attempts. Codes expire, work once and are cancelled on unlink.
- File routes check membership and room visibility, including conditional downloads. Raster previews require a matching file signature, including for old uploads. Mismatches are attachments. MP4 and WebM attachments of a task board play in the page after the same check. New names reject path components, controls and bidirectional overrides. Content disposition, CSP and nosniff constrain rendering.

## Residual risks and release checks

- In-flight requests and already-upgraded sockets can finish or stay connected after sign-out. New requests and reconnects are checked. Immediate cross-house socket termination would need connection tracking. Existing memberships and push subscriptions have separate lifecycles.
- File signature checks cover at most 64 bytes. They cannot certify file safety or bound decompressed dimensions. Consider a dedicated scanning/transcoding pipeline if untrusted uploads become common.
- Rate limits are local to Cloudflare locations. Check aggregate abuse, shard read latency, write volume and alarm health in staging. Test allowed origins, independent secrets per environment, secure cookies, provider callback registrations, admin access and disabled E2E bindings before release. Keep request bodies, tokens and cookies out of logs.
- Account erasure spans multiple Durable Objects. Retry a failed operation and verify each store before acknowledging a privacy request. Avoid rolling back to code that ignores revocations or restoring erased records from a backup.

Run from `apps/worker` with local test bindings.

```sh
pnpm -w run wasm:build
mkdir -p ../web/dist
pnpm exec vitest run test/{auth,http,sessions,oauth,oauth-providers,apple-auth,mcp,privacy,erase-houses,my-houses,one-device,files,file-access,task-files,admin,client-errors,line,line-api}.test.ts
```
