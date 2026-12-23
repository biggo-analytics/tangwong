# Worker security review

This is a code review with local workerd regression tests. Live service configuration, external OAuth providers and production traffic require separate verification.

## Session lifecycle

- A signed cookie has a random login ID and an absolute 365-day expiry. Changing the profile preserves both. Existing v1 cookies derive a stable login ID from their signed payload. Two identical legacy cookies represent the same login.
- `POST /api/logout` revokes the current login. `POST /api/logout/all` revokes every login issued through that time. Send JSON `{}` to either route. Both clear session and OAuth cookies. A successful OAuth exchange replaces the prior device login. Its callback must match the browser session that began the flow.
- Both administrator and self-service account erasure remove reports, linked accounts and the saved profile, then revoke existing logins. Per-house erasure is separate. Complete it before deleting a guest account whose only credential is this browser.
- Each valid authenticated API request or new socket upgrade checks an indexed marker through the existing ACCOUNTS binding. The HMAC of the account ID selects one of 4,096 session shards, separate from the global sign-in directory. A missing or unavailable store fails closed. Ordinary reads create no login records. Public information, signed LINE delivery and administrator bearer-token routes bypass user authentication.
- Revocation records store a keyed digest, a login ID or account-wide marker, cutoff and expiry. An alarm batches cleanup up to a day after the affected cookies expire. Monitor alarm failures and latency. Deploy versions that understand these markers on every traffic path, including rollbacks.

## Other controls

- Writes require an eligible origin and content type. Browser socket upgrades require an explicit origin. House and table upgrades require a session, a rate check and membership. Forwarded requests contain only selected headers. OAuth and file upload limits run before provider calls and upload buffering respectively.
- LINE checks its signature and parses bounded event batches. Group-specific pseudonymous rate keys limit code attempts. Codes expire, work once and are cancelled on unlink.
- File routes check membership and room visibility, including conditional downloads. Raster previews require a matching file signature, including for old uploads. Mismatches are attachments. New names reject path components, controls and bidirectional overrides. Content disposition, CSP and nosniff constrain rendering.

## Residual risks and release checks

- In-flight requests and already-upgraded sockets can finish or stay connected after sign-out. New requests and reconnects are checked. Immediate cross-house socket termination would need connection tracking. Existing memberships and push subscriptions have separate lifecycles.
- File signature checks cover at most 64 bytes. They cannot certify file safety or bound decompressed dimensions. Consider a dedicated scanning/transcoding pipeline if untrusted uploads become common.
- Rate limits are local to Cloudflare locations. Check aggregate abuse, shard read latency, write volume and alarm health in staging. Test allowed origins, independent secrets per environment, secure cookies, provider callback registrations, admin access and disabled E2E bindings before release. Keep request bodies, tokens and cookies out of logs.
- Account erasure spans multiple Durable Objects. Retry a failed operation and verify each store before acknowledging a privacy request. Avoid rolling back to code that ignores revocations or restoring erased records from a backup.

Run from `apps/worker` with local test bindings.

```sh
pnpm -w run wasm:build
mkdir -p ../web/dist
pnpm exec vitest run test/{auth,http,sessions,oauth,oauth-providers,privacy,files,file-access,admin,line,line-api}.test.ts
```
