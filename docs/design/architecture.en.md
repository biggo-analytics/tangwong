> [ภาษาไทย](architecture.md) · English

# TangWong architecture

> Updated 2026-12-31 · Checked against the code in `apps/worker/src`, `apps/worker/rust`, `apps/worker/wrangler.jsonc`, `apps/web/src`, `apps/speech` and `packages/`
> For numbers that may change, such as sizes, times and limits, the source file referenced is the authority.

This document explains which parts make up TangWong, how they talk to each other, and where data is stored.
It is written for people who are about to change the server or the client for the first time.
Tools and versions are listed in [`tech-stack.en.md`](tech-stack.en.md). The reasons behind each decision are in [`docs/adr`](../adr).
To find the files of one feature, start from the feature tables in the [Worker README](../../apps/worker/README.md#where-each-feature-lives) and the [web client README](../../apps/web/README.md#where-each-feature-lives).

## Contents

- [Overview](#overview)
- [Outside services](#outside-services)
- [Rust and WebAssembly](#rust-and-webassembly)
- [Durable Objects](#durable-objects)
- [Worker and HTTP API](#worker-and-http-api)
- [House and table WebSockets](#house-and-table-websockets)
- [Web client](#web-client)
- [Shared packages](#shared-packages)
- [Main flows](#main-flows)
- [Design principles](#design-principles)

## Overview

TangWong is a PWA (Progressive Web App: a website that can be installed as an app) that runs on Cloudflare. The main app has three parts.

1. **Web client** (`apps/web`): written with Preact; it draws the pixel world on a Canvas 2D. A person can also pick a simple view without the map, or a 3D office drawn with WebGL. Details are in [`apps/web/README.md`](../../apps/web/README.md).
2. **Worker** (`apps/worker`): a TypeScript Worker that serves `/api/*` with Hono, lets AI apps read a house over MCP, hosts seven Durable Object classes and calls the bundled Rust/Wasm module. Details are in [`apps/worker/README.md`](../../apps/worker/README.md).
3. **Shared packages** (`packages/*`): the protocol, the game rules and the meeting room. Both sides use the same code.

Two more parts stand beside the main app.

- **Native apps** for [Mac and iPhone](../../apps/apple/README.md), [Android](../../apps/android/README.md) and [Windows](../../apps/windows/README.md). Each opens the same site in the web view of its system, so a change of the web client reaches them without a new version of the app.
- **Speech and the meeting assistant**: a private Worker with a container ([`apps/speech`](../../apps/speech/README.md)) and a service for a private GPU host ([`apps/asr`](../../apps/asr/README.md)). They turn speech in a meeting room into text, sum it up and propose changes for a task board. Both are optional. Without them the site hides these functions and the rest works as usual.

The page files (HTML, JS, CSS, images) are served directly by Workers Static Assets.
`wrangler.jsonc` sets `run_worker_first` to `/api/*`, `/mcp`, `/oauth/*` and `/.well-known/*`, so only requests under these paths run the Worker's code.
Any other path without a file gets `index.html` (`not_found_handling: single-page-application`), and the page's security headers come from `apps/web/public/_headers`.

```mermaid
flowchart LR
  subgraph Device["A person's device"]
    UI["Web client in a browser, PWA or native app<br/>Preact UI, 2D map, simple view, 3D office"]
    SW["Service worker"]
    RTC["WebRTC mesh / SFU"]
  end
  AI["AI app<br/>MCP client"]
  subgraph CF["Cloudflare"]
    AS["Static Assets<br/>apps/web/dist + _headers"]
    W["Worker (TypeScript + Hono)<br/>/api, /mcp, /oauth, /.well-known"]
    RS["Rust / Wasm<br/>In-process computation"]
    LIM["Rate limit binding<br/>LIMITER"]
    subgraph DOS["Durable Objects (SQLite)"]
      SP["SpaceDO<br/>one per house"]
      TB["TableDO / DummyDO<br/>one per table"]
      BK["BankDO<br/>one per house"]
      FD["FileDO<br/>one per house"]
      AC["AccountDO<br/>one for sign-in, small ones for lists"]
      DR["DirectoryDO<br/>one for the whole site"]
    end
    SG["tangwong-speech<br/>private Worker"]
    PX["Container<br/>Rust/Wasm PCM → Paxa"]
    RT["Cloudflare Realtime<br/>STUN / TURN / SFU"]
  end
  GPU["Private GPU host<br/>speech and summaries"]
  EXT["Outside services<br/>see the next section"]
  PEER["A friend's browser"]
  UI -->|"page, JS, CSS, images"| AS
  UI -->|"HTTPS JSON + tw_session cookie"| W
  UI -->|"house WebSocket and table WebSocket"| W
  AI -->|"OAuth 2.1 + MCP, read only"| W
  W --> LIM
  W -.->|"local call"| RS
  DOS -.->|"local call"| RS
  W -->|"RPC + forwarded WebSocket"| SP
  W -->|"forwarded WebSocket + RPC"| TB
  W -->|"RPC"| BK
  W -->|"RPC"| FD
  W -->|"RPC"| AC
  W -->|"RPC"| DR
  TB -->|"buyIn, cashOut, recordRound"| BK
  TB -->|"tableUpdate"| SP
  BK -->|"chipsChanged"| SP
  SP -->|"configure, close, wipe, forget"| TB
  SP -->|"spend in the fight shop, wipe"| BK
  SP -->|"attachments of task cards, wipe"| FD
  SP -->|"touch, remove, file space, repositories"| DR
  DR -->|"daily recount of stored bytes"| FD
  SP -->|"SPEECH · PCM clips and passages"| SG
  SG -->|"first choice"| GPU
  SG -->|"when the GPU host does not answer · PCM only"| PX
  W <-->|"sign-in, webhooks"| EXT
  SP -->|"push, reminders, team data"| EXT
  EXT -->|"push"| SW
  W -->|"TURN credentials"| RT
  SP -->|"SFU sessions"| RT
  RTC <-.->|"signalling as house rtc and sfu messages"| SP
  RTC <==>|"9+ people, or behind a strict network"| RT
  RTC <==>|"P2P voice, video, screen"| PEER
```

## Outside services

The Worker or a Durable Object calls these services, and some of them call back. STUN and the titles of YouTube links always work. Everything else is off until the operator sets what the last column names. What to put there is in [`docs/configuration.en.md`](../configuration.en.md).

| Service                                            | Used for                                                                                                                            | Code                                       | Turned on by                                                                                                 |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| LINE, Google, Microsoft, Facebook, Discord, GitHub | Sign-in, so that one account opens on several devices                                                                               | `oauth.ts`                                 | the client id and secret of each                                                                             |
| Google Calendar                                    | A person adds a room booking to their own calendar, or shares their free time with a team room. Each use asks for consent by itself | `calendar.ts`, `team-availability.ts`      | Google sign-in                                                                                               |
| LINE Messaging API                                 | News and reminders of game nights in the LINE group of a house, and the summary of a team room                                      | `line.ts`, `team-integrations.ts`          | game nights: `LINE_BOT_CHANNEL_SECRET`, `LINE_BOT_ACCESS_TOKEN` · team rooms: a route in `TEAM_INTEGRATIONS` |
| Push services of the browsers                      | Notifications in browsers and the installed PWA                                                                                     | `push.ts`                                  | `VAPID_PRIVATE_KEY`                                                                                          |
| Firebase Cloud Messaging                           | Notifications in the Android app                                                                                                    | `fcm.ts`                                   | `FCM_SERVICE_ACCOUNT`                                                                                        |
| Cloudflare Realtime                                | STUN for everybody, TURN behind a strict network, SFU for large calls                                                               | `ice.ts`, `sfu.ts`                         | TURN: `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` · SFU: `SFU_APP_ID`, `SFU_APP_SECRET`                              |
| YouTube                                            | The title of a pasted link, playlists and search by words                                                                           | `youtube.ts`                               | playlists and search: `YOUTUBE_API_KEY`                                                                      |
| GitHub                                             | Issues and pull requests in team rooms, cards in chat rooms                                                                         | `team-github.ts`, `team-connect.ts`        | `TEAM_GITHUB_*` (one GitHub App for the site), or a route in `TEAM_INTEGRATIONS`                             |
| Trello                                             | Boards in team rooms                                                                                                                | `team-trello.ts`, `team-connect.ts`        | `TEAM_TRELLO_KEY`, `TEAM_TOKEN_KEY`, or a route in `TEAM_INTEGRATIONS`                                       |
| Slack                                              | Summaries of a team room, tasks proposed from a Slack message, and the report of a meeting                                          | `team-integrations.ts`, `standup-slack.ts` | team rooms: a route in `TEAM_INTEGRATIONS` · report: `SLACK_STANDUP`, for one meeting room                   |
| Private GPU host                                   | Speech to text, recaps by speaker, changes for a task board                                                                         | `apps/speech/gateway.mjs`                  | two secrets of the [private speech Worker](../configuration.en.md#the-private-speech-worker)                 |
| Cloudflare Access                                  | Who may open the admin monitor at `/admin`                                                                                          | `monitor.ts`                               | `MONITOR_ACCESS_TEAM`, `MONITOR_ACCESS_AUD`                                                                  |
| Cloudflare analytics                               | TURN and SFU traffic in the monitor                                                                                                 | `cloud.ts`                                 | `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN`                                                                        |
| Google Analytics 4                                 | Counts of pages and features. The browser sends them, not the Worker                                                                | `apps/web/src/lib/analytics.ts`            | `GA_MEASUREMENT_ID`                                                                                          |

Files without a folder are in `apps/worker/src`.

## Rust and WebAssembly

[TypeScript](../../apps/worker/src/index.ts) handles requests, identity, permissions, WebSockets, Durable Object storage, alarms and calls to external services. It invokes [Rust](../../apps/worker/rust/src/lib.rs) synchronously through [WebAssembly](../../apps/worker/src/wasm.ts) in the same isolate. The module ships with the Worker. It has no host imports, network endpoint or storage of its own.

- **House**. Rust computes movement limits, geometry, recipients and binary frame conversions. TypeScript classifies zones, selects the client’s protocol capabilities and queues the resulting frames.
- **Tables**. [The game adapters](../../apps/worker/src/games-rust.ts) use Rust for bot decisions across the eight games, moves in Thai checkers, Makruk and chess, melds, knocks, scores and timeouts in Dummy, hands and payouts in Pok Deng, and the rounds of stumps. TypeScript retains the reducers, the random source, saved state and each player’s view.
- **Meetings and teams**. Rust checks SFU routing and track limits, speech timing and quotas, Bangkok calendar periods, shared availability, task durations and automation conditions. TypeScript verifies room membership, owns sessions and delivers notifications.
- **Leave and calendar**. Rust counts working days, decides each move of a leave request, works out who is away on which day and when, puts the moments of team rooms and Trello cards on days, works out the days of what repeats, finds free times and writes the iCalendar text. TypeScript decides who may see and change what, stores it and tells people.
- **Storage and monitoring**. Rust computes quotas, ledger totals, time buckets and alert conditions. TypeScript keeps the transactions, idempotency checks and queries.

The adapter copies results out of the 64 KiB scratch buffer before another call or an `await`. This internal buffer leaves the [v1 protocol](../../packages/protocol/README.md) and saved records unchanged. See [ADR 0034](../adr/0034-rust-wasm.en.md) and [verification in CI](../testing.en.md).

The same crate gives the browser four small modules, each built with a Cargo feature of its own: `world` for the geometry of the map, `audio` for the microphone filter of speech capture ([ADR 0039](../adr/0039-browser-wasm.en.md)), `hint` for the hint in Dummy ([ADR 0042](../adr/0042-dummy-hints.en.md)) and `agenda` for the calendar ([ADR 0057](../adr/0057-house-calendar.en.md)). A page fetches one only when it is needed. Until it has arrived, or when it fails, the page uses the reference code in TypeScript, and the Worker still checks every action itself. The calendar has no reference code: it shows a list instead. The speech container has [another module](../../apps/speech/pcm.rs) that converts sound. The [backend guide](../rust-wasm.en.md) says what runs where.

[Monitoring](../../apps/worker/src/metrics.ts) groups anonymous counters into five-minute windows. [Incident detection](../../apps/worker/src/monitor-operations.ts) checks completed windows for HTTP errors and latency, high voice jitter, abnormal disconnects and houses with no socket left. It compares HTTP latency against the preceding hour. See the [operations guide](../operations.md) for how to interpret missing voice samples.

## Durable Objects

A Durable Object (DO) is an object on Cloudflare with its own state and exactly one instance per name. TangWong uses SQLite-backed DOs for every class.
The Worker calls DOs over RPC (calling the object's methods directly) and forwards WebSockets for the DO to accept itself.
The Worker passes `locationHint: 'apac'` (asking for the DO to be created in the Asia-Pacific region) when it reaches every class except `DirectoryDO`.

| Class         | Binding     | Instance name                                                                           | What it stores                                                                                                                                                                                                                                                                                                                                                                                           | File                                              |
| ------------- | ----------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `SpaceDO`     | `SPACE`     | the house id (10 characters)                                                            | members and roles, presence, chat (chat rooms, private messages, threads), board, schedule, whiteboard, furniture, built rooms, desks and the areas beside the house, meeting rooms and their transcripts, task boards, leave requests, the calendar, team rooms, calls, music queue, draw & guess, push subscriptions, the linked LINE group, the plan of the house, table summaries                    | `space-do.ts` and its helpers                     |
| `TableDO`     | `TABLE`     | `<house>:<table>`, for example `abc…:pok-1`                                             | game state, round history (replays), table chat                                                                                                                                                                                                                                                                                                                                                          | `table-do.ts`                                     |
| `DummyDO`     | `DUMMY`     | `<house>:dum-<n>`                                                                       | the same as `TableDO` in every way; used only for Dummy tables, so that tables made before game modules stay in their original namespace                                                                                                                                                                                                                                                                 | `dummy-do.ts`                                     |
| `BankDO`      | `BANK`      | the house id                                                                            | double-entry chip ledger, daily salary, transfers, table escrow, league stats, chip loans                                                                                                                                                                                                                                                                                                                | `bank-do.ts`                                      |
| `FileDO`      | `FILES`     | the house id                                                                            | files shared in the house, attachments of task cards and documents of leave requests, stored in 1 MB chunks                                                                                                                                                                                                                                                                                              | `file-do.ts`                                      |
| `AccountDO`   | `ACCOUNTS`  | `accounts` (single), `mail` (single), `sessions:<2 characters>`, `homes:<2 characters>` | `accounts`: linked sign-in identities (stored as HMACs), the latest profile of linked accounts, LINE group link codes, one-time tickets for signing in from a native app, connected AI apps with their log · `mail`: the address and the choices of everybody who takes notices by e-mail, and the queue · `sessions:*`: sessions that were signed out · `homes:*`: which houses a person is a member of | `account-do.ts`, `mcp-store.ts`, `mail-office.ts` |
| `DirectoryDO` | `DIRECTORY` | `directory` (single)                                                                    | the list of every house (id, name, created, last used), the daily music search quota, feature switches, the stored bytes of the whole site, which house follows which GitHub repository, reports from users, the counters and incidents of the admin monitor                                                                                                                                             | `directory-do.ts` and its helpers                 |

`sessions:*` and `homes:*` spread two lists over many small objects, because a session is checked on every request and must not wait for the one identity object.

The `migrations` in `wrangler.jsonc` add classes in order: `v1` creates `SpaceDO`, `TableDO`, `BankDO` · `v2` creates `FileDO`, `DummyDO`, `AccountDO` · `v3` creates `DirectoryDO`.
A migration cannot be rolled back, so a new DO needs an ADR and must be called out in the pull request.
New tables of a house do not need one: they are appended to `MIGRATIONS` in [`space-schema.ts`](../../apps/worker/src/space-schema.ts).

Game tables go through `tableStub()` in `apps/worker/src/house-wipe.ts`, which picks the namespace: Dummy uses `DUMMY`, every other game uses `TABLE`.
A table id is `<prefix>-<n>` from the registry in `packages/games/src/registry.ts`, for example `pok-1`, `dum-1`, `xo-2`, `hos-1`, `chs-1`, `mkr-1`, `spy-1`, `stp-1`.

## Worker and HTTP API

`apps/worker/src/index.ts` mounts feature routers. `http.ts` applies the same checks to every `/api/*` route.

1. Reject invalid signing secrets and public test configurations with `500 server_misconfigured`.
2. Require an exact allowed origin for WebSocket upgrades. Check the origin of writes and reject cross-site writes without it.
3. Use JSON for normal writes, binary bodies for files, attachments, report images and PCM, and form data for the Slack shortcut and for closing a report with pictures.
4. Verify the signed `tw_session` cookie and check that the session was not signed out. Reject unauthenticated uploads before reading their data.
5. Limit ordinary JSON to 8 KiB. Routes that need more have a limit of their own, from 1 KiB for an error report to 25 MiB for a video on a task card. The [Worker README](../../apps/worker/README.md#routes) lists them.
6. Set `nosniff` and a referrer policy on HTTP responses. Default to `no-store`. File downloads require private revalidation.

Most writes and WebSocket upgrades use `LIMITER` (30 requests per 60 seconds per user or IP and endpoint group).
`access.ts` provides `member(c)`, `member(c, { permission })` and `ownerOnly(c)`. SpaceDO checks a member's current role and requested permissions together.
The DO makes the finer checks with `can(uid, perm)`, for example that someone who is not the owner may remove only people whose permissions are within their own ([ADR 0023](../adr/0023-house-roles-and-permissions.md)).

`:h` below stands for `/api/houses/:id`.

| Group             | Path                                                                                                                                                                                                | Notes                                                                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status and errors | `/api/health`, `/api/health/files`, `/api/about`, `/api/client-errors`, `/api/quality`                                                                                                              | health reports the deployed version id and tag; about gives the app name and the contact shown on `/privacy`; [error reports](../client-errors.md) come from the page and the apps |
| Yourself          | `/api/me` with `/links`, `/houses`, `/mcp-apps`, `/erase-houses`, `/delete`; `/api/logout`, `/api/logout/all`                                                                                       | create or edit a guest profile, list one's houses, linked sign-ins and AI apps, delete the account                                                                                 |
| Sign-in           | `/api/auth/*`, `/api/apple/*`                                                                                                                                                                       | LINE, Google, Microsoft with OIDC · Facebook, Discord, GitHub with OAuth 2.0 · each on when the client id and secret are set. `/api/apple/*` serves all native apps                |
| AI apps           | `/mcp`, `/oauth/*`, `/.well-known/*`, `/api/mcp/*`, `:h/ai-read`, `:h/ai-audit`                                                                                                                     | read only, and off in a house until its owner or a co-owner allows it                                                                                                              |
| House             | `/api/houses`, `:h` with `/join`, `/invite`, `/leave`, `/forget-me`, `/members/*`, `/roles/*`, `/theme`, `/fight`, `/festival`, `/security-log`, `/calendar`, `/transfer`, `/delete`, `/ice`, `/ws` | `/roles/*` is for the owner only; `/ice` gives the WebRTC ICE servers; `/ws` is the house WebSocket                                                                                |
| Meeting           | `:h/meeting-speech`, `:h/standup-review`, `:h/meet-plan`                                                                                                                                            | PCM or recognized text from the speaker’s current meeting tab, the report for Slack, and the way from a meeting to a task board                                                    |
| Task boards       | `:h/task-files/*`, `:h/tasks/boards/:board/export`                                                                                                                                                  | attachments, import and export only. Everything else on a board goes over the house WebSocket                                                                                      |
| Calendar          | `:h/cal/:item`, `/api/cal/:id/:file`                                                                                                                                                                | one appointment as an `.ics` file for a member, and a member's calendar for other programs behind a secret address. Everything else goes over the house WebSocket                  |
| Team rooms        | `:h/team/*`, `:h/team-overview`, `:h/team-executive`, `:h/github/start`, `/api/team/*`                                                                                                              | GitHub, Trello, Slack and Google come back to `/api/team/*`                                                                                                                        |
| Music             | `:h/music/lookup`, `/playlist`, `/search`                                                                                                                                                           | asks YouTube through the Worker; the queue itself lives in `SpaceDO`                                                                                                               |
| Tables            | `:h/tables/*`                                                                                                                                                                                       | table settings need the `tables` permission; `:h/tables/:table/ws` is the table WebSocket                                                                                          |
| Chips and loans   | `:h/bank/*`, `:h/league`, `:h/audit`, `:h/loans/*`                                                                                                                                                  | `/audit` is for the house owner only; loans are in [ADR 0020](../adr/0020-chip-loans.md)                                                                                           |
| Files             | `:h/files/*`                                                                                                                                                                                        | uploads are a binary body                                                                                                                                                          |
| Push and LINE     | `:h/push/*`, `:h/line/*`, `/api/line/webhook`                                                                                                                                                       | push is off until `VAPID_PRIVATE_KEY` or `FCM_SERVICE_ACCOUNT` is set; the LINE webhook checks the `x-line-signature` signature                                                    |
| Plans             | `:h/subscription`                                                                                                                                                                                   | limits by plan are off by default; see [`subscriptions.en.md`](../subscriptions.en.md)                                                                                             |
| Reports           | `/api/reports/*`                                                                                                                                                                                    | what users report to the operator                                                                                                                                                  |
| Operator          | `/api/admin/*`, `/api/monitor/*`                                                                                                                                                                    | `/api/admin/*` only when `ADMIN_TOKEN` is set ([ADR 0013](../adr/0013-operator-tools-and-idle-houses.md)); `/api/monitor/*` only behind Cloudflare Access                          |
| Tests only        | `/api/e2e/*`                                                                                                                                                                                        | a fake push service and old maps, only with the test settings `E2E_*`                                                                                                              |

The method and permission of each route are in [`apps/worker/README.md`](../../apps/worker/README.md#routes). Every secret and binding is in [`docs/configuration.en.md`](../configuration.en.md).

## House and table WebSockets

The Worker checks the cookie and the membership first, then forwards the WebSocket to the DO with identity headers that the Worker sets itself (`x-tw-uid`, `x-tw-name`, `x-tw-look` and others).
The Worker always deletes any `x-tw-*` header that came from the browser first, so the DO can trust these headers and never trusts an id inside a message.

**House WebSocket** (`/api/houses/:id/ws` to `SpaceDO`)

- Every JSON message has `v: 1` and a `t`, is checked with `SpaceClientSchema` from `packages/protocol`, and is at most 16 KiB. Authorized SFU negotiations allow up to 256 KiB. The prefix of `t` names the subject, such as `mt.` for the meeting room, `tk.` for task boards, `cal` for the calendar, `area.` for areas and `music.` for music.
- What is sent often also has a binary form: movement, pen strokes, throws and emotes.
- Movement is a 6-byte binary frame (`encodeMove`), which `SpaceDO` relays as an 8-byte frame (`encodeRelay`) only to people in the same area within 640 px. With 12 or more connections it groups up to 49 relays per frame over a 24 ms window for clients that request `batch=1`.
- [Socket limits](../../apps/worker/src/space-rate.ts) allow 20 ordinary messages per second. Pen and `rtc` share a separate counter, checked against 80 for pen and 240 for `rtc`. Movement permits up to 10 moves per rolling second and three per rolling 200 ms.
- The client sends the text `ping` every `PING_MS`, and the DO answers `pong` automatically without waking up (`setWebSocketAutoResponse`).
- The client adds `?tab=<id>` so that a new socket from the same tab replaces its stale one. `?dev=<id>` names the device: an account is in a house from one device and one tab at a time (a second device or tab is asked before it takes over). A house accepts at most 50 sockets.

**Table WebSocket** (`/api/houses/:id/tables/:table/ws` to `TableDO` or `DummyDO`)

- Messages are checked with a schema that combines the core table messages (`@tangwong/game-sdk`) with that game's own messages, and are at most 4 KB. A client that asks for `bin=1` may send them as binary frames.
- A table accepts at most 24 connections. People who are not seated are spectators.
- Everyone receives a `state` that went through the game's `view(state, playerId)`, so nobody sees other players' cards, the deck order or the salt.

## Web client

The client is in `apps/web/src` and is split by purpose.

| Folder     | Purpose                                                                                                                                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/`     | logic without UI: `api.ts` (HTTP), `house.ts` (house WebSocket), `table.ts` (table WebSocket), `rtc.ts` (WebRTC mesh), `sfu.ts` (Realtime SFU), `media.ts`, `push.ts`, `music.ts`, `tasks.ts` (task boards), `store.ts` (signals) |
| `world/`   | the map engine: walking, collisions, camera, hearing range, seats, poses, automatic doors, the way into an area, cars, fight mode and painting the built rooms. `office-*.ts` is the 3D office                                    |
| `art/`     | art data and drawing: the catalogs of the LimeZu art (`chars.json`, `decor.json`, `rooms.json`) and the parts drawn in code, such as icons and sound effects                                                                      |
| `ui/`      | Preact screens. `tasks/` holds the task boards and `team/` the team rooms                                                                                                                                                         |
| `games/`   | each game's screen and the shared kit (`games/kit`)                                                                                                                                                                               |
| `modules/` | features with one entry point and their own styles, made with `pnpm module` ([guide](../modules.md))                                                                                                                              |

The first page holds little more than the sign-in and the list of houses. The house, every game, the task boards, the 3D office and most windows are separate chunks that the browser fetches when they are needed. CI fails when a part grows past its limit. How to load a part on demand, and every limit, is in the [web client README](../../apps/web/README.md#code-that-loads-on-demand).

An open tab can be older than the site. The page compares `/build.json` with its own build number and offers a new version instead of reloading by itself while somebody is in a house.

Tiles, furniture and characters come from LimeZu art packs used under a purchased licence. These images are not in this repository; `pnpm art` copies them in from the private repository `biggo-analytics/tangwong-art`.
Some parts are drawn in code, such as the interface icons, the boards of the board games and some pictures of the spy game. See [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md) and [`docs/art.en.md`](../art.en.md).

**Voice, video and screen sharing** use WebRTC mesh by default.

- With [Realtime SFU](../adr/0024-realtime-sfu.md) configured, house calls and room-wide meetings with nine or more participants send one copy of each track per publisher. SpaceDO authorizes members over the house WebSocket and calls the Cloudflare API on their behalf. Failed connections fall back to mesh.
- Direct signalling (offer, answer, ICE candidates) travels as `rtc` messages over the house WebSocket.
- The ICE servers come from `GET /api/houses/:id/ice`: Cloudflare STUN always, and Cloudflare Realtime TURN when `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` are set.
- Outside private zones, two people hear each other when they are inside each other's voice circle. A person picks its size: 40, 72, 112 or 160 px. The smallest one connects only with the one person nearest to them.
- In a private zone (the whisper room, a meeting room and built rooms) people hear only those in the same zone. In a built room that is set to nearby voices the circle counts as well. An area beside the house works like the open: by the circle, and only among the people in it. The rule is in `apps/web/src/world/hearing.ts`.
- House calls, talk groups (at most eight people), one-to-one talks and people seated at the same game table connect at any distance.
- The client ignores offers from people it cannot hear, so nobody can listen in from across the house.
- "Near" chat uses the server's rule (`canHear` in [`spatial.ts`](../../apps/worker/src/spatial.ts)): at most 160 px apart, or inside the same private zone.

## Shared packages

| Package              | Purpose                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@tangwong/protocol` | the schema of every message (Valibot), binary frames, and the rules that server and client must share, such as built rooms, ready-made plans, areas, desks, the music queue, chip loans, task boards, leave requests, the calendar and team rooms; large parts have an entry point of their own; see [`packages/protocol/README.md`](../../packages/protocol/README.md) |
| `@tangwong/game-sdk` | the game module contract, core table messages, cards, RNG, SHA-256, commit–reveal and the conformance test kit                                                                                                                                                                                                                                                          |
| `@tangwong/game-*`   | one package per game: `pokdeng`, `dummy`, `xo`, `hos`, `chess`, `makruk`, `spy`, `stumps`; see [`docs/games`](../games/README.en.md)                                                                                                                                                                                                                                    |
| `@tangwong/games`    | the registry of installed games, and draw & guess                                                                                                                                                                                                                                                                                                                       |
| `@tangwong/meeting`  | the meeting room: daily standup, updates, agenda, action items, raised hands, the lock (pure functions), the layout of the meeting report and the list of technical words for transcripts                                                                                                                                                                               |

The room builder uses one set of rules in `packages/protocol/src/layout.ts` and `prefab.ts`.
The server uses them for the real check before saving; the client uses them to show a preview (ghost) before placing.
The house owner and members with the `build` permission may change the layout and paint land ([ADR 0049](../adr/0049-land-brush.en.md)), at most 20 changes per minute per person. Members with the `decor` permission place furniture.

Each house keeps the map version it was made with (`packages/protocol/src/map.ts`).

- `v3` is what a new house gets: only the ready-made plan its owner picked, on empty land ([ADR 0047](../adr/0047-new-house-plan.en.md), [ADR 0048](../adr/0048-houses-without-base.en.md)).
- `v2` is a house with the small first floor that came before. A page from before the choice of plans still makes one.
- `v1` is every house from before map versions, with the built-in meeting room beside it.

An area beside a house is a map of its own with its own ground (`area-ground.ts`) and is not part of the layout of the house.

## Main flows

### Joining a house with an invite link

```mermaid
sequenceDiagram
  participant B as Friend (browser)
  participant W as Worker
  participant S as SpaceDO
  participant K as BankDO
  B->>W: POST /api/me {name, look}
  W-->>B: Set-Cookie tw_session (HMAC, valid 1 year)
  B->>W: GET /api/houses/:id
  W-->>B: 403 not_member
  B->>W: POST /api/houses/:id/join {invite}
  W->>W: check the invite's signature and expiry (1 to 30 days)
  W->>S: enter(profile, batch of the link)
  S->>S: refuse a link made before somebody was last removed
  W->>K: open(uid) grants START_CHIPS
  B->>W: WebSocket /api/houses/:id/ws?tab=... (Origin must match)
  W->>S: forward with x-tw-uid, x-tw-name, x-tw-look set by the Worker
  S-->>B: welcome {peers, chat, channels, dms, decor, areas, layout, map, desks, notes, events, tables, meet, music, ...}
```

The Worker also notes the house in the person's own list (the `homes:*` objects of `AccountDO`), so that it shows up on their other devices. The list alone gives no access: `SpaceDO` decides who is a member.

### Entering an area beside a house ([ADR 0053](../adr/0053-house-areas.en.md))

The owner can add one area next to the house, such as a garden or a park. It is a map of its own with its own furniture. People walk through a door in the wall of the house, and the screen goes dark while the map changes.
A person in an area has the zone `rm` followed by 500,000,000 plus the id of the area. A page from before areas takes it for a private room, so it does not play the voices of people in there.

```mermaid
sequenceDiagram
  participant A as Ton (at the door)
  participant S as SpaceDO
  participant B as Everybody else
  A->>A: stand in the doorway, the screen goes dark
  A->>S: area.go {id}
  alt the area is there
    S->>S: free the desk and the car, leave the meeting room, set the zone
    S-->>A: area.in {id, decor, at} (its furniture and where people stand)
    S-->>B: state {sid, zone}
    A->>A: draw the new map, stand inside its door, the screen gets light
    A->>S: movement
    S-->>B: movement, only to people in the same area
  else it was deleted
    S-->>A: error no_area
    A->>A: stay on the old map with a message
  end
```

The code of the doors (`world/area-door.ts`) loads only in a house that has an area. Going home is the same message with `id: 0`.

### Sit, deal, cut and settle (Pok Deng)

```mermaid
sequenceDiagram
  participant P as Player
  participant T as TableDO
  participant B as BankDO
  participant S as SpaceDO
  P->>T: sit {seat}
  T->>B: buyIn (moves chips from the uid to the table's escrow account)
  T-->>P: state (the view for that player only)
  T->>S: tableUpdate (who sits, the rules and the phase)
  P->>T: start
  T->>T: shuffle with a crypto RNG and commit = SHA-256(preDeck|salt)
  P->>T: cut {at} or reshuffle (a bot cuts through the alarm)
  loop each player's turn
    P->>T: draw or stand (or the alarm on timeout, or a bot)
  end
  T->>T: settle (gains and losses sum to zero, never more than the chips held) and reveal preDeck, salt, cut
  T->>B: recordRound (league stats)
  T-->>P: state (results and the data to verify the deal)
  P->>T: leave
  T->>B: cashOut (escrow back to the player)
```

### Meeting room ([ADR 0016](../adr/0016-meeting-room.md))

The meeting room is a private zone of the house; it has no DO of its own. The zone is either the original meeting room (`meet`, in houses on map `v1`) or a built room set as a meeting room (`rm<id>`).
Voice, camera and screen tracks use mesh by default, or the configured SFU for eligible room-wide meetings with at least nine participants. What must be kept (standup, updates, agenda, action items, raised hands, the lock) is a pure reducer in `@tangwong/meeting` that `SpaceDO` stores and broadcasts.
The meeting chat and the meeting whiteboard reach only the people in the room.

```mermaid
sequenceDiagram
  participant A as Ton (in the room)
  participant S as SpaceDO
  participant B as Praew (in the room)
  participant C as Boy (outside)
  A->>S: state {zone: meet}
  B->>S: state {zone: meet}
  A-->>B: P2P voice and video (calls only between people in the same zone)
  C->>S: mt.update {yesterday, today, blockers} (allowed from outside)
  S-->>A: mt (meet view)
  S-->>B: mt (meet view)
  S-->>C: mt (meet view)
  A->>S: mt.start {shuffle, secs}
  S->>S: meetApply(start, present = people in the zone, inRoom = true)
  S-->>C: mt (everyone in the house sees the speaking order)
  B->>S: mt.stroke
  S-->>A: mt.stroke (people in the room only)
  C->>S: mt.next
  S-->>C: error mt_not_in_room
```

### From speech to text ([ADR 0030](../adr/0030-meeting-speech.md), [ADR 0044](../adr/0044-gpu-speech.en.md))

The [transcript feature](office-brief.en.md) is separate from WebRTC. The Worker advertises it only with the `SPEECH` binding and a deployment tag, so it is never on in local development. On an enabled site an open meeting mic starts transcription.

1. The page cuts the speech of its own microphone into short clips. Cloud mode sends PCM to `POST /api/houses/:id/meeting-speech`. On-device mode sends recognized text to the same address.
2. `SpaceDO` checks the live tab, speaker and room. The [public Worker’s Rust functions](../../apps/worker/rust/src/speech.rs) receive only numeric values for size, timing and quota checks.
3. The clip goes through the `SPEECH` binding to the private Worker [`tangwong-speech`](../../apps/speech/gateway.mjs). It asks the private GPU host first. When that host is not set up, busy or silent, a container with the [Paxa model](../../apps/speech/worker.mjs) takes the clip. A page from before the GPU host always uses the container, because its text names only that service.
4. `SpaceDO` checks tab, speaker and room again, saves the text and sends it to that room only (`mt.speech`). It never stores the sound. Room participants can read up to 90 days of transcript history.

The container loads a [separate Rust/Wasm converter](../../apps/speech/pcm.rs) with no host imports. It converts 16 kHz mono PCM16LE clips of 100 ms to 10 s to Float32. The [Node adapter](../../apps/speech/pcm.mjs) copies the result into a new array for Paxa and clears the used input and output buffers before inference. The container runs without Internet access.

The transcript has two uses beyond reading it. Both go to the GPU host through the same private Worker (`/summarize`), and neither works without that host.

- A **report for Slack**, sorted by speaker ([ADR 0046](../adr/0046-speaker-recaps.en.md)). A person checks and edits the draft and sends it. The secret `SLACK_STANDUP` decides which meeting room may send, and to which channel.
- **Changes for a task board**, described next.

### From a meeting to a task board ([ADR 0051](../adr/0051-meeting-to-boards.en.md))

A member of a task board can link it to the meeting room they are in. The requests go over HTTP (`POST /api/houses/:id/meet-plan`), because a plan is larger than a WebSocket message. The socket only says that something changed.

```mermaid
sequenceDiagram
  participant P as Person in the room
  participant S as SpaceDO
  participant G as tangwong-speech
  participant H as Private GPU host
  participant B as People with the board open
  P->>S: meet-plan {action: link, room, board, mode}
  P->>S: speech, kept as text
  Note over S: 45 seconds after a Daily round, 2 minutes after the room is empty, or when a person asks
  S->>S: the alarm starts a plan of the speech it has not read yet
  loop each part of the transcript
    S->>G: POST /summarize {format: tasks, clips, people, cards}
    G->>H: the same request
    H-->>G: proposed changes
    G-->>S: proposed changes, after a check of their form
    S->>S: check each one against the words and the cards, then store it
  end
  opt mode auto
    S->>S: put the certain ones on the board
    S-->>B: tk messages, as for any other change
  end
  S-->>P: mt.plan (there is something new)
  P->>S: meet-plan {action: get}, then apply or undo
  S-->>B: tk messages
```

- **The model only proposes.** It gets passages, people and cards as numbers with names and titles. `meet-plan-check.ts` and its helpers drop or question every line that the cited words do not carry. A line that is not certain waits for a person.
- **Two modes.** **ลงบอร์ดให้เลย** (put it on the board) applies the certain lines, and only an admin of the board can choose it. **ให้ฉันตรวจก่อน** (let me check first) applies nothing by itself.
- **Every step is stored**, so a house that sleeps or restarts in between carries on. When the GPU host is busy or away, the alarm tries again five times within about 45 minutes.
- **Who may read a plan**: members of the board who were in the meeting or are in the room now. It is kept for 30 days.

### Task boards ([ADR 0038](../adr/0038-task-boards.en.md), [ADR 0050](../adr/0050-agile-boards.en.md))

The boards live in `SpaceDO` in tables that start with `tk_`, and they use the house WebSocket.

1. The page opens a board with `tk.open` and gets everything on it in one answer (`tk.board`).
2. Every change is one message, such as `tk.card.move`. `SpaceDO` checks who may do it, stores it and runs the automatic rules of the board.
3. The changed cards and lists go only to pages that have the board open and whose person may see it. A card that is mirrored on another board shows nothing to people who may not see its own board ([ADR 0052](../adr/0052-mirror-cards.en.md)).
4. A page that lost its connection opens the board again. There is no log to replay.

Due dates, reminders, repeating cards and rules with a time run on the alarm of the house. Attachments are in `FileDO`, see [Sharing files](#sharing-files-adr-0009).

### Leave requests ([ADR 0043](../adr/0043-leave-requests.en.md), [ADR 0056](../adr/0056-leave-flow.en.md))

The tables start with `lv_`. Every action is the message `lv` with an `op`, and `SpaceDO` answers with the state that this one person may see.

```mermaid
stateDiagram-v2
  state "waiting (a step at a time)" as wait
  state "sent back" as back
  state "asks to cancel" as undo
  [*] --> wait: ask
  [*] --> approved: a type without approval
  wait --> wait: yes, next step
  wait --> approved: yes, last step
  wait --> refused: no
  wait --> back: change this, please
  back --> wait: changed, from the first step
  wait --> cancelled: taken back
  back --> cancelled: taken back
  approved --> cancelled: taken back before it begins
  approved --> undo: taken back after it began
  undo --> cancelled: the last approver agrees
  undo --> approved: kept
```

1. The form shows the counted days and the way of the request with the TypeScript rules in `packages/protocol/src/leave.ts`. `SpaceDO` counts and decides again with the same rules in Rust (`leave.rs`).
2. Request, history (`lv_log`), bell notice and the next reminder are written in one transaction. The card in the chat room, push and the mail follow.
3. The alarm of the house reminds whoever a request waits for on working mornings, and asks the owner too when the house wants that.
4. A document is uploaded first and named by the request afterwards. For every download the Worker asks the house whether this person may read the reason.

### The calendar ([ADR 0057](../adr/0057-house-calendar.en.md), [ADR 0058](../adr/0058-calendar-leave-teams.en.md))

The calendar keeps appointments and important dates in tables that start with `cal_`. Everything else it shows is read where it lives, each time somebody looks.

```mermaid
flowchart LR
  subgraph SP["SpaceDO"]
    OWN["cal_* · appointments, important dates"]
    MEET["standups, booked rooms"]
    PLAN["plans to meet"]
    TASK["tk_* · cards, projects, sprints"]
    LV["lv_* · leave, holidays"]
    TEAM["team_* · appointments, tasks, leave and Trello cards of team rooms"]
    CAL["HouseCalendar"]
    OWN --> CAL
    MEET --> CAL
    PLAN --> CAL
    TASK -->|"boards this person may open"| CAL
    LV -->|"name and days"| CAL
    TEAM -->|"rooms this person may open"| CAL
  end
  CAL -->|"cal, cal.off"| PAGE["A member's page"]
  CAL -->|"bell, push, mail"| GUEST["Guests"]
  CAL -->|".ics at a secret address"| OTHER["Google, Apple, Outlook"]
```

1. The page sends `cal` with the action `view` and two days, and gets one answer with what this person may see between them. In `also` it names the newer kinds of entries that it can show, and an older page that does not gets only the first ones. Making, changing, answering and searching for a time are other actions of the same message.
2. `SpaceDO` works out the days of what repeats, free times and taken rooms in Rust (`calendar.rs`). The page has part of the same code as the module `agenda`, for the preview in the form and for entries that overlap.
3. After a change every page that has looked gets `cal.moved` once, and asks again when it still shows the calendar. The bell of a person comes in `cal.notices`.
4. Every open page is told the holidays and who is away, today and for the seven days after it, in `cal.off`: on connecting, and when that changes. `calendar-off.ts` makes the message for each person, Rust (`leave/away.rs`) works out the times, and the page only compares them with the clock.
5. Opening the calendar, or coming back to it, reads the Trello boards of the rooms that this person may open again when that was more than 15 seconds ago. The answer does not wait for them: `cal.moved` follows when something has changed.
6. Reminders and the list of the day at 07:30 run on the alarm of the house.
7. Another calendar program cannot sign in, so it reads `/api/cal/:id/:file` with a secret in the name of the file. The Worker limits the requests, and `SpaceDO` looks for the person that the secret belongs to. The address starts with `FEED_ORIGIN`.

### Team rooms and GitHub cards ([ADR 0037](../adr/0037-team-connections.en.md), [ADR 0040](../adr/0040-github-chat-rooms.en.md))

A meeting room can have a team room with data from GitHub and Trello. Its admin connects them, or the operator does it with `TEAM_INTEGRATIONS`. `SpaceDO` keeps a snapshot of the data and never sends a token to a page.

GitHub sends the events of all houses to one address, `/api/team/hooks/github-app`. The Worker checks the signature, asks `DirectoryDO` which houses follow that repository, and calls each `SpaceDO`. The house marks its team rooms for a new fetch and posts a card in the chat rooms that follow the repository.

### Chip loans ([ADR 0020](../adr/0020-chip-loans.md))

The lender offers, and the borrower must accept before any chips move. Every chip movement is a ledger entry with its own key, so a retry never moves chips twice.
The other person receives a `loan` message on the house WebSocket. If they do not have the house open and turned notifications on, they get a Web Push instead.

```mermaid
sequenceDiagram
  participant A as Ton (lender)
  participant W as Worker
  participant K as BankDO
  participant S as SpaceDO
  participant B as Praew (borrower)
  A->>W: POST /api/houses/:id/loans {to, amount, days, key}
  W->>S: access(to)
  W->>K: offerLoan (checks balance, limits and open offers) no chips move yet
  W->>S: loanNotice(Praew, offer)
  S-->>B: loan {ev: offer} or a Web Push
  B->>W: POST /api/houses/:id/loans/:loan/accept
  W->>S: access(Ton) (is the lender still in the house?)
  W->>K: acceptLoan ledger entry loan:id (Ton down, Praew up) and the due date starts
  W->>S: loanNotice(Ton, accept)
  B->>W: POST /api/houses/:id/loans/:loan/repay {amount, key}
  W->>K: repay ledger entry rp:id:key (a retry takes effect once)
  W->>S: loanNotice(Ton, repay)
  A->>W: POST /api/houses/:id/loans/:loan/nudge (once every 24 hours)
  W->>S: loanNotice(Praew, nudge)
```

### Sharing files ([ADR 0009](../adr/0009-files-in-durable-objects.md))

Files are stored in the SQLite storage of `FileDO`, not in R2. A file is at most 10 MB and is stored as 1 MB rows, because a SQLite row in a DO is limited to 2 MB.
Two totals can be full. A house has a quota: `HOUSE_FILE_QUOTA` (shown as 10 GB), or the storage of its plan when plans are on. The files of all houses together stop at 4 GB (`SITE_FILE_STOP`), which `DirectoryDO` counts. When one of them is full, uploads are refused; the system never deletes old files on its own.

```mermaid
sequenceDiagram
  participant B as Member
  participant W as Worker
  participant S as SpaceDO
  participant D as DirectoryDO
  participant F as FileDO
  B->>W: POST /api/houses/:id/files?name=...&type=...&ch=... (application/octet-stream)
  W->>S: access(uid), canShareFile(uid, target) for room or thread uploads
  W->>D: reserveFileSpace (is there room in the whole site?)
  W->>F: put (checks size and quota, cuts into 1 MB chunks)
  W->>D: setFileUsage (what the house holds now)
  W->>S: shareFile (recheck access and destination before posting)
  S-->>B: chat {msg} only to people who see that room
  B->>W: GET /api/houses/:id/files/:fid
  W->>S: access(uid, {files: true})
  W->>F: get(fid, rooms, metadataOnly)
  W-->>B: raster images show inline, any other type is an attachment (CSP sandbox)
```

Attachments of task cards take the same way through `POST /api/houses/:id/task-files`. `SpaceDO` first reserves the attachment and decides by the board who may read it. A video may be 25 MB, any other file 10 MB, and all attachments of a house together 2 GB ([ADR 0041](../adr/0041-task-attachments.en.md)).

### Notifications with Web Push ([ADR 0019](../adr/0019-web-push.md))

The Worker encrypts messages per RFC 8291 and signs them per RFC 8292 (VAPID) with WebCrypto itself; the code is in `apps/worker/src/push.ts`.
A house sends only to known push services (`PUSH_HOSTS`). Messages in the same conversation that arrive within 3 minutes are combined into one notification, and people who have the house open get no chat push.
A call, a knock and an invitation go to the devices of a person even while they are in the house on another one ([ADR 0045](../adr/0045-calls-to-people-away.en.md)). Each person chooses in the app which kinds they want.

```mermaid
sequenceDiagram
  participant B as Member's browser
  participant W as Worker
  participant S as SpaceDO
  participant P as Push service
  B->>W: GET /api/houses/:id/push
  W-->>B: {on, key} (public key derived from VAPID_PRIVATE_KEY)
  B->>B: pushManager.subscribe(key)
  B->>W: POST /api/houses/:id/push {endpoint, keys}
  W->>S: pushSubscribe (checks the endpoint's host)
  Note over S: the member does not have the house open
  S->>S: a private message, a mention, a thread reply, a call, a task, a chip loan, a game night or the daily standup
  S->>P: POST endpoint (aes128gcm + VAPID JWT)
  P-->>B: push
  B->>B: the service worker shows a notification (the same tag replaces the earlier one)
```

The Android app cannot receive Web Push in its web view, so it registers a token of Firebase Cloud Messaging at the same address, and `SpaceDO` sends to it through `fcm.ts`. This message is not encrypted from end to end. For that reason it holds only the name of the house, a general line and the page to open, never what was written.

### Notices by e-mail ([ADR 0055](../adr/0055-notices-by-email.en.md))

A house, the report box or the Worker writes a notice for a uid. The mail office is the only part that knows an address.

```mermaid
sequenceDiagram
  participant S as SpaceDO
  participant M as MailOffice (AccountDO "mail")
  participant R as Rust
  participant C as Cloudflare Email Service
  S->>S: write the notice in the same transaction as what it tells about
  S->>M: mailPost(house, notices), again by the alarm until it is taken
  M->>M: address, topic and house switched on? id not seen before?
  Note over M: a notice with a thread waits 20 s, a newer one takes its place
  M->>M: alarm: look at the switches again, count the day
  M->>R: tagged fields
  R-->>M: HTML and plain text
  M->>C: send (EMAIL binding, from noreply@)
  C-->>M: sent, or a code: busy, limit reached, not set up, address refused
```

### Linking a LINE group ([ADR 0011](../adr/0011-optional-sign-in-and-line-bot.md))

```mermaid
sequenceDiagram
  participant M as House owner
  participant W as Worker
  participant A as AccountDO
  participant L as LINE Messaging API
  participant S as SpaceDO
  M->>W: POST /api/houses/:id/line/link
  W->>A: newLineCode(house) (valid 30 minutes)
  W-->>M: {code}
  Note over L: a member types ตั้งวง and the code in the LINE group that has the bot
  L->>W: POST /api/line/webhook (x-line-signature)
  W->>W: check the HMAC-SHA256 with the channel secret
  W->>A: useLineCode(code) (single use)
  W->>S: setLineGroup(groupId)
  W->>L: reply to confirm the link
  S->>L: push at once when a new game night is scheduled
  S->>L: push a reminder 30 minutes before it starts (through the alarm)
```

### Signing in with a provider's account ([ADR 0011](../adr/0011-optional-sign-in-and-line-bot.md), [ADR 0021](../adr/0021-more-sign-in-providers.md))

Signing in is optional. It lets people open the same account on several devices. The Worker never stores the provider's id itself, only an HMAC of it. Beside it, it keeps the name of that account, and for Google the e-mail address, so that the person can tell their linked accounts apart. Nobody else sees them.
There are two kinds of provider. LINE, Google and Microsoft use OpenID Connect: the token endpoint returns an ID token that names the person.
Facebook, Discord and GitHub use plain OAuth 2.0: the Worker calls the provider's profile API once with the access token, then drops the token.
PKCE is used with LINE, Google, Microsoft and GitHub. Each provider's settings are in `CONF` in `apps/worker/src/oauth.ts`.

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Worker
  participant P as Provider
  participant A as AccountDO
  B->>W: GET /api/auth/:provider/start?next=...
  W-->>B: 302 to the login page + tw_oauth cookie (state, nonce, PKCE verifier, signed, valid 10 minutes)
  Note over W,B: the nonce is sent only to OIDC providers, the code_challenge only to providers that use PKCE
  B->>P: log in and consent
  P-->>B: 302 back to /api/auth/:provider/callback?code=...&state=...
  B->>W: callback with the tw_oauth cookie
  W->>P: exchange the code for tokens (with the code_verifier when PKCE is used)
  alt OpenID Connect: LINE, Google, Microsoft
    W->>W: check iss, aud, exp and nonce of the ID token
  else OAuth 2.0: Facebook, Discord, GitHub
    W->>P: GET the profile once with the access token (id and display name)
    W->>W: drop the access token, never store it
  end
  W->>A: resolve(key = HMAC of provider and sub)
  A-->>W: existing account, linked to the guest on this device, or a new account
  W-->>B: new Set-Cookie tw_session and 302 to next?login=...
```

The native apps for Mac, iPhone, Android and Windows sign in through the browser of the system, which has other cookies than the app (`apple-auth.ts`, used by all of them).

1. The app sends a challenge to `POST /api/apple/start` and gets a path that works once.
2. It opens that path in the browser, and the flow above runs there.
3. At the end the Worker sends the browser back to the app through the app's own address scheme, with a code instead of a cookie.
4. The app sends the code and the verifier of its challenge to `POST /api/apple/finish` and gets the `tw_session` cookie.

The path and the code each work once and for 90 seconds. `AccountDO` holds what they stand for in encrypted form only.

### Letting an AI app read a house ([ADR 0036](../adr/0036-mcp-read-only.en.md))

An AI app that speaks MCP (Model Context Protocol) can read a house on behalf of one member. No tool writes. A house allows it only after its owner or a co-owner has turned it on.

1. The app finds the addresses under `/.well-known/*` and registers itself at `/oauth/register`.
2. `/oauth/authorize` leads the person to the page `/connect`, where they sign in, choose the houses and agree.
3. The app exchanges the code at `/oauth/token` with PKCE. An access token lasts 1 hour, a refresh token 30 days, and every use of it gives a new one.
4. For every call to `/mcp` the house checks again that the person is a member, that reading is still allowed, and that the person may see that room.

`AccountDO` keeps hashes of the tokens and a log for 90 days: who used which tool on which house and when, never what was read.

### Deleting a house and erasing personal data ([ADR 0012](../adr/0012-privacy-notice-and-erasure.md), [ADR 0013](../adr/0013-operator-tools-and-idle-houses.md))

The house owner can delete a house by typing its name to confirm. The operator can delete one through `/api/admin`. Both use the same `eraseHouse` in `SpaceDO`.
Houses that nobody visits for a long time are never deleted automatically. `SpaceDO` records its last use in `DirectoryDO` at most every 6 hours, so the operator can list houses with the least recently used first.

```mermaid
sequenceDiagram
  participant O as House owner
  participant W as Worker
  participant S as SpaceDO
  participant T as Every TableDO
  participant A as AccountDO
  participant K as BankDO
  participant F as FileDO
  participant D as DirectoryDO
  O->>W: POST /api/houses/:id/delete {name}
  W->>S: destroy(uid, name) (the name must match)
  S->>T: wipe()
  S->>A: mcpLeave (AI apps lose the house)
  S->>K: wipe()
  S->>F: wipe()
  S->>D: teamBindings (GitHub repositories), setFileUsage
  S->>S: send deleted, close every WebSocket and delete the storage
  S->>D: remove(id)
```

A member who is not the owner calls `POST /api/houses/:id/forget-me` to leave the house and erase what they wrote.
The Worker erases their data in `SpaceDO`, their files in `FileDO`, their league rows in `BankDO`, their chat at every table (`forgetAtTables`) and the log of their AI apps for this house (`eraseHouseData` in `erase-houses.ts`).
To delete a whole account, the page first calls `/api/me/erase-houses`, which does the same for one house at a time from the person's own list, including houses they left. Then `/api/me/delete` removes the linked sign-ins, the saved profile and the reports they sent, and signs the account out everywhere.

## Design principles

- **Games are pure modules** in `packages/game-<id>`: a reducer takes `(state, action, {rng, now})` and returns a new state or a rejection. One host (`TableDO`) runs every game. See [ADR 0015](../adr/0015-game-modules.md).
- **A client sees only its own view**: the game's `view(state, playerId)` is the only thing a table sends out. Tests check that other players' cards, the deck order and the salt never leak.
- **DOs are event-driven only**: WebSocket Hibernation and alarms, no `setInterval` and no tick loop, so a DO sleeps when it has nothing to do. `SpaceDO` has one alarm for everything that waits: draw & guess, game-night reminders, messages and reminders set for later, push, calls, desks, due dates and rules on the task boards, attachments to delete or copy, plans from a meeting, transcripts and logs that expire, team rooms, polls, the plan of the house, saving the music position, writing usage counts and dropping stale sockets. The alarm is set for the earliest of these jobs, not for a fixed interval, so every job needs its time in `scheduleAlarm()`. The task boards ask for a time when a date or a rule changes. After any other change on a board, the due dates are checked again within 30 seconds.
- **Check inbound messages**. The host enforces size and rate limits. Valibot checks JSON and decoded table messages. The [binary codecs](../../apps/worker/src/wire.ts) enforce the house frame formats.
- **Identity comes only from the Worker**: a DO uses the uid from the headers the Worker set, never an id inside a message.
- **Every chip movement is a double-entry ledger entry** with an idempotency key, and chips have no monetary value. See [ADR 0004](../adr/0004-chip-escrow.md).
- **A page asks for its chips when they change**: after a ledger entry, `BankDO` tells the house which people it moved chips for, and `SpaceDO` sends their open pages a `chips` message without the amount. A visible page still asks every 5 minutes in case a message was lost, and every 30 seconds while the house WebSocket is down or the server is an older one.
- **What an AI model writes is a proposal**: the report for Slack is always sent by a person, and changes for a task board are checked against the transcript before any of them is applied. A model never gets the id of a person, a house or a card.
- **The client keeps logic apart from UI**: `lib/` and `world/` are covered by unit tests (with a fake WebSocket), `ui/` by Playwright. `node scripts/architecture.mjs` checks that `lib/` never imports a screen and that packages never import an app.
- **Deploys are safe**: older data in a DO must stay readable (the `SpaceDO` migrations are append-only), and an old client left open must not break when the server sends a new message.
