# TangWong (ตั้งวง)

English · [ภาษาไทย](README.th.md) · [User guide](docs/guide/README.en.md) · [Get the app](docs/guide/apps.en.md) ·
[What’s new](https://tangwong.biggo-analytics.dev/updates)

[![CI](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml/badge.svg)](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/biggo-analytics/tangwong/badge)](https://scorecard.dev/viewer/?uri=github.com/biggo-analytics/tangwong)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/biggo-analytics/tangwong)

**TangWong** is a pixel-art virtual house and office for a team or a group of friends. You walk around a shared
house, talk with the people near you by voice and video, share your screen, chat, hold meetings, plan work on task
boards, and sit down at a table to play Thai card and board games with friends or bots.

It runs on Cloudflare Workers and Durable Objects, and the core fits in the Cloudflare free tier. It opens in a browser,
installs as an app (PWA), and has apps of its own for Mac, Windows and Android. The project's own instance runs at
<https://tangwong.biggo-analytics.dev>.

> **Chips have no monetary value.** Nobody can buy chips with real money or cash them out. Every member gets a daily
> allowance of free chips. The app contains no gambling games, top-ups or payment flows.

The name _ตั้งวง_ (tâng wong) means "to gather in a circle", the way friends sit around a mat to eat, talk and play
cards.

> **About the art.** The house, rooms, furniture and characters use pixel art that the project bought from LimeZu.
> Its licence allows use in the game but forbids redistribution, so those images are **not** in this repository.
> Team members copy them in with `pnpm art`. Everyone else runs `pnpm art --placeholders`, which draws plain grey
> stand-ins of the same sizes, so everything builds and every test runs. See
> [Building without the art](#building-without-the-art).

## Where to start

| I want to …                                              | Go to                                            |
| -------------------------------------------------------- | ------------------------------------------------ |
| Use a house: walk, talk, meet, plan work, play           | [User guide](docs/guide/README.en.md)            |
| Look after a house: roles, invitations, leave, AI access | [For house owners](docs/guide/house-owner.en.md) |
| Run the code on my computer                              | [Getting started](#getting-started)              |
| Fix or add something                                     | [Contributing](#contributing)                    |
| Understand how it works                                  | [Architecture](#architecture)                    |
| Host my own copy                                         | [Deployment](#deployment)                        |
| See what works without setup and what needs a key        | [Optional services](#optional-services)          |
| Find any other document                                  | [Index of the documents](docs/README.md)         |

---

## Contents

- [Features](#features)
- [Optional services](#optional-services)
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

This is what the app does on 2026-12-31. Each part has a guide with every step and every label. The app itself is in
Thai. The home page, the account pages and some windows also come in English: choose it in the menu with the globe at the
top of the home page.

### The house

Guide: [The house](docs/guide/house.en.md)

- **Three views of one house.** Choose **House view** on the home screen or next to the location inside a house. Your
  browser remembers the choice, and switching keeps you in the same room and call.
  - **2D map** is the default. Building, decorating and desk editing use this view.
  - **Simple** lists who is in each room and who is speaking. Tap a room to enter it, or a person to ask for a private
    talk. It suits a phone or a slow computer.
  - **3D office** shows the live house in WebGL. Walk with WASD or click the floor, drag to turn, scroll to zoom. The sun
    casts soft shadows by day and the lamps light up at night. Slower devices get a lighter picture on their own, and a
    device without WebGL returns to the 2D map.
- **Walk and use things.** WASD or the arrow keys, Shift to run, click or tap to walk, or a joystick on a touch screen.
  Walk up to a chair, bed, lamp, fridge, television or car and press **E**. Drag the map to look at other rooms.
- **Characters** are built from layers: 9 bodies, 7 pairs of eyes, 132 outfits, 200 hairstyles and 84 accessories. They
  wave emotes, throw things, and hold poses such as reading, sleeping, carrying, fishing or watering.
- **A house from a plan.** A new house starts as one of six ready-made plans on bare land: a compact office (offered
  first), a farmhouse, a space station or three other offices ([ADR 0048](docs/adr/0048-houses-without-base.en.md)).
  Older houses keep the map and the rooms they have.
- **Build.** Paint land with a brush, add rooms, corridors, walls and automatic doors, or place one of 25 ready-made rooms
  in the office, farmhouse and space styles. A deleted room can be brought back for 24 hours.
- **Decorate** with more than 4,900 pieces: furniture, farm, animals, shops, streets, trees that grow a stage a day and
  crops you plant, water and pick. A list of categories, filters and a search help to find a piece. After you delete one,
  a button to undo it stays for 15 seconds.
- **Floors.** Every house also has a living room on the second floor, a rooftop and a backyard. **ลิฟต์และบันได** (lift and
  stairs) takes you there, and people hear each other only on the same floor.
- **Areas beside the house** ([ADR 0053](docs/adr/0053-house-areas.en.md)). The owner presses the house button in the top
  bar and adds a garden, a driving ground or a play yard from a ready-made start. Everybody walks there through a door, in
  the 2D map and in the 3D view.
- **Rooms and desks.** A member can own a private room, lock it and let visitors in when they knock. A member can also claim
  a desk with a name plate, arrange it and get sticky notes from friends. Each room chooses how voices carry inside it: the
  whole room, or only people nearby.
- **Cars** with up to four seats. Whoever sits at the wheel drives, and only the people inside hear each other.
- **Fight mode** is play fighting between friends who both switch it on: fists, pillows, water guns and a guard. Meeting and
  work rooms stay out of it until the owner allows them.
- **Themes and festivals.** Four house themes, [sixteen festivals](docs/festivals.en.md) with their own decorations and an
  album of souvenirs, and a countdown to the New Year from 29 December that ends with fireworks for everyone in the house.
- **Things to do together** under **กิจกรรม** (activities): group portraits, gifts, time capsules, votes on a date, a shared
  work timer, room bookings, a dog to walk, a garden, weather and favourite outfits.
- **House journal (สมุดประจำบ้าน).** Five levels for the days you take part, with no streak to keep, eight badges, and one
  thank-you a day for another member. It never changes chips, permissions or league places.

### Talk

Guide: [Talk and chat](docs/guide/talk-and-chat.en.md)

- **Proximity voice.** Each person has a voice circle. Two people hear each other inside the smaller of their two circles.
  Inside it everybody is equally loud, and outside it nobody is heard.
- **Private talks and calls.** Ask someone for a one-to-one talk, invite up to seven others into a talk group, or open a call
  for the whole house. **เรียก** (call over) rings a person in the house. The phone button in **สมาชิก** (members) rings a
  person who is not there: their devices show a notification and the call waits.
- **Cameras** show above the head of whoever is in the talk, and in a box that can fill the screen. **Screen sharing** is as
  sharp as the screen allows (up to 2,560 pixels on the long side), with a full-screen view and a pen: lines that fade,
  lines that stay and an eraser.
- **Your sound.** Push-to-talk (hold Space), noise suppression in three steps, device selection, a volume for each person,
  a mixer for music, games and alerts, a voice changer with a visible badge, and a pop-out call window.
- **Reminders for open devices.** The top bar shows how long the microphone, camera and screen share have been on. Three
  levels decide whether the app only reminds you or also switches them off when nobody answers.
- **Do not disturb** stops rings, invitations and pop-ups for the time you choose. New things still wait in the bell.
- **Large calls.** People connect directly to each other. From nine people on, a call can move to Cloudflare Realtime when
  the operator has set it up ([ADR 0024](docs/adr/0024-realtime-sfu.md)).

### Chat and board

Guide: [Talk and chat](docs/guide/talk-and-chat.en.md)

- **Chat in the style of Slack.** Open rooms that anybody can make and join, private rooms, private messages and groups of 3
  to 8. Threads, reactions, pins, saved messages, unread marks, search, Markdown, edits, a line for each day, and mentions of
  a person, of everyone, of whoever is online or of a role.
- **Later.** Schedule a message up to 30 days ahead, or have the bell remind you of one.
- **Nearby chat** reaches only the people around you. The house stores none of it.
- **Files.** Attach, paste or drop files up to 10 MB. Pictures open in a viewer on the page.
- **Board (บอร์ด).** Notes with pictures, sketches, hearts and comments, a whiteboard that everybody draws on together, draw
  and guess (วาดทายคำ), and the files of the house.
- **Votes.** A choice, a sign-up list, anonymous questions or a meeting time, shown in the chat and on the map.
- **House music.** One YouTube queue that everybody hears in step, from a link, a playlist or a search.
- **Schedule (นัดวง).** Plan an evening or a meeting, answer yes, maybe or no, and send the invitation to LINE. A LINE group
  can get the events and a reminder 30 minutes before the start.
- **Notifications.** The bell keeps the last 30, by day, with filters. Each device chooses its own kinds. While no screen of
  yours has the house open, the server sends messages, mentions, replies, events and work to your device; while the
  house is open behind another tab, the page tells you itself. Calls reach you in both cases
  ([ADR 0019](docs/adr/0019-web-push.md), [ADR 0045](docs/adr/0045-calls-to-people-away.en.md)).

### Work

Guides: [Task boards](docs/guide/task-boards.en.md) · [Meetings](docs/guide/meetings.en.md) ·
[Calendar](docs/guide/calendar.en.md) · [For house owners](docs/guide/house-owner.en.md)

- **Task boards in the style of Trello** ([ADR 0050](docs/adr/0050-agile-boards.en.md)). A new board starts as an agile
  sprint (backlog, this sprint, doing, review, done) or as one of seven other kinds. A card has a description, dates, points,
  people, labels, checklists, fields, links, files and comments.
  - Drag cards with a mouse or a finger, use the shortcuts known from Trello, and take a change back with Z.
  - See the work as columns, a table, a calendar, a timeline or a summary with the burndown of the sprint.
  - Put boards together in a project, let rules do the repeated work, and show one card on several boards as a mirror card.
  - Import a board from Trello, or save a board as JSON, CSV or paper.
- **Meeting rooms** ([ADR 0016](docs/adr/0016-meeting-room.md)) with eight chairs, for online meetings and the daily standup.
  Sit in with the whole screen, or stay on the map.
  - A stage for cameras and shared screens, a whiteboard of its own, a meeting chat that latecomers can read back, raised
    hands with a queue, and a lock with a door to knock on.
  - A standup runner with an order, a timer for each speaker and a summary, written updates for people who cannot come, an
    agenda, action items that become cards, and a daily time with a reminder.
  - **Transcript and summary**, where the operator has set them up. Speech from open microphones becomes Thai text for 90
    days, never a recording. An assistant sums it up by speaker, a person checks and edits it, and then it goes to Slack.
  - **From the meeting to the board** ([ADR 0051](docs/adr/0051-meeting-to-boards.en.md)). Link a meeting room to a task board
    and the assistant makes cards for whoever took the work, moves what is done, and notes problems and helpers. Unclear
    points wait for a person, and every change can be taken back.
- **Calendar** ([ADR 0057](docs/adr/0057-house-calendar.en.md)): one schedule for the whole house, by month, week, day or as a
  list, with appointments, important dates, meeting rooms, due tasks, sprints, leave and holidays. Invite people or the whole
  house, find a time when everybody is free, let it repeat around the holidays, and read it in Google Calendar, Apple or
  Outlook.
- **Daily work** (งานรายวัน): plans in the morning, results in the evening, blockers and requests for help.
- **Leave** ([ADR 0043](docs/adr/0043-leave-requests.en.md), [ADR 0056](docs/adr/0056-leave-flow.en.md)): request a day, half a
  day or some hours, with documents such as a medical certificate. A request goes through its approval steps in the open, can be
  sent back and changed, and reminds whoever it waits for. The house sets its types of leave, working days and holidays, and
  sees who is away, what everybody has left, and a CSV.
- **Team workspace** ([guide](docs/team-hub.en.md)): room roles and 28 tools that a room admin switches on one by one, and
  connections to [GitHub, Trello, Slack and LINE](docs/team-integrations.en.md). GitHub can also post one card for each pull
  request, failed check or deploy into the chat rooms you choose.
- **An AI assistant may read your house** ([ADR 0036](docs/adr/0036-mcp-read-only.en.md)), only after the owner allows it and
  the member connects it. It reads chat, the board, events and team tasks through MCP, and it cannot write anything.

### Games

Guide: [Play](docs/guide/play.en.md)

Every table game is its own package built on `@tangwong/game-sdk` and hosted by one shared table Durable Object
([ADR 0015](docs/adr/0015-game-modules.md), [`docs/games`](docs/games/README.en.md)). You can join a table from
anywhere in the house, and the people at one table hear each other wherever they stand. Bots fill empty seats in every game but สีไหนเอ่ย, which needs people.

| Game                       | Players | Tables | Plays for    | Notes                                                                           |
| -------------------------- | ------- | ------ | ------------ | ------------------------------------------------------------------------------- |
| Pok Deng (ป๊อกเด้ง)          | 2–10    | 4      | chips        | Rules researched from 13 sources ([`pokdeng.md`](docs/design/games/pokdeng.md)) |
| Dummy (ดัมมี่)                | 2–4     | 2      | match points | Thai rummy, with hints ([`dummy.md`](docs/design/games/dummy.md))               |
| XO (โอเอ็กซ์)                | 2       | 8      | points       | The reference module for writing a new game                                     |
| Thai checkers (หมากฮอส)    | 2       | 8      | points       | Capturing is compulsory; bots up to an expert                                   |
| Chess (หมากรุกสากล)         | 2       | 8      | points       | Full FIDE move and draw rules                                                   |
| Thai chess (หมากรุกไทย)     | 2       | 8      | points       | With the counting rules ([`makruk.md`](docs/design/games/makruk.md))            |
| Find the spy (หาสายลับ)     | 3–8     | 4      | points       | A party game: one spy, one secret place                                         |
| Forest stumps (ตอไม้กลางป่า) | 3–6     | 4      | points       | Everybody chooses in secret at once: take, raid a friend or hide your loot      |
| Colour clue (สีไหนเอ่ย)      | 3–8     | 4      | points       | One person clues a secret colour, the others pin it on a board of 576           |

- **Pok Deng.** Bots play at three levels. Cards are shuffled with a cryptographic random number generator and committed with
  SHA-256 before a player cuts the deck (see [Fair dealing](#fair-dealing)). Players can squeeze their cards open, and the
  game offers turn timers, coach tips, a round replay and highlight cards to share.
- **Table settings** ([ADR 0014](docs/adr/0014-table-settings.md)) for the owner and members with the tables permission: a
  name, a table level or your own chip limits, seats, turn time, house rules, and whether bots may join. A change made
  during a round starts with the next round, and closing a table returns every seated player's chips.
- **Invite** several people in the house to a table at once, **watch** a table without sitting, and **start over** when
  everybody at the table agrees (in Pok Deng, not while a dealt round is being played).
- **Chip bank and league.** A daily allowance, transfers between friends, a league table, tonight's summary, badges and
  titles. A **chip loan** (ยืมชิป) moves chips only after the borrower accepts ([ADR 0020](docs/adr/0020-chip-loans.md)).

### Membership and privacy

Guide: [For house owners](docs/guide/house-owner.en.md)

- **No sign-up.** Choose a name and you are in, with a signed guest session.
- **Optional sign-in with LINE, Google, Facebook, Discord, Microsoft or GitHub** to use the same account on several
  devices. Each provider is asked only for a user id and a display name. Google is also asked for the email address,
  which only the account owner sees ([ADR 0021](docs/adr/0021-more-sign-in-providers.md)). An account is in a house from one
  device at a time, and moving to another device takes one press.
- **Notices by e-mail**, when the site has turned them on: give an address, confirm the code, and choose what to hear about.
  Every mail can be stopped from the mail itself ([ADR 0055](docs/adr/0055-notices-by-email.en.md)).
- **Invite links** are signed with HMAC and valid for 1 to 30 days. Removing a member ends every link made before, and closes
  the house and the game tables that person had open.
- **Roles** ([ADR 0023](docs/adr/0023-house-roles-and-permissions.md)). The owner makes roles, each a name, a colour and
  any of 13 permissions in three groups, and gives them to members. A member may hold several roles and gets all of their
  permissions. Every house starts with ผู้ช่วยดูแล (everything except giving roles and the three about leave) and ช่างตกแต่ง
  (decorate). Only the owner edits roles, renames the house, links a LINE group, hands the house over or deletes it.
- **Co-owners** ([ADR 0032](docs/adr/0032-house-co-owners.en.md)) help with rooms, tables, desks, members, themes, festivals
  and the settings of the house. The appointment gives no access to private chats, team projects or plans, and the owner can
  withdraw it at any time.
- **Privacy.** A privacy notice at `/privacy` written for Thailand's PDPA. Members can leave a house and erase what they
  wrote there, erase all their data at once, and delete their linked sign-ins
  ([ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md)).
- **Plans** ([`docs/subscriptions.en.md`](docs/subscriptions.en.md)) are a pilot that is off by default. Existing houses keep
  every tool, and the app never takes card details.

### Apps

Guide: [Get the app](docs/guide/apps.en.md)

| Device       | How                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Any browser  | Open the site. Chrome and Edge can install it as an app (PWA) with an offline page                                                               |
| Mac          | [App 0.4.1](https://github.com/biggo-analytics/tangwong/releases) for macOS 14 or newer, with its own updates                                    |
| Windows      | [App 0.1.0](https://github.com/biggo-analytics/tangwong/releases) for Windows 10 (build 19041 or later) and 11, x64. The installer is not signed |
| Android      | [App 0.1.2](https://github.com/biggo-analytics/tangwong/releases) for Android 8 or newer, with notifications                                     |
| iPhone, iPad | Safari → Share → Add to Home Screen, which also allows notifications (iOS 16.4 or newer)                                                         |

The apps show the web app, so everything new on the page arrives without an update of the app. On the Mac and on Android
they also tell you in the system's own way when somebody calls. On Windows a call only plays a sound until the next version
of the app. The layout fits phones: a slide-out menu, a narrow control dock and tables that re-lay out so hands never
overlap. The interface supports the keyboard, focus management and ARIA labels ([accessibility](docs/accessibility.md)).

### For operators

- **Monitor** at `/admin` behind Cloudflare Access: service quality, trends, houses, usage and user reports
  ([ADR 0027](docs/adr/0027-admin-monitor.md), [`docs/operations.md`](docs/operations.md)).
- **`pnpm admin`** for lookups, erasure requests and switches from the command line.
- **Reports** from people in the app arrive with up to three pictures and get an answer they can read.
- **[Errors of the apps](docs/client-errors.md)** are counted by kind and version, without texts or links.

---

## Optional services

A house, its chat, boards, files, meetings, voice for small groups and all games need nothing but the Worker and
`SESSION_SECRET`. The rest is switched on by a secret or a service, and a missing one only hides its own feature.

| Feature                                                  | Needs                                                                | Setting                                                                                            |
| -------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Voice and video on strict networks                       | Cloudflare Realtime TURN                                             | `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`                                                                |
| Calls and meetings from nine people                      | Cloudflare Realtime SFU                                              | `SFU_APP_ID`, `SFU_APP_SECRET`                                                                     |
| Sign-in with an account                                  | An OAuth app at each provider                                        | `GOOGLE_*`, `LINE_LOGIN_*`, `FACEBOOK_*` and others                                                |
| Notifications in browsers and on iPhone                  | A Web Push key (`pnpm vapid`)                                        | `VAPID_PRIVATE_KEY`                                                                                |
| Notifications in the Android app                         | Firebase Cloud Messaging                                             | `FCM_SERVICE_ACCOUNT`                                                                              |
| Notices by e-mail                                        | Cloudflare Email Service and a domain of its own (Workers Paid)      | `MAIL_DOMAIN`, [`docs/DEPLOY.en.md`](docs/DEPLOY.en.md#notices-by-e-mail-cloudflare-email-service) |
| Events in a LINE group                                   | A LINE Messaging API channel                                         | `LINE_BOT_*`                                                                                       |
| Music search by words                                    | YouTube Data API v3                                                  | `YOUTUBE_API_KEY`                                                                                  |
| Meeting transcripts                                      | The Worker `tangwong-speech` on Cloudflare Containers (Workers Paid) | service binding `SPEECH`, [`docs/DEPLOY.en.md`](docs/DEPLOY.en.md)                                 |
| Better Thai transcripts, AI summaries, meetings to cards | A GPU host with the services of [`apps/asr`](apps/asr/README.md)     | secrets of `tangwong-speech`                                                                       |
| Standup summary in Slack                                 | A Slack webhook for one channel                                      | `SLACK_STANDUP`                                                                                    |
| GitHub and Trello in the house                           | A GitHub App, a Trello key                                           | `TEAM_*`, [guide](docs/team-integrations.en.md)                                                    |
| Monitor for operators                                    | Cloudflare Access                                                    | `MONITOR_*`                                                                                        |

---

## Tech stack

Versions are the ones pinned in the `package.json` files on 2026-12-31.

| Layer                      | Technology                                                                                                | Why                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Language                   | TypeScript 7.1 (`strict`, `noUncheckedIndexedAccess`)                                                     | Shared types and rules for the web client and Worker                            |
| Heavy calculations         | Rust 1.99 compiled to WebAssembly ([guide](docs/rust-wasm.en.md))                                         | Proximity, binary frames, room plans, bots and audio filters                    |
| Monorepo                   | pnpm 10.17 workspaces and Turborepo 2.11                                                                  | Game rules and protocol are shared by server and client                         |
| Lint and format            | Biome 2.6                                                                                                 | One fast tool for lint, format and accessibility rules                          |
| Runtime                    | Cloudflare Workers (Wrangler 4)                                                                           | Runs close to users, with a generous free tier                                  |
| HTTP API                   | Hono 5.0                                                                                                  | Small, typed, standard middleware                                               |
| State and real time        | Durable Objects with SQLite storage, WebSocket Hibernation and alarms                                     | One authoritative object per house, table and bank. Idle objects cost nothing   |
| Validation                 | Valibot 1.6                                                                                               | Small schemas used on both sides                                                |
| Authentication             | HMAC-SHA256 signed cookies (Web Crypto), signed invite tokens, optional OpenID Connect and OAuth 2.0      | No passwords and no user database                                               |
| Voice, video and screen    | WebRTC mesh, signalling through the house Durable Object, Cloudflare STUN, optional TURN and Realtime SFU | No media server for small groups                                                |
| Speech                     | Paxa PoopeyASR in the browser or in a Cloudflare Container; Pruksa and Pathumma on an optional GPU host   | Thai transcripts, summaries by speaker and cards from a meeting                 |
| Front end                  | Vite 8.4, Preact 11.3 and @preact/signals 2.12                                                            | Small bundle (CI budget: 182 KiB for the first page, 748 KiB for a house, gzip) |
| World rendering            | Canvas 2D for the map and WebGL for the 3D office, with licensed LimeZu sprites and art drawn in code     | Pixel-exact drawing; the licensed images stay outside the repository            |
| Sound                      | Web Audio, synthesised in code; RNNoise for strong noise suppression                                      | No audio files                                                                  |
| PWA                        | Web App Manifest and a service worker                                                                     | Installable, fast start, offline page                                           |
| Native apps                | Swift (Mac, iPhone), C# with WebView2 (Windows), Kotlin with WebView (Android)                            | Notifications, calls and links in the system's own way                          |
| Unit and integration tests | Vitest 5.1, fast-check 5.0, `@cloudflare/vitest-plugin` 1.13 (runs inside `workerd`), happy-dom 21        | Durable Objects, WebSockets and the ledger are tested in the production runtime |
| End-to-end tests           | Playwright 1.66 on Google Chrome and WebKit, with a fake camera and microphone                            | Two real browser users, including a real WebRTC connection                      |
| CI/CD                      | GitHub Actions                                                                                            | Checks, Rust, 16 browser shards, deploy, smoke test and rollback                |
| Observability              | Workers Logs with structured JSON logs, and the monitor at `/admin`                                       | Errors and quality are visible without reading anybody's messages               |

See the [tech stack and code map](docs/design/tech-stack.en.md).

---

## Architecture

One Worker serves everything. It answers the API, checks who is asking, and passes WebSockets on to Durable Objects, which
hold all state. Every house, game table and chip bank is an object of its own, so houses never share a database. The browser
draws the world, and people's voices and pictures travel directly between browsers.

```mermaid
flowchart LR
  subgraph Browser[PWA in the browser or in an app]
    UI[Preact UI + Canvas / WebGL world]
    SW[Service worker]
    RTC[WebRTC mesh / optional SFU]
  end
  UI -- HTTPS JSON + signed cookie --> W[Worker / Hono<br/>auth, origin check, rate limit]
  UI -- WebSocket: JSON + binary movement --> SP[SpaceDO<br/>one per house]
  UI -- WebSocket JSON --> TB[TableDO<br/>one per table]
  AI[AI assistant] -- MCP, read only --> W
  W --> SP & TB & BK & FD[FileDO] & AC[AccountDO] & DR[DirectoryDO]
  W & SP & TB & BK & FD -.-> RS[Rust / Wasm in the Worker]
  TB -- RPC buyIn / cashOut / recordRound --> BK[BankDO<br/>chips for one house]
  TB -- RPC tableUpdate --> SP
  W -- optional service binding --> SPEECH[tangwong-speech<br/>container, optional GPU host]
  RTC <-. signalling via SpaceDO .-> SP
  RTC <== audio / video / screen, P2P via STUN/TURN ==> RTC
  RTC <== large calls ==> SFU[Cloudflare Realtime SFU]
  W -- static assets + _headers --> UI
```

| Component                                                      | Responsibility                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Worker** (`apps/worker/src/index.ts`)                        | REST API, session cookies, invite links, origin and content-type checks, rate limiting, sign-in, the read-only MCP server, operator endpoints, and forwarding WebSockets to Durable Objects with identity headers that only the Worker can set                                 |
| **SpaceDO** (`space-do.ts`)                                    | One house: members and roles, presence, movement relay, chat, WebRTC signalling, board, votes, schedule, music, rooms, decor and areas, meeting rooms and transcripts, task boards, leave, calendar, team projects, draw & guess, reminders and notifications, table summaries |
| **TableDO** (`table-do.ts`)                                    | The table host for every game: loads the game module named by the table id, validates messages with the module's schema, runs bots and turn timers on alarms, keeps chips in escrow, and sends each player only their own view                                                 |
| **DummyDO** (`dummy-do.ts`)                                    | The same table host. Dummy tables stay in the namespace they were created in (ADR 0015)                                                                                                                                                                                        |
| **BankDO** (`bank-do.ts`)                                      | The house chip ledger: double-entry postings with idempotency keys, escrow for tables, the daily allowance, transfers, loans and league statistics                                                                                                                             |
| **FileDO** (`file-do.ts`)                                      | Files shared in one house and files on its task cards, stored in 1 MB chunks in SQLite with a quota for each (no R2 bucket)                                                                                                                                                    |
| **AccountDO** (`account-do.ts`)                                | Sign-in identities (stored as HMACs), linked profiles, the list of a person's houses, the grants of AI assistants, one-time LINE group link codes, and the addresses for notices by e-mail with their queue                                                                    |
| **DirectoryDO** (`directory-do.ts`)                            | The list of houses for the operator tools, user reports with their answers, counts for the monitor, and the daily YouTube search quota                                                                                                                                         |
| **`tangwong-speech`** ([`apps/speech`](apps/speech/README.md)) | A private Worker with one container that turns speech clips into Thai text. It can use a GPU host (`apps/asr`) for transcripts, summaries and meeting plans                                                                                                                    |
| **Web client** (`apps/web`)                                    | Preact UI, the map and the 3D office, WebSocket clients, media, WebRTC mesh and SFU, PWA shell                                                                                                                                                                                 |
| **Native apps** (`apps/apple`, `windows`, `android`)           | Thin shells around the web app: calls, notifications, links and updates                                                                                                                                                                                                        |
| **Game packages** (`packages/game-*`, `packages/games`)        | Pure, deterministic game modules, bots, the registry and draw & guess                                                                                                                                                                                                          |
| **`@tangwong/meeting`**                                        | The meeting room logic: standup runner, updates, agenda, action items, raised hands, summaries (pure)                                                                                                                                                                          |
| **`@tangwong/protocol`**                                       | Versioned Valibot message schemas, binary frames, and the rules that both sides run: house layout, areas, tasks, leave, calendar, roles, music, loans                                                                                                                          |

Design principles:

- Game reducers are pure functions `(state, action, { rng, now }) → state | reject`. Only the view for one player is
  ever sent to a client.
- Durable Objects are event-driven (WebSocket Hibernation and alarms), with no timers that keep them awake.
- Every inbound message is schema-validated, size-limited and rate-limited. Identity comes only from the Worker, never from
  an id inside a message.
- A page that was left open keeps working after a deploy: message types and optional fields are added, never changed.
- TypeScript owns requests, identity, storage and WebRTC. Rust runs bounded calculations in the same isolate and, on demand,
  in the browser. Tests compare its answers with the rules in TypeScript ([guide](docs/rust-wasm.en.md)).
- On the client, `lib/` (logic and connections, tested with a fake WebSocket) is kept separate from `ui/` (components). Heavy
  screens load when they are opened.

Sequence diagrams are in [`docs/design/architecture.en.md`](docs/design/architecture.en.md). The package READMEs describe
each part: [`apps/web`](apps/web/README.md), [`apps/worker`](apps/worker/README.md) and
[`packages/protocol`](packages/protocol/README.md). The reasons behind the big choices are in the
[57 decision records](docs/adr/README.md).

---

## Repository layout

```text
apps/
  web/                    Vite + Preact client (PWA)
    src/art/              Sprites drawn in code, map data, catalogues (decor.json, rooms.json, chars.json and the
                          pack lists); the licensed images are copied here by `pnpm art`
    src/world/            Canvas engine: movement, collision, camera, rooms and doors, seats, cars, hearing, 3D office
    src/lib/              API client, store, house and table connections, media, WebRTC mesh and SFU, push, speech
    src/ui/               Screens: home, house, chat, call, meeting room, board, tasks, calendar, leave, team, members
    src/games/            One screen per game, plus a shared kit for tables and boards
    src/modules/          Small self-contained panels made with `pnpm module`
    public/               Manifest, service worker, _headers (CSP and security headers), offline page, updates.json
    scripts/              Art pipeline (needs the bought LimeZu packs), app icons, PWA build test with size budgets
    e2e/                  Playwright end-to-end tests
    test/                 Unit tests (happy-dom)
    *-pilot.html          Design pilot pages, served by the dev server only
  worker/                 Cloudflare Worker
    rust/src/             Rust computations compiled to WebAssembly for the Worker and browser
    src/index.ts          Hono routes and security middleware (http.ts, access.ts, auth.ts, oauth.ts)
    src/space-do.ts       House Durable Object (task-*.ts, team-*.ts, leave.ts, house-calendar.ts, areas.ts and
                          meet-plan*.ts are parts of it)
    src/table-do.ts       Table host Durable Object (every game); dummy-do.ts is the legacy namespace of Dummy
    src/bank-do.ts        Chip ledger Durable Object
    src/file-do.ts        Shared files Durable Object
    src/account-do.ts     Sign-in identities, a person's houses, grants of AI assistants
    src/directory-do.ts   House list, reports, monitor counts and YouTube search quota
    src/mcp.ts            Read-only MCP server for AI assistants
    src/meeting-speech.ts Meeting transcription; standup-*.ts for summaries and Slack
    src/push.ts, fcm.ts   Web Push and Android notifications
    scripts/admin.mjs     Operator tool (`pnpm admin`)
    test/                 Integration tests that run inside workerd
    .dev.vars.example     Template for local secrets
  speech/                 Private transcription Worker and its container (optional)
  asr/                    Thai speech and summary services for a GPU host (optional)
  apple/  windows/  android/   Native apps
packages/
  game-sdk/               The game module contract, table messages, cards, RNG, commit–reveal, conformance kit
  game-pokdeng/ game-dummy/ game-xo/ game-hos/ game-chess/ game-makruk/ game-spy/ game-stumps/
                          One package per game; game-xo is the reference to copy when writing a new game
  games/                  The game registry, re-exports of every game, and draw & guess
  meeting/                The meeting room logic (pure)
  protocol/               Shared message schemas, types, the house layout model and other shared rules
docs/                     Documents (index in docs/README.md)
  guide/                  User guides, Thai and English
  adr/                    Architecture decision records
  design/  games/  plan/  Architecture, writing a game, roadmap
scripts/                  Art, smoke test, updates list, architecture check, backup, CI and release helpers
.github/                  Workflows, shared actions, issue and PR templates, CODEOWNERS, Dependabot, labeler
.devcontainer/            Dev container for GitHub Codespaces
art.lock, art.manifest    The tangwong-art commit this commit builds with, and the images it needs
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

| Key               | Needed for        | Notes                                                                                                                                                         |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`  | Everything        | At least 32 random characters. Without it every API call fails with `server_misconfigured`                                                                    |
| `ALLOWED_ORIGINS` | `pnpm dev`        | The example file sets `http://localhost:5173`, the Vite dev server that proxies `/api`                                                                        |
| Others            | Optional features | See [Optional services](#optional-services). Each line in `.dev.vars.example` says what it enables. `pnpm vapid --local` writes a Web Push key into this file |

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

| Command                                      | What it does                                                                                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                   | Vite dev server and `wrangler dev` together (Turborepo)                                                                                                        |
| `pnpm start`                                 | Build the web client and serve it from the local Worker on port 8787                                                                                           |
| `pnpm build`                                 | Build every package that has a build step (the web client)                                                                                                     |
| `pnpm run build:release`                     | The build that CI deploys: Wasm, the art at the pinned commit, and the web client with its checks                                                              |
| `pnpm test`                                  | Script tests, then unit and integration tests with coverage in every package (the web package also builds and runs the PWA test)                               |
| `pnpm e2e`                                   | Playwright end-to-end tests in Chrome and WebKit. Starts its own Worker on port 8788, or `E2E_PORT`                                                            |
| `pnpm e2e:sfu`                               | Nine Chrome sessions with simulated media and an isolated SFU, followed by a transition back to mesh at eight                                                  |
| `pnpm lint`, `pnpm format`                   | `biome check .` (lint, format check, import order; a warning fails it), and Biome's formatter                                                                  |
| `pnpm typecheck`                             | `tsc --noEmit` in every package                                                                                                                                |
| `pnpm architecture`                          | Check which folders may import which                                                                                                                           |
| `pnpm check`                                 | Run `architecture`, `lint`, `typecheck`, `test`, `recovery:drill` and `e2e` in order                                                                           |
| `pnpm run wasm:build`                        | Compile the Worker and browser Wasm modules and generate their TypeScript declarations                                                                         |
| `pnpm run wasm:test`                         | Check formatting with rustfmt, run native Rust tests and run Clippy                                                                                            |
| `pnpm load`, `pnpm load:test`                | [Load tests](docs/load-test.en.md) against a local house, and a check of isolated real-time delivery with older clients                                        |
| `pnpm run module <name>`                     | Start a small panel in `apps/web/src/modules/<name>` with its test ([`docs/modules.md`](docs/modules.md))                                                      |
| `pnpm art`                                   | Copy the private pixel art (`--check` to verify, `--update` to move `art.lock`, `--placeholders` without access)                                               |
| `node scripts/updates.mjs check`             | Check the list behind the [What's new](docs/updates.en.md) page                                                                                                |
| `pnpm run deploy`                            | Build the web client and run `wrangler deploy` by hand. Use `pnpm run deploy`, because `pnpm deploy` is a different pnpm command. CI deploys `main` on its own |
| `pnpm smoke <url>`                           | Read-only smoke test of a deployed copy (`scripts/smoke.mjs`)                                                                                                  |
| `pnpm admin <command>`                       | Operator tool for a deployment: houses, erasure requests, dashboard, feature switches and reports (`pnpm admin` lists them)                                    |
| `pnpm vapid`                                 | Create the Web Push key and store it as the Worker secret `VAPID_PRIVATE_KEY` (`--local` writes `.dev.vars`, `--rotate` replaces it)                           |
| `pnpm run backup`, `pnpm run recovery:drill` | An encrypted offline snapshot of local state, and a rehearsal of a restore ([`docs/recovery.md`](docs/recovery.md))                                            |

---

## Configuration

The Worker reads plain variables from `apps/worker/wrangler.jsonc` (`vars`) and secrets from `apps/worker/.dev.vars`
locally or from `wrangler secret put` in production. Secrets are optional unless marked required.

| Name                                                                      | Kind                 | Purpose                                                                                           |
| ------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                                                          | secret, **required** | Signs session cookies and invite links (at least 32 characters)                                   |
| `ALLOWED_ORIGINS`                                                         | var                  | Extra origins allowed to call the API, comma-separated. The Worker's own origin is always allowed |
| `APP_NAME`                                                                | var                  | Display name of the app (default `ตั้งวง`)                                                          |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`                                       | secret               | Cloudflare Realtime TURN, for strict networks                                                     |
| `SFU_APP_ID`, `SFU_APP_SECRET`                                            | secret               | Optional Cloudflare Realtime SFU for large calls                                                  |
| `PRIVACY_CONTACT`                                                         | secret               | E-mail address or `https://` link for personal-data requests, shown on `/privacy`                 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                | secret               | "Continue with Google"                                                                            |
| `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET`                      | secret               | "Continue with LINE"                                                                              |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`                                  | secret               | "Continue with Facebook"                                                                          |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`                              | secret               | "Continue with Discord"                                                                           |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`                          | secret               | "Continue with Microsoft"                                                                         |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`                                | secret               | "Continue with GitHub"                                                                            |
| `LINE_BOT_CHANNEL_SECRET`, `LINE_BOT_ACCESS_TOKEN`                        | secret               | LINE group reminders                                                                              |
| `YOUTUBE_API_KEY`                                                         | secret               | Search by words in the house music panel                                                          |
| `VAPID_PRIVATE_KEY`                                                       | secret               | Web Push notifications (set with `pnpm vapid`)                                                    |
| `FCM_SERVICE_ACCOUNT`                                                     | secret               | Notifications of the Android app                                                                  |
| `MAIL_DOMAIN`                                                             | secret               | Domain that notices by e-mail come from, once it can send                                         |
| `MAIL_PER_DAY`                                                            | secret               | Most mails a day for the whole site (300)                                                         |
| `SLACK_STANDUP`                                                           | secret               | The Slack channel that gets the summary of one meeting room                                       |
| `TEAM_INTEGRATIONS`, `TEAM_GITHUB_*`, `TEAM_TRELLO_KEY`, `TEAM_TOKEN_KEY` | secret               | GitHub and Trello for team rooms and chat rooms                                                   |
| `ADMIN_TOKEN`                                                             | secret               | Enables `/api/admin` and `pnpm admin` (at least 32 characters)                                    |
| `MONITOR_ACCESS_TEAM`, `MONITOR_ACCESS_AUD`, `MONITOR_OPERATOR_SUBS`      | secret               | Cloudflare Access in front of the monitor, and who may change things there                        |
| `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN`                                     | secret               | Traffic of TURN and SFU in the monitor                                                            |
| `GA_MEASUREMENT_ID`                                                       | secret               | Google Analytics 4 ([ADR 0029](docs/adr/0029-google-analytics.md)). Without it no script loads    |
| `CLIENT_ERRORS_DISABLED`, `PLAN_ENROLLMENT`                               | var                  | Switch off the counts of app errors; open the pilot of the plans for new houses                   |

Bindings in `wrangler.jsonc`: the Durable Objects `SPACE`, `TABLE`, `DUMMY`, `BANK`, `FILES`, `ACCOUNTS` and
`DIRECTORY`, the rate limiter `LIMITER` (30 requests per 60 seconds per user and bucket), the optional service `SPEECH`, and
`CF_VERSION_METADATA` (the version that `/api/health` reports). Static assets come from `apps/web/dist` with
single-page-app fallback; `/api/*`, `/mcp`, `/oauth/*` and `/.well-known/*` always reach the Worker first. The `E2E_*`
variables are for the end-to-end server only and must never be set in production.

Game house rules are defined and validated in each game package, for example
[`packages/game-pokdeng/src/rules.ts`](packages/game-pokdeng/src/rules.ts). The owner and members with the tables
permission change them per table in the app.

The full reference, including CI secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ART_DEPLOY_KEY`), the speech
service and the environment variables of the scripts, is in [`docs/configuration.en.md`](docs/configuration.en.md).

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
| Protocol    | `packages/protocol/test`                      | Message schemas, size limits, binary frames, the house layout, ready-made rooms and map versions, tasks, leave, the calendar, roles and areas                                                                                                                                                                                  |
| Meeting     | `packages/meeting/test`                       | Standup order and timing, written updates, agenda and action items, raised hands, daily time, summaries, erasure                                                                                                                                                                                                               |
| Rust / Wasm | `apps/worker/rust/src`, `apps/worker/test`    | Native tests and Clippy, parity against TypeScript in workerd, timings in Node and isolated load tests                                                                                                                                                                                                                         |
| Worker      | `apps/worker/test`, inside `workerd`          | Sessions, CSRF and origin checks, houses, invites and roles, the real-time house, chat, tables and bots, the chip ledger and loans, files, meeting rooms and transcripts, task boards, leave, the calendar, team projects, room building, music, sign-in with a mocked provider, MCP, LINE, Web Push and the operator API      |
| Web unit    | `apps/web/test`, happy-dom                    | API client, house and table connections against a fake WebSocket, media, world layout and tools, components, art helpers                                                                                                                                                                                                       |
| PWA         | `apps/web/scripts/pwa.test.mjs`               | Manifest, icons, no inline scripts, service-worker registration, precache list, CSP headers, size budgets, no pilot images in the build                                                                                                                                                                                        |
| End-to-end  | `apps/web/e2e`, Chrome and WebKit             | Two independent users in real browsers: houses and invites, chat, voice with a connected WebRTC peer, screen sharing, every game, meeting rooms, task boards, the calendar, building and decorating, areas, music, push, privacy and phone layouts                                                                             |
| Native apps | `apps/apple`, `apps/windows`, `apps/android`  | Built and tested on GitHub's macOS, Windows and Linux machines                                                                                                                                                                                                                                                                 |

There are 187 end-to-end files, 195 Worker test files and 238 web unit test files.

**Coverage is measured and enforced.** `pnpm test` fails when coverage drops below the thresholds in each package's
Vitest config. The packages use V8 coverage (90% of lines, functions and statements). `apps/worker` uses Istanbul, because V8
coverage cannot be collected inside `workerd` (96% of lines). `apps/web` uses V8 for logic, component and canvas tests (96% of
the lines in `src/lib`). Playwright checks the user journey. Native Rust tests run separately in GitHub Actions.

**Size is a budget too.** The build test fails when the first page needs more than 182 KiB of JS and CSS (gzip), or a
house more than 748 KiB, and most windows have a limit of their own.

The end-to-end suite uses fake media devices in both browsers, so it needs no camera or microphone. WebKit here is
Playwright's build, not Safari itself, so a check on a real iPhone is still worthwhile. CI balances 16 shards by
file duration. After each deploy, `pnpm smoke` checks the live site.

The full testing guide is in [`docs/testing.en.md`](docs/testing.en.md). Writing tests for a game is covered in
[`docs/games/testing.en.md`](docs/games/testing.en.md).

---

## Deployment

The project's instance deploys automatically: every merge to `main` runs the full CI and, when it passes, deploys to
production and runs the smoke test. A deploy that fails its checks is rolled back.

| Workflow                                                                                                                                   | When                                                        | What it does                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`ci.yml`](.github/workflows/ci.yml)                                                                                                       | Pull requests, merge queue, pushes to `main` or manual runs | 16 browser shards run alongside `check` and `kernels`, and `e2e` verifies the results. On `main`, CI attests build provenance, deploys, runs the smoke test and rolls back a bad release   |
| [`preview.yml`](.github/workflows/preview.yml)                                                                                             | Pull requests from branches of this repository              | Uploads a preview named `pr-<n>` with `wrangler preview`, runs the smoke test, links it in a PR comment, and deletes it when the PR closes. Each preview has its own empty Durable Objects |
| [`apple.yml`](.github/workflows/apple.yml), [`windows.yml`](.github/workflows/windows.yml), [`android.yml`](.github/workflows/android.yml) | Changes of a native app, or a manual run                    | Build and test the app and keep an internal package of `main`                                                                                                                              |
| [`mac-release.yml`](.github/workflows/mac-release.yml)                                                                                     | Manual run on `main` in the `mac-distribution` environment  | Sign, notarize and verify the DMG and update feed, optionally publish to GitHub Releases                                                                                                   |
| [`rust-platforms.yml`](.github/workflows/rust-platforms.yml)                                                                               | Changes of the Rust code                                    | The Rust and Wasm tests on Windows, Linux ARM64 and macOS                                                                                                                                  |
| [`monitor.yml`](.github/workflows/monitor.yml)                                                                                             | Every hour                                                  | Smoke test of production, the space for stored files, and a daily look at the dependencies                                                                                                 |
| [`ci-slack.yml`](.github/workflows/ci-slack.yml)                                                                                           | After CI, monitoring and Apple runs                         | Tell the team's Slack about deploys and failures                                                                                                                                           |
| [`android-audio.yml`](.github/workflows/android-audio.yml)                                                                                 | Changes of the audio measurement kit                        | Build the kit that measures battery and audio on Android devices                                                                                                                           |
| [`label.yml`](.github/workflows/label.yml)                                                                                                 | Pull requests                                               | Labels pull requests for the release notes                                                                                                                                                 |
| [`scorecard.yml`](.github/workflows/scorecard.yml)                                                                                         | Pushes to `main` and weekly                                 | OpenSSF Scorecard                                                                                                                                                                          |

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

Before the first deploy, change two things in `apps/worker/wrangler.jsonc`:

- **`routes`** names the project's own custom domain. Put yours there or remove it. Without `routes` the Worker is served at
  `https://tangwong.<your-subdomain>.workers.dev`.
- **`services`** binds the private Worker `tangwong-speech`. Remove it unless you deployed that Worker too, because
  `wrangler deploy` refuses a binding to a Worker that does not exist.

Then check `https://<host>/api/health`, create a house and invite a second device.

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
  `Secure` on HTTPS. There are no passwords. Signing out also closes the house and table pages opened with that sign-in.
- **Authorisation.** Every house request checks membership in the SpaceDO. Identity reaches Durable Objects only
  through `x-tw-*` headers that the Worker sets after removing any that the client sent. Tables never trust a player
  id inside a message.
- **CSRF and cross-site WebSocket hijacking.** The `Origin` header is checked on every state-changing request and
  every WebSocket upgrade. Request bodies must be `application/json` and at most 8 KB. The exceptions have a fixed path and
  their own limit: files (10 MB, 25 MB for a video on a task card), the import of a task board (6 MB), pictures of a report
  (600 KB each, 1.2 MB for the team's answer), speech clips, meeting reviews and card plans (320 KB) and signed webhooks
  (64 KB).
- **Input.** Every message is validated with a versioned Valibot schema and size-limited (4 KiB for tables, 16 KiB for the
  house, up to 256 KiB for authorized SFU negotiation). Control characters are rejected.
- **Rate limits.** 20 house messages per second, 80 for pen strokes and 240 for WebRTC signalling, 20 table messages per
  second, movement at most 10 Hz, and 30 API writes per minute per user and bucket. What the whole site shares has a share per
  person and per network for each day, and a member's work inside a house has a budget
  ([ADR 0054](docs/adr/0054-shares-and-budgets.en.md)).
- **Headers.** A strict Content Security Policy with no inline scripts. The outside sources are listed in
  [`apps/web/public/_headers`](apps/web/public/_headers): Cloudflare Web Analytics, the YouTube player and thumbnails for
  house music, Google Fonts, Google Analytics (used only when the operator sets it up) and the weights of the on-device
  speech model. `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, COOP and a `Permissions-Policy` complete the set.
  API responses are `no-store`.
- **Media privacy.** Direct connections encrypt media between peers. SFU calls encrypt each leg between the browser and
  Cloudflare. TangWong keeps no audio or video recordings. Where meeting transcription is on, it reads the open microphones in
  a meeting room, shows that it is running, and keeps the text for 90 days for people in that room.
- **Files.** Members only. Only raster images, and MP4 and WebM videos on task cards, render inline; everything else, SVG
  and HTML included, is a download with a sandboxing CSP, `nosniff` and a same-origin resource policy.
- **Optional sign-in.** OpenID Connect or OAuth 2.0 with a state, and with PKCE and a nonce where the provider supports
  them. Identities are stored as HMACs, and redirects go only to same-site paths.
- **AI assistants** get read-only tools over OAuth 2.1 with PKCE. The house must allow them, the member picks the houses, and
  every call is checked again inside the house.
- **Supply chain.** `main` accepts changes only through pull requests, which normally need a code owner's approval and green
  checks. Pull requests from forks get no secrets. Third-party actions are pinned to commits, base images and Python packages
  to hashes, and the installers on the home page to checksums. Production files carry a signed build provenance attestation
  ([how to check one](docs/MAINTAINING.en.md#checking-that-production-files-came-from-ci)).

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

These values come from the code on 2026-12-31. The source is named so you can check the current value.

| Limit                                            | Value                                                                                                                                                                                                          | Source                                                                   |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Open connections to one house                    | 50                                                                                                                                                                                                             | `MAX_PEERS` in `apps/worker/src/space-do.ts`                             |
| Movement relay radius                            | 640 px                                                                                                                                                                                                         | `INTEREST` in `apps/worker/rust/src/spatial.rs`                          |
| Near-chat radius                                 | 160 px                                                                                                                                                                                                         | `NEAR_CHAT_RADIUS` in `packages/protocol/src/near.ts`                    |
| Voice circle                                     | 24 to 240 px per person (default 112)                                                                                                                                                                          | `ring` in the `state` message, `packages/protocol/src/index.ts`          |
| Voice and video links per person                 | Mesh prioritizes 8 peers. Optional SFU from 9 participants, up to 49 incoming microphones, 8 cameras and 4 screens                                                                                             | `MAX_MEDIA_LINKS` in `apps/web/src/world/engine.ts`, `sfu.ts`            |
| Talk group, private chat group                   | 8 people each                                                                                                                                                                                                  | `MAX_GROUP`, `MAX_GROUP_MEMBERS` in `packages/protocol/src/index.ts`     |
| Land, rooms, corridors, walls                    | 8,192 tiles, 40, 80, 200                                                                                                                                                                                       | `packages/protocol/src/layout.ts`                                        |
| Decor pieces                                     | 300 in the house, 400 in an area; one area per house, up to 64×48 tiles                                                                                                                                        | `MAX_DECOR`, `packages/protocol/src/area.ts`                             |
| Meeting room                                     | 8 chairs; agenda and action items 40 each; whiteboard 1,500 strokes; written updates kept 14 days; last 10 standup summaries; transcripts for 90 days                                                          | `packages/meeting/src/index.ts`, `MEETING_SPEECH_TTL_MS`                 |
| Shared files                                     | 10 MB per file; 9.5 GB per house (shown as 10 GB). Files are kept until deleted, and a full house refuses new uploads with `quota_full`                                                                        | `MAX_FILE_BYTES`, `HOUSE_FILE_QUOTA` in `packages/protocol/src/index.ts` |
| Files on task cards                              | 10 MB per file, 25 MB for a video; 2 GB per house                                                                                                                                                              | `TK_VIDEO_BYTES`, `TK_HOUSE_QUOTA` in `packages/protocol/src/tasks.ts`   |
| Files of all houses together                     | 4 GB. New uploads stop there (`site_full`), and the hourly monitor warns from 2.8 GB on                                                                                                                        | `SITE_FILE_STOP`, `SITE_FILE_WARN` in `packages/protocol/src/tasks.ts`   |
| Task boards                                      | 30 open boards per house (80 with the closed ones), of which one person makes at most 10 (20); 30 projects, at most 20 by one person; 2,000 active cards per board, 20,000 cards per house, 40 rules per board | `packages/protocol/src/tasks.ts`                                         |
| Chat history                                     | Kept in full until the writer erases their data or the house is deleted                                                                                                                                        | `space-do.ts`                                                            |
| Chat rooms, roles                                | 20 rooms, 100 private groups, 20 roles                                                                                                                                                                         | `packages/protocol/src/index.ts`, `roles.ts`                             |
| Notes, house whiteboard strokes, upcoming events | 60, 800, 30                                                                                                                                                                                                    | `space-do.ts`                                                            |
| Starting chips, daily allowance                  | 1,000, then 200 per member per Bangkok day                                                                                                                                                                     | `START_CHIPS`, `DAILY_CHIPS` in `packages/protocol/src/index.ts`         |
| Chip loans                                       | 1 to 5,000 chips, due in 1 to 14 days; 3 open loans per pair and 10 per person                                                                                                                                 | `packages/protocol/src/loan.ts`                                          |
| Music queue and search                           | 100 songs; 20 searches per person and 40 per network per day, within a site-wide daily cap that keeps a part for people                                                                                        | `packages/protocol/src/music.ts`, `apps/worker/src/directory-do.ts`      |
| What the whole site shares, per day              | 25 new houses, 500 MB of uploads and 60 playlists per person; 200, 1 GB and 240 per network                                                                                                                    | `apps/worker/src/shares.ts`, `directory-do.ts`                           |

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
- **People decide.** The assistant drafts and proposes. A summary goes to Slack only after a person confirmed it, and every
  change it makes on a board can be taken back.
- **Language.** The app is in Thai, with English for the home page, the account pages and some windows. The guides and the
  main documents exist in both languages (`name.md` in Thai, `name.en.md` in English). Code, file names, commit messages and
  pull request titles are in English.

---

## Roadmap

Status on 2026-12-31. Details are in [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md) (Thai) and the changes are in
[`CHANGELOG.md`](CHANGELOG.md).

Done:

- [x] The house: pixel map, avatars, emotes, land, rooms, corridors, ready-made rooms and plans, private rooms, desks, more
      than 4,900 pieces of decor, themes, 16 festivals, areas, cars, farming, fight mode, a simple view and a 3D office
- [x] Talk: proximity voice, video, screen sharing with a pen, calls for the house and to people who are away, talk groups,
      noise suppression, a voice changer, an optional SFU for large calls
- [x] Chat in the style of Slack, a board with notes, votes, whiteboard, files, house music, schedule, notifications
- [x] Meeting rooms with the daily standup, Thai transcripts, summaries for Slack, and cards made from a meeting
- [x] Task boards with sprints, projects, rules, calendar, timeline, mirror cards and import from Trello
- [x] One calendar for the house, with appointments, holidays, leave and due tasks
- [x] Leave requests, team workspaces with 28 tools, connections to GitHub, Trello, Slack and LINE, read-only AI access
- [x] Eight table games with bots, draw & guess, chips, league, loans
- [x] Guest sessions, six sign-in providers, roles with 13 permissions, co-owners, privacy notice and erasure
- [x] PWA, apps for Mac, Windows and Android, CI that deploys on merge and rolls back
- [x] [Local load tests](docs/load-test.en.md) and [mobile and network simulations](docs/mobile-qa.en.md)

Next:

- [ ] Validate calls with a live Realtime SFU application, physical phones and independent networks
- [ ] A signed Windows installer, and the iPhone app in the App Store ([plan](docs/design/iphone-plan.en.md))
- [ ] Cars that drive in the areas beside a house

---

## Documentation

The full index, sorted by audience, is in [`docs/README.md`](docs/README.md).

**For people who use TangWong**

| Topic                                   | English                                                                                                     | Thai                                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Start here: the first ten minutes       | [`guide/README.en.md`](docs/guide/README.en.md)                                                             | [`guide/README.md`](docs/guide/README.md)                                                   |
| The house: walk, build, decorate, areas | [`guide/house.en.md`](docs/guide/house.en.md)                                                               | [`guide/house.md`](docs/guide/house.md)                                                     |
| Talk, chat, board, music, notifications | [`guide/talk-and-chat.en.md`](docs/guide/talk-and-chat.en.md)                                               | [`guide/talk-and-chat.md`](docs/guide/talk-and-chat.md)                                     |
| Games, chips and the league             | [`guide/play.en.md`](docs/guide/play.en.md)                                                                 | [`guide/play.md`](docs/guide/play.md)                                                       |
| Task boards                             | [`guide/task-boards.en.md`](docs/guide/task-boards.en.md)                                                   | [`guide/task-boards.md`](docs/guide/task-boards.md)                                         |
| Meetings, transcripts and summaries     | [`guide/meetings.en.md`](docs/guide/meetings.en.md)                                                         | [`guide/meetings.md`](docs/guide/meetings.md)                                               |
| Looking after a house                   | [`guide/house-owner.en.md`](docs/guide/house-owner.en.md)                                                   | [`guide/house-owner.md`](docs/guide/house-owner.md)                                         |
| Apps for phone and computer             | [`guide/apps.en.md`](docs/guide/apps.en.md)                                                                 | [`guide/apps.md`](docs/guide/apps.md)                                                       |
| Festivals, team workspace, connections  | [Festivals](docs/festivals.en.md), [team](docs/team-hub.en.md), [connections](docs/team-integrations.en.md) | [เทศกาล](docs/festivals.md), [ทีม](docs/team-hub.md), [การเชื่อมต่อ](docs/team-integrations.md) |

**For people who build and run it**

| Topic                                       | English                                                                                                                      | Thai                                                                                                                     |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| From idea to production (one page)          | [`docs/workflow.en.md`](docs/workflow.en.md)                                                                                 | [`docs/workflow.th.md`](docs/workflow.th.md)                                                                             |
| Contributing guide                          | [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md)                                                                                   | [`CONTRIBUTING.md`](CONTRIBUTING.md)                                                                                     |
| Architecture and sequence diagrams          | [`design/architecture.en.md`](docs/design/architecture.en.md)                                                                | [`design/architecture.md`](docs/design/architecture.md)                                                                  |
| Tech stack and code map                     | [`design/tech-stack.en.md`](docs/design/tech-stack.en.md)                                                                    | [`design/tech-stack.md`](docs/design/tech-stack.md)                                                                      |
| Rust in the Worker and browser              | [`docs/rust-wasm.en.md`](docs/rust-wasm.en.md)                                                                               | [`docs/rust-wasm.md`](docs/rust-wasm.md)                                                                                 |
| Configuration: variables, secrets, bindings | [`docs/configuration.en.md`](docs/configuration.en.md)                                                                       | [`docs/configuration.md`](docs/configuration.md)                                                                         |
| Testing: unit, coverage, e2e, smoke, CI     | [`docs/testing.en.md`](docs/testing.en.md)                                                                                   | [`docs/testing.md`](docs/testing.md)                                                                                     |
| The private art and building without it     | [`docs/art.en.md`](docs/art.en.md)                                                                                           | [`docs/art.md`](docs/art.md)                                                                                             |
| Writing a new game                          | [`docs/games/README.en.md`](docs/games/README.en.md)                                                                         | [`docs/games/README.md`](docs/games/README.md)                                                                           |
| Game rules and sources                      |                                                                                                                              | [Pok Deng](docs/design/games/pokdeng.md), [Dummy](docs/design/games/dummy.md), [Thai chess](docs/design/games/makruk.md) |
| Architecture decision records               | [`docs/adr/README.md`](docs/adr/README.md)                                                                                   |                                                                                                                          |
| Deployment                                  | [`docs/DEPLOY.en.md`](docs/DEPLOY.en.md)                                                                                     | [`docs/DEPLOY.md`](docs/DEPLOY.md)                                                                                       |
| Reviewing, merging and releasing            | [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md)                                                                           | [`docs/MAINTAINING.md`](docs/MAINTAINING.md)                                                                             |
| Running it: monitor, incidents, recovery    |                                                                                                                              | [`docs/operations.md`](docs/operations.md), [`docs/recovery.md`](docs/recovery.md)                                       |
| Thai speech: private Worker and GPU host    | [`apps/speech/README.md`](apps/speech/README.md), [`apps/asr/README.md`](apps/asr/README.md)                                 | [`apps/speech/README.th.md`](apps/speech/README.th.md), [`apps/asr/README.th.md`](apps/asr/README.th.md)                 |
| Package overviews                           | [`apps/web`](apps/web/README.md), [`apps/worker`](apps/worker/README.md), [`packages/protocol`](packages/protocol/README.md) |                                                                                                                          |
| Security                                    | [`SECURITY.md`](SECURITY.md) (both languages)                                                                                |                                                                                                                          |
| Getting help, governance, code of conduct   | [`SUPPORT.md`](SUPPORT.md), [`GOVERNANCE.md`](GOVERNANCE.md) (both languages)                                                | [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)                                                                               |
| Roadmap, changelog, working log             | [`CHANGELOG.md`](CHANGELOG.md)                                                                                               | [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md), [`DEVLOG.md`](DEVLOG.md)                                                 |
| Asset licences                              | [`NOTICE.md`](NOTICE.md)                                                                                                     | [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)                                                                       |

---

## Contributing

Contributions are welcome. Start with the one-page summary ([English](docs/workflow.en.md),
[ภาษาไทย](docs/workflow.th.md)), then read the full guide ([English](CONTRIBUTING.en.md),
[ภาษาไทย](CONTRIBUTING.md)). In short:

1. For anything bigger than a small fix (a feature, a game, a protocol or storage change), open an issue first.
2. Work on a branch (team members) or a fork (everyone else), with tests next to the change. Run
   `pnpm lint && pnpm typecheck && pnpm test`, and `pnpm e2e` if you touched the interface or WebRTC.
3. A change that people can see also adds an entry in Thai and English to `apps/web/public/updates.json`
   ([how](docs/updates.en.md)). It appears on the What's new page after the deploy.
4. Open a pull request and fill in the template. The checks `check`, `e2e` and `dependency-review` must pass. Branches
   of this repository also get a live preview.
5. A code owner reviews it. Once it is approved and green, it goes through the merge queue (tested again on top of the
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

- The LimeZu pixel art ("Modern Interiors", "Modern Exteriors", "Modern Farm", "Modern Office" and related packs,
  [limezu.itch.io](https://limezu.itch.io)): house, rooms, floors and walls, decor, trees, animals, vehicles, doors and
  character parts, and the PWA icons built from them. It is licensed to the project for use in the game and may not be
  redistributed. A copy of this repository builds the full web client only once you supply your own art at the same paths.
- The chess pieces, used with the artist's permission. They are not released under MIT.
- The speech models, which are downloaded and never stored here. Each has its own licence, named in
  [`NOTICE.md`](NOTICE.md).

The web fonts (Anuphan, Kanit, Pixelify Sans) are loaded from Google Fonts under the SIL Open Font License 1.1 and are
not part of this repository.

Contact: [info@biggo-analytics.com](mailto:info@biggo-analytics.com).
