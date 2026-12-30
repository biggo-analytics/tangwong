# TangWong (ตั้งวง)

English · [ภาษาไทย](README.th.md) · [Mac installer and iPhone setup (Thai)](apps/apple/README.md)

[![CI](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml/badge.svg)](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/biggo-analytics/tangwong/badge)](https://scorecard.dev/viewer/?uri=github.com/biggo-analytics/tangwong)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/biggo-analytics/tangwong)

**TangWong** is a pixel-art virtual house and office for a team or a group of friends. You walk around a shared
house, talk with the people near you by voice and video, share your screen, chat, hold meetings, and sit down at a
table to play Thai card and board games with friends or bots.

It runs on Cloudflare Workers and Durable Objects, fits in the Cloudflare free tier, and installs as an app (PWA).
The project's own instance runs at <https://tangwong.biggo-analytics.dev>.

> **Chips have no monetary value.** Nobody can buy chips with real money or cash them out. Every member gets a daily
> allowance of free chips. The app contains no gambling games, top-ups or payment flows.

The name _ตั้งวง_ (tâng wong) means "to gather in a circle", the way friends sit around a mat to eat, talk and play
cards.

> **About the art.** The house, rooms, furniture and characters use pixel art that the project bought from LimeZu.
> Its licence allows use in the game but forbids redistribution, so those images are **not** in this repository.
> Team members copy them in with `pnpm art`. Everyone else runs `pnpm art --placeholders`, which draws plain grey
> stand-ins of the same sizes, so everything builds and every test runs. See
> [Building without the art](#building-without-the-art).

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
  - [Building without the art](#building-without-the-art)
- [Scripts](#scripts)
- [Configuration](#configuration)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security model](#security-model)
- [Fair dealing](#fair-dealing)
- [Limits and quotas](#limits-and-quotas)
- [Project principles](#project-principles)
- [Roadmap](#roadmap)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

---

## Features

### The house

Choose **House view** on the home screen or next to the location inside a house. Your browser remembers your choice.
Switching views keeps you in the same room and call.

- **2D map** is the default. Room building, decorating and desk editing use this view.
- **Simple** shows who is in each room and who is speaking. Tap a room to join or a person to request a private conversation.
  Use the bottom controls to turn on your mic, camera or screen sharing where supported. Entering another room
  or ending a private conversation in Simple turns off your outgoing media. Room locks and voice range still apply.
- **3D office** uses WebGL to show the live floor plan and people. Walk with WASD or click the floor, drag to
  rotate and tilt, Shift-drag to pan, and scroll to zoom. Click a name, room sign or desk to interact.
  Use the target button to reset the camera. Furniture and people keep the shapes and colours of the pixel art, under
  sunlight with soft shadows by day and lamps by night. Slower devices get a lighter picture on their own.
  If WebGL is unavailable, the house returns to the 2D map.

- **Pixel world** on a Canvas 2D. The house, rooms, floors, walls, doors, furniture and characters use licensed
  LimeZu pixel art, which is kept outside this repository. Icons, playing cards, chips, thrown items, game boards and
  the night lighting are drawn in code. Sound effects are synthesised with Web Audio.
- **Map versions.** When you create a house you pick one of the ready-made plans on equal cards: the compact office (one
  building, offered first), a farmhouse, a space station, a large office and two other office layouts. Every plan comes with its own
  entrance, where people arrive. A new house is only that plan on bare land (map v3: no under-house or old furniture, see
  [ADR 0048](docs/adr/0048-houses-without-base.en.md)). Older houses keep the map and rooms they have.
- **Build and decorate.** The owner, and members whose roles allow it, can add land, rooms, corridors, walls and
  automatic doors, place ready-made rooms or a whole office plan, and decorate with a catalogue of more than 1,400 furniture
  pieces. Game table sets can be placed anywhere. Recent changes can be undone. The plan is in
  [`docs/ROOM_BUILDER_PLAN.md`](docs/ROOM_BUILDER_PLAN.md).
- **Rooms and desks.** A member can own a private room, lock it and let visitors in when they knock. A member can also
  keep a desk. Each room chooses how voices carry inside it: the whole room, or only people nearby.
- **Avatars** are layered characters (body, eyes, outfit, hair and accessory). Characters can hold poses such as
  reading, using a phone, carrying something or sleeping.
- **Movement.** Use WASD or the arrow keys, hold Shift to run, click or tap to walk, or use the on-screen joystick on a
  touch screen. Click a person for actions.
- **Interactions.** Emotes, speech bubbles, throwing items, statuses (free, focus, lunch, meeting, away and more), and
  a "call over" chime (เรียก) that asks someone to come and talk.

### Talk and meet

- **Proximity voice.** Each person has a voice circle. Two people hear each other inside the smaller of their two
  circles, and voices get louder as people come closer.
- **One-to-one and group talk.** Ask someone for a private one-to-one talk, or invite up to seven others into a talk
  group whose members hear only each other.
- **Video bubbles** show each camera above its avatar. **Screen sharing** opens in a large view with a full-screen
  button, and viewers can draw on a shared screen with a pen when the sharer allows it.
- **Call controls.** A house-wide call mode, push-to-talk (hold Space), noise suppression, device selection,
  per-person volume, deafen, a voice changer with a visible badge, an indicator of who is talking, and a pop-out call
  window in browsers that support Document Picture-in-Picture.
  Your browser remembers each listener's settings separately. Set someone to 0% to mute just their voice,
  50% for the usual level or 100% for twice the usual gain. Distance and the master volume still apply.
- **Media reminders.** The top bar shows how long the mic, camera and screen share have been active. Stop one
  or all three there. Choose a protection level under **อื่น ๆ → ป้องกันลืมปิด** or the shield in simple view.
  **General** is the default. After 15 minutes of inactivity, it reminds you and leaves your devices on.
  To enable automatic shutoff, choose **Recommended** (5 minutes idle, 60 seconds to respond) or **High privacy**
  (2 minutes idle, 30 seconds to respond). Both also start the countdown after one minute alone. In a meeting,
  call or screen share with others, inactivity only triggers a reminder.
  In map and 3D views, General asks whether to keep sharing your screen when you use the leave meeting button.
  Both optional levels stop screen sharing on exit. Leaving without confirmation stops all devices at every level.
  System notifications are off initially and require browser permission.
- **Chat in the style of Slack.** House-wide chat, chat with people nearby, chat rooms (channels, optionally private),
  private messages, threads, reactions, pins, saved messages, unread markers, search, Markdown, and a list of the files
  and links shared in each conversation.
- **Board.** Pin notes with pictures and sketches. The board also has a shared real-time whiteboard, draw & guess (วาดทายคำ), and the house's shared files.
- **Tasks (งาน).** Boards in the style of Trello. A new board starts as an agile sprint (backlog, this sprint, doing,
  review, done) or as one of seven other kinds. Drag cards with a mouse or a finger; give them a description, dates,
  points, people, checklists, links, files and comments; see them as columns, a table, a calendar, a timeline or a
  summary. Show one card on several boards, put boards together in a project, let rules do the repeated work, and import
  a board from Trello ([ADR 0050](docs/adr/0050-agile-boards.en.md)).
- **House journal (สมุดประจำบ้าน).** Open your portrait or the member list for a personal history in this house.
  Five levels count days you take part, with no streak to maintain. Eight badges mark shared activities, thanks
  and your 100th day. Choose one badge to show beside your name or keep all of them private. You can thank one
  other member per Bangkok calendar day. These milestones have no effect on chips, permissions or league standings.
- **File sharing.** Attach, paste or drop files into the chat, up to 10 MB each. Images open in a viewer on the page.
- **House music.** A shared YouTube queue that everyone in the house hears in sync. Searching by words needs a
  `YOUTUBE_API_KEY`; pasting a link always works.
- **Schedule (นัดวง).** Plan a game night, a hangout or a meeting, answer yes, maybe or no, and share the invitation to
  LINE.
- **LINE group reminders** (optional). Link the house to a LINE group. A bot posts new events and a reminder 30
  minutes before they start.
- **Notifications** (optional, Web Push). Each member turns them on per house from the bell. Event reminders reach
  every subscribed member, even one who has the house open. The daily standup time, private messages, mentions,
  replies in followed threads and chip loans reach a member only while none of their screens has the house open. The
  operator enables Web Push with `pnpm vapid` ([ADR 0019](docs/adr/0019-web-push.md)).
- **Break reminders** for long sessions.

### House activities

Open **กิจกรรม** from the rail, the mobile map or the simple view header.

- **Friends** — select several people in the house and invite them to a table together, vote on possible dates and turn a winning time into an event.
  Leave gifts for offline members. Complete shared missions to unlock scenes for timed, opt-in group portraits.
  The album holds the latest 12 portraits. Catch up since the last visit on this device and send a time capsule to a friend or the house.
- **Office** — work and rest together on a shared timer, ask for help with a badge over your character and review assigned tasks, Daily updates and appointments.
  Room reservations last 15 minutes to 4 hours. The current organizer or a builder can present and answer audience questions in the room.
- **Home** — claim a vacant private room and change its finishes and furniture. In 2D, take the lift to the upstairs lounge, rooftop or backyard.
  Walk, feed and play with the dog. Grow six plots of crops and stock the fridge. Use the coffee machine, jukebox, TV or bed.
  Save outfits by activity. Decorators set weather and host Songkran, Loy Krathong or New Year activities. Ambient audio is opt-in.

Export one booking at a time through the Google Calendar form or authorize a one-time insert into the primary calendar.
The API option reuses Google sign-in credentials and the existing callback. Enable the Google Calendar API in that project
and configure the `calendar.events.owned` consent scope. Canceling a booking leaves the exported copy in Google Calendar.

### Meeting rooms

For online meetings and daily standups ([ADR 0016](docs/adr/0016-meeting-room.md)). A ready-made meeting room placed in
the house works the same way as the built-in meeting room of older houses.

- **Two ways to sit in**, switchable at any time:
  - **Online meeting** (ประชุมออนไลน์): a full-screen meeting with the microphone on.
  - **In the room** (นั่งในห้อง): the map stays on screen, with camera bubbles around the table, a ring on whoever is
    talking, a spotlight on the standup speaker and a mark on raised hands. Walking in through the door also opens
    this view.
- **The table.** Eight chairs. People inside the room hear each other; people outside hear nothing.
- **Stage.** Video tiles, the shared screen shown large (with a choice when several people share), click-to-spotlight,
  and a meeting whiteboard separate from the house whiteboard.
- **Daily standup runner.** It takes everyone in the room in arrival order or shuffled, times each speaker (60, 90, 120
  or 180 seconds), and offers next, skip, queue again and end. It keeps a summary with each person's time and the day's
  blockers.
- **Written updates** (done, today, blockers), also from outside the room for people who cannot join.
- **Agenda and action items** with owners and check boxes. The minutes can be copied as text.
- **Meeting chat** (แชทกลาง) for everyone in the room. Every message is kept, so latecomers can read back.
- **Raise hand** with queue numbers, and emoji reactions on tiles.
- **Daily time.** The owner, and members with the build permission, set a daily standup time and weekdays (Thai
  time), and everyone with the house open is reminded.
- **Lock the room.** Anyone inside can lock it. Others knock, and someone inside lets them in. The lock opens by itself
  when the last person leaves, and the owner or a member with the build permission can open it from outside.

### Games

Every table game is its own package built on `@tangwong/game-sdk` and hosted by one shared table Durable Object
([ADR 0015](docs/adr/0015-game-modules.md), [`docs/games`](docs/games/README.en.md)). You can join a table from
anywhere in the house, and the people at one table hear each other wherever they stand.

| Game                    | Players                    | Plays for    | Notes                                                                           |
| ----------------------- | -------------------------- | ------------ | ------------------------------------------------------------------------------- |
| Pok Deng (ป๊อกเด้ง)       | 2–9 seats, people and bots | chips        | Rules researched from 13 sources ([`pokdeng.md`](docs/design/games/pokdeng.md)) |
| Dummy (ดัมมี่)             | 2–4, people and bots       | match points | Thai rummy ([`dummy.md`](docs/design/games/dummy.md))                           |
| XO (โอเอ็กซ์)             | 2                          | points       | The reference module for writing a new game                                     |
| Thai checkers (หมากฮอส) | 2                          | points       | Capturing is compulsory                                                         |
| Chess (หมากรุกสากล)      | 2                          | points       | Full FIDE move and draw rules                                                   |
| Thai chess (หมากรุกไทย)  | 2                          | points       | With the counting rules ([`makruk.md`](docs/design/games/makruk.md))            |
| Find the spy (หาสายลับ)  | 3–8                        | points       | A party game: one spy, one secret place                                         |

- **Pok Deng.** Bots play at three levels (easy, bold and hard). Cards are shuffled with a cryptographic random number
  generator and committed with SHA-256 before a player cuts the deck (see [Fair dealing](#fair-dealing)). Players can
  squeeze their cards open, and the game offers turn timers, coach tips, a round replay and shareable highlight cards.
- **Table settings** for the owner and members with the tables permission
  ([ADR 0014](docs/adr/0014-table-settings.md)). Each game allows a number of tables (`maxTables` in its module, for
  example 4 Pok Deng and 2 Dummy tables). They can name tables,
  pick a stake level or exact bets, set seats, turn time and house rules, and turn off adding bots. A change made
  during a round starts with the next round, and closing a table returns every seated player's chips.
- **Draw & guess** (วาดทายคำ) on the board, for points.
- **Chip bank and league.** A daily allowance, transfers between friends, a league table, tonight's summary, badges and
  titles. **Chip loans** (ยืมชิป) between members move chips only after the borrower accepts
  ([ADR 0020](docs/adr/0020-chip-loans.md)).
- **Spectators** can watch a table without sitting.

### Membership and privacy

- **No sign-up.** Choose a name and you are in, with a signed guest session.
- **Optional sign-in with LINE, Google, Facebook, Discord, Microsoft or GitHub** to use the same account on several
  devices. Each provider is asked only for a user id and a display name. Google is also asked for the email address,
  which only the account owner sees ([ADR 0021](docs/adr/0021-more-sign-in-providers.md)).
- **Invite links** are signed with HMAC and valid for 1 to 30 days.
- **Roles** ([ADR 0023](docs/adr/0023-house-roles-and-permissions.md)). The owner makes roles, each a name, a colour
  and any of nine permissions (decorate, build rooms, manage tables, look after desks, chat or the board, see every
  private chat room, remove people, give roles), and gives them to members. A member may hold several roles and gets
  all of their permissions. Every house starts with two roles: ผู้ช่วยดูแล (everything but giving roles) and
  ช่างตกแต่ง (decorate). Only the owner edits roles, renames the house, links a LINE group, hands the house over or
  deletes it. A removed member is disconnected at once and cannot rejoin with an old link.
- **Co-owners** ([ADR 0032](docs/adr/0032-house-co-owners.en.md)). In **Members**, only the owner can appoint or
  revoke a co-owner. Check the member's name and ID before confirming. Co-owners can change the theme and
  [festivals](docs/festivals.en.md), decorate, build rooms, manage game tables and desks, and remove eligible
  members. They can give or withdraw roles limited to decorating, building, tables and desks, even when they hold
  other permissions. Appointment grants no extra access to private chats, team projects or plans. Revocation takes
  effect immediately and preserves separate roles. Transferring the house ends all co-owner appointments.
- **Privacy.** A privacy notice at `/privacy` written for Thailand's PDPA. Members can leave a house and erase what
  they wrote there, erase all their data at once, and delete their linked sign-ins
  ([ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md)).

### App

- **Installable PWA** with an offline page. The service worker precaches only the hashed build assets and never caches
  `/api/*`.
- **Phone-friendly.** A slide-out menu replaces the side panels, the control dock fits narrow screens, and card tables
  re-lay out so hands never overlap.
- Thai user interface with keyboard support, focus management and ARIA labels.

---

## Tech stack

Versions are the ones pinned in the `package.json` files on 2026-12-10.

| Layer                      | Technology                                                                                                | Why                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Language                   | TypeScript 7.0 (`strict`, `noUncheckedIndexedAccess`)                                                     | Shared types and rules for the web client and Worker                            |
| Worker computations        | Rust compiled to WebAssembly ([ADR 0034](docs/adr/0034-rust-wasm.en.md))                                  | House proximity, binary frames and bot decisions                                |
| Monorepo                   | pnpm 10.17 workspaces and Turborepo 2.11                                                                  | Game rules and protocol are shared by server and client                         |
| Lint and format            | Biome 2.6                                                                                                 | One fast tool for lint, format and accessibility rules                          |
| Runtime                    | Cloudflare Workers (Wrangler 4)                                                                           | Runs close to users, with a generous free tier                                  |
| HTTP API                   | Hono 4.13                                                                                                 | Small, typed, standard middleware                                               |
| State and real time        | Durable Objects with SQLite storage, WebSocket Hibernation and alarms                                     | One authoritative object per house, table and bank. Idle objects cost nothing   |
| Validation                 | Valibot 1.6                                                                                               | Small schemas used on both sides                                                |
| Authentication             | HMAC-SHA256 signed cookies (Web Crypto), signed invite tokens, optional OpenID Connect                    | No passwords and no user database                                               |
| Voice, video and screen    | WebRTC mesh, signalling through the house Durable Object, Cloudflare STUN, optional TURN and Realtime SFU | No media server for small groups                                                |
| Front end                  | Vite 8.4, Preact 11.3 and @preact/signals 2.11                                                            | Small bundle (CI budget: 450 KiB gzip for app JS and CSS)                       |
| World rendering            | Canvas 2D: licensed LimeZu sprites and atlases, plus sprites drawn in code                                | Pixel-exact drawing; the licensed images stay outside the repository            |
| Sound                      | Web Audio, synthesised in code                                                                            | No audio files                                                                  |
| PWA                        | Web App Manifest and a service worker                                                                     | Installable, fast start, offline page                                           |
| Unit and integration tests | Vitest 5.1, fast-check 4.11, `@cloudflare/vitest-plugin` 1.10 (runs inside `workerd`), happy-dom 21       | Durable Objects, WebSockets and the ledger are tested in the production runtime |
| End-to-end tests           | Playwright 1.65 on Google Chrome and WebKit, with a fake camera and microphone                            | Two real browser users, including a real WebRTC connection                      |
| CI/CD                      | GitHub Actions                                                                                            | check + kernels + 16 shards, e2e, deploy and smoke test                         |
| Observability              | Workers Logs with structured JSON logs                                                                    | Errors are visible in the Cloudflare dashboard                                  |

See the [tech stack and code map](docs/design/tech-stack.en.md).

---

## Architecture

The Worker runs TypeScript and a precompiled Rust WebAssembly module in the same Cloudflare isolate.
TypeScript manages requests, identity, storage, the shared game state and WebRTC. Rust handles bounded calculations
including movement, binary messages, bot decisions, speech limits and scheduling. The browser keeps protocol v1.
The same module batches nearby chat, drawing and SFU routing decisions. It handles room and furniture checks,
chess, Makruk, Dummy, Pok Deng, meeting attendance and summaries, bookings and dashboard totals.
The Worker shares poll counts within one broadcast and keeps each member’s selections separate.
Rust also groups SFU members, forwards binary pen strokes, checks inactive tabs, splits usage by Thai day
and compares project changes. It reuses room layouts, game results and attendance data within each operation.
Phase 5 covers track matching, end-of-round updates, locked rooms, media time, plot reclamation,
scheduling polls and pages of chat attachments. The Worker still checks the live speaker before saving a transcript.
[ADR 0035](docs/adr/0035-private-pcm.en.md) describes the separate PCM converter in the private speech container.
Phases 6–8 add two on-demand [browser modules](docs/adr/0039-browser-wasm.en.md) for room previews,
collision searches, voice pairing and speech capture. The Worker batches furniture edits and activity views.
See the [Rust guide](docs/rust-wasm.en.md) and [ADR 0034](docs/adr/0034-rust-wasm.en.md).

```mermaid
flowchart LR
  subgraph Browser[PWA in the browser]
    UI[Preact UI + Canvas world]
    SW[Service worker]
    RTC[WebRTC mesh / optional SFU]
  end
  UI -- HTTPS JSON + signed cookie --> W[Worker / Hono<br/>auth, origin check, rate limit]
  UI -- WebSocket: JSON + binary movement --> SP[SpaceDO<br/>one per house]
  UI -- WebSocket JSON --> TB[TableDO<br/>one per table]
  W --> SP & TB & BK & FD[FileDO] & AC[AccountDO] & DR[DirectoryDO]
  W & SP & TB & BK & FD -.-> RS[Rust / Wasm in the Worker]
  TB -- RPC buyIn / cashOut / recordRound --> BK[BankDO<br/>chips for one house]
  TB -- RPC tableUpdate --> SP
  RTC <-. signalling via SpaceDO .-> SP
  RTC <== audio / video / screen, P2P via STUN/TURN ==> RTC
  RTC <== large calls ==> SFU[Cloudflare Realtime SFU]
  W -- static assets + _headers --> UI
```

| Component                                               | Responsibility                                                                                                                                                                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Worker** (`apps/worker/src/index.ts`)                 | REST API, session cookies, invite links, origin and content-type checks, rate limiting, operator endpoints, and forwarding WebSockets to Durable Objects with identity headers that only the Worker can set                    |
| **SpaceDO** (`space-do.ts`)                             | One house: members and roles, presence, movement relay, chat, WebRTC signalling, notes, schedule, whiteboard, music, rooms and decor, meeting rooms, draw & guess, LINE and Web Push reminders, and table summaries            |
| **TableDO** (`table-do.ts`)                             | The table host for every game: loads the game module named by the table id, validates messages with the module's schema, runs bots and turn timers on alarms, keeps chips in escrow, and sends each player only their own view |
| **DummyDO** (`dummy-do.ts`)                             | The same table host. Dummy tables stay in the namespace they were created in (ADR 0015)                                                                                                                                        |
| **BankDO** (`bank-do.ts`)                               | The house chip ledger: double-entry postings with idempotency keys, escrow for tables, the daily allowance, transfers, loans and league statistics                                                                             |
| **FileDO** (`file-do.ts`)                               | Files shared in one house, stored in 1 MB chunks in SQLite with a quota (no R2 bucket)                                                                                                                                         |
| **AccountDO** (`account-do.ts`)                         | Site-wide directory of sign-in identities (stored as HMACs), linked profiles, and one-time LINE group link codes                                                                                                               |
| **DirectoryDO** (`directory-do.ts`)                     | Site-wide list of houses for the operator tools, and the daily YouTube search quota                                                                                                                                            |
| **Web client** (`apps/web`)                             | Preact UI, canvas engine, WebSocket clients, media and WebRTC mesh and SFU, PWA shell                                                                                                                                          |
| **Game packages** (`packages/game-*`, `packages/games`) | Pure, deterministic game modules, bots, the registry and draw & guess                                                                                                                                                          |
| **`@tangwong/meeting`**                                 | The meeting room logic: standup runner, updates, agenda, action items, raised hands (pure)                                                                                                                                     |
| **`@tangwong/protocol`**                                | Versioned Valibot message schemas, the binary movement format, and the house layout model                                                                                                                                      |

Design principles:

- Game reducers are pure functions `(state, action, { rng, now }) → state | reject`. Only the view for one player is
  ever sent to a client.
- Durable Objects are event-driven (WebSocket Hibernation and alarms), with no timers that keep them awake.
- Every inbound message is schema-validated, size-limited and rate-limited.
- On the client, `lib/` (logic and connections, tested with a fake WebSocket) is kept separate from `ui/` (components).

Sequence diagrams are in [`docs/design/architecture.md`](docs/design/architecture.md) (Thai). The package READMEs
describe each part: [`apps/web`](apps/web/README.md), [`apps/worker`](apps/worker/README.md) and
[`packages/protocol`](packages/protocol/README.md).

---

## Repository layout

```text
apps/
  web/                    Vite + Preact client (PWA)
    src/art/              Sprites drawn in code, map data, catalogues (decor.json, rooms.json, chars.json); the
                          licensed images are copied here by `pnpm art`
    src/world/            Canvas engine: movement, collision, camera, rooms and doors, seats, hearing
    src/lib/              API client, store, house and table connections, media, WebRTC mesh and SFU, push
    src/ui/               Screens: home, house, chat, call, meeting room, board, schedule, league, members, privacy
    src/games/            One screen per game, plus a shared kit for tables and boards
    public/               Manifest, service worker, _headers (CSP and security headers), offline page
    scripts/              Art pipeline (needs the bought LimeZu packs), app icons, PWA build test
    e2e/                  Playwright end-to-end tests
    test/                 Unit tests (happy-dom)
    *-pilot.html          Design pilot pages, served by the dev server only
  worker/                 Cloudflare Worker
    rust/src/             Rust computations compiled to WebAssembly for the Worker and browser
    src/wasm.ts           Loads the module and exposes its shared scratch buffer
    src/index.ts          Hono routes and security middleware
    src/auth.ts           Session cookies, invite tokens, HMAC helpers
    src/space-do.ts       House Durable Object
    src/table-do.ts       Table host Durable Object (every game)
    src/dummy-do.ts       Table host for Dummy tables (legacy namespace)
    src/bank-do.ts        Chip ledger Durable Object
    src/file-do.ts        Shared files Durable Object
    src/account-do.ts     Sign-in identities and LINE link codes
    src/directory-do.ts   House list and YouTube search quota
    src/oauth.ts          Optional sign-in with six providers (OpenID Connect or OAuth 2.0)
    src/line.ts           LINE Messaging API (webhook signature, push, reply)
    src/push.ts           Web Push (RFC 8291 encryption, VAPID)
    src/youtube.ts        YouTube lookup and search for the house music
    src/ice.ts            STUN and TURN configuration
    scripts/admin.mjs     Operator tool (`pnpm admin`)
    test/                 Integration tests that run inside workerd
    .dev.vars.example     Template for local secrets
packages/
  game-sdk/               The game module contract, table messages, cards, RNG, commit–reveal, conformance kit
  game-pokdeng/           Pok Deng
  game-dummy/             Dummy
  game-xo/                XO, the reference module to copy when writing a new game
  game-hos/               Thai checkers
  game-chess/             Chess
  game-makruk/            Thai chess
  game-spy/               Find the spy
  games/                  The game registry, re-exports of every game, and draw & guess
  meeting/                The meeting room logic (pure)
  protocol/               Shared message schemas, types and the house layout model
docs/                     Guides, design notes, ADRs and the roadmap (see Documentation)
scripts/
  art.mjs                 Copies the private art in (`pnpm art`)
  smoke.mjs               Read-only check of a deployed copy (`pnpm smoke`)
  vapid.mjs               Creates the Web Push key (`pnpm vapid`)
  strip-traces.mjs        Removes images from Playwright traces before CI uploads them
  github-setup.sh         Applies the repository settings (rulesets, environments, labels)
.github/                  Workflows, the art action, issue and PR templates, CODEOWNERS, Dependabot, labeler
.devcontainer/            Dev container for GitHub Codespaces
art.lock                  The tangwong-art commit this commit builds with
```

---

## Getting started

### Prerequisites

- **Node.js 22.12.0** or newer.
- **pnpm 10.** Run `corepack enable` to use the version pinned in `package.json` (`packageManager`).
- **[rustup](https://rustup.rs/)** for the Worker and browser. The [toolchain file](apps/worker/rust/rust-toolchain.toml) pins Rust
  and selects `wasm32-unknown-unknown`. `pnpm dev`, `pnpm start`, `pnpm e2e` and `pnpm run build:release` build Wasm automatically.
- **Read access to the private repository `biggo-analytics/tangwong-art`**, with git credentials that can fetch it
  (for example `gh auth login`). Only team members have this. Without it, see
  [Building without the art](#building-without-the-art).
- **Google Chrome** and Playwright's WebKit, only for the end-to-end tests.
- A Cloudflare account is **not** needed for local development. Wrangler runs everything locally.

### Install and run

```bash
git clone https://github.com/biggo-analytics/tangwong.git
cd tangwong
corepack enable
pnpm install
pnpm art          # copy the pixel art from tangwong-art at the commit pinned in art.lock

# Local secrets for the Worker (never commit this file)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
# put the output after SESSION_SECRET= in apps/worker/.dev.vars

pnpm dev          # Vite on http://localhost:5173 with hot reload; the Worker runs on port 8787
# or
pnpm start        # production build served by the Worker on http://localhost:8787
```

`apps/worker/.dev.vars` holds the Worker's local secrets. Wrangler reads it automatically.

| Key               | Needed for        | Notes                                                                                                                                                                    |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SESSION_SECRET`  | Everything        | At least 32 random characters. Without it every API call fails with `server_misconfigured`                                                                               |
| `ALLOWED_ORIGINS` | `pnpm dev`        | The example file sets `http://localhost:5173`, the Vite dev server that proxies `/api`                                                                                   |
| Others            | Optional features | TURN, sign-in providers, the LINE bot, music search and Web Push. Each line in `.dev.vars.example` says what it enables. `pnpm vapid --local` writes a Web Push key here |

Every key is described in [`docs/configuration.en.md`](docs/configuration.en.md).

Open the app, choose a name, create a house, then copy the invite link from the house.

**Trying it as two people on one machine.** Open `http://127.0.0.1:8787` and `http://localhost:8787` side by side.
They are different origins, so each gets its own session cookie.

**Pixel art.** `pnpm art` copies the images from `app/` in `biggo-analytics/tangwong-art` to the same paths in this
working tree, at the commit pinned in [`art.lock`](art.lock). It copies image files only and never overwrites a file
that git tracks here. `pnpm art --check` lists missing files, and `pnpm art --update` moves the pin to the latest
`main` of tangwong-art. The images are ignored by git and must never be committed. See
[`docs/art.en.md`](docs/art.en.md).

**GitHub Codespaces.** A dev container installs the dependencies, runs `pnpm art` and writes `.dev.vars` for you. The
art step needs the same team access; without it, the dev container draws placeholders instead.

### Building without the art

People outside the team cannot fetch `biggo-analytics/tangwong-art`, so `pnpm art` stops with an error. The repository
excludes the web game's art. The file [`art.manifest`](art.manifest) lists every image the web client needs, with its size. Draw a
stand-in for each one:

```bash
pnpm art --placeholders
```

Each stand-in is a see-through grey checkerboard of the right size. With them, `pnpm dev`, `pnpm build`, `pnpm test`
and `pnpm e2e` all work, but every sprite, room and piece of furniture is a grey square, so you cannot judge how a
change looks. Never deploy them. `pnpm art` replaces them once you have access.

Pull requests from forks get no secrets either, so their `check` and `e2e` jobs use placeholders too, and a maintainer
checks the look with the real art before merging. To run your own copy of the full game, you need your own art at the
paths and sizes in `art.manifest`, or your own licence for LimeZu's packs. Details are in
[`docs/art.en.md`](docs/art.en.md) and [`NOTICE.md`](NOTICE.md).

---

## Scripts

Run these from the repository root. They match `package.json`.

| Command                | What it does                                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`             | Vite dev server and `wrangler dev` together (Turborepo)                                                                                                        |
| `pnpm start`           | Build the web client and serve it from the local Worker on port 8787                                                                                           |
| `pnpm build`           | Build every package that has a build step (the web client)                                                                                                     |
| `pnpm run wasm:build`  | Compile the Worker and browser Wasm modules and generate their TypeScript declarations                                                                         |
| `pnpm run wasm:test`   | Check formatting with rustfmt, run native Rust tests and run Clippy                                                                                            |
| `pnpm test`            | Unit and integration tests with coverage in every package (the web package also builds and runs the PWA test)                                                  |
| `pnpm e2e`             | Playwright end-to-end tests in Chrome and WebKit. Starts its own Worker on port 8788, or `E2E_PORT`                                                            |
| `pnpm e2e:sfu`         | Nine Chrome sessions with simulated media and an isolated SFU, followed by a transition back to mesh at eight                                                  |
| `pnpm load:test`       | Verify isolated real-time delivery, including legacy clients                                                                                                   |
| `pnpm typecheck`       | `tsc --noEmit` in every package                                                                                                                                |
| `pnpm lint`            | `biome check .`: lint, format check and import order                                                                                                           |
| `pnpm format`          | Apply Biome formatting                                                                                                                                         |
| `pnpm check`           | Run `architecture`, `lint`, `typecheck`, `test`, `recovery:drill` and `e2e` in order                                                                           |
| `pnpm run deploy`      | Build the web client and run `wrangler deploy` by hand. Use `pnpm run deploy`, because `pnpm deploy` is a different pnpm command. CI deploys `main` on its own |
| `pnpm smoke <url>`     | Read-only smoke test of a deployed copy (`scripts/smoke.mjs`)                                                                                                  |
| `pnpm admin <command>` | Operator tool for a deployment: `houses`, `house <id>`, `delete <id> --yes`, `forget <house> <uid> --yes`, `forget-account <uid> --yes`                        |
| `pnpm vapid`           | Create the Web Push key and store it as the Worker secret `VAPID_PRIVATE_KEY` (`--local` writes `.dev.vars`, `--rotate` replaces it)                           |
| `pnpm art`             | Copy the private pixel art (`--check` to verify, `--update` to move `art.lock`, `--placeholders` without access)                                               |

---

## Configuration

The Worker reads plain variables from `apps/worker/wrangler.jsonc` (`vars`) and secrets from `apps/worker/.dev.vars`
locally or from `wrangler secret put` in production. Secrets are optional unless marked required.

| Name                                                 | Kind                 | Purpose                                                                                           |
| ---------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                                     | secret, **required** | Signs session cookies and invite links (at least 32 characters)                                   |
| `ALLOWED_ORIGINS`                                    | var                  | Extra origins allowed to call the API, comma-separated. The Worker's own origin is always allowed |
| `APP_NAME`                                           | var                  | Display name of the app (default `ตั้งวง`)                                                          |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`                  | secret               | Cloudflare Realtime TURN, for strict networks                                                     |
| `SFU_APP_ID`, `SFU_APP_SECRET`                       | secret               | Optional Cloudflare Realtime SFU for large calls                                                  |
| `ADMIN_TOKEN`                                        | secret               | Enables `/api/admin` and `pnpm admin` (at least 32 characters)                                    |
| `PRIVACY_CONTACT`                                    | secret               | E-mail address or `https://` link for personal-data requests, shown on `/privacy`                 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`           | secret               | "Continue with Google"                                                                            |
| `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET` | secret               | "Continue with LINE"                                                                              |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`             | secret               | "Continue with Facebook"                                                                          |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`         | secret               | "Continue with Discord"                                                                           |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`     | secret               | "Continue with Microsoft"                                                                         |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`           | secret               | "Continue with GitHub"                                                                            |
| `LINE_BOT_CHANNEL_SECRET`, `LINE_BOT_ACCESS_TOKEN`   | secret               | LINE group reminders                                                                              |
| `YOUTUBE_API_KEY`                                    | secret               | Search by words in the house music panel                                                          |
| `VAPID_PRIVATE_KEY`                                  | secret               | Web Push notifications (set with `pnpm vapid`)                                                    |

Bindings in `wrangler.jsonc`: the Durable Objects `SPACE`, `TABLE`, `DUMMY`, `BANK`, `FILES`, `ACCOUNTS` and
`DIRECTORY`, the rate limiter `LIMITER` (30 requests per 60 seconds per user and bucket), and `CF_VERSION_METADATA`
(the version that `/api/health` reports). Static assets come from `apps/web/dist` with single-page-app fallback;
`/api/*` always reaches the Worker first. The `E2E_*` variables are for the end-to-end server only and must never be
set in production.

Game house rules are defined and validated in each game package, for example
[`packages/game-pokdeng/src/rules.ts`](packages/game-pokdeng/src/rules.ts). The owner and members with the tables
permission change them per table in the app.

The full reference, including CI secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ART_DEPLOY_KEY`) and the
environment variables of the scripts, is in [`docs/configuration.en.md`](docs/configuration.en.md).

---

## Testing

```bash
pnpm run wasm:test
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @tangwong/web exec playwright install webkit   # once, for the WebKit project
pnpm e2e                                                      # or: pnpm e2e --project=chrome
```

| Suite       | Where                                         | What it covers                                                                                                                                                                                                                                                                                                                 |
| ----------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Game rules  | `packages/game-*/test`, `packages/games/test` | Every game module passes the conformance kit `@tangwong/game-sdk/testing` (bots play whole rounds, no secrets in views, state survives save and load, chips are conserved, rule changes wait for the round to end, same seed gives the same game). Rules, bots, scoring, deal verification, and property tests with fast-check |
| Protocol    | `packages/protocol/test`                      | Message schemas, size limits, binary movement, the house layout, ready-made rooms and map versions                                                                                                                                                                                                                             |
| Meeting     | `packages/meeting/test`                       | Standup order and timing, written updates, agenda and action items, raised hands, daily time, erasure                                                                                                                                                                                                                          |
| Rust / Wasm | `apps/worker/rust/src`, `apps/worker/test`    | Native tests and Clippy, parity against TypeScript in workerd, timings in Node and isolated load tests                                                                                                                                                                                                                         |
| Worker      | `apps/worker/test`, inside `workerd`          | Sessions, CSRF and origin checks, houses, invites and roles, the real-time house, chat, tables and bots, the chip ledger and loans, files, meeting rooms, room building, music, sign-in with a mocked provider, LINE, Web Push and the operator API                                                                            |
| Web unit    | `apps/web/test`, happy-dom                    | API client, house and table connections against a fake WebSocket, media, world layout and tools, art helpers                                                                                                                                                                                                                   |
| PWA         | `apps/web/scripts/pwa.test.mjs`               | Manifest, icons, no inline scripts, service-worker registration, precache list, CSP headers, no pilot images in the build                                                                                                                                                                                                      |
| End-to-end  | `apps/web/e2e`, Chrome and WebKit             | Two independent users in real browsers: houses and invites, chat, voice with a connected WebRTC peer, screen sharing, every game, meeting rooms, building and decorating, music, push, privacy and phone layouts                                                                                                               |

**Coverage is measured and enforced.** `pnpm test` fails when coverage drops below the thresholds in each package's
Vitest config. The game packages, `packages/meeting` and `packages/protocol` use V8 coverage. `apps/worker` uses
Istanbul, because V8 coverage cannot be collected inside `workerd`. `apps/web` uses V8 for logic, component and canvas tests.
Playwright checks the user journey. Native Rust tests run separately in GitHub Actions.

The end-to-end suite uses fake media devices in both browsers, so it needs no camera or microphone. WebKit here is
Playwright's build, not Safari itself, so a check on a real iPhone is still worthwhile. CI balances 16 shards by
file duration. After each deploy, `pnpm smoke` checks the live site.

The full testing guide is in [`docs/testing.en.md`](docs/testing.en.md). Writing tests for a game is covered in
[`docs/games/testing.en.md`](docs/games/testing.en.md).

---

## Deployment

The project's instance deploys automatically: every merge to `main` runs the full CI and, when it passes, deploys to
production and runs the smoke test.

| Workflow                                               | When                                                                  | What it does                                                                                                                                                                               |
| ------------------------------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`apple.yml`](.github/workflows/apple.yml)             | Apple sources, packaging scripts or workflow changes, or a manual run | Check macOS and iPhone Simulator builds, test the updater and package the internal Universal DMG on main                                                                                   |
| [`mac-release.yml`](.github/workflows/mac-release.yml) | Manual run on main in the mac-distribution environment                | Sign, notarize and verify the DMG and update feed, optionally publish to GitHub Releases                                                                                                   |
| [`ci.yml`](.github/workflows/ci.yml)                   | Pull requests, merge queue, pushes to `main` or manual runs           | 16 shards run alongside `check` and `kernels`. `e2e` verifies all applicable results. On `main`, CI attests build provenance, deploys and runs the smoke test.                             |
| [`preview.yml`](.github/workflows/preview.yml)         | Pull requests from branches of this repository                        | Uploads a preview named `pr-<n>` with `wrangler preview`, runs the smoke test, links it in a PR comment, and deletes it when the PR closes. Each preview has its own empty Durable Objects |
| [`label.yml`](.github/workflows/label.yml)             | Pull requests                                                         | Labels pull requests for the release notes                                                                                                                                                 |
| [`scorecard.yml`](.github/workflows/scorecard.yml)     | Pushes to `main` and weekly                                           | OpenSSF Scorecard                                                                                                                                                                          |

To deploy your own copy (you need the art, see [Building without the art](#building-without-the-art)):

```bash
pnpm install
pnpm art
cd apps/worker
pnpm exec wrangler login
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | pnpm exec wrangler secret put SESSION_SECRET
cd ../..
pnpm run deploy        # not `pnpm deploy`, which is a pnpm command of its own
```

Before the first deploy, **change or remove `routes` in `apps/worker/wrangler.jsonc`**: it names the project's own
custom domain. Without `routes` the Worker is served at `https://tangwong.<your-subdomain>.workers.dev`. Check
`https://<host>/api/health`, then create a house and invite a second device.

- **Rollback:** `cd apps/worker && pnpm exec wrangler rollback`. Durable Object data is kept.
- **Operator tools:** set `ADMIN_TOKEN`, keep the same token in `~/.tangwong-admin-token` (or
  `TANGWONG_ADMIN_TOKEN`), then use `pnpm admin`. `TANGWONG_URL` selects the site.
- **Web Push:** `pnpm vapid` creates the key and stores it as a secret without printing it.

The full checklist is in [`docs/DEPLOY.en.md`](docs/DEPLOY.en.md). Setup of the CI secrets, previews, review and
rollback are in [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md).

---

## Security model

This is a summary. The full model and the reporting process are in [`SECURITY.md`](SECURITY.md).

- **Identity.** The `tw_session` cookie is an HMAC-SHA256 signed payload. It is `HttpOnly`, `SameSite=Lax`, and
  `Secure` on HTTPS. There are no passwords.
- **Authorisation.** Every house request checks membership in the SpaceDO. Identity reaches Durable Objects only
  through `x-tw-*` headers that the Worker sets after removing any that the client sent. Tables never trust a player
  id inside a message.
- **CSRF and cross-site WebSocket hijacking.** The `Origin` header is checked on every state-changing request and
  every WebSocket upgrade. Request bodies must be `application/json` and at most 8 KB, except file uploads
  (`application/octet-stream`, up to 10 MB) and the LINE webhook (up to 64 KB).
- **Input.** Every message is validated with a versioned Valibot schema and size-limited (4 KiB for tables, 16 KiB for the house, up to 256 KiB for authorized SFU negotiation). Control characters are rejected.
- **Rate limits.** 20 house messages per second (80 for WebRTC signalling), 20 table messages per second, movement at
  most 10 Hz, and 30 API writes per minute per user and bucket.
- **Headers.** A strict Content Security Policy with `script-src 'self'` and no inline scripts. The only outside
  sources are the Cloudflare Web Analytics beacon, the YouTube player and thumbnails for house music, and Google Fonts.
  `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, COOP and a `Permissions-Policy` complete the set
  ([`apps/web/public/_headers`](apps/web/public/_headers)). API responses are `no-store`.
- **Media privacy.** Direct connections encrypt media between peers. SFU calls encrypt each leg between the browser and Cloudflare. TangWong keeps no audio or video recordings. When meeting transcription is enabled, it processes published microphones automatically. People in the room can read up to 90 days of [transcripts](SECURITY.md). Muting disables the microphone track and turning off the camera stops capture.
- **Shared files.** Members only. Only raster images render inline; everything else, SVG and HTML included, is a
  download with a sandboxing CSP, `nosniff` and a same-origin resource policy.
- **Optional sign-in.** OpenID Connect with PKCE, state and nonce. Identities are stored as HMACs, and redirects go only
  to same-site paths.
- **Supply chain.** `main` accepts changes only through pull requests, which normally need a code owner's approval and green
  checks. Pull requests from forks get no secrets. Third-party actions are pinned to commits. Production files carry
  a signed build provenance attestation (`gh attestation verify <file> --repo biggo-analytics/tangwong`).

What is stored, and for how long, is listed on the in-app privacy page (`/privacy`).

Report vulnerabilities privately, not in a public issue. See [`SECURITY.md`](SECURITY.md).

---

## Fair dealing

Pok Deng uses **commit–reveal with a player cut**. Dummy uses the same commitment without the cut.

1. The server shuffles with `crypto.getRandomValues`, using rejection sampling so there is no modulo bias.
2. It publishes `SHA-256(deck | salt)` before anyone sees a card.
3. A player cuts the deck, knocks, or asks for one reshuffle.
4. After the round the server reveals the deck and the salt. Any client can run `verifyDeal` to check that the
   committed deck, the cut and the dealt cards all match.

Clients only ever receive their own hand. Tests check that no other player's cards, the deck order or the salt appear
in any message. The code is in [`packages/game-sdk/src/cards.ts`](packages/game-sdk/src/cards.ts) and
[ADR 0003](docs/adr/0003-commit-reveal-with-cut.md).

---

## Limits and quotas

These values come from the code on 2026-12-10. The source is named so you can check the current value.

| Limit                                            | Value                                                                                                                                     | Source                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Open connections to one house                    | 50                                                                                                                                        | `MAX_PEERS` in `apps/worker/src/space-do.ts`                             |
| Movement relay radius                            | 640 px                                                                                                                                    | `INTEREST_RADIUS` in `space-do.ts`                                       |
| Near-chat radius                                 | 160 px                                                                                                                                    | `NEAR_RADIUS` in `space-do.ts`                                           |
| Voice circle                                     | 24 to 240 px per person (default 112)                                                                                                     | `ring` in the `state` message, `packages/protocol/src/index.ts`          |
| Voice and video links per person                 | Mesh prioritizes 8 peers. Optional SFU from 9 participants, up to 49 incoming microphones, 8 cameras and 4 screens                        | `MAX_MEDIA_LINKS` in `apps/web/src/world/engine.ts`                      |
| Talk group                                       | 8 people, pending invites included                                                                                                        | `MAX_GROUP` in `packages/protocol/src/index.ts`                          |
| Meeting room                                     | 8 chairs; agenda and action items 40 each; whiteboard 1,500 strokes; written updates kept 14 days; last 10 standup summaries              | `packages/meeting/src/index.ts`                                          |
| Shared files                                     | 10 MB per file; 9.5 GB per house (shown as 10 GB). Files are kept until deleted, and a full house refuses new uploads with `quota_full`   | `MAX_FILE_BYTES`, `HOUSE_FILE_QUOTA` in `packages/protocol/src/index.ts` |
| Chat history                                     | Kept in full until the writer erases their data or the house is deleted                                                                   | `space-do.ts`                                                            |
| Notes, house whiteboard strokes, upcoming events | 60, 800, 30                                                                                                                               | `space-do.ts`                                                            |
| Chat rooms, decor pieces per house               | 20, 300                                                                                                                                   | `MAX_CHANNELS`, `MAX_DECOR` in `packages/protocol/src/index.ts`          |
| Task boards                                      | 30 open boards per house (80 with the closed ones), 30 projects, 2,000 active cards per board, 20,000 cards per house, 40 rules per board | `packages/protocol/src/tasks.ts`                                         |
| Starting chips, daily allowance                  | 1,000, then 200 per member per Bangkok day                                                                                                | `START_CHIPS`, `DAILY_CHIPS` in `packages/protocol/src/index.ts`         |
| Chip loans                                       | 1 to 5,000 chips, due in 1 to 14 days; 3 open loans per pair and 10 per person                                                            | `packages/protocol/src/loan.ts`                                          |
| Music search                                     | 20 searches per person and 40 per IP address per day, within a site-wide daily cap                                                        | `apps/worker/src/directory-do.ts`                                        |

---

## Project principles

- **No real money.** Chips only, with no top-up, cash-out or settlement in baht. Any future revenue is limited to
  cosmetics or subscriptions.
- **No gambling games.** The app does not include games such as Hi-Lo, Tua, Fish-Prawn-Crab, Baccarat or slots, and the
  interface avoids casino and betting vocabulary.
- **Licensed assets, recorded, never redistributed.** Cards, chips, icons and sounds are drawn or synthesised in code.
  The house, room, decor, door and character art comes from LimeZu's purchased packs, which may be used in the game but
  not redistributed, so those images live in a private repository and never enter this one. CI fails if an image is
  committed, removes images from test traces before upload, and keeps the pilot images out of the deployed build.
  Every asset that is not the project's own is recorded in [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md).
- **Inspired, not copied.** Other virtual-office products were studied for features and user experience only. No
  code, sprites, tilesets, sounds, text, logos or branding were copied.
- **Language.** The app is in Thai. Documentation is written in Thai, and the main guides have English twins
  (`name.en.md`). Code, file names, commit messages and pull request titles are in English.

---

## Roadmap

Status on 2026-12-10. Details are in [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md) (Thai) and the changes are in
[`CHANGELOG.md`](CHANGELOG.md).

- [x] Pixel house, avatars, movement, emotes, whisper room
- [x] Proximity voice, video bubbles, screen sharing, house call, push-to-talk
- [x] Chat, notes, whiteboard, schedule with RSVP, break reminders
- [x] Pok Deng with bots, cut and squeeze, verifiable deals, replay and highlight cards
- [x] Chip bank, allowance, transfers, league
- [x] Guest sessions, invite links, roles, removal
- [x] PWA, CI with deploy on merge, end-to-end tests with WebRTC
- [x] File sharing, draw & guess
- [x] Dummy, the Thai rummy, with bots
- [x] Optional Google and LINE sign-in, LINE group reminders
- [x] Table settings and game modules on one shared table host
- [x] Meeting room with daily standup, agenda and action items, and a lock
- [x] [Team workspaces](docs/team-hub.en.md) with separate room roles, 28 optional tools, and [Trello, GitHub, Slack and LINE](docs/team-integrations.en.md)
- [x] Building the house: land, rooms, corridors, ready-made rooms, room owners, desks and decor
- [x] More games: Thai checkers, chess, Thai chess and find the spy
- [x] Chat in the style of Slack, shared house music from YouTube, a pop-out call window
- [x] Chip loans and Web Push notifications
- [x] Voice per room, talk groups, a voice changer, playing a table game from anywhere
- [x] Sign-in with Facebook, Discord, Microsoft and GitHub
- [x] Optional [Cloudflare Realtime SFU](docs/adr/0024-realtime-sfu.md) in house calls and meetings from 9 participants
- [x] The owner and co-owners can preview and apply four shared themes under Members → House settings. Each member keeps their own day or night setting and custom rooms keep their finishes.
- [x] [Sixteen house festivals](docs/festivals.en.md) with a Bangkok calendar, shared activities and a souvenir album
- [x] [Local load tests](docs/load-test.en.md) and [mobile and network simulations](docs/mobile-qa.en.md)
- [ ] Validate with a live Realtime SFU application, physical phones and independent networks

---

## Documentation

The full index, sorted by audience, is in [`docs/README.md`](docs/README.md).

| Topic                                       | English                                                                                                                      | Thai                                                                                                                     |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| From idea to production (one page)          | [`docs/workflow.en.md`](docs/workflow.en.md)                                                                                 | [`docs/workflow.th.md`](docs/workflow.th.md)                                                                             |
| Contributing guide                          | [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md)                                                                                   | [`CONTRIBUTING.md`](CONTRIBUTING.md)                                                                                     |
| Configuration: variables, secrets, bindings | [`docs/configuration.en.md`](docs/configuration.en.md)                                                                       | [`docs/configuration.md`](docs/configuration.md)                                                                         |
| Testing: unit, coverage, e2e, smoke, CI     | [`docs/testing.en.md`](docs/testing.en.md)                                                                                   | [`docs/testing.md`](docs/testing.md)                                                                                     |
| The private art and building without it     | [`docs/art.en.md`](docs/art.en.md)                                                                                           | [`docs/art.md`](docs/art.md)                                                                                             |
| Deployment                                  | [`docs/DEPLOY.en.md`](docs/DEPLOY.en.md)                                                                                     | [`docs/DEPLOY.md`](docs/DEPLOY.md)                                                                                       |
| Reviewing, merging and releasing            | [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md)                                                                           | [`docs/MAINTAINING.md`](docs/MAINTAINING.md)                                                                             |
| Writing a new game                          | [`docs/games/README.en.md`](docs/games/README.en.md)                                                                         | [`docs/games/README.md`](docs/games/README.md)                                                                           |
| Security                                    | [`SECURITY.md`](SECURITY.md) (both languages)                                                                                |                                                                                                                          |
| Getting help                                | [`SUPPORT.md`](SUPPORT.md) (both languages)                                                                                  |                                                                                                                          |
| Governance and maintainers                  | [`GOVERNANCE.md`](GOVERNANCE.md) (both languages)                                                                            |                                                                                                                          |
| Code of conduct                             |                                                                                                                              | [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)                                                                               |
| Architecture and sequence diagrams          | [English](docs/design/architecture.en.md)                                                                                    | [ไทย](docs/design/architecture.md)                                                                                       |
| Rust in the Worker and browser              | [English](docs/rust-wasm.en.md)                                                                                              | [ไทย](docs/rust-wasm.md)                                                                                                 |
| Tech stack and code map                     | [English](docs/design/tech-stack.en.md)                                                                                      | [ไทย](docs/design/tech-stack.md)                                                                                         |
| Architecture decision records               | [`docs/adr/README.md`](docs/adr/README.md)                                                                                   |                                                                                                                          |
| Room builder design                         |                                                                                                                              | [`docs/ROOM_BUILDER_PLAN.md`](docs/ROOM_BUILDER_PLAN.md)                                                                 |
| Game rules and sources                      |                                                                                                                              | [Pok Deng](docs/design/games/pokdeng.md), [Dummy](docs/design/games/dummy.md), [Thai chess](docs/design/games/makruk.md) |
| Package overviews                           | [`apps/web`](apps/web/README.md), [`apps/worker`](apps/worker/README.md), [`packages/protocol`](packages/protocol/README.md) |                                                                                                                          |
| Roadmap                                     |                                                                                                                              | [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md)                                                                           |
| Changelog                                   | [`CHANGELOG.md`](CHANGELOG.md)                                                                                               |                                                                                                                          |
| Working log                                 |                                                                                                                              | [`DEVLOG.md`](DEVLOG.md)                                                                                                 |
| Asset licences                              | [`NOTICE.md`](NOTICE.md)                                                                                                     | [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)                                                                       |
| Original UI prototype                       | [`docs/design/mockups/tangwong-ui.html`](docs/design/mockups/tangwong-ui.html)                                               |                                                                                                                          |

---

## Contributing

Contributions are welcome. Start with the one-page summary ([English](docs/workflow.en.md),
[ภาษาไทย](docs/workflow.th.md)), then read the full guide ([English](CONTRIBUTING.en.md),
[ภาษาไทย](CONTRIBUTING.md)). In short:

1. For anything bigger than a small fix (a feature, a game, a protocol or storage change), open an issue first.
2. Work on a branch (team members) or a fork (everyone else), with tests next to the change. Run
   `pnpm lint && pnpm typecheck && pnpm test`, and `pnpm e2e` if you touched the interface or WebRTC.
3. Open a pull request and fill in the template. The checks `check`, `e2e` and `dependency-review` must pass. Branches
   of this repository also get a live preview.
4. A code owner reviews it. Once it is approved and green, it goes through the merge queue (tested again on top of the
   latest `main`) and is squash-merged. **Every merge to `main` deploys to production.**

Changes reach `main` only through pull requests; nobody pushes to it directly. Repository admins may merge a pull
request without waiting for every requirement, under the rules in [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md).
Pull request titles become the commit on `main`, so write them in English in the imperative mood ("Add file sharing",
not "Added file sharing"). Keep game logic pure, one package per game, following
[`docs/games`](docs/games/README.en.md), and record significant design decisions as a new ADR in `docs/adr/`.

Outside contributors cannot fetch the art. They build and test with placeholder images instead, and so does CI for a
pull request from a fork (see [Building without the art](#building-without-the-art)). A maintainer checks how the
change looks with the real art before merging.

Questions and ideas go to [Discussions](https://github.com/biggo-analytics/tangwong/discussions); see
[`SUPPORT.md`](SUPPORT.md). How decisions are made and who maintains the project is in [`GOVERNANCE.md`](GOVERNANCE.md).
Please follow the [code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in
[`SECURITY.md`](SECURITY.md).

---

## License

[MIT](LICENSE), copyright BigGo Analytics. The licence covers the code in this repository and what that code draws or
synthesises itself: the sprites drawn in code, the sounds and the word list.

**Not covered by the MIT License**, and not in this repository (see [`NOTICE.md`](NOTICE.md) and
[`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)):

- The LimeZu pixel art ("Modern Interiors" and related packs, [limezu.itch.io](https://limezu.itch.io)): house, rooms,
  floors and walls, decor, doors and character parts, and the PWA icons built from them. It is licensed to the
  project for use in the game and may not be redistributed. A copy of this repository builds the full web client only
  once you supply your own art at the same paths.
- The chess pieces, used with the artist's permission. They are not released under MIT.

The web fonts (Anuphan, Kanit, Pixelify Sans) are loaded from Google Fonts under the SIL Open Font License 1.1 and are
not part of this repository.

Contact: [info@biggo-analytics.com](mailto:info@biggo-analytics.com).
