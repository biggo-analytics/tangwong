# Changelog

Notable changes to TangWong (ตั้งวง), newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

TangWong is a web app that deploys continuously from `main`, so it has no version numbers: each section is the date the changes reached `main`. The repository was re-created on 2026-12-10 with rewritten history; pull request and issue numbers from before that date refer to a private archive and are left out here. For the reasoning behind larger changes, see the [architecture decision records](docs/adr/README.md). The day-by-day working notes are in [`DEVLOG.md`](DEVLOG.md) (Thai).

## Unreleased

### Added

- See who is in each room, confirm before leaving the house in Simple view and pin board notes with pictures or sketches.
- Set listening levels per person and account on this device. Select multiple housemates for one round of table invitations.

- Browse What’s new by month, with the full history still available. Both feature and fix pull requests now require a new Thai and English update.
- Local mic, camera and screen sharing reminders with elapsed times, a stop-all button, three protection levels and optional system notifications.
- Optional Google Analytics 4 through gtag.js ([ADR 0029](docs/adr/0029-google-analytics.md)): set the Worker secret `GA_MEASUREMENT_ID` to turn it on. Page views carry cleaned addresses (no house id or invite token), the user id is a keyed hash of the member id, Google signals and ad personalisation are off, and the house, games, media and feature use send a few rate-limited events. The CSP allows only Google's GA4 hosts without ads features, and erasing your data removes the GA cookies.
- Four house themes with owner previews, live updates and a separate day/night preference for each visitor.
- Optional Cloudflare Realtime SFU for large house calls and meetings, with direct audio fallback ([ADR 0024](docs/adr/0024-realtime-sfu.md)).
- Local nine-browser WebRTC, mobile reconnect and [load tests](docs/load-test.en.md), plus a [physical phone test plan](docs/mobile-qa.en.md).
- `NOTICE.md`, which states what the MIT licence covers and what it does not (the LimeZu pixel art and the icons built from it, among others).
- A CI step that fails when an image file is committed, with an allowlist in `.github/allowed-images.txt`.
- Code coverage with minimum thresholds for the worker (istanbul), `packages/protocol` and the web app (V8), in addition to the game packages.
- Unit tests for the web app's logic modules (`lib`, `world`, board and art helpers), with a pixel canvas helper for drawing code.
- Tests for TURN credentials (`apps/worker/src/ice.ts`) and the LINE API calls.
- A documentation index (`docs/README.md`), an ADR index with a template (`docs/adr/README.md`) and this changelog.
- Placeholder art for people without access to the private art: `art.manifest` lists every image with its size, and `pnpm art --placeholders` draws a plain stand-in for each, so the web client builds and every test runs (ADR 0022). CI for a pull request from a fork uses them instead of failing, and the dev container falls back to them.
- A voice check readout for finding out why someone cannot hear someone. Open a house with `?voicecheck=1` (remembered in that browser; `?voicecheck=0` turns it off) to see, for each voice link, its state, the bytes and sound received, whether the speaker is playing, and what your own mic is doing. Nobody else sees it.

### Changed

- Repaint an idle map only for what is in view. With everybody standing still a new house now paints about 3 times a second instead of 27, and walking or a camera outside the view no longer costs a repaint.
- Fetch the house's files side by side when a returning visitor opens a house link. On a simulated 80 ms, 20 Mbps line the map shows after 788 ms instead of 924.
- Write fewer rows and wake Durable Objects less often. Usage counts wait on the connection and are written every five minutes as one row a person and day, unchanged values are not written again, and the house alarm runs when something is due or within 30 seconds after a task board changes, not every 30 seconds.
- Ask for the chip balance when it changes instead of every 30 seconds. The bank tells the house, and the house tells the open pages of the people whose chips moved. A visible page still checks every five minutes. In a model of an evening with eight people, this and the change above cut rows written by 70%, Durable Object requests by 83% and Worker requests by 86% ([measurements](docs/performance.md), Thai).
- Batch SFU track matching, standup cutoffs, meeting lock checks, media accounting, land reclamation, scheduling polls and deep chat pages with Rust. Recheck the exact speaker connection after transcription.
- Process shared-screen strokes, meeting summaries, room contents, game decisions, active connections, monitor history and project updates in batches with Rust. Keep legacy message formats and per-viewer privacy.
- Redraw the 3D office with per-pixel light: a warm sun with soft shadows, light from the sky that fades in corners, lamps and lit screens at night, and floors, walls and fabrics whose texture is computed in the shader. Furniture takes its shape and colours from the pixel pictures, and people have natural proportions. Slower graphics cards get a lighter picture automatically, and nothing is drawn while nothing moves.

- Extend the Worker’s Rust calculations to standups, office bookings, layout edits, furniture, game rules and monitor totals. Share poll counts within a broadcast and keep selections private. Convert microphone samples in the isolated speech container with a separate Rust module.

- Batch house audience checks, room geometry, board rules, standup ranking and anonymous vote counts in the existing [Rust module](docs/rust-wasm.en.md). Keep v1 clients, stored houses and games compatible. CI compares adapters and exercises 10 to 50 participants.

- Run all Chrome and WebKit tests alongside the other CI jobs. Balance six Chrome and ten WebKit runners using recorded file durations from two full runs, build once per browser runner and verify the complete test inventory before release.

- General is now the default for mic, camera and screen sharing reminders in browsers without a saved preference. It reminds after 15 minutes of inactivity and leaves the devices on. Continuing a screen share outside a meeting requires confirmation. Saved choices are preserved.
- House dialogs now follow the day and night themes. Search members by name or role, filter by who is online, and open Manage beside a member to review actions and their consequences.
- The admin monitor shows what each person did, by name, over 7, 30 or 90 days ([ADR 0028](docs/adr/0028-usage-by-person.md)): time in the house and in each kind of area, visits and the hours they start, phone or computer, time with the mic, camera or screen share on and in calls, how often each feature is used, game rounds and play time, and the audio, video and screen traffic browsers report by path (direct, TURN, SFU). A searchable, sortable list opens each person's breakdown. Houses keep these as daily totals for 90 days; erasing your data removes them. The system section can also show Cloudflare's own TURN and SFU traffic for the month when the Worker has an analytics token, and the trend chart gains mic, camera and screen-share time and traffic by path.
- Every value the admin monitor keeps a history for can be looked at back in time. Any quality value, activity or game opens in the trend chart, which marks the watch threshold and the range total; quality rows carry a sparkline for the chosen range; a chart under the release table shows each release's share of API samples per slot during a rollout. Incidents switch between the last 24 hours and seven days with a stacked chart by state, and the action history lists all seven days. The system section adds daily and cumulative charts of new houses and new accounts (by sign-in provider) over 30 or 90 days and open reports by day and category, and an opened house shows members by join day. Values with no stored history (online totals, the music quota of earlier days, database sizes) say so. All history is counts only, read from data that was already kept ([ADR 0027](docs/adr/0027-admin-monitor.md)).
- The admin monitor (`/admin`) is laid out as six sections with a sticky navigation bar: an overall status (ok, watch, problem) with a list of what needs a look, linked to its section; service quality coloured by reading guides; incidents with state filters next to the feature switches and the action history; usage trends with an axis, per-metric tiles and hatched gaps for slots with no records; houses with filters, a capacity bar and a status per house; and system data. Nothing is collapsed any more, the automatic update choice is remembered, and the monitor chunk has its own size budget instead of counting against the player client.
- Busy houses batch nearby movement updates for compatible browsers. Existing clients still receive single position updates.

- House roles replace the moderator role. The owner makes roles, each with a name, a colour and any of nine permissions (decorate, build rooms, manage tables, look after desks, chat and the board, see every private chat room, ask people to leave, give roles to others), and a member may hold several roles and gets all of their permissions. Existing houses get two roles, ผู้ช่วยดูแล (every permission but giving roles) and ช่างตกแต่ง (decorate): moderators move to the first and members allowed to decorate to the second. Only the owner links a LINE group now ([ADR 0023](docs/adr/0023-house-roles-and-permissions.md)). The members dialog has tabs for members, roles and house settings, and permission changes reach everyone at once.
- A poke rings like a call (a repeating two-tone ring for up to 12 seconds) until it is answered or you touch the page, instead of a single chime that was easy to miss.
- Throwing an item no longer plays a whoosh and a splat. A quiet bell plays once when the item lands.
- When more people are in voice range than the link limit, links that already work are kept ahead of someone a step nearer, so who you hear does not flip back and forth as people move.
- BigGo Analytics is named as the copyright holder, and `info@biggo-analytics.com` is given as a contact for conduct and security reports.
- `.gitignore` ignores every image type in every folder.
- `SECURITY.md` states that only the latest `main` receives fixes.
- `scripts/github-setup.sh` sets the default branch to `main` and checks that `ART_DEPLOY_KEY` is set for Actions and Dependabot.
- The preview smoke test waits until the preview serves the new build.
- The documentation was brought in line with the current code, and missing guides were added. It also describes house roles in place of moderators.
- The house takes less of the browser's CPU. An idle map looks at its picture about half as often as the screen refreshes instead of on every frame, and paints only when something on it changed; a map hidden under a game table, the online meeting or the house call's big view is painted at most once a second; and the work done for every piece of furniture on every frame is now done once per change of the furniture. The "talking" bars in the people list and two progress bars are moved by the compositor, where they used to make the browser lay the page out on every frame. The screens that show who is talking are drawn again only when someone starts or stops, not with every reading of the mic, and a friend whose mic is off is listened for once a second instead of ten times.

### Removed

- Pilot images are no longer deployed: the build drops `_pilot/`, `apps/web/public/.assetsignore` excludes it, and the smoke test checks that production does not serve it.
- Images are stripped from Playwright traces before CI uploads them (`scripts/strip-traces.mjs`).

### Fixed

- The house no longer sends members internal fields of the other people inside, such as their device id. The web client never read them.
- Keep the same message in view when older chat history arrives during a resize, including on WebKit.
- The report category and send button keep a touch target of at least 44 pixels after rotating a phone.
- Layered character portraits show the face instead of cropping it at the eyes. Member lists stay usable on small screens when the keyboard opens, and keyboard users can move between dialog tabs with the arrow keys.
- The production deploy check and the hourly production monitor no longer fail on Cloudflare's Bot Fight Mode, which answers GitHub's runners with a challenge (HTTP 403). They check the same Worker at its workers.dev address and only ask `tangwong.biggo-analytics.dev` to answer, so the automatic rollback works again. Files that a new build adds are asked again for up to a minute while the deploy reaches every location.
- Voice comes back by itself, without reloading the page:
  - A mic taken away by another app, a headset or an unplugged device is opened again, and the new track goes to everyone you are linked to. If the chosen mic is gone, the computer's default mic is used. An audio context the system suspended (the mic's level meter and effect run in it) is resumed.
  - A friend's voice that the system paused (a phone call, another app taking the speakers, a locked phone) plays again.
  - The relay (TURN) passwords are fetched again every two hours and when you come back to the page, so a long session can still rebuild a dropped link.
- The red hang-up button had red text on a red background. It is readable now.
- A browser tab that was duplicated gets its own tab id, so the house no longer drops each copy as the other's ghost.
- The person card stays inside the map and above the dock, and scrolls when it is too tall.
- The `label` workflow runs again. It used `pull_request_target`, which GitHub blocks by default in public repositories since 2026-12-02, so every run ended in `startup_failure`. It now runs on `pull_request` and labels pull requests from branches in this repository; maintainers label pull requests from forks by hand.
- The preview workflow retries GitHub's API when it posts the preview link, and warns instead of failing when the API does not answer. The preview itself is already deployed and tested by then.
- Internal infrastructure details and a private prototype link were removed from `DEVLOG.md`.

## 2026-12-24

### Changed

- Run movement and binary message handling, bot strategies for eight games, scheduling, speech limits, quota checks and ledger calculations in Rust WebAssembly in the existing TypeScript Worker ([PR #102](https://github.com/biggo-analytics/tangwong/pull/102), [backend guide](docs/rust-wasm.en.md)). Existing house data, table snapshots, Cloudflare bindings and protocol v1 remain compatible.
- Build the pinned module from source in GitHub Actions. Check native Rust, Clippy and parity in workerd, compare two hot paths, exercise legacy and batched movement, and run browser checks for large calls, monitoring and new house layouts.

### Fixed

- Dummy bots wait until their first meld to lay off cards. Restored tables with no legal bot action stop polling and still honor a pending turn deadline.
- Save a connected member’s visit before immediate navigation so the most recently visited house stays first.

## 2026-12-14

### Added

- Open **สมาชิก → สมุดประจำบ้านของฉัน** to see a private timeline, five participation levels and eight badges for each house. Members can choose one earned badge to display beside their name ([#23](https://github.com/biggo-analytics/tangwong/pull/23), [ADR 0026](docs/adr/0026-house-journal.md)).
- Thank one friend per house each day. Participation counts once per Bangkok calendar day, starting with this update. Days away never lower a level. The 100-day badge uses the original date you joined the house.
- Added a contributor guide covering development commands, the architecture and the release process ([#18](https://github.com/biggo-analytics/tangwong/pull/18)).
- A linked account now lists its houses across devices after checking current membership. Members can review linked accounts, sign out on all devices and erase account data across devices ([#20](https://github.com/biggo-analytics/tangwong/pull/20)).
- Added [Safari installation instructions and an Xcode prototype for macOS and iPhone](apps/apple/README.md). The prototype is available as source code.
- Operators can review activity and reports, resume membership indexing and verify a release against the deployed Worker version. CI rehearses local recovery and checks the previous deployment before an automatic rollback.

### Changed

- Game tables and draw & guess now update the countdown once per second. Turn rings update 20 times per second, and the หาสายลับ speaking indicator fades between two static glows to reduce repaints ([#24](https://github.com/biggo-analytics/tangwong/pull/24)).
- The browser releases each idle character's 2.3 MB pose sheet after three minutes and rebuilds it on demand.
- Game tables, screen sharing, the room builder, decoration panels and music use separate downloads. The game list no longer bundles server-only game engines and bots ([#17](https://github.com/biggo-analytics/tangwong/pull/17), [#20](https://github.com/biggo-analytics/tangwong/pull/20)).
- Navigation, chat, calls and game tables adapt to smaller screens. The map and shared board do less rendering work when idle.

### Fixed

- The turn ring used to empty halfway through a turn because each redraw reset its duration. It now tracks the full turn and reaches zero with the countdown.
- Pressing Escape as soon as a chat message menu opens now closes it reliably.
- Drawing on a shared screen no longer blocks the call controls. WebKit uses the visible viewport when the browser resizes.

## 2026-12-13

### Added

- Enabled Google, GitHub, Microsoft and LINE sign-in on the live site. Guest access remains available. The sign-in screen shows configured providers only. Facebook and Discord support exists in the code and remains disabled in production ([ADR 0021](docs/adr/0021-more-sign-in-providers.md)).

## 2026-12-10

### Added

- The house owner can rename the house (`PATCH /api/houses/:id`).

### Changed

- The repository was re-created as `biggo-analytics/tangwong` with rewritten history.
- Dependency updates for the runtime and tooling groups and for `actions/setup-node`.

## 2026-12-05

### Added

- New houses start with the whole office wing (rooms, corridors and a ready-made meeting room) already placed.

### Changed

- The talking ring also lights for short sounds.

### Removed

- Every image was removed from the repository. The pixel art now comes from the private art repository through `pnpm art` (see `docs/art.md`).

## 2026-12-04

### Added

- Voice changer, with a badge so others know the voice is changed.
- Play a table game from anywhere in the house, and talk with the people at the same table.
- Viewers can watch a shared screen or a camera full screen.
- An image viewer on the page instead of a new tab.
- Each built room chooses how voices carry inside it: the whole room, or only people nearby.
- A ready-made meeting room works like the house's meeting room, with its own state.
- New houses get a smaller under-house map (map v2) with an entrance in the back wall and no built-in meeting room.
- Rooms and game tables in two side-panel tabs, and a ring that shows who is talking.
- `kitty301` became a code owner alongside `chaiyaphum`.

### Changed

- Night lighting lights rooms evenly.
- The pixel art is fetched from the private art repository instead of being kept in this one.

### Fixed

- A person no longer appears twice on the map.
- Voice keeps working across tab switches.

## 2026-12-03

### Added

- Thai chess (makruk) with the counting rules.
- Members can lend and repay chips (ADR 0020).
- Web Push notifications for members who are away (ADR 0019).
- People inside the meeting room can lock it so others knock first.
- House staff can turn off adding bots per table.
- A pop-out call window, a room tools menu and help split into tabs.
- English versions of the game-module guides.

### Changed

- The `ws` package is pinned through an override, and the e2e port can be set with `E2E_PORT`.

## 2026-12-02

### Added

- Room building: land, rooms, corridors, automatic doors, interior walls, ready-made rooms and office plans, room owners with lock and knock (see `docs/ROOM_BUILDER_PLAN.md`).
- Desks, a large catalogue of decor, game table sets that can be placed in the house, and character poses.
- New games: checkers (หมากฮอส), chess and spy.
- Slack-style chat with rooms, threads, private messages, reactions, search, and files tied to chat rooms.
- Shared house music from YouTube, with optional search through `YOUTUBE_API_KEY`.

### Changed

- House chat keeps its full history instead of the latest messages only.
- Google sign-in also asks for the email address, shown only to the account owner.
- The house file quota was raised to 10 GB, and files never expire (decided on 2026-11-28, ADR 0009).
- Dependency updates (Hono, Vitest, Wrangler, Vite, Biome).

### Removed

- The 8-bit radio, replaced by house music.
- Houses are no longer erased for being idle (decided on 2026-11-28, ADR 0013).

### Fixed

- Spy players who sit at the same moment get the next free seat.
- Pilot page images are no longer copied into the production build.

## 2026-11-23

### Added

- An open-source contribution flow: pull requests with required review, automatic deploys with a smoke test, and a preview per pull request (ADR 0017).
- A merge queue, dependency review, build provenance attestations, OpenSSF Scorecard, release notes by label, Discussions and a dev container for Codespaces (ADR 0018).

### Changed

- Preact 11, TypeScript 7 and Vitest 5.

## 2026-11-22

### Added

- The meeting room has two modes: an online meeting view and sitting in the room on the map, with a shared room chat.

### Fixed

- A call whose offer was lost on the way into a private room restarts.

## 2026-11-21

### Added

- First public version: the pixel house with proximity voice, video and screen sharing over a WebRTC mesh, whisper rooms, chat, notes, whiteboard and invitations.
- Pok Deng with bots, a commit–reveal deck and a player cut, following the researched rules.
- Dummy (Thai rummy) with bots, played for points.
- File sharing, draw and guess, and a league with badges.
- Optional Google and LINE sign-in, LINE group reminders and a call size cap.
- House handover and deletion, and a layout that works on phones.
- A PDPA privacy notice, and members can erase their own data (ADR 0012).
- Operator tools (`pnpm admin`) (ADR 0013).
- House owners set up the card tables (ADR 0014).
- Games became modules on one shared table host, with tic-tac-toe as the example game (ADR 0015).
- A meeting room with a daily standup runner (ADR 0016).
- End-to-end tests in WebKit as well as Chrome.
- The MIT licence.
- Production served at `https://tangwong.biggo-analytics.dev`, with Cloudflare Web Analytics.
