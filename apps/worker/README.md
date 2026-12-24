# @tangwong/worker: the Cloudflare Worker

`@tangwong/worker` is the server of TangWong. It is one Cloudflare Worker that does three jobs:

- It serves the built web client from `../web/dist` as static assets. Unknown paths get `index.html`, because the
  client is a single-page app.
- It answers the HTTP API under `/api/*` with [Hono](https://hono.dev). The Worker runs first for `/api/*` only
  (`assets.run_worker_first` in [`wrangler.jsonc`](wrangler.jsonc)).
- It hands each house, table, bank and file store to a Durable Object, which keeps the state and the WebSockets.

How the parts fit together is described in [`docs/design/architecture.en.md`](../../docs/design/architecture.en.md).

## Source layout

| File                                       | What it holds                                                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `rust/src/`                                | Rust calculations for binary frames, geometry, games, speech timing, team tools and numeric rules                             |
| `src/wire.ts`, `src/spatial.ts`            | Frame validation and conversion, proximity, room geometry and movement recipients                                             |
| `src/games-rust.ts`, `src/hos.ts`          | Worker bots, board engines and Dummy timeout discards                                                                         |
| `src/bangkok.ts`, `src/meeting-speech.ts`  | Calendar calculations, clip admission, retention and calls to the speech service                                              |
| `src/wasm.ts`                              | Loads the Wasm module and exposes its scratch buffer                                                                          |
| `scripts/build-wasm.mjs`                   | Builds the module and generates TypeScript declarations from the compiled exports                                             |
| `src/index.ts`                             | Hono app, route registration, operator tools and Durable Object exports                                                       |
| `src/http.ts`, `src/access.ts`             | HTTP policy, request validation, error handling, session and house permissions                                                |
| `src/bank-routes.ts`, `src/file-routes.ts` | House subrouters for wallets, loans, league and files                                                                         |
| `src/sfu.ts`                               | Realtime SFU sessions, per-room subscriptions and track cleanup for large calls                                               |
| `src/upstream.ts`                          | Provider fetches with a 5 second deadline, redirects disabled and a 128 KiB JSON limit                                        |
| `src/auth.ts`                              | Session cookie, signed invite links, HMAC helpers                                                                             |
| `src/oauth.ts`                             | Optional sign-in with LINE, Google, Facebook, Discord, Microsoft or GitHub (OpenID Connect or OAuth 2.0)                      |
| `src/space-do.ts`                          | `SpaceDO`: a house                                                                                                            |
| `src/table-do.ts`                          | `TableDO`: the host of a game table for every game                                                                            |
| `src/dummy-do.ts`                          | `DummyDO`: the old namespace of Dummy tables                                                                                  |
| `src/bank-do.ts`                           | `BankDO`: chips, the ledger, the league and loans                                                                             |
| `src/file-do.ts`                           | `FileDO`: shared files                                                                                                        |
| `src/account-do.ts`                        | `AccountDO`: linked sign-ins, saved profiles and LINE link codes                                                              |
| `src/directory-do.ts`                      | `DirectoryDO`: the list of houses for the operator tools, and the music search quota                                          |
| `src/house-wipe.ts`                        | Helpers shared by the routes and the house: the Durable Object of a table, the directory, and erasing one person's table chat |
| `src/wipe.ts`                              | Erasing a Durable Object's storage when its house is deleted                                                                  |
| `src/push.ts`                              | Web Push (RFC 8291 and RFC 8292) with WebCrypto                                                                               |
| `src/line.ts`                              | LINE Messaging API: webhook signature, reply and push                                                                         |
| `src/ice.ts`                               | STUN and TURN servers for WebRTC                                                                                              |
| `src/youtube.ts`                           | Song titles (oEmbed) and song search (YouTube Data API v3)                                                                    |
| `src/env.d.ts`                             | Types of the optional secrets                                                                                                 |
| `worker-configuration.d.ts`                | Types generated by `wrangler types` from `wrangler.jsonc` (do not edit by hand)                                               |

## Routes

The tables below cover selected routes. See [`src/index.ts`](src/index.ts) for the full registration list.

Mount new house features as `Hono<App>` subrouters in [`src/index.ts`](src/index.ts). Use `member` (with an optional permission) or
`ownerOnly` from [`src/access.ts`](src/access.ts) for house permissions and `limit` for sensitive routes.
All `/api/*` requests pass through [`src/http.ts`](src/http.ts).

1. Invalid session configuration returns `500 server_misconfigured` even for health. Keep test flags off public
   hosts and use a random signing key as described in [configuration](../../docs/configuration.en.md).
2. WebSocket upgrades require an exact same-site origin or an exact origin listed in `ALLOWED_ORIGINS`. Writes
   check any supplied origin. Signed webhooks and CLI requests can omit it. Cross-site writes without one fail.
3. Most writes use `application/json`. Files and PCM clips use `application/octet-stream`, report images use `image/jpeg`, and the team shortcut accepts form data.
4. The default body limit is 8 KiB. [HTTP middleware](src/http.ts) allows 64 KiB for LINE and team webhooks, 320,000 bytes for PCM clips and standup reviews, 600,000 bytes for report images and `MAX_FILE_BYTES` for file uploads.
5. Missing `LIMITER` blocks protected routes. A bucket limit returns 429 with `Retry-After: 60`. Temporary
   Durable Object errors and full sockets return 503 with `Retry-After: 5`. Confirm the outcome of a write
   before retrying. A failed connection does not prove the operation was rolled back.
6. Answers get `Cache-Control: no-store` (unless they set their own), `X-Content-Type-Options: nosniff` and a
   `Referrer-Policy`.

The access levels in the table below mean:

- **Anyone**: no session needed.
- **Session**: the `tw_session` cookie of a guest or a signed-in person.
- **Member**: a session that is a member of the house and is not banned.
- **Permission `x`**: the owner, or a member holding a role with permission `x` (one of `decor`, `build`, `tables`,
  `desk`, `chat`, `board`, `seeall`, `kick` and `assign`; [ADR 0023](../../docs/adr/0023-house-roles-and-permissions.md)).
- **Owner**: the owner of the house.
- **Operator**: the header `Authorization: Bearer <ADMIN_TOKEN>`. Without `ADMIN_TOKEN` these routes answer 404.

The Worker checks the access level. The Durable Object then makes the finer checks, for example who may kick whom,
which roles someone may give, or who may delete a file.

### Profile and sign-in

| Method | Path                           | Access  | Purpose                                                         |
| ------ | ------------------------------ | ------- | --------------------------------------------------------------- |
| GET    | `/api/health`                  | Anyone  | Liveness, and the id and tag of the Worker version that answers |
| GET    | `/api/about`                   | Anyone  | App name and privacy contact, for the privacy page              |
| GET    | `/api/me`                      | Anyone  | The current profile, or `null`                                  |
| POST   | `/api/me`                      | Anyone  | Create a guest profile, or change the name and look             |
| POST   | `/api/me/delete`               | Session | Erase linked sign-ins and the saved profile, then sign out      |
| POST   | `/api/logout`                  | Anyone  | Clear the session cookie                                        |
| GET    | `/api/auth/providers`          | Anyone  | Which sign-in providers are turned on                           |
| GET    | `/api/auth/:provider/start`    | Anyone  | Start sign-in with one of the providers that are turned on      |
| GET    | `/api/auth/:provider/callback` | Anyone  | Finish sign-in, then redirect back to the app                   |
| GET    | `/api/me/links`                | Session | The sign-ins linked to this account                             |
| POST   | `/api/me/links/:id/delete`     | Session | Unlink one sign-in                                              |

### Houses

| Method | Path                                 | Access                                              | Purpose                                                                   |
| ------ | ------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------------- |
| POST   | `/api/houses`                        | Session                                             | Create a house                                                            |
| GET    | `/api/houses/:id`                    | Member                                              | The house                                                                 |
| PATCH  | `/api/houses/:id`                    | Owner                                               | Rename the house                                                          |
| POST   | `/api/houses/:id/join`               | Session with a valid invite (none needed to rejoin) | Join a house                                                              |
| POST   | `/api/houses/:id/invite`             | Member                                              | Make an invite link (1 to 30 days, 7 by default)                          |
| POST   | `/api/houses/:id/leave`              | Member, not the owner                               | Leave the house                                                           |
| POST   | `/api/houses/:id/forget-me`          | Member, not the owner                               | Leave and erase one's own data in the house                               |
| POST   | `/api/houses/:id/members/:uid/kick`  | Member (the house checks permission `kick`)         | Remove a member                                                           |
| POST   | `/api/houses/:id/members/:uid/roles` | Member (the house checks permission `assign`)       | Give a role to a member or take it off (`{ role, on }`)                   |
| POST   | `/api/houses/:id/members/:uid/role`  | Owner (the house checks)                            | The old call: `mod` gives the ผู้ช่วยดูแล role, `member` takes every role off |
| POST   | `/api/houses/:id/roles`              | Owner                                               | Make a role (name, colour, permissions)                                   |
| POST   | `/api/houses/:id/roles/:rid`         | Owner                                               | Change a role                                                             |
| POST   | `/api/houses/:id/roles/:rid/delete`  | Owner                                               | Delete a role                                                             |
| POST   | `/api/houses/:id/transfer`           | Owner                                               | Give the house to another member                                          |
| POST   | `/api/houses/:id/delete`             | Owner                                               | Delete the house for good (the name must match)                           |
| GET    | `/api/houses/:id/ice`                | Member                                              | STUN and TURN servers for WebRTC                                          |
| GET    | `/api/houses/:id/ws`                 | Member                                              | The house WebSocket, forwarded to `SpaceDO`                               |
| POST   | `/api/houses/:id/meeting-speech`     | Member in the meeting                               | Submit a PCM clip or locally transcribed text for the current room        |
| GET    | `/api/houses/:id/music/lookup`       | Member                                              | Title of a pasted YouTube link                                            |
| GET    | `/api/houses/:id/music/search`       | Member                                              | Search YouTube by words (needs `YOUTUBE_API_KEY`; has a daily quota)      |

### Tables, chips and loans

| Method | Path                                   | Access                      | Purpose                                                                         |
| ------ | -------------------------------------- | --------------------------- | ------------------------------------------------------------------------------- |
| POST   | `/api/houses/:id/tables`               | Permission `tables`         | Open a game table                                                               |
| POST   | `/api/houses/:id/tables/:table`        | Permission `tables`         | Change a table's name or rules                                                  |
| POST   | `/api/houses/:id/tables/:table/delete` | Permission `tables`         | Close a table                                                                   |
| GET    | `/api/houses/:id/tables/:table/ws`     | Member                      | The table WebSocket, forwarded to the table's Durable Object                    |
| GET    | `/api/houses/:id/tables/:table/rounds` | Member                      | Past rounds, for games that keep them (Pok Deng)                                |
| GET    | `/api/houses/:id/bank`                 | Member                      | Balance, salary and 30 recent entries, or only the balance with `?view=balance` |
| POST   | `/api/houses/:id/bank/salary`          | Member                      | Collect today's daily chips                                                     |
| POST   | `/api/houses/:id/bank/transfer`        | Member                      | Give chips to another member                                                    |
| GET    | `/api/houses/:id/league`               | Member                      | The house league table                                                          |
| GET    | `/api/houses/:id/audit`                | Owner                       | Ledger audit                                                                    |
| GET    | `/api/houses/:id/loans`                | Member                      | One's own loans                                                                 |
| POST   | `/api/houses/:id/loans`                | Member                      | Offer a loan                                                                    |
| POST   | `/api/houses/:id/loans/:loan/accept`   | Member (the borrower)       | Accept a loan offer                                                             |
| POST   | `/api/houses/:id/loans/:loan/cancel`   | Member (lender or borrower) | The lender takes an offer back, or the borrower declines it                     |
| POST   | `/api/houses/:id/loans/:loan/repay`    | Member (the borrower)       | Pay back part or all of a loan                                                  |
| POST   | `/api/houses/:id/loans/:loan/nudge`    | Member (the lender)         | Remind the borrower, at most once a day per loan                                |
| POST   | `/api/houses/:id/loans/:loan/forgive`  | Member (the lender)         | Let the rest of a loan go                                                       |

The limits of loans (amounts, terms, how many at once) are in `packages/protocol/src/loan.ts`, and `BankDO` applies
them.

### Files, notifications and LINE

| Method | Path                                | Access                                                              | Purpose                                             |
| ------ | ----------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------- |
| POST   | `/api/houses/:id/files`             | Member                                                              | Upload a file (binary body, at most 10 MB)          |
| GET    | `/api/houses/:id/files`             | Member                                                              | List files                                          |
| GET    | `/api/houses/:id/files/:fid`        | Member                                                              | Download a file                                     |
| POST   | `/api/houses/:id/files/:fid/delete` | Member (the uploader, or permission `board`; the file store checks) | Delete a file                                       |
| GET    | `/api/houses/:id/push`              | Member                                                              | Whether Web Push is on, and the public key          |
| POST   | `/api/houses/:id/push`              | Member                                                              | Subscribe this browser to the house's notifications |
| POST   | `/api/houses/:id/push/delete`       | Member                                                              | Unsubscribe this browser                            |
| POST   | `/api/houses/:id/push/test`         | Member                                                              | Send a test notification to this browser            |
| GET    | `/api/houses/:id/line`              | Member                                                              | Whether the LINE bot is on and the house is linked  |
| POST   | `/api/houses/:id/line/link`         | Owner                                                               | Make a code to link a LINE group                    |
| POST   | `/api/houses/:id/line/unlink`       | Owner                                                               | Unlink the LINE group                               |
| POST   | `/api/line/webhook`                 | LINE (signature checked)                                            | Webhook of the LINE bot. 404 when the bot is off    |

Both `GET` and `HEAD` on a file recheck membership and room visibility before returning its bytes or validating
an ETag. A matching tag returns 304 without loading file chunks. An invalid room or thread never falls back to
the whole-house chat. FileDO creates its indexes and initializes the usage counter from existing rows on first
access. SQLite triggers maintain the total across insertions, deletions and rollbacks to the previous writer.

### Operator tools and test routes

| Method    | Path                                        | Access                           | Purpose                                              |
| --------- | ------------------------------------------- | -------------------------------- | ---------------------------------------------------- |
| GET       | `/api/admin/houses`                         | Operator                         | Every house, least recently active first             |
| GET       | `/api/admin/houses/:id`                     | Operator                         | One house, without chat or member names              |
| POST      | `/api/admin/houses/:id/delete`              | Operator                         | Erase a house with its tables, chips and files       |
| POST      | `/api/admin/houses/:id/members/:uid/forget` | Operator                         | Erase one person's data in one house                 |
| POST      | `/api/admin/accounts/:uid/forget`           | Operator                         | Erase an account's linked sign-ins and saved profile |
| POST, GET | `/api/e2e/push/:box`                        | Only when `E2E_FAKE_PUSH` is set | A fake push service for the e2e tests                |

An unregistered `/api/*` path answers `404 {"error":"not_found"}`.

## Durable Objects

| Binding     | Class         | One object per            | Holds                                                                                                                                             |
| ----------- | ------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SPACE`     | `SpaceDO`     | House                     | Members and roles, the house WebSocket, chat and direct messages, board, events, map, rooms and decor, the list of tables, Web Push subscriptions |
| `TABLE`     | `TableDO`     | Table (`<house>:<table>`) | One game table and its WebSockets                                                                                                                 |
| `DUMMY`     | `DummyDO`     | Dummy table (`dum-*`)     | The same host as `TableDO`, kept as a separate namespace for older Dummy tables                                                                   |
| `BANK`      | `BankDO`      | House                     | Chips (double-entry ledger), league and loans                                                                                                     |
| `FILES`     | `FileDO`      | House                     | Shared files, in 1 MB rows of SQLite                                                                                                              |
| `ACCOUNTS`  | `AccountDO`   | One object (`accounts`)   | Linked sign-ins, saved profiles, LINE link codes                                                                                                  |
| `DIRECTORY` | `DirectoryDO` | One object (`directory`)  | The list of houses for the operator tools, and the music search quota                                                                             |

All classes use SQLite storage. The migrations in `wrangler.jsonc` are `v1` (`SpaceDO`, `TableDO`, `BankDO`), `v2`
(`FileDO`, `DummyDO`, `AccountDO`) and `v3` (`DirectoryDO`). A new class needs a new migration tag; never change or
remove an old one.

## Bindings and settings

The [Wrangler configuration](wrangler.jsonc) includes the following bindings and settings.

- the seven Durable Object bindings above and the production `SPEECH` service binding for private transcription
- `LIMITER` for Workers Rate Limiting, 30 requests per 60 seconds per key
- `CF_VERSION_METADATA` for the version ID and tag reported by `/api/health`
- `vars` including `APP_NAME` and `ALLOWED_ORIGINS`
- static assets, the production custom domain, `workers_dev` and `preview_urls`
- `observability` and `upload_source_maps`

`SESSION_SECRET` is the only required secret. The optional secrets (sign-in, LINE bot, TURN, YouTube, Web Push,
operator token, privacy contact) are typed in [`src/env.d.ts`](src/env.d.ts) and listed in
[`.dev.vars.example`](.dev.vars.example). A feature whose secret is not set is turned off.

The full list of variables, secrets and bindings, with what each one does, is in
[`docs/configuration.en.md`](../../docs/configuration.en.md).

## Rust and WebAssembly

Install [rustup](https://rustup.rs/). [`rust/rust-toolchain.toml`](rust/rust-toolchain.toml) pins the toolchain,
`wasm32-unknown-unknown` target, rustfmt and Clippy. Run these commands from the repository root.

```bash
pnpm run wasm:build
pnpm run wasm:test
```

The build produces `src/generated/kernels.wasm` and `src/generated/kernels.d.ts`. Both are generated locally and in CI.
The Worker’s `dev`, `typecheck` and `test` scripts build them automatically. When using Vitest or Wrangler directly,
run `pnpm run wasm:build` first and repeat after Rust edits. `pnpm run wasm:test` runs rustfmt checks, native tests
and Clippy. The Worker tests compare the compiled module with the TypeScript reference inside `workerd`.

Wrangler bundles the module with the Worker. Each isolate instantiates it once with no host imports. Calls are synchronous. Copy results from the 64 KiB scratch buffer before another call or any `await`. Reacquire views after memory growth. Keep generated files out of Git. A missing module stops the build.

TypeScript owns authentication, permissions, WebSockets, alarms, SQLite and external requests. [`TableDO`](src/table-do.ts) restores the shared game state and binds [`rustGame`](src/games-rust.ts). The host retains the original RNG and validates bot actions through the reducer. The [game contract](../../docs/games/module-contract.en.md) explains how turn deadlines interact with the 800 ms bot delay.

For speech, the Worker module receives numbers such as byte counts and timestamps. PCM clips and transcript text stay out of its scratch buffer. A separate module converts PCM inside the isolated speech container. See the [speech build steps](../../docs/DEPLOY.en.md). SpaceDO checks room membership before transcription and before saving a result. See the [backend guide](../../docs/rust-wasm.en.md) and [ADR 0034](../../docs/adr/0034-rust-wasm.en.md).

The audience and SFU adapters pass numeric positions, local room indexes and flags. They never pass media or session IDs. The [meeting roster](src/meeting-rust.ts) uses numeric socket sequence numbers and local participant slots to choose the earliest tab. The [task adapter](src/task-order.ts) maps owner names and IDs to sort ranks on the host. Layout calculations share the TypeScript catalog with the browser. Board calculations use an immutable position and reports rank numeric topic and length pairs. See [the comparison scripts](scripts/benchmark.config.ts) for inputs and the [load tests](../../docs/load-test.en.md) for what the timing numbers cover.

For a connected house, [presence](src/presence-rust.ts) counts sockets by zone and media state. A sweep reads each tab's activity once. GitHub and Trello rules in [team automation](src/team-automation.ts) share a numeric comparison per collection and refresh. The host validates each rule and destination independently. [Usage](src/usage.ts) writes daily slices synchronously. Keep the same Thai midnight, stale socket and legacy client cases in [the parity tests](test/presence-rust.test.ts).

## Local development

1. Copy the example settings and set a random `SESSION_SECRET` of at least 32 characters:

   ```bash
   cp apps/worker/.dev.vars.example apps/worker/.dev.vars
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

   Keep `ALLOWED_ORIGINS=http://localhost:5173`, so the Vite dev server may call the Worker.

2. Optional: make a Web Push key for local use. It is written into `.dev.vars` and never printed.

   ```bash
   pnpm vapid --local
   ```

3. Start the Worker alone, on port 8787:

   ```bash
   pnpm --filter @tangwong/worker dev
   ```

   The `predev` step creates an empty `../web/dist` when there is none, so the Worker starts without a built web
   client. `wrangler dev` runs with `--infer-origin-from-routes=false`, so requests keep their real local origin.

To work on the whole app, run `pnpm dev` at the repository root (Vite on port 5173 and the Worker on port 8787), or
`pnpm start` (build the web client once, then run the Worker). Both need the art; see
[`docs/art.en.md`](../../docs/art.en.md).

Wrangler keeps the local Durable Object data in `.wrangler/`.

## Types

`worker-configuration.d.ts` is generated from `wrangler.jsonc` and the secret names in `.dev.vars`. After a change to
`wrangler.jsonc`, run:

```bash
pnpm --filter @tangwong/worker types
```

CI copies `.dev.vars.example` to `.dev.vars` and runs `wrangler types --check`. The check fails when the committed file
does not match the configuration.

## Tests

```bash
pnpm --filter @tangwong/worker test
```

- The tests run inside workerd, the Workers runtime, with `@cloudflare/vitest-plugin`. The plugin reads
  `wrangler.jsonc`, so the tests use the configured Durable Objects, rate limiter and SPA routing.
- [`vitest.config.ts`](vitest.config.ts) sets test-only secrets as Miniflare bindings. It makes a new Web Push key for
  every run, so no private key is ever written down.
- Test files are `test/**/*.test.ts`. Shared helpers are in `test/helpers.ts` and `test/push-helpers.ts`.
- Coverage uses `@vitest/coverage-istanbul`, because V8 coverage cannot be collected inside workerd. The minimums are
  in the `coverage.thresholds` of `vitest.config.ts`. Raise them when coverage goes up.
- Miniflare serves [a small test shell](test/assets/index.html) so Worker tests can run independently of the web build and art.

[GitHub Actions](../../.github/workflows/ci.yml) runs the full Worker suite in `check`. The parallel `kernels` job builds the release module, runs native tests, checks selected Worker cases against TypeScript and exercises batched and legacy movement in isolated houses. The [Node benchmark](scripts/benchmark.test.ts) measures a hard checkers turn and the movement codec including the adapter. The [meeting](scripts/meeting.benchmark.test.ts) and [layout](scripts/geometry.benchmark.test.ts) cases also include packing and copying. Only the task and dashboard comparisons include in-memory SQLite. The private speech benchmark adds loopback HTTP and inference in a separate run. See [testing](../../docs/testing.en.md) for coverage and browser checks.

## Operator tools

[`scripts/admin.mjs`](scripts/admin.mjs) is a small CLI for the `/api/admin` routes. Run it from the repository root:

```bash
pnpm admin houses                       # every house, least recently active first
pnpm admin house <id>                   # one house (no chat, no member names)
pnpm admin delete <id> --yes            # erase a house with its tables, chips and files
pnpm admin forget <house> <uid> --yes   # erasure request for one person in one house
pnpm admin forget-account <uid> --yes   # erase linked sign-ins and the saved profile
```

- The token comes from `TANGWONG_ADMIN_TOKEN`, or from the file `~/.tangwong-admin-token`. It must match the Worker
  secret `ADMIN_TOKEN` (at least 32 characters).
- The site comes from `TANGWONG_URL`. The default is the production site, `https://tangwong.biggo-analytics.dev`.
- Houses are never erased for being idle. Only the owner or the operator erases a house (ADR 0013).

## Deploy

CI deploys `main` to production after every merge. Manual deploys and first-time setup are described in
[`docs/DEPLOY.en.md`](../../docs/DEPLOY.en.md).
