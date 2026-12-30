# Worker security review

This is a code review with local workerd regression tests. Live service configuration, external OAuth providers and production traffic require separate verification.

## Session lifecycle

- A signed cookie has a random login ID and an absolute 365-day expiry. Changing the profile preserves both. Existing v1 cookies derive a stable login ID from their signed payload. Two identical legacy cookies represent the same login.
- `POST /api/logout` revokes the current login. `POST /api/logout/all` revokes every login issued through that time and ends every AI connection of the account ([ADR 0036](adr/0036-mcp-read-only.en.md)). Both close the house and table sockets that were opened with those logins. Send JSON `{}` to either route. Both clear session and OAuth cookies. A successful OAuth exchange replaces the prior device login. Its callback must match the browser session that began the flow.
- Both administrator and self-service account erasure remove reports, linked accounts, the saved profile and AI connections, then revoke existing logins. Per-house erasure comes first: `POST /api/me/erase-houses` erases one house per call, including houses the person left or was removed from, and account erasure answers `houses_pending` until none remains. An owner must hand over or delete the house before that. Complete it before a guest account loses its only credential, which is this browser.
- Each valid authenticated API request or new socket upgrade checks an indexed marker through the existing ACCOUNTS binding. The HMAC of the account ID selects one of 4,096 session shards, separate from the global sign-in directory. A missing or unavailable store fails closed. Ordinary reads create no login records. Public information, automatic error reports, signed deliveries (LINE, GitHub, Trello and the Slack shortcut), administrator bearer-token routes and the monitor behind Cloudflare Access bypass user authentication. `/mcp` accepts only the access tokens of AI connections.
- Revocation records store a keyed digest, a login ID or account-wide marker, cutoff and expiry. An alarm batches cleanup up to a day after the affected cookies expire. Monitor alarm failures and latency. Deploy versions that understand these markers on every traffic path, including rollbacks.

## Other controls

- Writes require an eligible origin and content type. Browser socket upgrades require an explicit origin. House and table upgrades require a session, a rate check and membership. Forwarded requests contain only selected headers. OAuth and file upload limits run before provider calls and upload buffering respectively.
- The native apps sign in through the system browser. A TangWong page asks the person before it opens the provider. A ticket or code lives 90 seconds, works once, is bound to the session and the PKCE challenge of the app that asked, and is stored only encrypted ([apple-auth.ts](../apps/worker/src/apple-auth.ts), used by the Mac, iPhone, Android and Windows apps).
- One account is in a house from one device and one tab at a time. A second one is refused or, when the person asks, replaces the first. Clients that send no device ID are not counted.
- LINE checks its signature and parses bounded event batches. Group-specific pseudonymous rate keys limit code attempts. Codes expire, work once and are cancelled on unlink and when the house is handed over or deleted.
- File routes check membership and room visibility, including conditional downloads. Raster previews require a matching file signature, including for old uploads. Mismatches are attachments. MP4 and WebM attachments of a task board play in the page after the same check. New names reject path components, controls and bidirectional overrides. Content disposition, CSP and nosniff constrain rendering.

## Residual risks and release checks

- Signing out finds the open sockets through the account's list of houses and closes them (close code 4011). A request that is already running finishes. Memberships and push subscriptions have separate lifecycles.
- File signature checks cover at most 64 bytes. They cannot certify file safety or bound decompressed dimensions. Consider a dedicated scanning/transcoding pipeline if untrusted uploads become common.
- Rate limits are local to Cloudflare locations. Check aggregate abuse, shard read latency, write volume and alarm health in staging. Test allowed origins, independent secrets per environment, secure cookies, provider callback registrations, admin access and disabled E2E bindings before release. Keep request bodies, tokens and cookies out of logs.
- Account erasure spans multiple Durable Objects. Retry a failed operation and verify each store before acknowledging a privacy request. Avoid rolling back to code that ignores revocations or restoring erased records from a backup.

## Review of 2026-12-31

The whole repository was read again: the Worker and its Durable Objects, the shared packages and games, the web client, the native apps, the speech services, the scripts, the workflows and the dependencies. The changes to the Worker, the packages, the web client and the scripts come with regression tests that fail without them. What the site guarantees is in [SECURITY.md](../SECURITY.md), and the reasons for the limits are in [ADR 0054](adr/0054-shares-and-budgets.en.md).

What changed, by area:

- **Access that ends.** Signing out, being removed from a house and losing sight of a board now also end what was already open: sockets, table seats, invite links and running downloads.
- **Shared resources.** What the whole site shares has a share per person and per network for each day. A member's work inside a house has a budget, so one member cannot hold up the others.
- **Rights.** The house itself refuses entry to a locked whispering or meeting room. A project of boards is changed only by the people it belongs to. What somebody without write access says in a meeting never changes a board without a member's agreement.
- **Games.** Chips cannot be lost or doubled when a pay-out has to be tried again, a dealt round of Pok Deng is played to its end, and no game can go on forever.
- **Sign-in and connected apps.** Sign-in starts only from the site itself, the native apps ask before the provider's page opens, and the consent page for AI apps shows where the access goes.
- **Delivery.** Images, Python packages and app installers are pinned by hash. Deploy tokens belong in environments. The job that deletes previews runs the code of `main`.

Accepted, with the reason:

- Read-only `GET` routes have no limiter of their own. They need a session and membership, and Cloudflare's own protection stands in front of them.
- Rules about who hears whom outside a locked room are kept by the clients of a peer-to-peer mesh. The house enforces locks and who may be signalled.
- TURN credentials are valid for 12 hours and are not tied to one call.
- `connect-src` allows `*.google.com`, which GA4 needs.
- A native custom URL scheme can be claimed by another app on the same device. PKCE makes a redirect of our sign-in useless to it, and a confirmation page stands before a sign-in that it began itself.
- Several accounts together can still use up the places of a house (boards, projects). Its owner can remove them and delete what they made.
- Guest accounts can pool their daily chips. Chips have no value outside a house.
- If a table restarts exactly between taking a buy-in and saving the seat, those chips stay in escrow. They are never created twice.
- While previews use the same Cloudflare account as production, whoever can push a branch can use the preview token on production. Use a separate account, and give write access only to people trusted to deploy.

Not verified by this review: the live configuration of Cloudflare and GitHub, the providers' consoles, and the builds of the Android, Apple and Windows apps, which run in CI only.

## Run the tests

Run from `apps/worker` with local test bindings.

```sh
pnpm -w run wasm:build
mkdir -p ../web/dist
pnpm exec vitest run test/{auth,http,sessions,oauth,oauth-providers,apple-auth,mcp,privacy,erase-houses,my-houses,one-device,files,file-access,task-files,admin,client-errors,line,line-api,shares,let-go}.test.ts
```
