> [ภาษาไทย](architecture.md) · English

# TangWong architecture

> Updated 2026-12-24 · Checked against the code in `apps/worker/src`, `apps/worker/rust`, `apps/worker/wrangler.jsonc`, `apps/web/src` and `packages/`
> For numbers that may change, such as sizes, times and limits, the source file referenced is the authority.

This document explains which parts make up TangWong, how they talk to each other, and where data is stored.
It is written for people who are about to change the server or the client for the first time.
Tools and versions are listed in [`tech-stack.en.md`](tech-stack.en.md). The reasons behind each decision are in [`docs/adr`](../adr).

## Contents

- [Overview](#overview)
- [Rust in the Worker](#rust-in-the-worker)
- [Durable Objects](#durable-objects)
- [Worker and HTTP API](#worker-and-http-api)
- [House and table WebSockets](#house-and-table-websockets)
- [Web client](#web-client)
- [Shared packages](#shared-packages)
- [Main flows](#main-flows)
- [Design principles](#design-principles)

## Overview

TangWong is a PWA (Progressive Web App: a website that can be installed as an app) that runs entirely on Cloudflare. The main app has three parts. Its private speech service runs separately.

1. **Web client** (`apps/web`): written with Preact; it draws the pixel world on a Canvas 2D. Details are in [`apps/web/README.md`](../../apps/web/README.md).
2. **Worker** (`apps/worker`): a TypeScript Worker that serves `/api/*` with Hono, hosts seven Durable Object classes and calls the bundled Rust/Wasm module. Details are in [`apps/worker/README.md`](../../apps/worker/README.md).
3. **Shared packages** (`packages/*`): the protocol, the game rules and the meeting room. Both sides use the same code.

The page files (HTML, JS, CSS, images) are served directly by Workers Static Assets.
`wrangler.jsonc` sets `run_worker_first: ["/api/*"]`, so only requests under `/api/` run the Worker's code.
Any other path without a file gets `index.html` (`not_found_handling: single-page-application`), and the page's security headers come from `apps/web/public/_headers`.

```mermaid
flowchart LR
  subgraph Browser["Browser (PWA)"]
    UI["Preact UI + Canvas 2D world"]
    SW["Service worker"]
    RTC["WebRTC mesh / SFU"]
  end
  subgraph CF["Cloudflare"]
    AS["Static Assets<br/>apps/web/dist + _headers"]
    W["Worker (TypeScript + Hono)<br/>/api/*"]
    RS["Rust / Wasm<br/>In-process computation"]
    ASR["tangwong-speech Container<br/>Rust/Wasm PCM → Paxa"]
    LIM["Rate limit binding<br/>LIMITER"]
    subgraph DOS["Durable Objects (SQLite)"]
      SP["SpaceDO<br/>one per house"]
      TB["TableDO / DummyDO<br/>one per table"]
      BK["BankDO<br/>one per house"]
      FD["FileDO<br/>one per house"]
      AC["AccountDO<br/>one for the whole site"]
      DR["DirectoryDO<br/>one for the whole site"]
    end
  end
  subgraph EXT["External services"]
    IDP["Sign-in providers<br/>LINE, Google, Facebook,<br/>Discord, Microsoft, GitHub"]
    LMA["LINE Messaging API"]
    PS["Browser push services<br/>FCM, Mozilla, Apple, Microsoft"]
    TURN["Cloudflare Realtime<br/>STUN / TURN"]
    YT["YouTube oEmbed<br/>and Data API"]
  end
  PEER["A friend's browser"]
  UI -->|"page, JS, CSS, images"| AS
  UI -->|"HTTPS JSON + tw_session cookie"| W
  UI -->|"house WebSocket and table WebSocket"| W
  W --> LIM
  W -.->|"local call"| RS
  DOS -.->|"local call"| RS
  SP -->|"SPEECH · PCM"| ASR
  W -->|"RPC + forwarded WebSocket"| SP
  W -->|"forwarded WebSocket + RPC"| TB
  W -->|"RPC"| BK
  W -->|"RPC"| FD
  W -->|"RPC"| AC
  W -->|"RPC"| DR
  TB -->|"buyIn, cashOut, recordRound"| BK
  TB -->|"tableUpdate"| SP
  SP -->|"configure, close, wipe, forget"| TB
  SP -->|"wipe when the house is deleted"| BK
  SP -->|"wipe when the house is deleted"| FD
  SP -->|"touch, remove"| DR
  W <-->|"OIDC or OAuth 2.0"| IDP
  LMA -->|"signed webhook"| W
  W -->|"reply"| LMA
  SP -->|"push: new games and reminders"| LMA
  SP -->|"Web Push, encrypted + VAPID"| PS
  PS -->|"push"| SW
  W -->|"TURN credentials"| TURN
  W -->|"song titles and search"| YT
  RTC <-.->|"signalling as house rtc messages"| SP
  RTC <==>|"9+"| SFU["Cloudflare Realtime SFU"]
  RTC <==>|"P2P voice, video, screen"| PEER
  RTC -.->|"STUN / TURN"| TURN
```

## Rust in the Worker

[TypeScript](../../apps/worker/src/index.ts) handles requests, identity, permissions, WebSockets, Durable Object storage, alarms and calls to external services. It invokes [Rust](../../apps/worker/rust/src/lib.rs) synchronously through [WebAssembly](../../apps/worker/src/wasm.ts) in the same isolate. The module ships with the Worker. It has no host imports, network endpoint or storage of its own.

- **House**. Rust computes movement limits, geometry, recipients and binary frame conversions. TypeScript classifies zones, selects the client’s protocol capabilities and queues the resulting frames.
- **Tables**. [The game adapters](../../apps/worker/src/games-rust.ts) use Rust for bot decisions across the eight games, legal moves in Thai checkers, Makruk and chess, and Dummy timeouts. TypeScript retains the reducers, the random source, saved state and each player’s view.
- **Meetings and teams**. Rust checks SFU routing and track limits, speech timing and quotas, Bangkok calendar periods, shared availability, task durations and automation conditions. TypeScript verifies room membership, owns sessions and delivers notifications.
- **Storage and monitoring**. Rust computes quotas, ledger totals, time buckets and alert conditions. TypeScript keeps the transactions, idempotency checks and queries.

The adapter copies results out of the 64 KiB scratch buffer before another call or an `await`. This internal buffer leaves the [v1 protocol](../../packages/protocol/README.md) and saved records unchanged. See [ADR 0034](../adr/0034-rust-wasm.en.md) and [verification in CI](../testing.en.md).

[Monitoring](../../apps/worker/src/metrics.ts) groups anonymous counters into five-minute windows. [Incident detection](../../apps/worker/src/monitor-operations.ts) checks completed windows for HTTP errors and latency, high voice jitter and abnormal disconnects. It compares HTTP latency against the preceding hour. See the [operations guide](../operations.md) for how to interpret missing voice samples.

## Durable Objects

A Durable Object (DO) is an object on Cloudflare with its own state and exactly one instance per name. TangWong uses SQLite-backed DOs for every class.
The Worker calls DOs over RPC (calling the object's methods directly) and forwards WebSockets for the DO to accept itself.
The Worker passes `locationHint: 'apac'` (asking for the DO to be created in the Asia-Pacific region) when it reaches every class except `DirectoryDO`.

| Class         | Binding     | Instance name                               | What it stores                                                                                                                                                                                                                                  | File              |
| ------------- | ----------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `SpaceDO`     | `SPACE`     | the house id (10 characters)                | members and roles, presence, chat (chat rooms, private messages, threads), board, schedule, whiteboard, furniture, built rooms, desks, meeting rooms, music queue, draw & guess, Web Push subscriptions, the linked LINE group, table summaries | `space-do.ts`     |
| `TableDO`     | `TABLE`     | `<house>:<table>`, for example `abc…:pok-1` | game state, round history (replays), table chat                                                                                                                                                                                                 | `table-do.ts`     |
| `DummyDO`     | `DUMMY`     | `<house>:dum-<n>`                           | the same as `TableDO` in every way; used only for Dummy tables, so that tables made before game modules stay in their original namespace                                                                                                        | `dummy-do.ts`     |
| `BankDO`      | `BANK`      | the house id                                | double-entry chip ledger, daily salary, transfers, table escrow, league stats, chip loans                                                                                                                                                       | `bank-do.ts`      |
| `FileDO`      | `FILES`     | the house id                                | files shared in the house, stored in 1 MB chunks                                                                                                                                                                                                | `file-do.ts`      |
| `AccountDO`   | `ACCOUNTS`  | `accounts` (single)                         | linked sign-in identities (stored as HMACs), the latest profile of linked accounts, LINE group link codes                                                                                                                                       | `account-do.ts`   |
| `DirectoryDO` | `DIRECTORY` | `directory` (single)                        | the list of every house (id, name, created, last used), the daily music search quota                                                                                                                                                            | `directory-do.ts` |

The `migrations` in `wrangler.jsonc` add classes in order: `v1` creates `SpaceDO`, `TableDO`, `BankDO` · `v2` creates `FileDO`, `DummyDO`, `AccountDO` · `v3` creates `DirectoryDO`.
A migration cannot be rolled back, so a new DO needs an ADR and must be called out in the pull request.

Game tables go through `tableStub()` in `apps/worker/src/house-wipe.ts`, which picks the namespace: Dummy uses `DUMMY`, every other game uses `TABLE`.
A table id is `<prefix>-<n>` from the registry in `packages/games/src/registry.ts`, for example `pok-1`, `dum-1`, `xo-2`, `hos-1`, `chs-1`, `mkr-1`, `spy-1`, `stp-1`.

## Worker and HTTP API

`apps/worker/src/index.ts` mounts feature routers. `http.ts` applies the same checks to every `/api/*` route.

1. Reject invalid signing secrets and public test configurations with `500 server_misconfigured`.
2. Require an exact allowed origin for WebSocket upgrades. Check the origin of writes and reject cross-site writes without it.
3. Use JSON for normal writes, binary bodies for files, report images and PCM, and form data for the Slack shortcut.
4. Verify the signed `tw_session` cookie and reject unauthenticated uploads before reading their data.
5. Limit ordinary JSON to 8 KiB, LINE and team hooks to 64 KiB, PCM and standup reviews to 320,000 bytes, report images to 600,000 bytes and files to 10 MiB.
6. Set `nosniff` and a referrer policy on HTTP responses. Default to `no-store`. File downloads require private revalidation.

Most writes and WebSocket upgrades use `LIMITER` (30 requests per 60 seconds per user or IP and endpoint group).
`access.ts` provides `member(c)`, `member(c, { permission })` and `ownerOnly(c)`. SpaceDO checks a member's current role and requested permissions together.
The DO makes the finer checks with `can(uid, perm)`, for example that someone who is not the owner may remove only people whose permissions are within their own ([ADR 0023](../adr/0023-house-roles-and-permissions.md)).

| Group      | Path                                                                                                                                                                                                                                               | Notes                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Status     | `GET /api/health`, `GET /api/about`                                                                                                                                                                                                                | health reports the deployed version id and tag; about gives the app name and the contact shown on `/privacy`                 |
| Yourself   | `/api/me`, `/api/me/links`, `/api/me/delete`, `/api/logout`                                                                                                                                                                                        | create or edit a guest profile, list and unlink sign-ins, delete the account                                                 |
| Sign-in    | `/api/auth/providers`, `/api/auth/:provider/start`, `/api/auth/:provider/callback`                                                                                                                                                                 | LINE, Google, Microsoft with OIDC · Facebook, Discord, GitHub with OAuth 2.0 · each on when the client id and secret are set |
| House      | `/api/houses`, `/api/houses/:id` and `/theme`, `/join`, `/invite`, `/leave`, `/forget-me`, `/members/:uid/kick`, `/members/:uid/roles`, `/members/:uid/role`, `/roles`, `/roles/:rid`, `/roles/:rid/delete`, `/transfer`, `/delete`, `/ice`, `/ws` | `/roles` and its children are for the owner only; `/ice` gives the WebRTC ICE servers; `/ws` is the house WebSocket          |
| Meeting    | `POST /api/houses/:id/meeting-speech`                                                                                                                                                                                                              | PCM or recognized text from the speaker’s current meeting tab                                                                |
| Music      | `/api/houses/:id/music/lookup`, `/music/search`                                                                                                                                                                                                    | asks YouTube through the Worker; the queue itself lives in `SpaceDO`                                                         |
| Tables     | `/api/houses/:id/tables`, `/tables/:table`, `/tables/:table/delete`, `/tables/:table/ws`, `/tables/:table/rounds`                                                                                                                                  | table settings need the `tables` permission; `/ws` is the table WebSocket                                                    |
| Chips      | `/api/houses/:id/bank`, `/bank/salary`, `/bank/transfer`, `/league`, `/audit`                                                                                                                                                                      | `/audit` is for the house owner only                                                                                         |
| Chip loans | `/api/houses/:id/loans`, `/loans/:loan/accept`, `/cancel`, `/repay`, `/nudge`, `/forgive`                                                                                                                                                          | see [ADR 0020](../adr/0020-chip-loans.md)                                                                                    |
| LINE       | `/api/houses/:id/line`, `/line/link`, `/line/unlink`, `/api/line/webhook`                                                                                                                                                                          | the webhook checks the `x-line-signature` signature                                                                          |
| Web Push   | `/api/houses/:id/push`, `/push/delete`, `/push/test`                                                                                                                                                                                               | off until `VAPID_PRIVATE_KEY` is set                                                                                         |
| Files      | `/api/houses/:id/files`, `/files/:fid`, `/files/:fid/delete`                                                                                                                                                                                       | uploads are a binary body                                                                                                    |
| Operator   | `/api/admin/houses`, `/api/admin/houses/:id`, `/delete`, `/members/:uid/forget`, `/api/admin/accounts/:uid/forget`                                                                                                                                 | only when `ADMIN_TOKEN` is set; see [ADR 0013](../adr/0013-operator-tools-and-idle-houses.md)                                |
| Tests only | `/api/e2e/push/:box`                                                                                                                                                                                                                               | a fake push service, only when `E2E_FAKE_PUSH` is set                                                                        |

The method and permission of each route are in [`apps/worker/README.md`](../../apps/worker/README.md#routes). Every secret and binding is in [`docs/configuration.en.md`](../configuration.en.md).

## House and table WebSockets

The Worker checks the cookie and the membership first, then forwards the WebSocket to the DO with identity headers that the Worker sets itself (`x-tw-uid`, `x-tw-name`, `x-tw-look` and others).
The Worker always deletes any `x-tw-*` header that came from the browser first, so the DO can trust these headers and never trusts an id inside a message.

**House WebSocket** (`/api/houses/:id/ws` to `SpaceDO`)

- Every JSON message has `v: 1` and a `t`, is checked with `SpaceClientSchema` from `packages/protocol`, and is at most 16 KiB. Authorized SFU negotiations allow up to 256 KiB.
- Movement is a 6-byte binary frame (`encodeMove`), which `SpaceDO` relays as an 8-byte frame (`encodeRelay`) only to people within 640 px. With 12 or more connections it groups up to 49 relays per frame over a 24 ms window for clients that request `batch=1`.
- [Socket limits](../../apps/worker/src/space-rate.ts) allow 20 ordinary messages per second. Pen and `rtc` share a separate counter, checked against 80 for pen and 240 for `rtc`. Movement permits up to 10 moves per rolling second and three per rolling 200 ms.
- The client sends the text `ping` every `PING_MS`, and the DO answers `pong` automatically without waking up (`setWebSocketAutoResponse`).
- The client adds `?tab=<id>` so that a new socket from the same tab replaces its stale one. `?dev=<id>` names the device: an account is in a house from one device and one tab at a time (a second device or tab is asked before it takes over). A house accepts at most 50 sockets.

**Table WebSocket** (`/api/houses/:id/tables/:table/ws` to `TableDO` or `DummyDO`)

- Messages are checked with a schema that combines the core table messages (`@tangwong/game-sdk`) with that game's own messages, and are at most 4 KB.
- A table accepts at most 24 connections. People who are not seated are spectators.
- Everyone receives a `state` that went through the game's `view(state, playerId)`, so nobody sees other players' cards, the deck order or the salt.

## Web client

The client is in `apps/web/src` and is split by purpose.

| Folder   | Purpose                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/`   | logic without UI: `api.ts` (HTTP), `house.ts` (house WebSocket), `table.ts` (table WebSocket), `rtc.ts` (WebRTC mesh), `sfu.ts` (Realtime SFU), `media.ts`, `push.ts`, `music.ts`, `store.ts` (signals) |
| `world/` | the map engine: walking, collisions, camera, hearing range, seats, poses, automatic doors and painting the built rooms                                                                                  |
| `art/`   | art data and drawing: the catalogs of the LimeZu art (`chars.json`, `decor.json`, `rooms.json`) and the parts drawn in code, such as icons and sound effects                                            |
| `ui/`    | Preact screens                                                                                                                                                                                          |
| `games/` | each game's screen and the shared kit (`games/kit`)                                                                                                                                                     |

Tiles, furniture and characters come from LimeZu art packs used under a purchased licence. These images are not in this repository; `pnpm art` copies them in from the private repository `biggo-analytics/tangwong-art`.
Some parts are drawn in code, such as the interface icons, the lawn and some pictures of the spy game. See [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md) and [`docs/art.en.md`](../art.en.md).

**Voice, video and screen sharing** use WebRTC mesh by default.

- With [Realtime SFU](../adr/0024-realtime-sfu.md) configured, house calls and room-wide meetings with nine or more participants send one copy of each track per publisher. SpaceDO authorizes members over the house WebSocket and calls the Cloudflare API on their behalf. Failed connections fall back to mesh.
- Direct signalling (offer, answer, ICE candidates) travels as `rtc` messages over the house WebSocket.
- The ICE servers come from `GET /api/houses/:id/ice`: Cloudflare STUN always, and Cloudflare Realtime TURN when `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` are set.
- Outside private zones, two people hear each other when they are inside each other's voice circle. In a private zone (the whisper room, a meeting room and built rooms) people hear only those in the same zone. The rule is in `apps/web/src/world/hearing.ts`.
- House calls and talk groups connect people who are far apart. The eight-person limit applies to talk groups.
- The client ignores offers from people it cannot hear, so nobody can listen in from across the house.
- "Near" chat uses the server's rule (`canHear` in [`spatial.ts`](../../apps/worker/src/spatial.ts)): at most 160 px apart, or inside the same private zone.

## Shared packages

| Package              | Purpose                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@tangwong/protocol` | the schema of every message (Valibot), binary movement, and the rules that server and client must share, such as built rooms, ready-made rooms, desks, the music queue and chip loans; see [`packages/protocol/README.md`](../../packages/protocol/README.md) |
| `@tangwong/game-sdk` | the game module contract, core table messages, cards, RNG, SHA-256, commit–reveal and the conformance test kit                                                                                                                                                |
| `@tangwong/game-*`   | one package per game: `pokdeng`, `dummy`, `xo`, `hos`, `chess`, `makruk`, `spy`, `stumps`; see [`docs/games`](../games/README.en.md)                                                                                                                          |
| `@tangwong/games`    | the registry of installed games, and draw & guess                                                                                                                                                                                                             |
| `@tangwong/meeting`  | the meeting room: daily standup, updates, agenda, action items, raised hands, the lock (pure functions)                                                                                                                                                       |

The room builder uses one set of rules in `packages/protocol/src/layout.ts` and `prefab.ts`.
The server uses them for the real check before saving; the client uses them to show a preview (ghost) before placing.
The house owner and members with the `build` permission may change the layout, and members with the `decor` permission place furniture, at most 20 changes per minute per person.
Each house has a map version (`packages/protocol/src/map.ts`): houses made before map versions use `v1`, new houses use `v2`.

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
  W->>S: enter(profile, invited)
  W->>K: open(uid) grants START_CHIPS
  B->>W: WebSocket /api/houses/:id/ws?tab=... (Origin must match)
  W->>S: forward with x-tw-uid, x-tw-name, x-tw-look set by the Worker
  S-->>B: welcome {peers, chat, channels, dms, decor, layout, map, desks, notes, events, tables, meet, music, ...}
```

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

The [transcript feature](office-brief.en.md) is separate from WebRTC. The Worker advertises it only with the `SPEECH` binding and a deployment tag. On an enabled site an open meeting mic starts transcription. Cloud mode sends short PCM clips to the private [Paxa service](../../apps/speech/worker.mjs). On-device mode sends recognized text. The [public Worker’s Rust functions](../../apps/worker/rust/src/speech.rs) receive only numeric values for size, timing and quota checks. `SpaceDO` checks the live tab, speaker and room before processing and again before saving, then sends the text to that room only. Room participants can read up to 90 days of transcript history.

For cloud transcription, the private container loads a [separate Rust/Wasm converter](../../apps/speech/pcm.rs) with no host imports. It converts 16 kHz mono PCM16LE clips of 100 ms to 10 s to Float32. The [Node adapter](../../apps/speech/pcm.mjs) copies the result into a new array for Paxa and clears the used input and output buffers before inference. The container runs without Internet access.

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
A house has a total quota of `HOUSE_FILE_QUOTA` (shown as 10 GB). When it is full, uploads are refused; the system never deletes old files on its own.

```mermaid
sequenceDiagram
  participant B as Member
  participant W as Worker
  participant S as SpaceDO
  participant F as FileDO
  B->>W: POST /api/houses/:id/files?name=...&type=...&ch=... (application/octet-stream)
  W->>S: access(uid), canShareFile(uid, target) for room or thread uploads
  W->>F: put (checks size and quota, cuts into 1 MB chunks)
  W->>S: shareFile (recheck access and destination before posting)
  S-->>B: chat {msg} only to people who see that room
  B->>W: GET /api/houses/:id/files/:fid
  W->>S: access(uid, {files: true})
  W->>F: get(fid, rooms, metadataOnly)
  W-->>B: raster images show inline, any other type is an attachment (CSP sandbox)
```

### Notifications with Web Push ([ADR 0019](../adr/0019-web-push.md))

The Worker encrypts messages per RFC 8291 and signs them per RFC 8292 (VAPID) with WebCrypto itself; the code is in `apps/worker/src/push.ts`.
A house sends only to known push services (`PUSH_HOSTS`). Messages in the same conversation that arrive within 3 minutes are combined into one notification, and people who have the house open get no chat push.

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
  S->>S: a private message, a mention, a thread reply, a chip loan, a game night or the daily standup
  S->>P: POST endpoint (aes128gcm + VAPID JWT)
  P-->>B: push
  B->>B: the service worker shows a notification (the same tag replaces the earlier one)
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

Signing in is optional. It lets people open the same account on several devices. The Worker never stores the provider's id itself, only an HMAC of it.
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

### Deleting a house and erasing personal data ([ADR 0012](../adr/0012-privacy-notice-and-erasure.md), [ADR 0013](../adr/0013-operator-tools-and-idle-houses.md))

The house owner can delete a house by typing its name to confirm. The operator can delete one through `/api/admin`. Both use the same `eraseHouse` in `SpaceDO`.
Houses that nobody visits for a long time are never deleted automatically. `SpaceDO` records its last use in `DirectoryDO` at most every 6 hours, so the operator can list houses with the least recently used first.

```mermaid
sequenceDiagram
  participant O as House owner
  participant W as Worker
  participant S as SpaceDO
  participant T as Every TableDO
  participant K as BankDO
  participant F as FileDO
  participant D as DirectoryDO
  O->>W: POST /api/houses/:id/delete {name}
  W->>S: destroy(uid, name) (the name must match)
  S->>T: wipe()
  S->>K: wipe()
  S->>F: wipe()
  S->>S: send deleted, close every WebSocket and delete the storage
  S->>D: remove(id)
```

A member who is not the owner calls `POST /api/houses/:id/forget-me` to leave the house and erase what they wrote.
The Worker erases their data in `SpaceDO`, their files in `FileDO`, their league rows in `BankDO` and their chat at every table (`forgetAtTables`).

## Design principles

- **Games are pure modules** in `packages/game-<id>`: a reducer takes `(state, action, {rng, now})` and returns a new state or a rejection. One host (`TableDO`) runs every game. See [ADR 0015](../adr/0015-game-modules.md).
- **A client sees only its own view**: the game's `view(state, playerId)` is the only thing a table sends out. Tests check that other players' cards, the deck order and the salt never leak.
- **DOs are event-driven only**: WebSocket Hibernation and alarms, no `setInterval` and no tick loop, so a DO sleeps when it has nothing to do. `SpaceDO` uses one alarm for draw & guess, game-night reminders, Web Push, desks, due dates on the task boards, saving the music position, writing usage counts and dropping stale sockets. The alarm is set for the earliest of these jobs, not for a fixed interval, so every job needs its time in `scheduleAlarm()`. The task boards ask for a time when a date or a rule changes. After any other change on a board, the due dates are checked again within 30 seconds.
- **Check inbound messages**. The host enforces size and rate limits. Valibot checks JSON and decoded table messages. The [binary codecs](../../apps/worker/src/wire.ts) enforce the house frame formats.
- **Identity comes only from the Worker**: a DO uses the uid from the headers the Worker set, never an id inside a message.
- **Every chip movement is a double-entry ledger entry** with an idempotency key, and chips have no monetary value. See [ADR 0004](../adr/0004-chip-escrow.md).
- **A page asks for its chips when they change**: after a ledger entry, `BankDO` tells the house which people it moved chips for, and `SpaceDO` sends their open pages a `chips` message without the amount. A visible page still asks every 5 minutes in case a message was lost, and every 30 seconds while the house WebSocket is down or the server is an older one.
- **The client keeps logic apart from UI**: `lib/` and `world/` are covered by unit tests (with a fake WebSocket), `ui/` by Playwright.
- **Deploys are safe**: older data in a DO must stay readable (the `SpaceDO` migrations are append-only), and an old client left open must not break when the server sends a new message.
