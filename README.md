# TangWong (ตั้งวง)

[![CI](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml/badge.svg)](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/biggo-analytics/tangwong/badge)](https://scorecard.dev/viewer/?uri=github.com/biggo-analytics/tangwong)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/biggo-analytics/tangwong)

**TangWong** is a pixel-art virtual house for a group of friends. You walk around a shared Thai-style house, talk to whoever is near you with proximity voice and video, share your screen, chat, and sit down at a table to play Thai card games together with friends or bots.

It runs entirely on the Cloudflare free tier (Workers + Durable Objects + Static Assets) and installs as an app from Chrome (PWA).

> **Chips have no monetary value.** Chips cannot be bought with real money and cannot be cashed out. Every member gets a daily allowance of free chips. The app contains no gambling games, top-ups, or payment flows.

The name _ตั้งวง_ (tâng wong) means "to gather in a circle", the way friends sit around a mat to eat, talk and play cards.

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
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

- **Pixel world** drawn entirely in code on a Canvas 2D: rooms, yard, lights, day/night mode, and an 8-bit radio. No image or sound files.
- **Customisable avatars** with skin tone, hair, hairstyle, shirt colour and pattern.
- **Movement**: WASD or arrow keys, Shift to run, click or tap to walk, an on-screen joystick on touch screens, and click a person for actions.
- **Interactions**: emotes, throwing items at friends, speech bubbles, statuses (free / busy / away …).
- **Whisper room**: a private zone that only people inside can hear. It can be locked, and outsiders can knock.
- **Meeting room**: a wooden room beside the house with a long table and eight chairs. Everyone inside hears each other and nobody outside does (see [Meeting room](#meeting-room)).

### Talk and meet

- **Proximity voice**: you hear people within a radius, and they get louder as you get closer.
- **Video bubbles**: your camera appears as a live tile above your avatar.
- **Screen sharing** with a full-screen stage.
- **House-wide call** mode, **push-to-talk** (hold Space), noise suppression, device selection, per-person volume and deafen.
- **Chat**: house-wide or near-only, with history and unread badges.
- **Board**: sticky notes and a shared real-time whiteboard.
- **File sharing**: attach, paste or drop files into the chat (up to 10 MB each). Pictures show inline; every file is also listed on the board.
- **Schedule** (นัดวง): plan a game night, RSVP yes/maybe/no, and share the invite to LINE.
- **LINE group reminders** (optional): link the house to your friends' LINE group, and a bot posts new game nights and a reminder 30 minutes before they start.
- **Break reminders** for long sessions.
- **Notifications** (Web Push, turned on per house from the bell): game-night reminders and the Daily time, plus private messages, mentions, thread replies and chip loans while none of your screens has the house open. The operator turns it on with `pnpm vapid` ([ADR 0019](docs/adr/0019-web-push.md)).

### Meeting room

For online meetings and daily standups ([ADR 0016](docs/adr/0016-meeting-room.md)):

- **Two ways to sit in**, switchable at any time:
  - **Online meeting** (ประชุมออนไลน์): a full-screen meeting with the microphone switched on.
  - **In the room** (นั่งในห้อง): the map stays on screen, so you see everyone around the table with their camera bubbles, a green ring on whoever is talking, a gold spotlight on the standup speaker and ✋ on raised hands. The meeting tools float beside the map. Good for working together quietly; walking in through the door also starts this view.
- **The table**: you sit at a free chair (two people arriving at once never share one). Up to 8 people talk at once with voice and video; people outside the room hear nothing.
- **Stage**: video tiles with a "who is talking" ring, a shared screen shown large (pick between several), click a tile to spotlight it, and a **meeting whiteboard** separate from the house one.
- **Daily standup runner**: starts with everyone in the room (in arrival order or shuffled), times each speaker (60–180 s, red when over, one soft chime), next / skip / queue again / end, and keeps a summary with each person's time and the day's blockers.
- **Written updates** (done / today / blockers), also from outside the room for people who cannot join. "Done" starts from what you planned last time, and the current speaker's update is shown to everyone.
- **Agenda and action items** with owners and check boxes; copy the meeting minutes as text.
- **Meeting chat** (แชทกลาง): a shared chat for everyone in the room, kept (last 200 messages) for people who come in later, with unread badges; messages also appear as speech bubbles on the map.
- **Raise hand** with queue numbers, emoji reactions on tiles, and a meeting whiteboard you can also open by clicking the board on the room's wall.
- **Daily time**: owners set a daily standup time and weekdays (Thai time); everyone with the house open is reminded. One-off meetings use the schedule (นัดวง → ประชุม) with RSVP and LINE reminders.
- **Lock the room**: anyone inside can lock it; others knock, and someone inside lets them in. It opens by itself when the last person leaves, and the owner or a moderator can open it from outside.

### Games

- **Pok Deng (ป๊อกเด้ง)** for 2–9 seats, playable by any mix of real players and bots at three levels (easy / bold / hard):
  - Shuffle with a cryptographic RNG, a **player cut** (ตัดไพ่), knock, or a requested reshuffle.
  - **Card squeeze** (บีบไพ่): drag to peel your cards open.
  - Turn timers, coach tips, banter lines, and throwing items at the table.
  - **Verifiable deals**: every deck is committed with SHA-256 before the cut and revealed after the round.
  - Round **replay** and shareable **highlight cards** (PNG).
  - Rules follow the majority of 13 sources ([`docs/design/games/pokdeng.md`](docs/design/games/pokdeng.md)): ป๊อก 9 › ป๊อก 8 › ตอง › straight flush › straight › สามเหลือง › points, เด้ง multipliers, and the dealer's **catch** (จับสามใบ / จับสองใบ), settling one group before drawing. Ace straights and the catch are house rules.
- **Dummy (ดัมมี่)**, the Thai rummy, for 2–4 players with bots: head card, สเปโต, the "born" rule, lay-offs, knocks (dark, suit, dark suit) and the common discard penalties. A knock hint and pick-up options help new players. Played for match points, not chips. The rules are documented in [`docs/design/games/dummy.md`](docs/design/games/dummy.md).
- **XO (โอเอ็กซ์)**: tic-tac-toe matches against friends or bots (a perfect one on hard). It is also the reference game for anyone writing a new game.
- **Board games** against a friend or a bot: Thai checkers (หมากฮอส), chess, and Thai chess (หมากรุกไทย) with its counting rules (นับศักดิ์กระดาน, นับศักดิ์หมาก; see [docs/design/games/makruk.md](docs/design/games/makruk.md)). Board tables can be placed anywhere in the house.
- **Game modules**: every table game is its own package built on `@tangwong/game-sdk`, hosted by one shared table Durable Object. Adding a game means writing its rules module and its screen, then registering both; the house, table settings, chips and timers work without changes. See [`docs/games`](docs/games/README.en.md) and [ADR 0015](docs/adr/0015-game-modules.md).
- **Table settings** for the house owner and moderators ([ADR 0014](docs/adr/0014-table-settings.md)):
  - Run up to 4 Pok Deng tables, 2 Dummy tables and 2 XO tables, each with its own name.
  - Pick a stake level in one tap (small / standard / high) or enter the buy-in and minimum and maximum bets.
  - Set seats, turn time and dealer rotation, switch the dealer's catch and the cut on or off, and fold out payouts and ace straights when needed. Dummy tables set the match target, turn time, bonuses and penalty.
  - Changes made during a round start with the next round, and everyone at the table is told what changed. Closing a table returns every seated player's chips.
  - Members see a read-only list of the table's rules from the gear button at the table.
- **Draw & guess (วาดทายคำ)** on the board: one person draws a secret word, the others type guesses; faster guesses score more. Points only.
- **Chip bank and league**: daily allowance, transfers between friends, league table, tonight's summary, badges and titles.
- **Lend chips to a friend** (ยืมชิป): offer chips with a due date of 1, 3 or 7 days; nothing moves until the friend accepts. They pay back in parts, the lender can send a polite reminder once a day or let the rest go, and a person's card shows who owes whom. Limits on size and open loans keep it friendly. See [ADR 0020](docs/adr/0020-chip-loans.md).
- **Spectators** can watch a table without sitting.
- **Privacy**: a privacy notice at `/privacy` written for Thailand's PDPA (what is kept, for how long, who sees it, and your rights). Members can **leave and erase** their chat, notes, events, replies, files and league rows in one tap, and anyone can delete a linked Google/LINE account. See [ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md).

### Membership

- **No sign-up**: pick a name and avatar and you're in (signed guest session).
- **Optional sign-in with LINE or Google** to use the same account on several devices. Only `openid profile` is requested; no email.
- **Invite links** signed with HMAC and valid for 1–30 days.
- **Roles**: owner, moderator, member. Owners can promote moderators; staff can remove members, and a removed member is disconnected immediately and cannot rejoin with an old link.
- **Hand over or delete a house**: the owner can make another member the owner, or delete the house (typing its name to confirm), which disconnects everyone and erases its chat, board, tables, chips and files.

### App

- **Installable PWA** with offline fallback and a service worker that precaches only hashed build assets.
- **Phone-friendly**: a slide-out menu replaces the side panels, the control dock fits narrow screens, card tables re-lay out so hands never overlap, and inputs avoid iOS auto-zoom.
- Thai UI with keyboard support, focus management and ARIA labels.

---

## Tech stack

| Layer                    | Technology                                                                                              | Why                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Language                 | TypeScript 5.9 (`strict`, `noUncheckedIndexedAccess`)                                                   | One language for server, client and game rules                                   |
| Monorepo                 | pnpm 10 workspaces + Turborepo 2                                                                        | Game rules and protocol are shared by server and client                          |
| Lint / format            | Biome 2                                                                                                 | One fast tool for lint, format and a11y rules                                    |
| Runtime                  | Cloudflare Workers                                                                                      | Edge close to users, generous free tier                                          |
| HTTP API                 | Hono 4                                                                                                  | Small, typed, standard middleware                                                |
| State and realtime       | Durable Objects (SQLite storage) + WebSocket Hibernation + alarms                                       | One authoritative object per house, table and bank. Idle objects cost nothing    |
| Validation               | Valibot 1                                                                                               | Tiny, tree-shakable schemas used on both sides                                   |
| Auth                     | HMAC-SHA256 signed cookies (Web Crypto) + signed invite tokens                                          | No passwords and no user database                                                |
| Voice / video / screen   | WebRTC P2P mesh, signalling through the house Durable Object, Cloudflare STUN, optional Cloudflare TURN | No media server needed for small groups                                          |
| Frontend                 | Vite 8 + Preact 10 + @preact/signals                                                                    | About 60 KB of gzipped JS, React-style components                                |
| World rendering          | Canvas 2D with code-drawn pixel art                                                                     | No asset licensing issues, tiny payload, recolourable avatars                    |
| Sound                    | Web Audio, synthesised in code                                                                          | No audio files                                                                   |
| PWA                      | Web App Manifest + Service Worker                                                                       | Installable from Chrome, fast start, offline page                                |
| Unit / integration tests | Vitest 4 + fast-check + `@cloudflare/vitest-plugin` (runs inside `workerd`) + happy-dom                 | Durable Objects, WebSockets and the ledger are tested in the production runtime  |
| End-to-end tests         | Playwright on Google Chrome and WebKit (Safari's engine) with fake camera and microphone                | Two real browser users, including a real WebRTC connection, on desktop and phone |
| CI/CD                    | GitHub Actions                                                                                          | lint → typecheck → test → bundle budget → e2e → deploy                           |
| Observability            | Workers Logs with structured JSON logs                                                                  | Errors are visible in the Cloudflare dashboard                                   |

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser[PWA in Chrome]
    UI[Preact UI + Canvas world]
    SW[Service worker]
    RTC[WebRTC mesh]
  end
  UI -- HTTPS JSON + signed cookie --> W[Worker / Hono<br/>auth, origin check, rate limit]
  UI -- WebSocket: JSON + binary movement --> SP[SpaceDO<br/>one per house]
  UI -- WebSocket JSON --> TB[TableDO<br/>one per table]
  W --> SP & TB & BK
  TB -- RPC buyIn / cashOut / recordRound --> BK[BankDO<br/>chips for one house]
  TB -- RPC tableUpdate --> SP
  RTC <-. signalling via SpaceDO .-> SP
  RTC <== audio / video / screen, P2P via STUN/TURN ==> RTC
  W -- static assets + _headers --> UI
```

| Component                               | Responsibility                                                                                                                                                                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Worker** (`apps/worker/src/index.ts`) | REST API, session cookies, invite links, origin and content-type checks, rate limiting, and forwarding WebSockets to Durable Objects with identity headers that only the Worker can set                                                    |
| **SpaceDO**                             | One house: members and roles, presence, interest-managed movement relay, chat history, WebRTC signalling, notes, schedule, whiteboard, meeting room and table summaries                                                                    |
| **TableDO**                             | The table host, one per table for every game: loads the game module named by the table id, validates messages with the module's schema, runs bots and turn timers on alarms, keeps chips in escrow, the replay log and the per-player view |
| **BankDO**                              | The house chip ledger: double-entry postings with idempotency keys, escrow for tables, the daily allowance, transfers and league statistics                                                                                                |
| **DummyDO**                             | The same table host; Dummy tables stay in the namespace they were created in (see ADR 0015)                                                                                                                                                |
| **FileDO**                              | Files shared in one house, stored in 1 MB chunks in SQLite with a quota and 30-day retention (no R2 needed)                                                                                                                                |
| **AccountDO**                           | Global directory: hashed sign-in identities → account, linked profiles, and one-time LINE group link codes                                                                                                                                 |
| **Web client** (`apps/web`)             | Preact UI, canvas engine, WebSocket clients, media and WebRTC mesh, PWA shell                                                                                                                                                              |
| **`@tangwong/games`**                   | Pure, deterministic game reducers, bots, coach and commit–reveal helpers                                                                                                                                                                   |
| **`@tangwong/protocol`**                | Versioned Valibot message schemas and the binary movement format                                                                                                                                                                           |

Design principles:

- Game reducers are pure functions `(state, action, { rng, now }) → state | reject`. Only `playerView(state, playerId)` is ever sent to a client.
- Durable Objects are fully event-driven (WebSocket Hibernation and alarms), with no timers that keep them awake.
- Every inbound message is schema-validated, size-limited and rate-limited.
- On the client, `lib/` (logic and connections, tested with a fake WebSocket) is kept separate from `ui/` (components).

More diagrams, including the invite and table sequence diagrams, are in [`docs/design/architecture.md`](docs/design/architecture.md).

---

## Repository layout

```
apps/
  web/                 Vite + Preact client (PWA)
    src/art/           Code-drawn pixel art, map data, icons, synthesised sounds
    src/world/         Canvas engine: movement, collision, camera, avatars, video tiles, hearing radius
    src/lib/           API client, signals store, house and table connections, media, WebRTC mesh
    src/ui/            Screens: profile, home, house, chat, call, meeting room, table, board, schedule, league, members
    public/            Manifest, service worker, _headers (CSP and security headers), offline page
    e2e/               Playwright end-to-end tests
    test/              Unit tests (happy-dom)
  worker/              Cloudflare Worker
    src/index.ts       Hono routes and security middleware
    src/auth.ts        Session cookies, invite tokens, HMAC helpers
    src/space-do.ts    House Durable Object (also draw & guess, the meeting room and LINE reminders)
    src/table-do.ts    Pok Deng table Durable Object
    src/dummy-do.ts    Dummy table Durable Object
    src/bank-do.ts     Chip ledger Durable Object
    src/file-do.ts     Shared files Durable Object
    src/account-do.ts  Sign-in identities and LINE link codes
    src/oauth.ts       Optional Google / LINE sign-in (OIDC + PKCE)
    src/line.ts        LINE Messaging API (webhook signature, push, reply)
    src/ice.ts         STUN / TURN configuration
    test/              Integration tests that run inside workerd
packages/
  game-sdk/            The game module contract, table messages, cards, RNG, commit–reveal and the conformance kit
  game-pokdeng/        Pok Deng: rules, engine, bots and coach (a game module)
  game-dummy/          Dummy: rules, melds, scoring and bots (a game module)
  game-xo/             XO: the reference game module to copy when writing a new game
  games/               The game registry, re-exports of every game, and draw & guess
  meeting/             The meeting room: standup runner, written updates, agenda, action items, raised hands (pure)
  protocol/            Shared message schemas and types
docs/
  adr/                 Architecture decision records
  games/               How game modules work, how to write one, and how to test it (Thai)
  design/              Architecture, tech stack, UI prototype
  plan/ROADMAP.md      Milestones and status
  DEPLOY.md            Deployment guide (Thai)
  MAINTAINING.md       Reviewing, merging, deploys and rollback (Thai)
  workflow.en.md       From idea to production, one page (also workflow.th.md)
  ASSET_LICENSES.md    Asset and licence log
.github/               Workflows (CI, preview, Scorecard, labels), PR and issue templates, CODEOWNERS, Dependabot, release notes
.devcontainer/         Dev container for GitHub Codespaces
scripts/               smoke.mjs (post-deploy check), github-setup.sh (repository settings)
CONTRIBUTING.md        How to contribute (Thai)
DEVLOG.md              Working log
SECURITY.md            Security model (Thai)
```

---

## Getting started

### Prerequisites

- **Node.js 22** or newer
- **pnpm 10** (`corepack enable` picks up the version pinned in `package.json`)
- **Google Chrome**, only for the end-to-end tests
- A Cloudflare account is **not** needed for local development. Wrangler runs everything locally.

### Install and run

```bash
git clone https://github.com/biggo-analytics/tangwong.git
cd tangwong
pnpm install
pnpm art       # fetch the pixel art from the private repo biggo-analytics/tangwong-art (see below)

# Local secrets (never commit this file)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
# paste the output as SESSION_SECRET in apps/worker/.dev.vars

pnpm dev      # Vite on http://localhost:5173 with hot reload, Worker on :8787 (proxied)
# or
pnpm start    # production build served by the Worker on http://localhost:8787
```

**Pixel art.** Most of the images are LimeZu packs whose license forbids redistribution, so they live in the private repository `biggo-analytics/tangwong-art`, not here. `pnpm art` copies them into place at the commit pinned in `art.lock` (`pnpm art --update` bumps the pin, `pnpm art --check` verifies nothing is missing). Team members need read access to tangwong-art and a logged-in git (`gh auth login`); the repository itself contains no image files (`.gitignore` blocks them), so every build needs `pnpm art` first. Outside contributors cannot get the LimeZu art: they can review code and send pull requests, but cannot run the full game, and the CI of a fork PR fails at the art step (maintainers review by pulling the branch locally). To change an image, put it at the same path under `app/` in tangwong-art, push there, then run `pnpm art --update` and commit `art.lock`. See [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).

Open the app, choose a name and an avatar, create a house, then copy the invite link from the house.

**Trying it as two people on one machine:** open `http://127.0.0.1:8787` and `http://localhost:8787` side by side. They are different origins, so each gets its own session cookie. With `pnpm start`, Chrome also offers **Install app** from the address bar.

---

## Scripts

Run from the repository root:

| Command           | What it does                                                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `pnpm dev`        | Vite dev server and `wrangler dev` together (Turborepo)                                                    |
| `pnpm start`      | Build the web app and serve it from the local Worker on port 8787                                          |
| `pnpm build`      | Build all packages                                                                                         |
| `pnpm lint`       | Biome lint and format check                                                                                |
| `pnpm format`     | Apply Biome formatting                                                                                     |
| `pnpm typecheck`  | `tsc --noEmit` in every package                                                                            |
| `pnpm test`       | Unit and integration tests in every package                                                                |
| `pnpm e2e`        | Playwright end-to-end tests in Chrome and WebKit (starts its own Worker on port 8788, or `E2E_PORT`)       |
| `pnpm check`      | lint + typecheck + test + e2e                                                                              |
| `pnpm art`        | Copy the pixel art from the private tangwong-art repo (`--check` to verify, `--update` to bump `art.lock`) |
| `pnpm smoke`      | Read-only smoke test of a deployed copy: `pnpm smoke https://<host>`                                       |
| `pnpm run deploy` | Build the web app and `wrangler deploy` by hand (CI deploys `main` on its own)                             |

---

## Configuration

Worker variables live in `apps/worker/wrangler.jsonc` (`vars`). Secrets go in `apps/worker/.dev.vars` locally and in `wrangler secret put` for production.

| Name                                                 | Kind   | Required | Description                                                                                                                                                                             |
| ---------------------------------------------------- | ------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                                     | secret | **yes**  | At least 32 random characters. Signs session cookies and invite links. If it is missing or too short, the API refuses every request with `server_misconfigured`.                        |
| `ALLOWED_ORIGINS`                                    | var    | no       | Extra origins allowed to call the API, comma-separated. The Worker's own origin is always allowed. Local dev uses `http://localhost:5173`.                                              |
| `APP_NAME`                                           | var    | no       | Display name of the app (default `ตั้งวง`).                                                                                                                                               |
| `TURN_KEY_ID`                                        | secret | no       | Cloudflare Realtime TURN key ID. Enables TURN relays for strict NATs and corporate networks.                                                                                            |
| `TURN_KEY_API_TOKEN`                                 | secret | no       | API token for that TURN key.                                                                                                                                                            |
| `ADMIN_TOKEN`                                        | secret | no       | Enables the operator endpoints under `/api/admin` and `pnpm admin` (at least 32 characters). See [ADR 0013](docs/adr/0013-operator-tools-and-idle-houses.md).                           |
| `PRIVACY_CONTACT`                                    | secret | no       | An e-mail address or `https://` link for personal-data requests, shown on `/privacy`. A secret so it stays out of the public repo. Without it, `/privacy` points to the GitHub project. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`           | secret | no       | Enables "Continue with Google". Redirect URI: `<origin>/api/auth/google/callback`.                                                                                                      |
| `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET` | secret | no       | Enables "Continue with LINE" (LINE Login channel). Callback URL: `<origin>/api/auth/line/callback`.                                                                                     |
| `LINE_BOT_CHANNEL_SECRET`, `LINE_BOT_ACCESS_TOKEN`   | secret | no       | Enables LINE group reminders (Messaging API channel). Webhook URL: `<origin>/api/line/webhook`.                                                                                         |
| `YOUTUBE_API_KEY`                                    | secret | no       | YouTube Data API v3 key. Turns on searching by words in the house music panel (pasting a link works without it).                                                                        |

Bindings (from `wrangler.jsonc`): `SPACE`, `TABLE`, `DUMMY`, `BANK`, `FILES`, `ACCOUNTS` and `DIRECTORY` (Durable Objects), `LIMITER` (Workers rate limiting, 30 writes per minute per user and bucket) and `ASSETS` (static assets with SPA fallback).

Game house rules (Pok Deng multipliers, which ace straights count, the dealer's catch, bets, buy-in, timers, number of seats, cut and reshuffle options) are defined and validated in [`packages/game-pokdeng/src/rules.ts`](packages/game-pokdeng/src/rules.ts). Dummy options (seats, turn time, match target, bonuses, penalty, meld before born) live in `DummyRulesSchema` in [`packages/game-dummy/src/game.ts`](packages/game-dummy/src/game.ts), and XO's in [`packages/game-xo/src/rules.ts`](packages/game-xo/src/rules.ts). House owners change them per table from the app.

---

## Testing

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @tangwong/web exec playwright install webkit   # once, for the WebKit (Safari) project
pnpm e2e                                                      # or: pnpm e2e --project=chrome
```

| Suite      | Where                                         | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Game rules | `packages/game-*/test`, `packages/games/test` | Every game module passes the contract checks of `@tangwong/game-sdk/testing` (bots play whole rounds; no secrets in views; state survives save and load; chips conserved; rule changes wait for the round to end; same seed, same game), and the kit's own tests break a module in each way it checks; XO rules and a property test that the hard bot never loses; the game registry; table rules set by the owner (applied between rounds or queued until the round ends, seats packed when a table shrinks, bets moved into new limits); Pok Deng hand evaluation and settlement, deal verification, SHA-256 checked against WebCrypto; Dummy melds, scoring, knocks, every penalty, stock-out and timeouts, plus property tests that play bot-only Dummy matches to the end while checking that all 52 cards are conserved; draw & guess turns, scoring and secrecy                                                                                                  |
| Protocol   | `packages/protocol/test`                      | Schemas (including meeting room messages), size limits, binary movement encoding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Meeting    | `packages/meeting/test`                       | Standup order, timing, skip, queue, early end and stale standups; one written update per person per Bangkok day; agenda and action items; raised hands; daily time; erasure; minutes text (coverage ≥ 90%)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Worker     | `apps/worker/test` (runs in `workerd`)        | Sessions, CSRF and origin checks, oversized bodies, houses, invites, roles, kick/ban, ICE endpoint, realtime house (presence, chat, near-chat, signalling, notes, schedule, whiteboard), a full table round, no card leaks to other players, table settings (who may change them, adding up to the limit, bad limits, queued changes mid-round, closing a table refunds chips), replay API, ledger, allowance, transfers, league; file upload, safe serving, quota and eviction; draw & guess over the socket with alarms; the meeting room (only people in the room run the standup, draw, chat or raise hands, strokes and chat reach only the room, chat history for late joiners, near chat stays in the room, staff-only daily time, erasure); Dummy with a bot over WebSockets; sign-in with a mocked provider (linking, second device, bad state/nonce/audience/issuer, open-redirect guard); LINE webhook signature, group linking, announcements and reminders |
| Web unit   | `apps/web/test` (happy-dom)                   | Formatting, storage, API client, house and table connections against a fake WebSocket                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| PWA        | `apps/web/scripts/pwa.test.mjs`               | No inline scripts, service-worker registration, precache list, CSP headers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| End-to-end | `apps/web/e2e` (Chrome, WebKit)               | Two independent users: profile, house, invite link, chat, board, schedule, microphone and a **connected WebRTC peer**, a full Pok Deng round, allowance, league, removal; file sharing in chat and on the board; a draw & guess round; Dummy against a bot; a daily standup in the meeting room (both connected, raised hand, written update, standup turns and summary, shared action item, meeting whiteboard, meeting chat, leaving, switching views) and sitting in the room on the map (panel, standup, chat, whiteboard, walking out); the owner opening, changing and closing a table while a friend sits there, and the table editor on a phone; handing over and deleting a house; a phone (Pixel 7 in Chrome, iPhone 15 in WebKit) with the drawer, joystick, dock, chat and both card tables; installability and security headers                                                                                                                            |

The end-to-end suite uses fake media devices in both browsers, so it needs no camera or microphone. Every suite runs once in Chrome and once in WebKit; the phone tests use a Pixel 7 profile in Chrome and an iPhone 15 profile in WebKit. WebKit here is Playwright's build, not Safari itself, so a check on a real iPhone is still worthwhile. Voice between two different home networks also still needs a manual check.

---

## Deployment

Everything fits in the Cloudflare free tier.

```bash
pnpm install
npx wrangler login
cd apps/worker
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put SESSION_SECRET
cd ../..
pnpm run deploy        # not `pnpm deploy`, which is a pnpm command of its own
```

You get `https://tangwong.<your-subdomain>.workers.dev`. Check `https://<host>/api/health`, then create a house and invite a second device.

The project's own instance runs at **https://tangwong.biggo-analytics.dev**, a Workers Custom Domain set in `routes` in `apps/worker/wrangler.jsonc`. **Change or remove `routes` before deploying your own copy**; the deploy fails if the zone is not in your Cloudflare account.

- **Custom domain**: set `routes` to `[{ "pattern": "<host>", "custom_domain": true }]`; Cloudflare creates the DNS record and certificate. The Worker accepts requests from its own origin on every address, so `ALLOWED_ORIGINS` is only for other front-ends. If the zone has WAF **rate limiting rules**, exclude this hostname: one page load is more than 10 requests, and a zone rule otherwise answers 429 (error 1015). The app has its own per-user limits.
- **TURN**: create a TURN key under _Realtime → TURN_ in the Cloudflare dashboard, then `wrangler secret put TURN_KEY_ID` and `wrangler secret put TURN_KEY_API_TOKEN`.
- **Continuous deployment**: every merge to `main` deploys after lint, typecheck, tests and e2e pass, tagged with the commit, then `scripts/smoke.mjs` waits until `/api/health` reports that commit. Pull requests from branches of this repository get a [Worker Preview](https://developers.cloudflare.com/workers/previews/) with its own empty Durable Objects, linked in a PR comment and deleted when the PR closes. It needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets and a preview `SESSION_SECRET`; without them those steps are skipped. Setup, rollback and the review checklist are in [`docs/MAINTAINING.md`](docs/MAINTAINING.md) (Thai).
- **Operator tools**: `pnpm admin houses | house <id> | delete <id> --yes | forget <house> <uid> --yes | forget-account <uid> --yes | sweep`, with the token in `~/.tangwong-admin-token` (see `docs/DEPLOY.md`).
- **Web Push** (optional): `pnpm vapid` makes a key pair and stores the private key as the secret `VAPID_PRIVATE_KEY` without printing it. Notifications stay off until it is set; `--rotate` replaces it (everyone has to turn notifications on again).
- **Rollback**: `npx wrangler rollback`. Durable Object data is kept.

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for the full checklist (Thai).

---

## Security model

- **Identity**: the `tw_session` cookie is an HMAC-SHA256 signed payload. It is `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS. There are no passwords to leak.
- **Authorisation**: every house request checks membership in the SpaceDO. Identity reaches Durable Objects only through `x-tw-*` headers that the Worker sets after stripping any sent by the client. Tables never trust a player ID inside a message.
- **CSRF and cross-site WebSocket hijacking**: the `Origin` header is checked on every state-changing request and every WebSocket upgrade. POST bodies must be `application/json` and at most 8 KB.
- **Input**: every message is validated with a versioned Valibot schema and size-limited (4 KB for tables, 16 KB for the house). Control characters are rejected. The UI renders through Preact and never uses `innerHTML` with user data.
- **Rate limits**: 20 house messages/s (80/s for WebRTC signalling), 20 table messages/s, movement ≤ 10 Hz, 30 API writes per minute per user.
- **Headers**: strict CSP with `script-src 'self'` and no inline scripts (plus `static.cloudflareinsights.com` for the cookieless Cloudflare Web Analytics beacon the zone injects; inline bot-detection scripts stay blocked; and the YouTube IFrame Player API for the house music: scripts only from `www.youtube.com/iframe_api` and `www.youtube.com/s/player/`, `www.youtube-nocookie.com` frames only, `i.ytimg.com` thumbnails loaded without a referrer), `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, COOP, and a `Permissions-Policy` that allows camera, microphone and display capture only for the app itself, and autoplay for the app and the YouTube player frame. API responses are `no-store`.
- **Media privacy**: WebRTC is end-to-end encrypted (DTLS-SRTP) between peers. Offers from peers outside your hearing range or private room are ignored. Turning the microphone or camera off stops the track. Nothing is recorded.
- **Shared files**: raw `application/octet-stream` uploads with the origin check, members only. Only raster images render inline; everything else (including SVG and HTML) is a download with a `sandbox` CSP, `nosniff` and same-origin CORP.
- **Optional sign-in**: OpenID Connect with PKCE, state and nonce; `openid profile` scope only; identities are stored as HMACs; redirects only to same-site paths.
- **LINE bot**: webhooks are verified with `x-line-signature`; link codes are one-time and expire after 30 minutes; group messages are not stored.
- **Stored data**: nickname, avatar, the last 300 chat messages per house, notes, events, whiteboard strokes, meeting room notes (standup updates, agenda, action items, summaries), chip statistics, shared files (30 days) and a linked LINE group id. No email, phone number or IP address is stored.

Please report vulnerabilities privately to the maintainers rather than in a public issue. See [`SECURITY.md`](SECURITY.md).

---

## Fair dealing

Pok Deng uses **commit–reveal with a player cut** (Dummy uses the same commitment without the cut):

1. The server shuffles with `crypto.getRandomValues` (rejection sampling, no modulo bias).
2. It publishes `SHA-256(deck | salt)` before anyone sees a card.
3. A player cuts the deck (or knocks, or asks for one reshuffle).
4. After the round the server reveals the deck and salt, and any client can run `verifyDeal` to check that the committed deck, the cut and the dealt cards all match.

Clients only ever receive their own hand. Tests assert that no other player's cards, deck order or salt appear in any message.

---

## Limits and quotas

| Limit                                        | Value                                                                                                                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| People connected to one house                | 50                                                                                                                                                                                   |
| Movement relay radius                        | 640 px                                                                                                                                                                               |
| Voice and near-chat radius                   | 160 px                                                                                                                                                                               |
| Voice/video links per person                 | 8 (screen sharers first, then nearest). Larger calls need an SFU                                                                                                                     |
| Meeting room                                 | 8 chairs · agenda and action items 40 each · whiteboard 1,500 strokes · chat 200 messages · updates kept 14 days · last 10 standups                                                  |
| Shared files                                 | 10 MB per file, 10 GB per house (9.5 GB of bytes, below the 10 GB Durable Object limit), kept until deleted (a full house refuses new uploads with `quota_full`; nothing is evicted) |
| Chat history kept per house                  | 300 messages                                                                                                                                                                         |
| Notes / whiteboard strokes / upcoming events | 60 / 800 / 30                                                                                                                                                                        |
| Daily chip allowance                         | 200 chips per member per Bangkok day                                                                                                                                                 |
| Starting chips                               | 1,000                                                                                                                                                                                |

---

## Project principles

- **No real money**: chips only, with no top-up, cash-out or settlement in baht. Any future monetisation is limited to cosmetics or subscriptions.
- **No gambling games**: the app does not include games such as Hi-Lo, Tua, Fish-Prawn-Crab, Baccarat or slots, and the UI never uses casino or betting vocabulary.
- **Licensed assets, recorded**: sounds, cards and much of the UI art are drawn or synthesised in code. The house, room, decor and character art comes from LimeZu's purchased pixel-art packs, which may be used in the game but not redistributed, so those images live in a private repository and are not part of this one. Every asset that is not the project's own is recorded in [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md), and none may be committed here.
- **Inspired, not copied**: other virtual-office products were studied for features and UX only. No code, sprites, tilesets, sounds, text, logos or branding were copied.
- Documentation for the team is written in Thai with English technical terms. Code, file names and commit messages are in English.

---

## Roadmap

Status as of December 2026. Details are in [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md).

- [x] Pixel house, avatars, movement, emotes, whisper room
- [x] Proximity voice, video bubbles, screen share, house call, push-to-talk
- [x] Chat, notes, whiteboard, schedule with RSVP, break reminders
- [x] Pok Deng with bots, cut and squeeze, verifiable deals, replay and highlight cards
- [x] Chip bank, allowance, transfers, league
- [x] Guest sessions, invite links, roles, removal
- [x] PWA, CI, end-to-end tests with WebRTC
- [x] File sharing in the house
- [x] Draw & guess on the board
- [x] Dummy (ดัมมี่), the Thai rummy, with bots
- [x] Optional Google / LINE sign-in and LINE group reminders
- [x] Table settings: number of tables, stakes and house rules per table
- [x] Games as modules: one shared table host, a game is a package plus a screen ([ADR 0015](docs/adr/0015-game-modules.md))
- [x] Meeting room: talk together, screen share, meeting whiteboard, daily standup, agenda and action items ([ADR 0016](docs/adr/0016-meeting-room.md))
- [x] Build the house: land, rooms, corridors, ready-made rooms, room owners with lock and knock, desks, 1,478 decor pieces and game table sets
- [x] More games: Thai checkers, chess and find the spy
- [x] Shared house music from YouTube, Slack-style chat, a pop-out call window
- [x] House staff can turn off adding bots per table, for people-only tables
- [x] Lend chips between friends, Web Push notifications, a lockable meeting room and Thai chess (makruk)
- [ ] SFU (Cloudflare Realtime) for calls larger than about 8 people
- [ ] House themes

---

## Documentation

| Topic                              | File                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| Tech stack and code map            | [`docs/design/tech-stack.md`](docs/design/tech-stack.md)                       |
| Architecture and sequence diagrams | [`docs/design/architecture.md`](docs/design/architecture.md)                   |
| Architecture decision records      | [`docs/adr/`](docs/adr)                                                        |
| Roadmap                            | [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md)                                 |
| Deployment                         | [`docs/DEPLOY.md`](docs/DEPLOY.md)                                             |
| Contributing                       | [`CONTRIBUTING.md`](CONTRIBUTING.md)                                           |
| From idea to production (summary)  | [`docs/workflow.en.md`](docs/workflow.en.md) · [ไทย](docs/workflow.th.md)      |
| Reviewing, merging and releasing   | [`docs/MAINTAINING.md`](docs/MAINTAINING.md)                                   |
| Code of conduct                    | [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)                                     |
| Security                           | [`SECURITY.md`](SECURITY.md)                                                   |
| Asset licences                     | [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)                             |
| Dummy rules and sources            | [`docs/design/games/dummy.md`](docs/design/games/dummy.md)                     |
| Writing a new game                 | [`docs/games/`](docs/games/README.en.md) · [ไทย](docs/games/README.md)         |
| Working log                        | [`DEVLOG.md`](DEVLOG.md)                                                       |
| Original UI prototype              | [`docs/design/mockups/tangwong-ui.html`](docs/design/mockups/tangwong-ui.html) |

---

## Contributing

Contributions are welcome. **One-page summary from setup to deploy: [English](docs/workflow.en.md) · [ภาษาไทย](docs/workflow.th.md).** The full guide is in [`CONTRIBUTING.md`](CONTRIBUTING.md) (Thai); in short:

1. For anything bigger than a small fix (a feature, a game, a protocol or storage change), open an issue first.
2. Work on a branch (team members) or a fork, with tests next to the change. Run `pnpm lint && pnpm typecheck && pnpm test`, and `pnpm e2e` if you touched the UI or WebRTC.
3. Open a pull request and fill in the template. CI runs `check`, `e2e` and `dependency-review` (all required), and branches of this repository get a live preview.
4. A code owner reviews it. Once it is approved and green, it goes through the merge queue (tested again on top of the latest `main`) and is squash-merged, and **every merge to `main` deploys to production automatically**.

Everyone, maintainers included, goes through pull requests; `main` accepts no direct pushes. Pull request titles become the commit on `main`, so write them in English in the imperative mood ("Add file sharing", not "Added file sharing"). Keep game logic pure, one package per game, following [`docs/games`](docs/games/README.en.md), and record significant design decisions as a new ADR in `docs/adr/`.

No local setup needed: [open it in GitHub Codespaces](https://codespaces.new/biggo-analytics/tangwong) and run `pnpm dev`. Questions and ideas go to [Discussions](https://github.com/biggo-analytics/tangwong/discussions).

Please follow the [code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [`SECURITY.md`](SECURITY.md). Reviewers and maintainers: see [`docs/MAINTAINING.md`](docs/MAINTAINING.md).

---

## License

[MIT](LICENSE). This covers the code in this repository and what it draws or synthesises itself: the pixel art drawn in code, the sounds and the word list.

**Not covered by the MIT license**, and not in this repository (see [`NOTICE.md`](NOTICE.md) and [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)):

- The LimeZu pixel art ("Modern Interiors" and related packs, [limezu.itch.io](https://limezu.itch.io)): house, rooms, decor, doors and character parts, and the app icons built from them. It is licensed to the project's operator for use in the game and may not be redistributed. A copy of this repository builds without it only once you supply your own art at the same paths.
- The chess pieces, used with the artist's permission, and the trees, the owner's own art: not released under MIT.

The web fonts (Anuphan, Kanit, Pixelify Sans) are loaded from Google Fonts under the SIL Open Font License 1.1 and are not part of this repository. See [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md).
