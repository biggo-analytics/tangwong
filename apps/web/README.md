# @tangwong/web: the web client

`@tangwong/web` is the browser app of TangWong. It is a Vite + Preact single-page app and an installable PWA. It
draws the pixel world on a Canvas 2D, talks to the Worker over HTTP and WebSockets, and connects people to each other
with WebRTC. The apps for [Mac and iPhone](../apple/README.md), [Android](../android/README.md) and
[Windows](../windows/README.md) open this same client from the site, so a change here reaches them without a new
version of the app.

The Worker in [`apps/worker`](../worker/README.md) serves the built files from `apps/web/dist` and answers `/api/*`.
How the parts fit together is described in [`docs/design/architecture.en.md`](../../docs/design/architecture.en.md).

The Worker bundles its own [Rust/Wasm module](../../docs/rust-wasm.en.md). The PWA uses the TypeScript protocol, game
catalog and per-player views. It never downloads or caches the Worker module. The web build also needs rustup to compile
four modules that load on demand: `world` for the map geometry, `audio` for speech capture
([ADR 0039](../../docs/adr/0039-browser-wasm.en.md)), `hint` for a hint in Dummy
([ADR 0042](../../docs/adr/0042-dummy-hints.en.md)) and `agenda` for the days and columns of the calendar
([ADR 0057](../../docs/adr/0057-house-calendar.en.md)). Keep their generated files out of Git.

## The art requirement

Most of the pixel art (floors, walls, furniture, characters, doors and the meeting room) comes from licensed LimeZu
packs. Their licence forbids redistribution, so the images are not in this public repository. They live in the
private repository `biggo-analytics/tangwong-art`.

- Run `pnpm art` at the repository root to copy the images into the working tree. It needs read access to
  `tangwong-art` and uses the commit pinned in [`art.lock`](../../art.lock).
- For development and browser tests without private art, run `pnpm art --placeholders`. Visual review and release builds require the licensed assets. GitHub Actions uses placeholders on fork pull requests.
- Never commit an image. `.gitignore` ignores image files, and CI fails on any tracked image that is not listed in
  `.github/allowed-images.txt`.

The details, and what you can do without the art, are in [`docs/art.en.md`](../../docs/art.en.md). Every asset and its
licence is listed in [`docs/ASSET_LICENSES.md`](../../docs/ASSET_LICENSES.md).

## Folder layout

| Path           | What it holds                                                                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `index.html`   | The only page that is built and deployed                                                                                                                                                                                                                                 |
| `src/main.tsx` | Entry point: renders `App`, or the admin monitor at `/admin`. In production builds it also registers the service worker, watches for a newer release and sends error reports                                                                                             |
| `src/ui/`      | Screens and panels (`.tsx`). `tasks/` holds the task boards and `team/` the team rooms                                                                                                                                                                                   |
| `src/lib/`     | Logic without UI. It never imports from `ui/`, `world/`, `games/` or `modules/`. The build writes its four Wasm modules to `lib/generated/`, which is not in Git                                                                                                         |
| `src/world/`   | The map engine and the 3D office                                                                                                                                                                                                                                         |
| `src/art/`     | Art catalogs, the modules that load the LimeZu atlases, the parts drawn in code and the scripts of the design pilot pages                                                                                                                                                |
| `src/games/`   | One folder per game screen (`pokdeng`, `dummy`, `xo`, `hos`, `chess`, `makruk`, `spy`, `stumps`), the board-game parts (`board/`), the shared kit (`kit/`) and the registry of game screens (`index.ts`). See [`docs/games/ui-kit.en.md`](../../docs/games/ui-kit.en.md) |
| `src/modules/` | Features with one entry point and their own styles. `support/` is the form for reports to the operator. `pnpm module <name>` starts a new one ([guide](../../docs/modules.md))                                                                                           |
| `src/styles/`  | CSS files. `main.tsx` loads the shared ones, and a screen that loads on demand imports its own                                                                                                                                                                           |
| `public/`      | Files copied as they are (see below)                                                                                                                                                                                                                                     |
| `scripts/`     | Build helpers, art tools and checks of the build (see below)                                                                                                                                                                                                             |
| `test/`        | Unit tests (Vitest)                                                                                                                                                                                                                                                      |
| `e2e/`         | End-to-end tests (Playwright)                                                                                                                                                                                                                                            |

`node scripts/architecture.mjs` at the repository root (part of `pnpm check`) fails when a file breaks these borders, or
when nothing imports it.

### `src/ui/`

| Subject                         | Files                                                                                                                                                                                                                                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outside a house                 | `App.tsx` (picks the page), `Landing.tsx`, `SignIn.tsx`, `Home.tsx` (the list of houses), `HousePicker.tsx` (a new house), `AccountPanel.tsx`, `MailSettings.tsx`, `Pricing.tsx`, `Updates.tsx`, `Privacy.tsx`, `AiAccess.tsx`, `AppDownloads.tsx`, `Profile.tsx` and `LzEditor.tsx` (name and character) |
| The house screen                | `House.tsx` holds the connection and joins the map, the panels and the windows. It is the largest screen. `ViewPicker.tsx` switches between the map, `SimpleView.tsx` and `OfficeView.tsx`                                                                                                                |
| Chat                            | `Chat.tsx`, `Chat*.tsx`, `FeedCard.tsx`, `GithubRooms.tsx`, `Votes.tsx`, `SchedBar.tsx`, `Remind.tsx`, `RoomNotify.tsx`, `ImageViewer.tsx`, `SketchPad.tsx`, `Files.tsx`                                                                                                                                  |
| Voice, video and screen sharing | `Voice.tsx`, `Call.tsx`, `CallerCard.tsx`, `ShareView.tsx`, `PipPopup.tsx`, `Seminar.tsx`, `MediaProtection.tsx`, `PersonVolume.tsx`, `VolumeMixer.tsx`, `SoundPicker.tsx`                                                                                                                                |
| Meeting room, daily work, leave | `Meeting.tsx`, `Meeting*.tsx`, `Meet*.tsx`, `Standup*.tsx`, `TranscriptDownload.tsx`, `DailyWork.tsx`, `DailyWorkPanel.tsx`, `VoiceDraft.tsx`, `LeaveForms.tsx`, `LeaveMore.tsx`                                                                                                                          |
| Calendar                        | `Calendar.tsx` (the page), `CalendarForm.tsx` (making and changing an item, finding a time, settings), `calendar/` (its views and parts), `OffDays.tsx` (the signs of holidays and leave at rooms and people)                                                                                             |
| Task boards and team rooms      | `tasks/` (the open card, `views/` and `tools/` are chunks of their own), `team/`                                                                                                                                                                                                                          |
| Decorating and building         | `Decorate.tsx`, `DecorCatalog.tsx`, `DecorBars.tsx`, `BuildRooms.tsx`, `ThemePicker.tsx`, `Areas.tsx`, `AreaPanel.tsx`                                                                                                                                                                                    |
| Things on the map               | `MapCard.tsx`, `Rooms.tsx`, `Desks.tsx`, `DeskNote.tsx`, `CarHud.tsx`, `Fight.tsx`, `PoseMenu.tsx`, `Touch.tsx`, `LifeScene.tsx`, `FestivalLayer.tsx`, `NewYear.tsx`                                                                                                                                      |
| Games and chips                 | `Tables.tsx`, `Games.tsx`, `GameGallery.tsx`, `GameInvite.tsx`, `BoardSetCard.tsx`, `SpotPicker.tsx`, `League.tsx`, `Loans.tsx`                                                                                                                                                                           |
| Board, bookings and activities  | `Board.tsx`, `BoardCards.tsx`, `NoteSocial.tsx`, `NextEvent.tsx`, `Schedule.tsx`, `Activities.tsx`, `*Activities.tsx`, `Journal.tsx`, `GroupPhoto.tsx`, `FestivalPanel.tsx`, `Music.tsx`                                                                                                                  |
| Members, notices and settings   | `Members.tsx`, `RolesPanel.tsx`, `CoOwner.tsx`, `SecurityLog.tsx`, `Subscription.tsx`, `BellPanel.tsx`, `Push.tsx`, `Dnd.tsx`, `StatusPop.tsx`, `AwayCard.tsx`, `Tour.tsx`, `StaleBar.tsx`                                                                                                                |
| Admin monitor                   | `Monitor.tsx` and `Monitor*.tsx`                                                                                                                                                                                                                                                                          |
| Shared parts                    | `common.tsx` (icons, windows, small controls), `fullscreen.ts`, `SettingGroup.tsx`                                                                                                                                                                                                                        |

### `src/lib/`

| Subject              | Files                                                                                                                                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection and state | `api.ts` (HTTP client), `store.ts` (app state as signals, and the route), `live-socket.ts` (the life of one WebSocket), `house.ts` (the house: every message in and out), `table.ts` and `tables.ts` (game tables), `poll.ts`                                                                     |
| Releases and figures | `lazy.tsx`, `lazy-screen.tsx` and `stale-build.ts` ([code on demand](#code-that-loads-on-demand)), `client-errors.ts`, `analytics.ts`, `quality.ts` (counts of voice problems for the monitor), `traffic.ts` (bytes per kind of media)                                                            |
| Voice and video      | `rtc.ts` (the WebRTC mesh), `sfu.ts` (large calls), `media.ts` (camera and microphone), `media-privacy.ts` (reminders to switch them off), `noise-*`, `voicefx.ts` (voice changer), `voice-stats.ts`, `voicecheck.ts`, `mixer.ts`, `sounds.ts`, `person-volume.ts`, `pen-kept.ts`, `pen-erase.ts` |
| Speech in a meeting  | `meeting-capture.ts`, `capture-audio.ts`, `meeting-captions.ts`, `meeting-tools.ts`, `speech-*`, `standup-*.ts`, `work-summary.ts`                                                                                                                                                                |
| Notices              | `push.ts`, `android-push.ts`, `native-call.ts`, `notices.ts` (the bell), `tab-notice.ts`, `remind.ts`, `sched.ts`, `dnd.ts`, `away.ts`                                                                                                                                                            |
| Chat                 | `markdown.ts`, `chat-links.ts`, `pending.ts`, `paste-images.ts`, `shrink-image.ts`, `viewer.ts`                                                                                                                                                                                                   |
| Task boards          | `tasks.ts` (the store), `task-files.ts`, `task-undo.ts`, `task-inbox.ts`, `task-notices.ts`                                                                                                                                                                                                       |
| Rust modules         | `browser-wasm.ts` loads `world` and `audio`, and compiles `hint` and `agenda` for their screens                                                                                                                                                                                                   |
| The rest             | `music.ts`, `loans.ts`, `new-year.ts`, `fireworks.ts`, `my-houses.ts`, `report-news.ts`, `i18n.ts` (Thai or English; most screens inside a house are Thai only), `standalone.ts` (which app shows the page), `viewport.ts`, `util.ts` and other small helpers                                     |

### `src/world/`

| Subject                 | Files                                                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The map                 | `engine.ts` (drawing, walking and input, the largest file of the client), `hearing.ts` (who hears whom), `layout.ts` (painting of land, floors and walls), `levels.ts`, `people.ts`, `lights.ts`, `top-order.ts`, `table-top.ts` |
| Rooms and doors         | `builder-rules.ts` (what the room builder allows), `prefab-art.ts`, `auto-door.ts`, `door-art.ts`, `area-door.ts` (the way between a house and its areas)                                                                        |
| Seats, poses and things | `seat.ts`, `desk-walk.ts`, `desk-notes.ts`, `pose-track.ts`, `pose-draw.ts`, `usable.ts` (what the key E does), `car.ts`, `fight.ts`, `fight-pose.ts`, `life-scene.ts`                                                           |
| Decorating              | `decor-tools.ts`, `boxselect.ts`, `pick.ts`, `free-spot.ts`                                                                                                                                                                      |
| Less work per frame     | `frame-budget.ts`, `idle-view.ts`, `canvas-size.ts`, `hud-room.ts`, `tag-fit.ts`, `input-target.ts`                                                                                                                              |
| The 3D office           | `office-*.ts`: the model of the building, its furniture and people, the camera, and the WebGL drawing with its shaders and quality levels                                                                                        |

### `src/art/`

- Catalogs: `decor.json` (furniture), `rooms.json` (floors and walls), `chars.json` (characters), `trees.json`,
  `cars.json`, `space.json`, and one list per group of outdoor pieces in `pack/`. Each list in `pack/` is a chunk of
  its own.
- Drawn in code: `art.js` (tiles, icons and the old map), `cards.js`, `chips.js`, `stumps.js`, `spy-drawn.ts`,
  `fight-items.ts`, `held.ts`, `board-view.ts` (the view behind a task board).
- Atlases and sprites: `decor.ts`, `furniture.ts`, `chars.ts`, `lzdraw.ts`, `poses.ts`, `pose-sprite.ts`,
  `farm-pose.ts`, `board-set.ts`, `game-set.ts`, `spy-set.ts`, `themes.ts`.

### `public/`

| File                                       | Purpose                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_headers`                                 | Security headers, Content Security Policy and cache rules                                                                                         |
| `sw.js`                                    | Template of the service worker: the offline shell, Web Push and clicks on notifications                                                           |
| `startup.js`                               | Asks for the files of a house early when someone opens a house link, and recovers a page that arrived without its code or styles during an update |
| `manifest.webmanifest`, `offline.html`     | The installable app and its offline page                                                                                                          |
| `updates.json`                             | The news shown at `/updates`                                                                                                                      |
| `trello-connect.html`, `trello-connect.js` | The page where Trello returns after a person connects it to a team room                                                                           |
| `licenses/`                                | Licence notices that ship with the app                                                                                                            |
| `.assetsignore`                            | Files that Wrangler never uploads                                                                                                                 |

`vite.config.ts` also creates files at build time. It draws the app icons and the pictures of the first page, packs the
catalogs and the props of Spy, and moves the speech kernel out of its package into a file of its own. It writes the
build number to `dist/build.json` and fills it, together with the list of shell files, into `dist/sw.js`. The files of
a house go into `dist/startup.js`.

### `scripts/`

| Script                                                                             | Purpose                                                                                                                                                                                |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `icons.mjs`, `welcome-art.mjs`, `welcome-features.mjs`, `pixel-scene.mjs`          | Draw the PWA icons and the pictures of the first page from the atlases. `vite.config.ts` runs them on every build and when the dev server starts                                       |
| `catalogs.mjs`, `spy-atlas.ts`                                                     | Pack the catalogs of furniture and characters and the props of Spy for the build                                                                                                       |
| `updates-pages.mjs`                                                                | Splits the [news](../../docs/updates.en.md#the-files-that-the-page-reads) into the files that its page reads while people scroll. The build runs it, and the release once more         |
| `pwa.test.mjs`                                                                     | Checks the built `dist/` with `node:test`: the [size limits](#size-limits), the manifest, the service worker, the security headers, and that no LimeZu sheet as bought is in the build |
| `audio-worklet.test.mjs`, `noise-parity.mjs`, `audio-fixtures.mjs`                 | Compare the built sound processors with their reference. The build check runs them                                                                                                     |
| `audio-benchmark.mjs`, `audio-device.mjs`                                          | Measure microphone processing with made-up sound, in desktop Chrome and on an Android phone                                                                                            |
| `decor.mjs`, `rooms.mjs`, `chars.mjs`, `house.mjs`, `grass.mjs`                    | Build the atlases and pieces from the LimeZu packs as bought (`LIMEZU_DIR=...`). Only people who hold the packs can run them; the results go to `tangwong-art`                         |
| `decor-catalog.mjs`, `rooms-catalog.mjs`, `decor/`                                 | The lists of furniture, floors and walls that the atlas scripts read                                                                                                                   |
| `cut-audit.py`                                                                     | Checks that furniture sprites are not cut off at the edge of their crop                                                                                                                |
| `rooms-pilot.mjs`, `rooms-pilot-v1.mjs`, `thai-props.mjs`, `office-brief-pilot.js` | Images and code for the design pilot pages only. The game does not use them                                                                                                            |

## Where each feature lives

Paths start at `src/`. Test names leave out `.test.ts`, `.test.tsx` and `.spec.ts`: unit tests are in `test/`, browser
tests in `e2e/`. The server files are in `apps/worker/src/`, and the
[Worker README](../worker/README.md#where-each-feature-lives) lists their tests and the design decision behind each
feature.

| Feature                                              | Client part                                                                                                                                                                         | Unit tests                                                                   | Browser tests                                                                            | Server part                                  |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| Task boards                                          | `ui/tasks/`, `lib/tasks.ts`, `lib/task-*.ts`, `art/board-view.ts`                                                                                                                   | `tasks-store`, `task-*`, `board-view`                                        | `tasks`, `task-boards`, `task-views`, `task-tools`, `task-mirror`                        | `tasks.ts`, `task-*.ts`                      |
| Meetings that become cards                           | `ui/MeetPlan.tsx`, `ui/MeetPlanDialog.tsx`, `ui/MeetSend.tsx`, `ui/MeetTasks.tsx`                                                                                                   | `meet-plan`                                                                  | `meet-plan`, `meet-to-board`                                                             | `meet-plan.ts`, `meet-plan-*.ts`             |
| Transcripts, speaker recaps and the report for Slack | `ui/MeetingCapture.tsx`, `ui/MeetingTools.tsx`, `ui/StandupReview.tsx`, `ui/StandupSpeech.tsx`, `ui/TranscriptDownload.tsx`, `lib/meeting-*.ts`, `lib/speech-*`, `lib/standup-*.ts` | `meeting-*`, `capture-audio`, `speech-session`, `standup-*`                  | `meeting-capture`, `meeting-tools`, `standup-speech`, `standup-mini`                     | `meeting-speech.ts`, `standup-*.ts`          |
| Leave requests                                       | `ui/Leave*.tsx`, `lib/leave-files.ts`                                                                                                                                               | `leave-ask`, `leave-window`, `leave-files`                                   | `leave`                                                                                  | `leave.ts`                                   |
| Calendar                                             | `ui/Calendar.tsx`, `ui/CalendarForm.tsx`, `ui/calendar/`                                                                                                                            | `calendar-look`, `calendar-page`                                             | `calendar`                                                                               | `house-calendar.ts`, `calendar-*.ts`         |
| Calls to people away, and push                       | `ui/CallerCard.tsx`, `ui/Push.tsx`, `lib/push.ts`, `lib/android-push.ts`, `lib/native-call.ts`, `public/sw.js`                                                                      | `call-ring`, `push`, `android-push`, `native-call`, `sw`                     | `call-notice`, `push`                                                                    | `space-do.ts`, `push.ts`, `fcm.ts`           |
| Areas beside a house                                 | `ui/Areas.tsx`, `ui/AreaPanel.tsx`, `ui/area-art.ts`, `world/area-door.ts`                                                                                                          | `area-door`                                                                  | `areas`, `areas-door`                                                                    | `areas.ts`, `space-do.ts`                    |
| House plans and map v3                               | `ui/HousePicker.tsx`, `ui/plan-art.ts`, `ui/starter-words.ts`, `ui/BuildRooms.tsx`                                                                                                  | `house-picker`, `map-version`, `plan-walk`, `prefab`, `prefab-seats`         | `new-house`, `plan`, `prefab`, `under-house`, `under-house-move`                         | `space-do.ts`                                |
| Room builder and land brush                          | `ui/BuildRooms.tsx`, `world/builder-rules.ts`, `world/layout.ts`                                                                                                                    | `layout-paint`, `room-outline`, `world-wasm`                                 | `rooms`, `auto-door`                                                                     | `space-do.ts`, `layout-rust.ts`              |
| Fight mode and its shop                              | `ui/Fight.tsx`, `world/fight.ts`, `world/fight-pose.ts`, `art/fight-items.ts`                                                                                                       | `fight`, `fight-pose`, `fight-items-art`                                     | `fight`, `fight-shop`                                                                    | `space-do.ts`                                |
| Cars                                                 | `ui/CarHud.tsx`, `world/car.ts`                                                                                                                                                     | `car`                                                                        | `cars`                                                                                   | `space-do.ts`                                |
| Things to use with the key E                         | `world/usable.ts`, `art/held.ts`, `art/farm-pose.ts`                                                                                                                                | `usable`, `farm-pose`                                                        | `usable`                                                                                 | `space-do.ts`                                |
| 3D office                                            | `ui/OfficeView.tsx`, `world/office-*.ts`                                                                                                                                            | `office-*`                                                                   | `office-view`                                                                            | none                                         |
| New Year countdown (29 December to 2 January)        | `ui/NewYear.tsx`, `ui/new-year-art.ts`, `lib/new-year.ts`, `lib/fireworks.ts`                                                                                                       | `new-year`                                                                   | `new-year`                                                                               | none                                         |
| AI access over MCP (`/connect`)                      | `ui/AiAccess.tsx`                                                                                                                                                                   | none                                                                         | `ai-connect`                                                                             | `mcp.ts`, `mcp-store.ts`                     |
| Team rooms and their connections                     | `ui/team/`, `public/trello-connect.html`                                                                                                                                            | `team-*`                                                                     | `team-hub`, `team-connect`, `team-management`, `team-executive`                          | `team-*.ts`                                  |
| GitHub cards in chat rooms                           | `ui/GithubRooms.tsx`, `ui/FeedCard.tsx`                                                                                                                                             | `github-feed-ui`                                                             | `github-chat`                                                                            | `space-do.ts`, `team-github.ts`              |
| Voice, video and screen sharing                      | `lib/rtc.ts`, `lib/sfu.ts`, `lib/media.ts`, `world/hearing.ts`, `ui/Voice.tsx`, `ui/Call.tsx`, `ui/ShareView.tsx`                                                                   | `rtc`, `sfu`, `media`, `hearing`, `noise-*`, `pen-*`                         | `voice-*`, `room-voice`, `share-*`, `sfu`, `sfu-local`                                   | `space-do.ts`, `sfu.ts`, `ice.ts`            |
| Browser Wasm                                         | `lib/browser-wasm.ts`, `lib/capture-audio.ts`, `world/builder-rules.ts`, `world/free-spot.ts`, `games/dummy/hint.ts`, `ui/calendar/agenda.ts`                                       | `browser-wasm`, `world-wasm`, `capture-audio`, `dummy-hint`, `calendar-look` | none of its own                                                                          | none, the source is `apps/worker/rust/`      |
| Games                                                | `games/`, `ui/Tables.tsx`, `ui/GameGallery.tsx`                                                                                                                                     | `table`, `tables`, `game-*`, `spy-*`, `stumps-*`                             | `chess`, `dummy`, `hos`, `makruk`, `spy`, `stumps`, `xo`, `tables` (Pok Deng), `table-*` | `table-do.ts`, `packages/game-*`             |
| Festivals                                            | `ui/FestivalPanel.tsx`, `ui/FestivalLayer.tsx`, `ui/festival-*.ts`                                                                                                                  | `festival-art`, `festival-panel`                                             | `festival`                                                                               | `space-do.ts`                                |
| Subscription plans, off by default                   | `ui/Pricing.tsx`, `ui/Subscription.tsx`, `ui/plan-copy.ts`                                                                                                                          | `pricing`, `subscription`                                                    | `pricing`, `subscription`                                                                | `subscriptions.ts`, `subscription-routes.ts` |
| First-party error reports                            | `lib/client-errors.ts` ([guide](../../docs/client-errors.md))                                                                                                                       | `client-errors`                                                              | none                                                                                     | `client-errors.ts`                           |
| Reports from users                                   | `modules/support/`, `lib/report-news.ts`                                                                                                                                            | `support-paste`, `report-outcomes`                                           | `support`, `report-outcomes`, `report-paste`, `feedback-images`                          | `operations.ts`, `report-admin.ts`           |
| Admin monitor (`/admin`)                             | `ui/Monitor.tsx`, `ui/Monitor*.tsx`, `lib/monitor-*.ts`                                                                                                                             | `monitor`, `monitor-*`                                                       | `monitor`                                                                                | `monitor.ts`, `monitor-operations.ts`        |
| What’s new (`/updates`)                              | `ui/Updates.tsx`, `lib/updates.ts` ([guide](../../docs/updates.en.md))                                                                                                              | `updates`                                                                    | `updates`                                                                                | none                                         |
| Notice of a newer build                              | `lib/stale-build.ts`, `ui/StaleBar.tsx`, `public/sw.js`                                                                                                                             | `stale-build`, `lazy-stale`, `sw`                                            | `stale-build`, `shell-cache`                                                             | none                                         |

## Code that loads on demand

The first page holds the sign-in, the list of houses and the privacy notice. Everything else is a chunk that the browser
fetches when it is needed: the house, each game table, chat, the task boards, the team rooms, the 3D office and most
windows.

- Use `lazyScreen(name, load)` from [`lazy-screen.tsx`](src/lib/lazy-screen.tsx) for a page or a large panel. It shows
  a loading text and, when the file does not arrive, a button that loads the page again.
- Use `lazyOf(load)` from [`lazy.tsx`](src/lib/lazy.tsx) for a part inside a screen. Pass `null` as the second argument
  when nothing should show while it loads.
- Call `import()` directly for code without a screen, as the engine does for `world/usable.ts` and
  `world/area-door.ts`. Write the path as a plain string: `scripts/architecture.mjs` refuses a computed one.
- Import the CSS of such a part inside the part, so it arrives with it.
- After a deploy an open tab can ask for a chunk that is gone. The loaders above mark the build as stale and the page
  shows **มีเวอร์ชันใหม่** (a new version) with a button to reload. The page also compares `/build.json` with its own
  build number every minute, and every 10 seconds inside the native apps.
- The service worker keeps only the shell for offline use. It caches a chunk the first time it is used.
- `codeSplitting.groups` in [`vite.config.ts`](vite.config.ts) decides which files share a chunk. Its comments say why.

### Size limits

`scripts/pwa.test.mjs` measures the built JS and CSS after gzip and fails above these limits. Its comments say why a
limit was raised before.

| Part                                                                                       | Chunks in `dist/assets`                                           | Limit                                     |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------- |
| First page                                                                                 | what `index.html` names                                           | 182 KiB                                   |
| Everything a player can load, without the rows below                                       | all chunks that no row below names, and `TeamHub`                 | 746 KiB                                   |
| Team rooms                                                                                 | `TeamHub`, `Resources`, `Executive`, `Intelligence`, `Automation` | 48 KiB, of which 18 KiB for the last four |
| Lists of outdoor pieces                                                                    | one per file in `src/art/pack/`                                   | 120 KiB                                   |
| 3D office                                                                                  | `OfficeView`                                                      | 52 KiB                                    |
| Task boards: the board                                                                     | `TaskBoards`                                                      | 36 KiB                                    |
| Task boards: the open card                                                                 | `TaskCard`                                                        | 24 KiB                                    |
| Task boards: calendar, timeline and the other views                                        | `TaskViews`                                                       | 30 KiB                                    |
| Task boards: settings and tools                                                            | `TaskTools`                                                       | 30 KiB                                    |
| Task boards: the picture behind a board                                                    | `board-view`                                                      | 5 KiB                                     |
| Admin monitor                                                                              | `Monitor`                                                         | 32 KiB                                    |
| Leave requests                                                                             | `LeaveForms`                                                      | 24 KiB                                    |
| Calendar: the page                                                                         | `Calendar`                                                        | 20 KiB                                    |
| Calendar: its forms                                                                        | `CalendarForm`                                                    | 9 KiB                                     |
| House settings                                                                             | `HouseSettings`                                                   | 8 KiB                                     |
| Signs of holidays and leave                                                                | `OffDays`                                                         | 2 KiB                                     |
| Moving things by hand and asking for days, shared by the views of a board and the calendar | `drag`                                                            | 3 KiB                                     |
| Festivals                                                                                  | `FestivalPanel`, `FestivalLayer`, `festival-state`                | 22 KiB                                    |
| Prices and plans                                                                           | `Pricing`, `Subscription`, `plan-copy`                            | 16 KiB                                    |
| Areas beside a house                                                                       | `AreaPanel`, `area-door`                                          | 14 KiB                                    |
| New Year countdown                                                                         | `NewYear`                                                         | 14 KiB                                    |
| Welcome tour and away card                                                                 | `Tour`, `AwayCard`                                                | 12 KiB                                    |
| From a meeting to a board: the window                                                      | `MeetPlanDialog`                                                  | 10 KiB                                    |
| From a meeting to a board: the lines in the panel                                          | `MeetPlan`                                                        | 5 KiB                                     |
| Sending a task to a board, and the parts it shares with leave requests                     | `MeetSend`, `LeaveKit`                                            | 8 KiB                                     |
| Uploading a file to a card or a leave request                                              | `task-files`                                                      | 1 KiB                                     |
| GitHub in chat rooms                                                                       | `GithubRooms`                                                     | 8 KiB                                     |
| Report for Slack                                                                           | `StandupReview`                                                   | 5 KiB                                     |
| Roles and co-owners                                                                        | `RolesPanel`, `CoOwner`                                           | 5 KiB                                     |
| My account                                                                                 | `AccountPanel`                                                    | 4 KiB                                     |
| Notices by e-mail, in the account window and the bell                                      | `MailSettings`                                                    | 4 KiB                                     |
| What’s new                                                                                 | `Updates`                                                         | 8 KiB                                     |
| Plans to meet (นัดวง)                                                                       | `Schedule`                                                        | 4 KiB                                     |
| Things to use with the key E                                                               | `usable`                                                          | 4 KiB                                     |
| Transcript export                                                                          | `TranscriptDownload`                                              | 2 KiB                                     |
| Deleted rooms in the room builder                                                          | `GoneRooms`                                                       | 2 KiB                                     |
| Push in the Android app                                                                    | `android-push`                                                    | 2 KiB                                     |

The same file limits data: 40 KiB for the furniture table, 12 KiB for the table of the privacy notice and 6 KiB for the
emoji list, all after gzip, 16 KiB for the picture of the Spy props, and 48, 40, 48 and 28 KiB for the Wasm modules
`world`, `audio`, `hint` and `agenda` as they are.

## Design pilot pages

The `*-pilot.html` files in this folder, `icon-pilot-v1.html` and `taste-quiz.html` are design pilot pages. They are
mockups for trying out art and layouts before they go into the game.

- Open one on the dev server, for example `http://localhost:5173/office-pilot.html`.
- Their scripts are in `src/art/*-pilot.ts`, `src/art/spy-talk-pilot.tsx`, `src/art/icon-pilot-v1.ts`,
  `src/art/pilot.js`, `src/ui/chat-pilot.tsx` and `scripts/office-brief-pilot.js`, with styles in
  `src/styles/*-pilot.css`.
- They are never built or deployed. Vite builds only `index.html`.
- Their images (some are LimeZu sheets as bought) come with the art. The dev server serves them at `/_pilot` from
  `pilot-assets/`.
- `_pilot` assets are not deployed. The build deletes `dist/_pilot`, `public/.assetsignore` tells Wrangler never to
  upload `_pilot`, `scripts/pwa.test.mjs` checks the build, and the smoke test checks that production does not serve
  them.
- Coverage excludes every file whose name contains `pilot`.

## Scripts

Run these from the repository root with `pnpm --filter @tangwong/web <script>`, or from this folder with
`pnpm <script>`. Those marked with a W first compile the browser's Rust modules with
[`build-wasm.mjs --web`](../worker/scripts/build-wasm.mjs).

| Script           | Command                                                                         | What it does                                                                                        |
| ---------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `dev` (W)        | `vite`                                                                          | Dev server on port 5173. It proxies `/api` (including WebSockets) to the Worker on `127.0.0.1:8787` |
| `build` (W)      | `vite build`                                                                    | Builds `dist/`                                                                                      |
| `preview`        | `vite preview`                                                                  | Serves `dist/` without the Worker                                                                   |
| `build:verified` | `vite build && node --test scripts/pwa.test.mjs scripts/audio-worklet.test.mjs` | Build and check the generated client, bundle sizes, sound processors and public files               |
| `test` (W)       | `vitest run --coverage && pnpm run build:verified`                              | Unit tests with coverage and build checks                                                           |
| `typecheck` (W)  | `tsc --noEmit -p .`                                                             | Type check                                                                                          |
| `e2e`            | `playwright test`                                                               | End-to-end tests                                                                                    |

Run `pnpm dev` at the repository root to start Vite and the Worker together. Install [rustup](https://rustup.rs/) and prepare `apps/worker/.dev.vars` first. The Worker builds Wasm in `predev`. See the [Worker setup](../worker/README.md#local-development).

The dev server does not proxy `/mcp` and `/oauth/*`. Use `pnpm start` at the root to try the sign-in of an AI app.

## Network behavior

API requests time out after 20 seconds, uploads after 180 seconds and attachments of a task board after 8 minutes. A
failed initial session check leaves the current URL intact and offers a retry. Only an explicit guest response opens
sign-up. Both house and table sockets wait up to 25 seconds for a welcome, back off with jitter after disconnects and
pause while offline. No client action is replayed during reconnect.

The house says when a chip balance may have changed (message `chips`). The page then asks for the balance, and asks once
every 5 minutes in case it missed something. While the socket is down it asks every 30 seconds instead. A hidden or
offline tab does not ask ([`poll.ts`](src/lib/poll.ts)). Opening the wallet loads the full history view.

The [house socket](src/lib/house.ts) requests `bin=1&batch=1` and accepts individual movement updates as well as ordered batches. The [table socket](src/lib/table.ts) requests `bin=1`, waits for `welcome.bin` and sends JSON when the server omits it. Reconnecting resets this negotiation. See the [v1 protocol](../../packages/protocol/README.md).

## Tests

### Unit tests (`test/`)

- Vitest with happy-dom. Files are `test/**/*.test.ts` and `test/**/*.test.tsx`.
- `test/setup.ts` gives every canvas a 2D context that draws nothing, because happy-dom has no canvas.
- Helpers: `test/fake-ws.ts` (a fake WebSocket), `test/pixel-canvas.ts` (a canvas that keeps real pixels),
  `test/office-check.ts` (checks a mesh of the 3D office without a graphics card) and `test/fixtures/`.
- Coverage uses `@vitest/coverage-v8`. The minimums are in the `test.coverage.thresholds` of
  [`vite.config.ts`](vite.config.ts): 45% of the lines of the whole client, 96% in `src/lib/` and 80% in
  `src/modules/`. The first number is low on purpose: unit tests cover the logic in `src/lib/` and `src/world/`, and the
  e2e tests cover the screens and the canvas engine. Raise the thresholds when coverage goes up.

### End-to-end tests (`e2e/`)

- Playwright, configured in [`playwright.config.ts`](playwright.config.ts). The specs use real browser contexts, often
  two or more people at once, against the real Worker and Durable Objects in `wrangler dev`.
- Helpers: `e2e/helpers.ts` (`twoInHouse`, `closePeople`, `settledView`, `lineUp` and others), `e2e/task-helpers.ts` for
  task boards and `e2e/fake-sfu.ts` for large calls.
- Two projects: `chrome` (installed Google Chrome with a fake camera and microphone) and `webkit` (the engine of
  Safari).
- Playwright first builds the web client, then starts `wrangler dev` on port 8788 with test-only settings: a fake
  YouTube, push service, GitHub and Trello. Set `E2E_PORT` to use another port, for example to run two worktrees side by
  side.
- `E2E_MAP=v2` makes the houses of the tests with map v2 instead of v1. `TW_LOCAL_SFU=1`, `TW_LARGE_VOICE=1` and
  `TW_LOCAL_MONITOR=1` switch on the specs that need another setup of the Worker or more people.
- Install WebKit once:

  ```bash
  pnpm --filter @tangwong/web exec playwright install webkit
  ```

- From the repository root, `pnpm e2e` builds the Worker and browser Wasm modules before launching Playwright. Direct invocation from `apps/web` skips that step, so first run `pnpm run wasm:build` at the root after Rust changes.

  ```bash
  pnpm e2e
  pnpm e2e --project=chrome
  ```

- [GitHub Actions](../../.github/workflows/ci.yml) runs 16 browser shards alongside `check` and `kernels`. Shards 1–6 run Chrome and 7–16 run WebKit. Some shards do one thing more: the change from nine peers on the SFU to eight in a mesh (1), a ten-person mesh (2), the admin monitor behind a local Access and missing audio (3), the microphone filter against its reference (4) and the v2 office in both browsers (7). Before CI uploads traces from failed tests, `scripts/strip-traces.mjs` removes
  licensed images from the public artifacts.

How to choose and write tests is described in [`docs/testing.en.md`](../../docs/testing.en.md).

## More documentation

- [`README.md`](../../README.md): the project, features and getting started
- [`CONTRIBUTING.en.md`](../../CONTRIBUTING.en.md): how to contribute
- [`docs/design/architecture.en.md`](../../docs/design/architecture.en.md): how the system is built
- [`docs/design/tech-stack.en.md`](../../docs/design/tech-stack.en.md): libraries and versions
- [`docs/modules.md`](../../docs/modules.md): adding a feature as a module
- [`docs/performance.md`](../../docs/performance.md): how the client is kept fast, with measurements
- [`docs/art.en.md`](../../docs/art.en.md): the art, `pnpm art` and the safeguards
- [`docs/configuration.en.md`](../../docs/configuration.en.md): settings and secrets
- [`docs/games/README.en.md`](../../docs/games/README.en.md): the games and how to add one
