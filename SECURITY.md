# Security policy · นโยบายความปลอดภัย

> [English](#english) · [ภาษาไทย](#ภาษาไทย)

This file has an English section and a Thai section with the same content. เอกสารนี้มีเนื้อหาภาษาอังกฤษและภาษาไทยที่ตรงกัน

## English

### Reporting a vulnerability

**Do not open a public issue.** Report it privately:

- in this repository under [Security → Advisories → Report a vulnerability](https://github.com/biggo-analytics/tangwong/security/advisories/new) (preferred), or
- by email to [info@biggo-analytics.com](mailto:info@biggo-analytics.com).

Please include:

- what you found and what it affects;
- the steps to reproduce it;
- the version you tested (production, a pull request preview, or a commit of `main`).

Test only against data that belongs to you. Do not access other people's houses or data on production, and do not
load-test or otherwise degrade the service. You can run the Worker on your own machine with
`pnpm --filter @tangwong/worker dev`; its API works even without the private pixel art (see
[`CONTRIBUTING.en.md`](CONTRIBUTING.en.md)).

What happens next:

1. A maintainer acknowledges your report within a few days.
2. We fix the issue in the private fork of the advisory.
3. We publish the advisory after the fix is deployed, with credit to you if you want it, and request a CVE when the
   issue affects real users.

### Supported versions

Only the latest `main`, which is what runs in production at https://tangwong.biggo-analytics.dev, receives security
fixes. Self-hosted copies should update from `main`.

Releases on GitHub are not versions that are maintained separately. A date-tagged release sums up the changes on `main`.
The native apps have releases of their own (`mac-v…`, `android-v…`, `windows-v…`), and only the newest one of each is
offered on the site.

### Scope

This policy covers the TangWong app at https://tangwong.biggo-analytics.dev and everything in this repository: the web
app, the Worker, the speech services, the native apps for Mac, iPhone, Android and Windows, and the CI/CD pipeline.
Problems in third-party services that TangWong uses (Cloudflare, Google including Firebase and YouTube, LINE, Facebook,
Discord, Microsoft, GitHub, Slack, Trello, browser push services) should be reported to those providers. The sections
below describe what we protect. If you find a way around any of it, please report it.

### Security model

The main code is in `apps/worker/src/` (the Worker and its Durable Objects) and `apps/web/public/_headers`. Many parts
are optional: they stay off until an operator sets the secret or service that the text names
([configuration](docs/configuration.en.md)).

- **Who you are**: [identity and sessions](#identity-and-sessions), [native apps](#native-apps),
  [permissions](#permissions), [sign-in](#optional-sign-in-with-line-google-facebook-discord-microsoft-or-github)
- **Requests**: [CSRF](#csrf-and-cross-site-websockets), [input](#input), [rate limits](#rate-limits),
  [security headers](#security-headers), [WebAssembly](#webassembly-in-the-worker)
- **Games**: [fair dealing](#fair-dealing), [chips](#chips)
- **Talking and meetings**: [voice and video](#voice-and-video),
  [transcription and dictation](#meeting-transcription-and-dictation), [AI review](#ai-review-of-a-meeting),
  [meeting to task board](#from-a-meeting-to-a-task-board), [summaries to Slack](#meeting-summaries-to-slack),
  [calls](#calls-to-someone-away)
- **Work**: [task boards](#task-boards), [leave requests](#leave-requests), [calendar](#calendar),
  [work and incidents](#work-and-incidents), [team workspaces](#team-workspaces), [house plans](#house-plans)
- **Outside services**: [data of a team workspace](#external-data-and-connections-of-a-team-workspace),
  [GitHub cards](#github-cards-in-chat-rooms-and-meeting-rooms), [AI connections](#ai-connections-mcp),
  [LINE bot](#optional-line-group-bot), [YouTube](#house-music-youtube),
  [Google Calendar](#optional-google-calendar-export), [Google Analytics](#google-analytics)
- **Files, notifications and play**: [shared files](#shared-files), [Web Push](#optional-web-push-notifications),
  [Android notifications](#notifications-in-the-android-app-fcm), [do not disturb](#do-not-disturb),
  [activities](#house-activities), [fight mode](#fight-mode)
- **Personal data**: [data we store](#data-we-store), [erasing personal data](#erasing-personal-data-pdpa),
  [problem reports](#problem-reports-and-suggestions), [automatic error reports](#automatic-error-reports)
- **Operators and releases**: [admin monitor](#admin-monitor), [operator tools](#operator-tools),
  [CI/CD pipeline](#cicd-pipeline)

#### Identity and sessions

`apps/worker/src/auth.ts`, `http.ts`

- The session cookie `tw_session` is signed with HMAC-SHA256 and set with `HttpOnly`, `SameSite=Lax`, `Path=/`, and
  `Secure` over HTTPS. It ends 365 days after it was issued, and changing the profile does not extend it. It holds a
  random user id, the display name, the character's look, the sign-in provider if there is one, and a random login id.
  There are no passwords to leak.
- A login can end before its cookie does. Every request that reads a session, and every new WebSocket, checks a
  revocation record in `AccountDO` and is refused when that check fails. `POST /api/logout` ends this login.
  `POST /api/logout/all` (**ลงชื่อออกทุกอุปกรณ์**, sign out all devices) ends every login and every AI connection. Signing
  in replaces the login the browser had, and deleting the account ends them all. The house and table pages that were
  opened with a login close when it ends. A request that is already running finishes
  ([review and residual risks](docs/security-review.md)).
- Only TangWong itself, or a person who types the address, starts a sign-in. Another site cannot send a browser there to
  replace the session.
- `SESSION_SECRET` is a Worker secret of at least 32 characters. If it is missing, shorter or still the example text,
  every `/api/*` request is refused with `server_misconfigured`. The same happens on an address that is not local when the
  secret is one of the test values, or when one of the test switches `E2E_OLD_MAP`, `E2E_FAKE_PUSH`, `E2E_FAKE_YOUTUBE`,
  `E2E_FAKE_TEAM` and `E2E_FAKE_MAIL` is set.
- Invite links carry a signed token that is bound to one house and expires after 1 to 30 days (7 by default). Every
  member can make one. Removing somebody from a house ends every link that was made before, because a new guest account
  costs nothing.
- One account is in a house from one device and one tab at a time. A second one is told so and takes over only when the
  person asks for it. A client that sends no device id is not counted.

#### Native apps

`apps/apple`, `apps/android`, `apps/windows`, `apps/worker/src/apple-auth.ts`

- The apps for Mac, iPhone, Android and Windows show the web app in a web view. A release build opens only the pages of
  the one HTTPS origin it was built for. Other `https` links open in the system browser, and only a house page of that
  origin can use the microphone and the camera.
- Sign-in happens in the system browser. A page of TangWong comes first: it names the provider and goes on only when the
  person confirms (RFC 8252, section 8.6), because any app on the device could open that address and claim the return
  address of ours. The app keeps a random verifier and sends only its SHA-256 (PKCE). The answer
  comes back as a one-time code at `dev.biggo-analytics.tangwong://auth`, and the app trades code and verifier for the
  session cookie. A code is a random 256-bit value that lives 90 seconds, works once and is bound to the session of the
  app that asked. `AccountDO` keeps only encrypted data for it, with the code itself as the key. An app accepts only a
  `tw_session` cookie of its own host that is `Secure` and `HttpOnly`.
- Notifications of the Android app are described [below](#notifications-in-the-android-app-fcm), and how each app is
  released under [CI/CD pipeline](#cicd-pipeline).

#### Permissions

- Every house request checks membership in the house's Durable Object (SpaceDO). Removed (banned) members cannot rejoin
  with an invite, and their pages at game tables close together with those in the house.
- **Where a right is checked.** Over HTTP the Worker first asks SpaceDO (`member()` and `ownerOnly()` in
  `apps/worker/src/access.ts`). It turns people away there from routes that are only for the owner, only for the owner and
  co-owners, or only for those who may manage game tables. SpaceDO checks the right again when it changes the house. For a
  message on the house socket SpaceDO alone decides (`can(uid, perm)`), for every message and with the roles as they are
  at that moment.
- **Thirteen permissions.** The owner always holds all of them and puts them together into roles
  ([ADR 0023](docs/adr/0023-house-roles-and-permissions.md), `PERMS` in `packages/protocol/src/roles.ts`). A new house
  starts with two roles. The helper (**ผู้ช่วยดูแล**) has nine permissions: all but giving roles and the three for leave
  requests. The decorator (**ช่างตกแต่ง**) can only decorate. Making roles, naming co-owners, transferring the house and
  deleting it stay with the owner alone.
- **The four newer ones** are asked for only in SpaceDO, on the socket. `channels.private` is needed to make a private
  chat room and to edit or delete one's own. The helper has it, and older houses got it in every role that looked after
  chat. `forms`, `leave.approve` and `leave.all` ([leave requests](#leave-requests)) start with the owner alone: no role
  that already existed got them, and a co-owner does not have them either.
- Co-owners ([ADR 0032](docs/adr/0032-house-co-owners.en.md)) have a fixed set of rights: they decorate and build, look
  after game tables and desks, remove people, give roles, and set the theme, the festival decorations, fight mode and
  whether an AI connection may read the house. The title does not open private chat rooms or members-only task boards,
  and does not give the management of chat, board and files.
- A member who may give roles can give only roles within their own permissions. A non-owner can remove, or change the
  roles of, only people whose permissions are within their own and who can neither remove people nor give roles.
- The Worker builds the request that it passes to a Durable Object itself and sets the identity headers (`x-tw-*`)
  there. Headers of that name from a browser never get through. Game tables take identity only from the Worker and never
  trust an id inside a message.
- The owner can read the security history of the house: role changes, removals, transfers and renames of the last 30
  days, at most 100 entries ([details in Thai](docs/house-security.md)).

#### CSRF and cross-site WebSockets

- A WebSocket upgrade requires `Origin` to match the site or a configured origin exactly. Writes check any supplied
  origin and reject cross-site requests that omit it. Signed webhooks and CLI requests may omit it.
- Writes under `/api/` must be `application/json`. The exceptions are shared files, task attachments, documents of leave
  requests and speech clips (`application/octet-stream`), a picture for a problem report (`image/jpeg`), closing a report with pictures
  (`multipart/form-data`) and the signed Slack shortcut (`application/x-www-form-urlencoded`).
- Request bodies have a size limit. An upload without a session, or over its limit, is refused before it is read.

| Request                                                             | Largest body                    |
| ------------------------------------------------------------------- | ------------------------------- |
| Everything that is not named below                                  | 8 KB                            |
| A shared file, a document of a leave request                        | 10 MB                           |
| A task attachment                                                   | 25 MB                           |
| A board import                                                      | 6 MB                            |
| A speech clip, an AI review or a request about a meeting plan       | 320,000 bytes                   |
| A picture for a problem report · closing a report with pictures     | 600,000 bytes · 1,220,000 bytes |
| The webhooks of LINE, GitHub and Trello, the Slack shortcut, `/mcp` | 64 KB                           |
| An automatic error report                                           | 1 KiB                           |

#### Input

- Every message is validated with a Valibot schema and carries a protocol version `v`. Frames are size-limited (4 KiB on
  a game table, 16 KiB in a house, up to 256 KiB for authorized SFU negotiation), and text fields reject control
  characters.
- The UI renders with Preact, which escapes text. Raw HTML is set only for icons that are drawn in the code, never from
  user data.

#### Rate limits

- House WebSocket: 20 messages per second per connection. Pen strokes and WebRTC signalling share another counter, which
  allows 80 per second for the pen and 240 per second for signalling. For ordinary messages all connections of one member
  also share a budget of 30 at once, refilled at 20 per second. Movement is limited to 10 steps per second and 3 within
  200 ms. A house takes at most 50 connections.
- Game table WebSocket: 20 messages per second, plus a limit on chat bursts, and at most 24 connections at a table.
- A full house or table still takes somebody who is not inside yet: the quietest extra connection of whoever holds the
  most gives way.
- Work that costs more than its message has a limit of its own, so that one member cannot keep a house busy
  ([ADR 0054](docs/adr/0054-shares-and-budgets.en.md)): searches through the whole history and looks at the calendar (30 in a
  row, then 3 per second), changes on task boards (6,000 cards at once, refilled by 400 per second; one large change always fits and the
  next one waits) and buy-ins at game tables (40 per minute).
- Notices that one member causes on the devices of others through boards, leave requests, the calendar and loans: 20 in a
  row, then one every 20 seconds, while the app lists all of them. A person's new events are announced 5 times in 10 minutes. A house
  sends its LINE group at most 40 messages a day, 20 of them about new events.
- Write endpoints: 30 requests per minute per user and per endpoint group, using the Workers Rate Limiting binding
  `LIMITER`. Without a session the network counts instead: an IPv4 address, or the /64 of an IPv6 address. House and table
  upgrades have separate buckets. A missing binding blocks protected routes. A webhook is charged to its sender only when
  the signature is wrong, because a provider sends the webhooks of all its customers from the same addresses.
- What the whole site shares is divided per UTC day between people and networks (`apps/worker/src/shares.ts`):

| For one UTC day            | One person    | One network |
| -------------------------- | ------------- | ----------- |
| New houses                 | 25            | 200         |
| Uploads                    | 500 MB        | 1 GB        |
| Problem reports            | 5 in 24 hours | 30          |
| Music searches             | 20            | 40          |
| Playlists                  | 60            | 240         |
| Registrations of an AI app |               | 300         |
| Codes by e-mail            | 5             | 40          |

- Music from YouTube also has a cap for the whole site. What houses look up by themselves and playlists may use only parts
  of it, so some is always left for people who search.

#### Security headers

`apps/web/public/_headers`

- Content Security Policy: `default-src 'self'`. Scripts come only from TangWong itself, Cloudflare Web Analytics
  (`static.cloudflareinsights.com`), the path of Google's tag (`www.googletagmanager.com/gtag/`, used only when Google
  Analytics is on) and the two YouTube player paths `www.youtube.com/iframe_api` and `www.youtube.com/s/player/`. No
  inline scripts are allowed, so inline scripts that a Cloudflare feature might insert are blocked too.
  `'wasm-unsafe-eval'` lets the page compile WebAssembly; `eval` stays blocked.
- The page can connect (`connect-src`) only to TangWong itself, `cloudflareinsights.com`, the hosts of Google Analytics
  (`www.googletagmanager.com`, `*.google-analytics.com` and `*.google.com`) and the folder
  `weights.paxalabs.com/paxa-poopeyasr-50m/`. The policy is the same on every deployment, so it names the Google hosts
  even where Google Analytics is off. The page never calls them there. The Paxa folder holds the model for speech
  recognition on the device and is read only when a person chooses that.
- Styles and fonts may come from Google Fonts, and inline styles are allowed. Images may also come from `i.ytimg.com`
  (song covers), `www.googletagmanager.com` and `*.google-analytics.com`, frames only from `www.youtube-nocookie.com`,
  `docs.google.com` and `miro.com/app/live-embed/`. Room document previews are opt-in. The viewer URL is built from a
  validated file ID and optional numeric sheet ID. A sandbox allows scripts and the provider's own origin, with no
  referrer, popups, forms, camera, microphone or top navigation.
  Everything else stays with TangWong (`worker-src 'self'`, `base-uri 'self'`, `form-action 'self'`) or is closed
  (`frame-ancestors 'none'`, `object-src 'none'`).
- Also `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Cross-Origin-Opener-Policy: same-origin`, and a `Permissions-Policy` that allows camera, microphone, screen capture
  and location only for TangWong itself and autoplay only for TangWong and the YouTube frame.
- API responses are sent with `Cache-Control: no-store` unless a route sets its own caching.

#### WebAssembly in the Worker

[Implementation guide](docs/rust-wasm.en.md)

- The release build compiles locked Rust source and rejects module imports from the host. The Worker supplies validated
  inputs and keeps session cookies, secret keys, the database and network access on the TypeScript side. WebAssembly is
  part of the trusted Worker.
- The binary decoder processes untrusted data. The adapter bounds input sizes and clears the shared region after table
  decoding. Schema and permission checks still apply. Speech limit checks receive lengths and timing information only.

#### Fair dealing

- The server shuffles with `crypto.getRandomValues` (rejection sampling) and publishes a SHA-256 commitment before
  players cut. After the round it reveals the deck and salt so that anyone can verify the deal.
- A client receives only its own cards, and tests confirm this.

#### Chips

- Each house has a double-entry chip ledger with idempotency keys. User balances cannot go negative, and the owner can
  call an audit endpoint. Chips have no money value, and there is no way to buy or cash out chips.
- Chip loans (ADR 0020) are only between members of the same house. Chips move only after the borrower accepts. A loan is
  at most 5,000 chips for 1 to 14 days. Between one lender and one borrower there can be one waiting offer and at most 3
  open loans, and each person can have at most 10 open loans. An unanswered offer lapses after 24 hours, and a lender can
  send a reminder with fixed text at most once a day per loan. The bank (BankDO) checks every rule on the server.

#### Voice and video

- WebRTC media is encrypted (DTLS-SRTP) and sent directly between browsers, or through Cloudflare's TURN relay when the
  deployment configures it. TURN credentials last 12 hours, and only members can request them.
- With the optional Realtime SFU, Cloudflare terminates DTLS-SRTP on each leg of large calls. SpaceDO authorizes each
  subscription against the current WebSocket, room and publication revision. The Worker keeps the app secret and session
  IDs server-side, withdraws media on exit and stores no recordings. See [ADR 0024](docs/adr/0024-realtime-sfu.md).
- The client ignores connection offers from people it cannot hear: people too far away or in another private place (the
  whisper room, a meeting room, a built room, a car or an area beside the house), unless both are in the house call. While
  the whisper room or a meeting room is locked, the house itself refuses whoever comes from outside, whatever their client
  says.
- Switching the camera or screen share off stops the track. Switching the microphone off mutes it (the track is disabled
  and silence is sent) while you stay in the house; the microphone is released when you leave the house.
- **Media reminders** run locally using activity times, active tracks and the current audience. **ปิดทั้งหมด** (all off)
  on the protection bar or in its settings and an automatic shutdown release the microphone; the button for the microphone
  alone only mutes it. Only the protection level and the notification choice persist in the browser. Device notifications require opt-in
  and browser permission. They can show device status on a locked screen and omit names and meeting content. Suspended
  tabs can delay reminders and shutdown.
- Per-person playback levels are stored only in this browser, under `tw-pvol-<listener uid>:<friend uid>`. Restoring 50%
  removes the entry. Erasing all your data clears these preferences along with other local settings.
- TangWong keeps no audio or video recordings. Direct connections may expose your IP address to other participants.

#### Meeting transcription and dictation

`apps/worker/src/meeting-speech.ts`, `apps/speech`, `apps/asr` ([ADR 0030](docs/adr/0030-meeting-speech.md),
[ADR 0044](docs/adr/0044-gpu-speech.en.md))

- **When it runs.** Only on deployments with the speech service enabled. The app then starts processing each
  participant's published microphone in a meeting room without a separate prompt. Muting stops new capture. A final
  segment may finish processing after mute. One-to-one, group and house-wide calls are excluded. A status indicator shows
  the processing mode and interruptions.
- **Cloud transcription** is the default (**คลาวด์ของตั้งวง**). The browser cuts speech into clips of at most eight
  seconds and sends them through the authenticated Worker to a private speech Worker, which refuses anything longer than
  ten. That Worker can send the clip over HTTPS to a private GPU host of the operator, where the Pruksa model writes the
  text. It uses Paxa PoopeyASR in a private Cloudflare Container without internet access if the GPU is not configured,
  busy or unavailable. The inference request carries no member or room ID, cookies or display name. Spoken content can
  itself identify people.
- **Inference secrets and logs.** Set `ASR_GATEWAY_URL` and `ASR_GATEWAY_TOKEN` (at least 64 characters) only as secrets
  on the private speech Worker. The client cannot supply a destination or credentials. Requests use bearer authentication
  and never follow redirects. Keep audio, prompts, responses and authorization headers out of proxy, model and
  application logs. Disable prompt and response storage on the model host. The speech Worker processes clips in memory
  and returns uncached results.
- **On-device recognition** (**Paxa บนเครื่องนี้**). The browser sends recognized text to the house instead of audio.
  Either mode leaves the normal meeting audio path active. Live captions can show a local preview of your microphone. Only
  processed lines enter the room's history.
- **Checks.** SpaceDO checks the member's live connection, room and call state, limits submissions (120 clips and
  2,560,000 bytes a minute per person) and rechecks access before writing. Names identify the microphone owner.
  Recognition errors, missing clips and client-supplied text are possible.
- **What is kept and who reads it.** SpaceDO stores each line with the member ID, display name, time, room and a clip ID
  for duplicate detection, never the audio. Only people currently in that room can receive live text or retrieve the
  previous 90 days of transcript, including later arrivals. Expired rows are excluded from history and an alarm deletes
  them. Personal erasure removes the speaker's lines. Permanent room deletion removes the room's lines.
- **Copies.** Copied minutes include loaded lines. A text download can include the entire retained room or Daily
  transcript. Manage downloaded and copied data separately. Text saved as an update, agenda item or task becomes visible
  across the house and follows that item's retention rules.
- **Dictation** in forms is optional and keeps the unsaved draft on the device. It does not pause automatic meeting
  transcription. A desk note uses a separate temporary microphone while the house microphone is off. For recognition on
  the device the browser downloads and caches the Paxa PoopeyASR weights. The download host may see an IP address. Paxa
  Labs receives neither audio nor drafts. Audio processors load from TangWong itself.

#### AI review of a meeting

- People in the room can preview a meeting summary for up to four hours within the 90-day history. The default draft uses
  saved data and keyword selection, without a model.
- Selecting **ให้ AI ช่วยร่าง** (let AI help draft) for a preview sends the substantive clips of the selected window to
  Pathumma 35B in batches, through the private speech service. Pathumma runs on the same private GPU host. The preview
  loads at most 12,000 clips, which can include lines transcribed on a device.
- The Worker can combine adjacent clips from one microphone. Each batch uses temporary speaker numbers and up to 48
  passages totaling at most 8,000 UTF-16 code units. Account details, task records and the Slack destination are omitted.
  The words may contain personal data.
- A dictionary limits spelling corrections, and a second review checks generated statements. The model writes Thai
  summaries with numbered references. The Worker assigns each point to the microphone owner using the cited passages,
  rejects mixed speakers and checks for some unsupported claims.
- The private preview shows which clips the statements cite and which terms changed. Neither the evidence nor spelling
  notes accompany a Slack approval. Generated wording can still misrepresent the speaker. Review the transcript before
  sharing. This action never changes task status or posts to Slack.

#### From a meeting to a task board

[ADR 0051](docs/adr/0051-meeting-to-boards.en.md)

- **Linking.** A member of a board can link it to the meeting room they are in. Only an admin of the board can let
  certain changes go to it by themselves, and that stops when they no longer run the board. The room shows that it is
  linked. The board's name is shown only to people who may see the board.
- **When it reads.** In a linked room the house reads a meeting without another prompt when a Daily ends, two minutes
  after the last person leaves, or when a board member asks. It reads ten batches in a row, then rests so that other houses
  get their turn, and stops after 80.
- **What is sent.** The transcript passages of that meeting (at most four hours and 12,000 clips, in batches), the
  display names of the people of the meeting and of the board, and the titles, assignees, column purposes and due dates of
  up to 60 cards per batch go through the private speech service to Pathumma 35B on the private GPU host. Everybody and
  every card is a number of that request. User IDs, house, room and board IDs, comments, descriptions and files are never
  sent, and the host stores none of it.
- **What the model can do.** It only proposes. The Worker checks every proposal against the words it cites, never follows
  an instruction that was spoken, and applies lines through the ordinary board operations as `sys:meet`, so every limit of
  a board holds. What only people without write access to the board said waits until a member says so too or confirms the
  line. Someone who is not on the board is added to it only when its admin applies the line.
- **What is kept and who reads it.** A plan (`meet_plans`) holds what would change, who said it and the numbers of the
  transcript clips, not their text. It can be opened, applied and undone only by members of the board who took part in
  that meeting or are in its room, checked on every request. The quotes come from the room's transcript at that moment and
  disappear with it. The card shows the assistant's own sentence, the speaker's name, the room and the time to everyone
  who can see the board. Requests are HTTP with a schema and a rate limit, and the socket only says that something changed.
- **How it goes away.** Plans are deleted after 30 days, and with the room or the board. Leaving takes a person off the
  lines that gave them work. Forgetting deletes the lines they said and those that give them work or take it from them,
  the assistant's comments that carry their words (`meet_said`) and the sentence in a card made from them. The card itself
  stays without it. A sentence about somebody else's work that only mentions their name stays, like a chat message of
  another member that does.
- The model can still misunderstand. Every line shows its words and can be taken back.

#### Meeting summaries to Slack

- An operator secret (`SLACK_STANDUP`) turns this on and restricts delivery to one house, room and channel. Closing a
  Daily queues it for review. Only the starter in that room can review and authorize that round. For a separate meeting,
  only the house owner in the room can approve a report with evidence outside ongoing or retained Daily rounds.
- The server rechecks the session, room, role and source revision. It sends the header and confirmed text to a fixed Slack
  endpoint with redirects and link previews disabled. Slack blocks format names and bullets. User and model text stays
  literal, with no markup, link or mention elements from the content.
- People outside the house may see names, transcript excerpts, AI summaries, updates, blockers and handovers. The Worker
  does not attach audio, full transcripts, chat, private messages or personal drafts.
- Daily rounds record review and delivery status. To suppress duplicate sends of other meeting summaries the house keeps
  the last 128 keyed fingerprints of evidence IDs. The app does not persist or log review drafts or edited text. Erasure
  here does not recall Slack copies. See [setup and limits](docs/design/office-brief.en.md).

#### Task boards

[ADR 0038](docs/adr/0038-task-boards.en.md), [ADR 0041](docs/adr/0041-task-attachments.en.md),
[ADR 0050](docs/adr/0050-agile-boards.en.md), [ADR 0052](docs/adr/0052-mirror-cards.en.md)

- **What there is.** Boards, projects, sprints, rules, lists, cards, checklists, links, comments, custom fields and a
  history live in the house. Every message has a schema, a size limit and the ordinary rate limit, and changes have a work
  budget for each member ([rate limits](#rate-limits)). A house has at most 30 open boards and 80 in all (10 and 20 of them
  made by one person), 30 projects (20 by one person) and 20,000 cards; a board at most 2,000 active cards; a card at most
  20 links; a comment at most 4,000 characters.
- **Who sees a board.** SpaceDO checks membership on every message. A members-only board is visible only to its members,
  not to the owner, co-owners or holders of `seeall`. A house board is visible to every member, who can read it and join
  it. Changes go only to sockets that opened the board and are still allowed to see it (re-checked on each send), never by
  distance. Only an admin of a board can close or delete it; the owner and co-owners can do that with a house board too.
- **Projects and mirror cards.** A project grants nothing: it shows each person only the boards that person may already
  see. It is changed only by its maker, the owner and co-owners of the house, and the admins of a board in it that the same
  person made (of any board in it once the maker has left). A mirror card shows a card on another board as well. Each
  person is sent what is on it only if they may see the
  card's own board, and an empty card otherwise, and a change through it needs the rights of that board.
- **Links and rules.** A link must be `http` or `https` and opens with `noopener noreferrer`. A rule belongs to one board,
  is changed only by its admins, acts on that board alone, runs in the transaction of what set it off and never sets off
  another rule.
- **Export and import.** Whoever may see a board can export it (CSV, JSON or print) with the names and comments on it.
  User IDs are never in a file, and a cell that starts like a formula gets an apostrophe in front. An import is read on the
  person's device, limited to 6 MB and checked against a schema. Nothing it links to is fetched.
- **When someone leaves.** The history stores user IDs and values, never display names. Leaving or removal takes the
  person off every board, assignee and watch list and deletes their notices, but what they wrote (comments, reactions,
  history, cards) stays with the name they had, as chat keeps a former member's messages. Votes, stars and watched lists
  are the person's own and are deleted when they leave or are removed. A board with no members left is deleted.
- **Forgetting** (PDPA erasure, also the operator's) deletes their comments, reactions and history entries, removes them
  as creator of cards, boards, projects, rules and links, and drops the kept name. Comment text can still mention people by
  name. A card made from a meeting action item writes the responsible person's name into its description when they are not
  on the board. When that name is a house member's, the line is recorded with their user ID and removed by forgetting
  (copies of the card too). A name shared by several members is recorded for each of them. A name that matches none is free
  text like a title.
- **Notices** (assigned, mentioned, due soon) go only to people who can see the board and have not switched that kind off.
  A push carries a short card title.
- **Attachments** are uploaded by board members (images and documents 10 MB, MP4 and WebM video 25 MB, 2 GB a house) and
  kept in the house's `FileDO`. Every download re-checks house membership and the board's visibility, also while it runs,
  and stops when the right to see the board ends. An upload no card or
  comment names yet is visible only to its uploader and is dropped after a day, and an ID can be named once, on its own
  board. Deleting an attachment, comment, card, board or house deletes the bytes. Forgetting yourself deletes every
  attachment you uploaded.

#### Leave requests

[ADR 0043](docs/adr/0043-leave-requests.en.md) and [ADR 0056](docs/adr/0056-leave-flow.en.md)

- **What is kept.** Number, type, dates, part of the day, reason, documents, status and a log of every act (who, when and
  what they wrote) live in the house. So do the teams (heads who hold the approve permission and a list of people), who
  looks after the work meanwhile and who stands in for an approver. Filing is limited to 500 requests a person a year and
  30 waiting, for dates no later than next year and no further back than the type allows (30 days unless it says otherwise).
- **Three permissions.** `forms` sets it up and sees no request. `leave.approve` may be named as an approver. `leave.all`
  sees who is away and the days that everybody has left: type, dates and status only.
- **Who reads what.** The reason, the documents and what approvers wrote go only to the requester and the people on the
  approver list, re-checked on every read, decision and download. An approver who lost the permission, left, or stopped
  being the owner is passed over at once and no longer opens old requests either. One function (`leaveView`) decides what
  each person sees. The room card names the person, type, dates and status, never the reason.
- **Leave that needs no approval** has readers too, because somebody has to be able to check a medical certificate: the heads
  of the person's team, or the owner when there is no other head. The form names them before the request is sent.
- **People beside it.** An approver sees who else is away on the same days, names and dates only. Whoever looks after the
  work sees the dates and not the type. Notices, push and mail carry neither the reason nor the documents.
- **Acting for others.** A stand-in must hold `leave.approve` or own the house, answers for at most 366 days and never their
  own request. Filing for somebody needs `forms` or a place among that person's approvers. The person is told, and the log
  names who did it. The house decides every move from the state it keeps, so an old page cannot approve a request twice or
  bring a cancelled one back.
- **Documents.** JPG, PNG, WebP or PDF, 10 MB each, 5 for a request and 500 MB for a house. The first bytes have to match the
  type. They lie in the house's `FileDO`, apart from the shared files, and are served with a sandboxing CSP. An upload that no
  request uses is open to its uploader only, at most 10 at a time, and is dropped after a day.
- **Holidays and adjustments.** Company holidays (dates and names) hold no personal data. An adjustment adds or takes off
  days for one person, with a required reason and who made it. Only that person and holders of `forms` can read it.
- **Who is away and CSV.** Both use `leaveView` again: dates, type and status, never a reason. The CSV is only for
  `leave.all`, is built in the Worker, sent as text and never as a link, and a cell that starts like a formula gets an
  apostrophe in front.
- **What the whole house sees.** The [calendar](#calendar) shows approved leave to every member: the name, the days and
  times, and the word ลา. On the day itself the same stands beside the person's name, room and desk. Holders of `forms` can
  let it name the type as well, or show nothing. The form says which before a request is sent. A request that waits is in the
  calendar of the requester and of whoever has to answer it, and of nobody else.
- **How it goes away.** Leaving, removal or forgetting deletes the person's requests with their log and documents, notices,
  cards, team place, stand-ins and adjustments, and drops them from waiting approver lists (the owner takes over an empty
  list). What they did to requests of others stays without their name and words. The name of the adjuster in an adjustment
  about someone else is cleared when the adjuster is erased.

#### Calendar

`apps/worker/src/house-calendar.ts`, `calendar-tasks.ts`, `calendar-team.ts`, `calendar-off.ts`, `calendar-routes.ts`
([ADR 0057](docs/adr/0057-house-calendar.en.md), [ADR 0058](docs/adr/0058-calendar-leave-teams.en.md))

- **What is kept.** Appointments and important dates (title, days, time, place, room, notes, what repeats, reminder), who made
  them, who is invited and what each answered, the last 100 notices of each person, who takes the list of the day, and one
  secret address for each person who asked for it. Everything else in the view is read where it lives.
- **Who sees what.** The house decides for each person on every look and sends nothing that this person may not see. An item is
  open to the house or closed to its maker and guests. Of a closed one others see nothing, or, when it takes a meeting room,
  only that the room is taken. Tasks and sprints follow the rule for reading the board, projects that of the project.
- **What comes from team rooms.** The Trello cards, appointments, content plan and tasks of a room go to the people on its
  [access list](#team-workspaces) and the owner of the house, and only from tools that are switched on there. Approved leave
  of a room goes to its people where the house shows leave, and always to the person and the room's admins. Opening the
  calendar reads the boards of the rooms that this person may open again, with the connection of the room, at most once in
  five minutes each.
- **Who is away** (`cal.off`). Every open page gets the holidays and the leave of today and the seven days after it. Each
  person's message is made for them, from the leave that the calendar would show them: where the house shows none, their own
  and what the rules of leave let them read. The type is in it only where they may know it.
- **Who changes what.** The maker, and holders of `board` for items they can see. An answer counts for the member whose socket
  sent it. The server checks the item, the rights, the room and the limits again for every change.
- **Free times.** Anybody in the house can ask when up to 50 members have time. The answer says who is busy and when, also
  because of an appointment or leave in a team room. It names the appointment only if the one who asks may see it, and says
  "on leave" only where the calendar would show them that leave.
- **The address for other programs** (`GET /api/cal/:id/:file`). Google Calendar, Apple and Outlook cannot sign in, so
  whoever knows the address can read it. It is made only on request and holds 192 random bits. It shows the appointments,
  tasks, Trello cards and approved leave of its owner, and the important dates and holidays of the house; never the leave of
  others or the notes of an item. A new one or closing it ends the old one at once, and so does leaving the house. Requests
  are limited per network and house. Like any address it can appear in the Worker's request logs, which only the operator can
  read.
- **A single appointment as a file** (`GET /api/houses/:id/cal/:item`) needs the session of a member who can see it. Text in
  these files is escaped by the kernel (RFC 5545), so a title cannot add a line of its own.
- **Limits.** 1,000 items in a house that are not over, 300 of one person, 200 guests, 200 single changes of one item, and 62
  days and 1,500 entries in one look. Looks, searches for a time and changes that take a room share a budget with
  [other wide searches](#rate-limits). What one member puts into the bells of others has a budget too: 2,000 notices at
  once, refilled by 20 per second.
- **How it goes away.** What has been over for two years is deleted when somebody adds an item. Leaving or removal deletes the
  person's answers, notices, address and settings. What they made stays with the house, except for items that nobody else can
  see. Erasing a person deletes those too, with every notice about them.

#### Work and incidents

- Confirmed plans, progress, requests, handovers and event snapshots are house-wide even if the originating room is
  locked. SpaceDO checks membership, ownership, room on creation, target and revision. It retains the first and latest 30
  events, expires closed work after 90 days and removes work when its room is permanently deleted.
- Forgetting a member removes work they ever owned, their authored events and structured references in other items. Free
  text written by other people may still mention them.
- Office Memory searches confirmed work only. Diagrams and guides follow room chat visibility. Desk notes, including a
  copy of a linked title, follow private message retention and erasure independently of the task.

#### Team workspaces

[Guide](docs/team-hub.en.md), [ADR 0031](docs/adr/0031-team-hub.md)

- **Access.** All tools start off. The house owner and the separate per-room access list control reads and writes. Meeting
  locks, presence and house building permissions grant no access. Room admins can add members, enable sensitive tools and
  publish. Only the owner grants admin roles. Personal check-ins, overtime and requests for leave are restricted to the
  author and admins. Once leave is approved, the people of the room see the name and the time in the [calendar](#calendar) of
  the house, unless the house keeps leave out of it. CRM and recruiting are admin only.
- **Office distance check.** It is optional, runs on the device and cannot prove attendance. The server stores the shared
  office point, never a worker's GPS reading.
- **Erasure.** Author erasure follows reassigned tasks, removes authored records, clears cached integrations and
  invalidates affected release evidence. Removing membership clears personal requests, identity mappings, slots and
  access. A feature switch hides durable records until re-enabled.
- **Project assistance and search** run on the device using visible tasks, selected meeting records, knowledge, support,
  links and review data from enabled tools. Neither tool sends queries or project data to an external AI service. Treat
  suggestions as drafts. Saving or sharing an excerpt subjects it to the destination's access and retention rules.
- **[Workload and time](docs/team-resources.en.md).** Project members see weekly capacity and task estimates. The server
  returns detailed time and notes only to the author and admins. Only admins receive budgets, rates and approved costs. A
  different admin must approve an entry. The rate is fixed at approval. Removing a member or erasing their data removes
  their capacity, rates and time, including approved amounts from project totals. Their reviewer identity is removed from
  other entries while decisions remain. Deleting a task drops the estimate and preserves time history. Check retention
  requirements before deleting entries or removing members.
- **[Executive overview](docs/team-executive.en.md).** Each room must enable the board and executive overview. The server
  checks admin access per room and returns room IDs, project names, reporting dates and aggregate counts and durations.
  Small teams can reveal individual activity through totals. Start, completion and blocked time records follow task
  retention.
- **[Team automation](docs/team-automation.en.md).** Only admins manage rules and see the latest 30 results. Rules start
  in draft mode. Automatic Slack posts require explicit approval for the rule, source and channel. Posts include the event,
  count and reference IDs. Review channel membership first. Disabling Slack or automation revokes approvals. Disabling a
  source removes its rules and history. Removing or demoting an admin removes their rules and revokes their
  authorizations. Delivered messages remain at the destination.

#### External data and connections of a team workspace

- **External data** ([configuration](docs/team-integrations.en.md)). A Worker secret restricts routes to a house, meeting
  zone and destination. Imports are shared with the whole project regardless of upstream account access. Signed webhooks
  trigger bounded refreshes or stage Slack links. Provider snapshots, pending links, delivery receipts and Google free
  slots expire after 24 hours. FreeBusy uses one consent flow with no persisted tokens. Imported tasks and manually copied
  links persist separately. A confirmed write may finish after access changes. Remote copies and other people's free text
  cannot be recalled. Check the destination before retrying a timeout.
- **Self-service connections** ([ADR 0037](docs/adr/0037-team-connections.en.md)). Off until the operator sets up the
  GitHub App or the Trello key. Only a room admin can connect. A GitHub redirect's installation ID is never trusted: the
  person signs in and may pick only repositories they can push to. The user token is discarded. Trello tokens are stored
  with AES-GCM under `TEAM_TOKEN_KEY`, bound to one house and room, and never sent to clients.
- Connections are read-only and record who made them. They are removed on disconnect, on that person's erasure, when they
  leave the house or lose the room's admin role, and with the room or house. Disconnecting does not revoke access at the
  provider.

#### GitHub cards in chat rooms and meeting rooms

[ADR 0040](docs/adr/0040-github-chat-rooms.en.md)

- **In a chat room.** Only the house owner links repositories (the same sign-in; GitHub is asked again before they are
  stored, and the owner is checked again after the wait). Choosing a repository for a chat room needs the house `chat`
  permission and the right to manage that room, because a repository can be private and an open room is readable by every
  member. The whole repository list goes only to the owner and a room's managers.
- A delivery must match the installation and the repository the house holds. Cards are chat messages from `sys:github`,
  shown only to people who can read the chat room (also in a meeting room that shows them). At most 12 new cards a minute
  arrive and 60 are kept per room. The repositories a person linked are removed, with their feeds and cards, when they
  leave, are removed, are erased (forget-me) or hand the house over. Nothing here keeps a token.
- **In the chat of a meeting room.** The Worker checks the signature and the destination before it stores the title, the
  GitHub user name and the links. At most 200 cards are kept per room, and only the house owner and the people the room's
  project is open to can see them. Each person's own notice level for those cards is deleted when they leave the house or
  erase their data, and when the room is deleted.

#### House plans

[Guide](docs/subscriptions.en.md)

- Only the owner can request a plan. An authorized operator confirms the matching order, revision and amount. Existing
  houses retain full access and cannot be enrolled through the API. New houses are enrolled only when the operator sets
  `PLAN_ENROLLMENT=new`. The server computes prices and enforces quotas.
- Plan records contain no personal identifiers, card details or receipts. The most recent 36 events and aggregate monthly
  cloud transcription use belong to the house and are erased with it. Transferring ownership cancels pending orders.

#### Shared files

`apps/worker/src/file-routes.ts`, `file-do.ts`

- Uploads must be `application/octet-stream` and come from TangWong itself. Each file is at most 10 MB, and each house
  has 9.5 GB (`HOUSE_FILE_QUOTA` in `packages/protocol`) unless a house plan sets another amount. Files do not expire.
  When a house is full, new uploads are refused until members delete files. Chat files and task attachments of all houses
  together also stop at 4 GB, so that storage stays inside what costs nothing; `/api/health/files` publishes only a
  warning level (0, 1 or 2).
- A malformed room or thread is rejected. Membership and destination are checked again when announcing a file.
  The client uses versioned URLs to avoid the old seven-day cache. Every revalidation checks room access before
  returning 304. This cannot revoke files that were already downloaded or older clients' cached copies.
- Only members can list or open files, and a file posted in a room only reaches people who can see that room.
- A file or picture sent in a private chat (`POST /files?dm=<uid>`) is stored with its two people (`da`, `db` in the
  file row) and checked on every read, `HEAD`, conditional request and delete: anyone else, including the owner and
  staff, gets 404. It is never listed in the house library, only announced to the two people, and counts toward the
  house quota like other files. Deleting the file or the message removes the bytes. Forgetting a member removes every
  private-chat file they sent or received.
- Only raster images (PNG, JPEG, GIF, WebP, AVIF) whose first bytes match that type are shown in the page, and the MP4
  and WebM attachments of a task board play there. Every other type, including SVG and HTML, is served as a download.
  All of them carry a `sandbox` Content Security Policy, `nosniff` and `Cross-Origin-Resource-Policy: same-origin`.

#### Optional sign-in with LINE, Google, Facebook, Discord, Microsoft or GitHub

`apps/worker/src/oauth.ts` ([ADR 0011](docs/adr/0011-optional-sign-in-and-line-bot.md),
[ADR 0021](docs/adr/0021-more-sign-in-providers.md))

- Every provider uses the authorization code flow with `state`. The sign-in cookie `tw_oauth` is signed, `HttpOnly`,
  limited to the path `/api/auth`, bound to the login that started it, and lasts 10 minutes. A provider is on only when
  both its id and secret are set.
- LINE, Google and Microsoft use OpenID Connect with `nonce`. The ID token comes straight from the provider's token
  endpoint over TLS, and the Worker checks its `iss`, `aud`, `exp` and `nonce`. Microsoft's `common` endpoint names
  the person's tenant in the issuer, so the issuer must be `https://login.microsoftonline.com/{tid}/v2.0` for the
  token's own `tid`.
- Facebook, Discord and GitHub use plain OAuth 2.0. The access token is used for one call to the provider's API to
  read the user id and display name, then dropped; it is never stored. Calls to Facebook carry `appsecret_proof`.
- PKCE (S256) is used with the providers that document it: LINE, Google, Microsoft and GitHub.
- Scopes: `openid profile` for LINE and Microsoft, `openid profile email` for Google, `public_profile` for Facebook,
  `identify` for Discord, and none for GitHub (read-only public profile). No provider is asked for friends, contacts
  or the right to post.
- The provider's user id is stored only as an HMAC. The provider's display name and, for Google, the email address are
  stored so that the account owner can tell linked sign-ins apart. They are shown only to the owner. The Google address is
  also offered for [notices by e-mail](#optional-notices-by-e-mail), and is used for them only after the owner confirms it.
- After sign-in, the app redirects only to a relative path on the same site.

#### AI connections (MCP)

`apps/worker/src/mcp.ts` ([ADR 0036](docs/adr/0036-mcp-read-only.en.md))

- Read-only AI connections (`POST /mcp`) are off for every house until the owner or a co-owner turns on **อนุญาตให้ AI
  อ่าน** (allow AI to read) in the house settings. Turning it off removes the house from every connection.
- Sign-in is OAuth 2.1 with PKCE (S256 only) and dynamic client registration (https or loopback redirect URIs only). A
  code is single use and lives 60 seconds, an access token one hour, a refresh token 30 days and rotates on every use
  (showing an old one again revokes the grant). Only SHA-256 hashes of tokens and codes are stored (`AccountDO`).
- A grant names the houses the person picked. Every tool call checks again, inside the house, that the person is still a
  member, the house still allows it and the room is visible to them. There are no write tools, and no direct messages,
  private group chats, files or email addresses in results. Text written by members is returned as `user_text` under a
  notice that it is data, not instructions.
- An app chooses its own name, so the consent page also shows the address that receives the permission. A person has at most
  10 connected apps, and one more ends the connection used least recently.
- Each grant has 60 calls per minute and 2,000 per day. The audit log keeps time, person, app, house and tool name, never
  content, for 90 days. The owner and co-owners see the last 50 entries of their house.
- A person disconnects an app on the home page. Signing out on every device ends all AI connections. Erasing an account
  deletes its grants, tokens and audit rows, and leaving a house stops reading it at once.

#### Optional LINE group bot

`apps/worker/src/line.ts`

- The webhook checks `x-line-signature` (HMAC-SHA256 with the channel secret).
- A link code is single-use, expires after 30 minutes, and only the house owner can create one. Handing the house over or
  deleting it cancels the code. Only the owner can unlink the group.
- The bot stores only the group id. It reads only messages that look like a link code; nothing else from the group is
  stored or logged.

#### Calls to someone away

[ADR 0045](docs/adr/0045-calls-to-people-away.en.md)

- Only members of the same house can call each other. A pair rings devices at most once a minute and 5 times an hour.
  When three people already wait for somebody, one more call is kept only as a missed call.
- The caller is not told whether the person takes notifications, only whether that person asked not to be disturbed.
- SpaceDO keeps who called whom and when, at most 7 days (ring times for the limit: 1 hour). A missed call is shown on the
  person's next visit and then deleted. Forget-me deletes both.

#### Optional Web Push notifications

`apps/worker/src/push.ts` ([ADR 0019](docs/adr/0019-web-push.md))

- Push is off until an operator sets the secret `VAPID_PRIVATE_KEY` (created with `pnpm vapid`, which never prints
  it).
- Only house members can subscribe, through the same `Origin` check and rate limits as other writes. The subscription
  is validated with Valibot, and its endpoint must be an `https` address of a known push service (Google FCM, Mozilla,
  Apple, Microsoft), with no port and no user name or password. A house therefore cannot be made to send requests to
  any other address (SSRF protection). Redirects are not followed. Each person can register at most 4 browsers per
  house, and each house at most 200.
- The content is encrypted per RFC 8291 (aes128gcm) so that only that browser can read it, and the request is signed
  with VAPID (RFC 8292, ES256) using WebCrypto, without extra libraries. A test checks the encryption against the
  example in RFC 8291. The push service sees only the endpoint, the time and the size.
- **Who gets one.** Notifications go only to members who are not connected to the house at that moment, except meeting
  reminders and calls, pokes, knocks and invitations: those are also pushed to a connected member (their tab may be behind
  another or the app folded away), expire after 10 minutes, and the service worker drops them when a window of the house
  is on screen (Safari shows every push). The sender's name is in the encrypted text.
- **Calls and knocks.** A sender is limited to one private-talk request or knock per person every 5 seconds and one such
  push of a kind per person every 30 seconds. Answering on one device sends a silent push under the same tag so the others
  stop ringing. A knock is refused while the person asked not to be disturbed.
- **Chat rooms.** Messages are pushed the same way (one notification per room and person per 3 minutes, never to the
  sender or to a person who muted that room). Whether a browser wants them is one more bit in its notification choices; no
  new data is stored, and the text of a message is kept only while it waits for that window to end.
- **Notes.** A comment on a note, or a reply to a comment, is pushed to the writer of the note or of that comment when
  they are away (one notification per note and person per 3 minutes, counted into "new comments N"). It has its own bit in
  the notification choices. The access is checked again when a counted notification is sent: it is dropped when the note
  is gone or the person was removed.
- **Clean-up.** A subscription is deleted at once when the push service answers 404 or 410. After a key change,
  subscriptions made with the old key are deleted when the house next tries to send to them.

#### Notifications in the Android app (FCM)

`apps/worker/src/fcm.ts`

- The Android app gets its notifications through Firebase Cloud Messaging, sent from the Worker with the FCM HTTP v1 API.
  The Worker signs an RS256 assertion with the service account key (secret `FCM_SERVICE_ACCOUNT`, WebCrypto, no library;
  the legacy server key is never used) and exchanges it for a short-lived token at Google's fixed token address. This is
  off until that secret is set.
- The device's registration token is stored like a push subscription (`push_subs`, endpoint `fcm:<token>`), so it is
  covered by the same limits, mute choices, test, delete and erasure (**ออกและลบข้อมูลของฉัน**, leave and erase my data,
  deletes it), and it is replaced when another person uses the same token.
- Messages are data only and carry the house name, a generic line (never a message preview, a sender or a session id), an
  opaque keyed-hash tag and the house path (with the number of a room, note or meeting plan unless the person hid
  previews). Google sees these and the token.
- A device is deleted only when FCM answers UNREGISTERED. Signing out or erasing asks the app to delete its token, so the
  old one stops working. Deleting a token that fails keeps notifications off until it succeeds.
- In the app the page reaches the token only through a WebView message listener limited to this site's own main frame. A
  tapped notification can open only a house page with at most one `ch` or `note` number (`Site.notice`).

#### Optional notices by e-mail

`apps/worker/src/mail-office.ts`, `mail.ts`, `mail-routes.ts`, `house-mail.ts` ([ADR 0055](docs/adr/0055-notices-by-email.en.md))

- **Off by default.** Nothing is sent, queued or shown until the operator sets `MAIL_DOMAIN`. There is no key: the Worker
  sends through a binding that accepts one sender, `noreply@` at the site's own domain. Previews have no binding.
- **An address counts after a code.** Six digits go to the address, work for 15 minutes and for 5 tries, and are stored as an
  HMAC bound to the account and the address. Somebody could enter an address that is not theirs, so codes are limited: 5 a
  day for one account and for one address, 40 a day for one network, and one a minute.
- **Who knows an address.** Only the `mail` instance of `AccountDO`, and Cloudflare as the sender. A house or the report box
  hands over a notice for a user id and is never told whether that person takes mail. The address is shown to its owner only
  and appears in no log line, no operator page and no error message.
- **What a mail holds.** What happened, who did it and one button to a page of the site. Never a private message, the reason
  of a leave request, a file or a sign-in link. Following the button needs the same sign-in and rights as always.
- **Typed text stays text.** Names of people and houses are escaped, control and direction marks are dropped, and anything
  that looks like an address is broken up, so that a mail program does not turn it into a link in a mail from us.
- **Stopping without signing in.** The link in a mail carries a random name of the mailbox, one topic and an HMAC. It can turn
  that topic off and do nothing else, and it shows no address. Opening it changes nothing; its button does, and so does the
  one-click unsubscribe of the mail program (RFC 8058). A new address gets a new name, which ends the old links.
- **News about the account has no switch**, because it may be about somebody else: a sign-in linked or undone, signed out
  everywhere, a changed address (sent to the old one) and a deleted account.
- **Limits.** 300 mails a day for the whole site (`MAIL_PER_DAY`) and 40 to one person. An address that bounces gets nothing
  more until it is confirmed again.
- **How long.** The words of a mail are deleted once it was sent or given up, after a day at most, and with the house or the
  account they belong to. An id without content stays 3 days, so that nothing is sent twice.

#### Do not disturb

- A person can set an end time (at most 48 hours, or until they turn it off). The house keeps that one number per person
  (`dnd:<uid>` in `kv`), shows it to the house as part of presence, refuses rings, talk and game invitations to that person
  and sends them no push until it ends.
- It is compared with the house's clock when needed, so there is no timer, and it is deleted when the person leaves, is
  removed or erases their data.

#### House music (YouTube)

- Searches go through the Worker with the optional `YOUTUBE_API_KEY`. The daily count for a network uses a keyed hash of
  the address, cut short; the raw address is not stored, and counts of earlier days are deleted.
- The player comes from `www.youtube-nocookie.com` and loads only when a person chooses to listen. Song covers load
  from `i.ytimg.com` without a referrer.

#### House activities

- Activity commands use the authenticated house socket and bounded schemas. The house projects the state for each viewer.
  Gift text and addressed capsules are private to the two parties. The server withholds capsule contents until due.
  Seminar questions are scoped to the socket's room. Outfits are private per member. Photos store opted-in avatar
  appearances and poses only.
- **Votes** (choice, sign-up, anonymous questions) are house-wide: every member sees every item even when its chat card is
  shared into a restricted room, and a card is posted only into a room the creator can see. Choice votes can show voter
  names or hide them. A choice vote can let members add options: the house keeps the adder's ID and name on that option so
  the adder can drop it while it has no votes, the name is shown only when the vote shows names, and the option goes with
  the member's data.
- **Anonymous questions.** No view, including the creator's, carries the author. The house keeps the author ID only for the
  per-person limit and so authors can delete their own question, so an operator can still link a question to a member.
- Closed items are kept 14 days. Option pictures are ordinary house files uploaded with `quiet=1` (no chat announcement).
  Leaving, removal and erasure clear the member's activity data, including their votes, sign-ups, questions, likes and the
  items they created. The browser keeps a last-visit timestamp by house and user.
- **The bell.** The browser keeps up to 30 bell notices per account and house in local storage. These contain a short
  label, names and IDs, a target, a timestamp and the read state. Chat bodies are excluded. Signing out retains the list
  for the same account on that device. Leaving the house or erasing local data removes it. On load, entries at least seven
  days old are discarded. The server's room list controls which room notices are shown and retained. Receiving a member
  erasure event removes their notices on connected clients. Offline devices that miss that event discard expired notices
  when the house is next opened.

#### Fight mode

- It stores the member's switch, inventory, remaining uses and equipped slots in house storage. A pending purchase links
  one request to a random receipt until the house delivers the item or reverses the debit. Leaving, removal and erasure
  clear the member's settings and bag. An outstanding refund retains a receipt until settled. The chip ledger follows its
  existing retention rules.
- The house checks purchase prices, positions, hits and damage. Power lasts for the connection. Other members see held
  items and gear while the mode is on.

#### Optional Google Calendar export

- Each export requires a separate authorization code flow with PKCE and a session-bound signed state cookie. The Worker
  requests `calendar.events.owned` for this action only, checks current membership and the booking again at callback, and
  sends a single event to the primary calendar. No tokens are stored. No attendee list is sent. Calendar copies remain
  under the user's control.

#### Data we store

The `/privacy` page (`apps/web/src/ui/Privacy.tsx`) is the notice for users, and
[ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md) records the decisions. According to the code, a house (SpaceDO)
keeps:

- **Profile**: display name, character look and a random user id, in the cookie and in the member list of each house you
  join. The row of a removed member stays, so that an invite cannot bring them back.
- **Chat**: house, room and thread chat; private messages between two members; private group chats of 3 to 8 members
  (readable only by their members, not even by the owner or roles with the see-all-rooms permission; a member leaving or
  erasing their data is removed from the group, and a group with nobody left is deleted with its messages); reactions,
  pins, saved messages, read markers and the links found in messages. Nearby messages are delivered only to people in range
  and are never stored. Chat and private messages are not deleted by age: they stay until the author erases their data, the
  room is deleted, or the house is deleted.
- **Messages to be posted later**: up to 20 each, at most 30 days ahead, kept only until they are posted or cancelled, and
  deleted when the writer leaves, is removed or erases their data.
- **Message reminders**: member ID, message ID and due time (up to 30 days ahead, 50 per person), visible only to that
  person. Read access is checked again when due. Deleted when it fires, on cancel, leave, kick, ban or erasure.
- **Notification settings** of each person per room and per private chat (every message, only when tagged, or muted, with
  an optional end time of at most 36 hours). Only the server reads them, when it decides whom to push. They are erased with
  the member's data, and a private-chat setting is also removed when the other person is erased.
- **Notes on the board**: the latest 60, plus up to 6 pinned ones. Each may carry up to 3 pictures. Hearts and comments
  hang under a note, with the commenter's name and time: up to 200 comments of at most 300 characters, each with at most one
  picture. All go with the note and with the member's data. A comment that still has replies stays as "deleted" without the
  name or text.
- **Pictures of notes and comments** are ordinary house files uploaded with `quiet=1`. They are checked to be the writer's
  own house-wide images before the note or comment is posted, and are deleted with it unless a chat message, vote or
  another note still uses them.
- **Notes stuck on desks**: up to 200 characters each, with the writer's name and time. Public ones are shown to the house,
  private ones only to their writer. Deleted with the desk, when the desk is released, or by the writer.
- **Meeting rooms**: stand-up updates, summaries, agenda, tasks, meeting chat, the meeting whiteboard, 90 days of
  transcript, 30 days of proposed task changes, and at most 200 GitHub cards per room with each person's own notice level.
- **Work**: [task boards](#task-boards), [leave requests](#leave-requests), the [calendar](#calendar),
  [work and incidents](#work-and-incidents) and [team workspaces](#team-workspaces), each with its own rules above.
- **Events and replies**. Events more than 7 days past are deleted when somebody adds a new one.
- **The house itself**: layout and decor, and the areas beside the house with theirs. A piece keeps the member id of
  whoever placed it until they erase their data. A deleted area can be brought back for 7 days. Also the whiteboard (latest
  800 strokes, without an author) and the music queue with who added each song.
- **House journal**. Per member and house, SpaceDO stores counts and latest Bangkok calendar days for participation,
  notes, songs, shared games and thanks received, the last day thanks were sent, badge award days and one optional
  displayed badge. Membership age uses the existing join date. Only the selected badge is shared with other members.
  No journal entry contains message text, time online or a sender-recipient pair. Leaving, removal and house deletion
  clear the journal and displayed badge. The recipient's aggregate count stays with them.
- **Calls** (at most 7 days), the **security history** of the house (30 days, at most 100 entries, for the owner) and who
  came in on the current day.
- **Usage totals per member** for 90 days, only while the [admin monitor](#admin-monitor) is configured.
- **Web Push**: each subscription (endpoint and the keys the browser created) and previews of at most 80 characters that
  wait to be batched (at most 3 minutes). **LINE**: the id of a linked group.

Other Durable Objects keep:

- **Game access** (`SpaceDO`, `TableDO`). Table managers control live game allowlists and exclusions.
  The server checks sockets, invitations and replays. The name of a restricted table remains visible in the house.
  Personal blocks stop direct game invitations. Only invited members see correspondence games.
  Invitations expire after 7 days. Completed brackets expire after 30 days or sooner at the 64-event cap.
  Leaving removes the member's access entries, blocks and correspondence games.
- **Chips** (`BankDO`, `TableDO`): the ledger, loans, round results (latest 200 per table) and daily summaries (60 days).
- **Files** (`FileDO`): until a member deletes them or the house is deleted. A file in a private chat is also deleted with
  its message, or when either person erases their data.
- **Sign-in** (`AccountDO`, if used): the HMAC of the provider's user id, the provider's display name, the Google email
  address and the saved profile. For every account it also keeps revoked logins until they would have expired, and a list
  of the person's houses under an HMAC of their id, which stays after they leave a house so that account deletion can reach
  it.
- **AI connections** (`AccountDO`): the name and redirect addresses of the app, hashes of tokens, the houses picked and the
  audit log of 90 days.
- **Notices by e-mail** (`AccountDO`, if used): the confirmed address, the topics and houses that are switched off, a waiting
  code as an HMAC, notices until they are sent, and counters of the day.
- **For operators** (`DirectoryDO`): a directory of houses (id, name, created and last active time), problem reports and
  their outcomes, daily counts of music searches, the switches of the site and counters without a person or a house.
- **Counts of the day** (`DirectoryDO`): how much of the [daily shares](#rate-limits) a person and a network used, under
  keyed hashes. They are deleted when the day is over.

Not stored in the database: phone numbers, raw IP addresses, and email addresses other than the Google sign-in email
and the address for notices above. IP addresses appear in the Workers logs, which the privacy page states are kept for at most 7 days.

**Houses are not deleted for being idle.** Automatic deletion was switched off on 2026-11-28
([ADR 0013](docs/adr/0013-operator-tools-and-idle-houses.md)). A house is deleted only when its owner deletes it (by typing
its name) or when an operator deletes it on request.

#### Erasing personal data (PDPA)

PDPA is Thailand's Personal Data Protection Act. The `/privacy` page gives the notice required by section 23. The contact
for data requests is set with the secret `PRIVACY_CONTACT`.

- **In one house** a member can leave and erase their data (**ออกและลบข้อมูลของฉัน**, `POST /api/houses/:id/forget-me`).
  An owner must hand over or delete the house first. This deletes:
  - their chat, private messages (both sides) with their files, reactions, saved items, read markers, notification
    settings, reminders and messages to be posted later;
  - their notes, comments and hearts, notes stuck on desks, events and replies, and every file they uploaded;
  - their meeting chat and updates, their transcript lines and the task changes proposed from them;
  - their comments, reactions, history and attachments on task boards, their leave requests and the documents in them, the
    appointments and important dates they made with their answers to others, the work items they ever owned and their access
    and records in team workspaces;
  - the house journal and displayed badge, votes, sign-ups and questions, league statistics and data at game tables, and
    the settings and bag of fight mode;
  - push subscriptions and pending notifications, calls, do-not-disturb, their rows in the security history, and usage
    totals.
- Furniture and songs they added stay but no longer name them. Text that other people wrote about them stays too.
- **The whole account** (**ลบข้อมูลของฉันทั้งหมด**, erase all my data, on the `/privacy` page). It is refused while the
  person owns a house. The app erases house after house, also those the person left or was removed from
  (`POST /api/me/erase-houses`). Only when none remains does `POST /api/me/delete` delete the problem reports and their
  answers, every linked sign-in, the saved profile, the address for notices and the AI connections, and sign the person out
  everywhere. The address gets one last mail that says so. Until then it answers `houses_pending`. This browser's drafts and
  settings are cleared too.
- **By an operator**, for people who can no longer reach a house, for example after removal (PDPA section 33). A removed
  person stays removed, without their name. Details are in [ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md).

#### Problem reports and suggestions

- **What a report holds.** `POST /api/reports` takes a category (`bug`, `abuse`, `privacy`, `idea` or `feature`) and up to
  600 characters. It is stored in `DirectoryDO` with a keyed-HMAC sender code and the time. A person can send 5 in 24 hours.
- **Pictures.** A report may carry up to three pictures the person picked. The browser redraws each as a JPEG of at most
  1280 px, so camera metadata such as location is dropped. The Worker accepts only `image/jpeg` bodies
  (`PUT /api/reports/:id/images`, at most 600 kB each, only for a report of the same sender, with a site-wide cap of 200
  MB).
- **Who reads them.** Operators only: in the browser monitor (`/api/monitor/reports`, an operator subject behind
  Cloudflare Access, where a picture is served inline) or with the operator token (`GET /api/admin/reports/:id/images/:n`,
  served as an attachment). Both answer with `no-store`, `nosniff` and a sandbox CSP.
- **Closing** (`POST /api/monitor/reports/:id/close` or `POST /api/admin/reports/:id/close`, with a status `fixed` or
  `wontfix` and an optional reply of at most 300 characters) deletes the message and the pictures at once and keeps only a
  row in `report_outcomes`: id, category, status, the reply, the report time and the close time, tied to the same sender
  code.
- **The answer.** The reporter reads their own rows through `GET /api/reports/mine` (`no-store`, bounded, never the
  original text). The reply is plain text and the page never renders it as markup.
- **Pictures in the answer.** When closing in the monitor, the operator may attach up to two pictures. The dialog redraws
  each as a JPEG of at most 1280 px and sends them with the result in one multipart request, so the report closes with its
  pictures or not at all. The Worker accepts only `image/jpeg` bodies of at most 600 kB each, checks the file signature and
  total size, and only an operator subject, same-origin, can write. Only the reporter reads them
  (`GET /api/reports/:id/reply-images/:n`; the sender code must match, with `no-store`, `nosniff` and the sandbox CSP).
- **How long.** An alarm deletes a report with its pictures at the latest 30 days after it was made. Outcomes and the
  pictures of the answer go at the same time. Account deletion removes all of them earlier.

#### Automatic error reports

[Operations and limits](docs/client-errors.md)

- `POST /api/client-errors` accepts untrusted reports of failures in the web app and the native apps before sign-in. The
  Worker skips session lookup, requires an allowed origin and JSON, limits bodies to 1 KiB and uses a separate IP
  rate-limit bucket. The only fields are the source, a fixed error code, the platform, the app version and the build
  number. Do not use a report for access control or as evidence of an individual crash.
- The first-party clients send no cookies, page paths, message text, raw exceptions, user or house identifiers. The edge
  still processes normal HTTP metadata, including IP addresses. A report is only a line in the Workers Logs. It is not
  indexed by account or stored in a Durable Object. Keep access to Workers Logs and Issues restricted to operators.
- The optional secret `CLIENT_ERRORS_DISABLED` (`all` or a list of platforms) stops the reports without a release.
- Keep application logs free of exception text and identifiers. Inspect platform-generated metadata in the preview before
  promoting changes.

#### Google Analytics

[ADR 0029](docs/adr/0029-google-analytics.md)

- Off unless the optional Worker setting `GA_MEASUREMENT_ID` holds a valid `G-` id. `/api/me` then adds
  `analytics: { id, user? }`; `user` is an HMAC of the member id under a key derived from `SESSION_SECRET`, never the id, a
  name or an email address. `/admin` never loads it.
- The client defines `gtag()` in its own file (no inline script) and loads gtag.js from
  `https://www.googletagmanager.com` when idle. The CSP allows only the hosts Google lists for GA4 without ads features; no
  doubleclick, ad syndication or frames. Google signals and ad personalisation are off, cookies are host-only, and every
  hit carries a cleaned page address (`/h/:house`, no house id or invite token), a generic title and only another site's
  origin as referrer.
- Events are bounded: page views, house entry, game table opened, mic/camera/screen turned on and feature use by message
  type, at most one per name and detail per minute and tab. Erasing your data removes the GA cookies from the browser; data
  already sent is deleted in Google Analytics by the operator on request, and retention is set to two months.

#### Admin monitor

`apps/worker/src/monitor.ts` ([ADR 0027](docs/adr/0027-admin-monitor.md),
[ADR 0028](docs/adr/0028-usage-by-person.md))

- Protect `/admin` and `/api/monitor/*` with one dedicated Cloudflare Access application. The Worker verifies the signed
  application JWT against the configured team and audience (`MONITOR_ACCESS_TEAM`, `MONITOR_ACCESS_AUD`) on each request,
  including requests through alternate hostnames. Missing configuration disables the API. Member sessions and the CLI
  bearer token do not grant monitor access, and an Access assertion does not grant CLI actions.
- **Viewers** read bounded house summaries, aggregate report counts, history and usage. They never receive the text or the
  pictures of a report.
- **Operators** are the exact subjects in the optional `MONITOR_OPERATOR_SUBS` allowlist. They can also update incidents
  and feature switches, read and close [problem reports](#problem-reports-and-suggestions), and read and confirm orders of
  [house plans](#house-plans), always via same-origin requests. A change of an incident or a switch checks the previous
  value and is recorded atomically. The last seven days of monitor actions contain time and change only. Use Access logs
  separately for identity review.
- Online totals deduplicate socket identities in Worker memory for one request. The directory keeps a house occupancy bit
  and sequence, removed on house erasure. Seven-day counters have no identity or house dimension. Authenticated quality
  samples are untrusted, bounded observations and cannot authorize an action.
- The history view (`/api/monitor/history`, the per-release rollout and members by join day in one house) reads only what
  is already kept and stores nothing new. It returns counts by day, category or sign-in provider: houses by creation day,
  accounts by their first linked sign-in, open reports, and the last seven days of incidents and monitor actions. No names,
  ids, report text or sign-in details. It has its own rate limit, apart from the regular refresh.
- **Usage by person** is personal data and is shown by display name. Each house keeps daily totals per member for 90 days
  (`usage_sums` and `usage_live`; rows of the older `usage_days` are read until they expire), only while the monitor is
  configured: time by area kind, visits, start hour, device class, media and call time, feature counts by message type, game
  rounds and play time, and browser-reported media bytes. No message content, media, files or positions. Forget-me, member
  erasure by an operator, account erasure and house deletion remove it.
- `/api/monitor/people` merges at most the 60 most recently used houses in the Worker and returns names, house names, days
  and totals for 7, 30 or 90 days, never ids. Traffic reports (`net`) are bounded, schema-checked and kept at most once per
  socket per 50 seconds; they are observations and never authorize anything.
- `/api/monitor/cloud` reads account-level TURN and SFU traffic from Cloudflare GraphQL Analytics with the optional secrets
  `CF_ACCOUNT_ID` and `CF_ANALYTICS_TOKEN`. Give the token only Account Analytics: Read. The token never reaches the
  browser.

#### Operator tools

`/api/admin/*` ([ADR 0013](docs/adr/0013-operator-tools-and-idle-houses.md))

- Disabled (404) unless the secret `ADMIN_TOKEN` (at least 32 characters, different from `SESSION_SECRET`) is set. The
  bearer token is compared in constant time, and the endpoints are rate-limited.
- They list houses, show a house summary without chat or member names, and erase a house, a person's data in a house, or an
  account. They also read and close problem reports with their pictures, switch features of the site (new houses, music
  search, reports) and handle the orders of house plans. The command-line client is `pnpm admin`
  (`apps/worker/scripts/admin.mjs`), which has no command for house plans.

### CI/CD pipeline

- Every merge to `main` deploys automatically (ADR 0017). The `main` ruleset requires a pull request approved by a code
  owner, the checks `check`, `e2e` and `dependency-review`, and the merge queue. Force pushes and deletion are blocked.
  The [merge exceptions](docs/MAINTAINING.en.md#merging-a-pr-with-bypass) for admins and the designated account apply only
  inside pull requests.
- A deploy runs `scripts/smoke.mjs` against the new version. When the version before it was healthy and the check confirms a
  failure, the workflow rolls back by itself, unless `DISABLE_AUTO_ROLLBACK` is set ([delivery](docs/delivery.md)).
- Workflow tokens are read-only by default. Third-party actions are pinned to a commit SHA, base images to a digest, and
  the Python packages of the speech service to the SHA-256 of their files. Dependabot waits seven days before it proposes
  a new release; security fixes do not wait.
- Production deploys only from `main` (environment `production`). Cloudflare tokens are secrets of the environments
  `production`, `staging` and `preview`, each with its own. A token stored for the whole repository could be read by a
  workflow on any branch, so none belongs there: [`scripts/github-setup.sh`](scripts/github-setup.sh) reports one that is
  left.
- Pull requests from forks receive no secrets (neither the Cloudflare token nor the art deploy key), and no workflow
  uses `pull_request_target`. `label.yml` runs on `pull_request` and labels only pull requests from branches in this
  repository (ADR 0018). `ci-slack.yml` runs on `workflow_run`, checks out only its own script from the default branch and
  never the code of the pull request.
- Previews have their own, empty Durable Objects and a `SESSION_SECRET` different from production. Pull requests from
  forks and from Dependabot get no preview. The job that deletes a preview runs the code of `main`, not that of the pull
  request.
- The private pixel art is fetched with a read-only deploy key (`ART_DEPLOY_KEY`). Only image files are copied from
  it, so write access to the art repository cannot change the code that CI builds. Before Playwright traces are
  uploaded, image files are removed from them (`scripts/strip-traces.mjs`); only the screencast frames, pictures of
  the page as the test saw it, are kept.
- Secret scanning with push protection, Dependabot security updates (GitHub Actions, npm and Cargo) and CodeQL are on.
  `dependency-review` blocks pull requests that add a dependency with a vulnerability of moderate severity or higher, or
  one under GPL-2.0, GPL-3.0 or AGPL-3.0. `pnpm audit` fails CI when a production dependency has a known vulnerability of
  high severity, and runs again every day.
- Every web file that is deployed has a signed build provenance (GitHub artifact attestations). Anyone can check that a
  file was built by the CI of `main`:
  `gh attestation verify <file from /assets/> --repo biggo-analytics/tangwong --signer-workflow biggo-analytics/tangwong/.github/workflows/ci.yml --source-ref refs/heads/main`.
- The Mac app is built in the `mac-distribution` environment, signed with Developer ID, notarized and updated through a
  signed Sparkle feed. The site links only to the installers listed in [`apps/downloads.json`](apps/downloads.json), by
  version and SHA-256. Changing that file takes a reviewed pull request, and the build stops when the published file is
  another one. The Windows installer has no Authenticode signature yet.
- OpenSSF Scorecard grades the supply-chain practices every week and on every push to `main` (badge in the README).

---

## ภาษาไทย

### การรายงานช่องโหว่

**ห้ามเปิด issue สาธารณะ** ให้แจ้งแบบส่วนตัวผ่านช่องทางใดช่องทางหนึ่ง

- [Security → Advisories → Report a vulnerability](https://github.com/biggo-analytics/tangwong/security/advisories/new) ของ repository นี้ (ช่องทางหลัก)
- อีเมล [info@biggo-analytics.com](mailto:info@biggo-analytics.com)

ข้อมูลที่ควรระบุ

- สิ่งที่พบ และผลกระทบ
- ขั้นตอนการทำซ้ำ
- เวอร์ชันที่ทดสอบ (production, preview ของ pull request หรือ commit ของ `main`)

ให้ทดสอบเฉพาะกับข้อมูลของคุณเอง ห้ามเข้าถึงบ้านหรือข้อมูลของผู้อื่นบน production และห้ามทดสอบภาระ (load test) หรือกระทำการใดที่ทำให้บริการเสื่อมลง คุณรัน Worker ในเครื่องได้ด้วย `pnpm --filter @tangwong/worker dev` ซึ่ง API ใช้งานได้แม้ไม่มีภาพ pixel art ที่เก็บแบบส่วนตัว (ดู [`CONTRIBUTING.md`](CONTRIBUTING.md))

ขั้นตอนหลังรับรายงาน

1. maintainer ตอบรับรายงานภายในไม่กี่วัน
2. แก้ไขปัญหาใน private fork ของ advisory
3. เผยแพร่ advisory หลัง deploy การแก้ไขแล้ว พร้อมให้เครดิตผู้รายงานหากผู้รายงานต้องการ และขอหมายเลข CVE เมื่อปัญหากระทบผู้ใช้จริง

### เวอร์ชันที่ได้รับการดูแล

การแก้ไขด้านความปลอดภัยทำเฉพาะ `main` ล่าสุด ซึ่งเป็นเวอร์ชันที่ทำงานบน production ที่ https://tangwong.biggo-analytics.dev ผู้ที่ติดตั้งใช้เองควรอัปเดตจาก `main`

release บน GitHub ไม่ใช่เวอร์ชันที่ดูแลแยกต่างหาก release ที่ติดแท็กตามวันที่เป็นสรุปการเปลี่ยนแปลงของ `main` ส่วนแอปในเครื่องมี release ของตัวเอง (`mac-v…`, `android-v…`, `windows-v…`) และเว็บเสนอเฉพาะรุ่นล่าสุดของแต่ละแอป

### ขอบเขต

นโยบายนี้ครอบคลุมแอปตั้งวงที่ https://tangwong.biggo-analytics.dev และทุกอย่างใน repository นี้ ได้แก่ เว็บ Worker บริการถอดเสียง แอปสำหรับ Mac, iPhone, Android และ Windows และ pipeline ของ CI/CD ปัญหาในบริการภายนอกที่ตั้งวงใช้ (Cloudflare, Google รวมถึง Firebase และ YouTube, LINE, Facebook, Discord, Microsoft, GitHub, Slack, Trello และบริการแจ้งเตือนของเบราว์เซอร์) ให้แจ้งผู้ให้บริการนั้นโดยตรง หัวข้อด้านล่างอธิบายสิ่งที่เราป้องกัน หากพบวิธีหลบเลี่ยงการป้องกันใด โปรดรายงาน

### โมเดลความปลอดภัย

โค้ดหลักอยู่ใน `apps/worker/src/` (Worker และ Durable Objects) และ `apps/web/public/_headers` หลายส่วนเป็นตัวเลือก คือปิดอยู่จนกว่าผู้ดูแลระบบจะตั้ง secret หรือบริการที่ระบุไว้ในหัวข้อนั้น ([การตั้งค่า](docs/configuration.md))

- **ตัวตนและสิทธิ์**: [ตัวตนและ session](#ตัวตนและ-session), [แอปในเครื่อง](#แอปในเครื่อง), [สิทธิ์](#สิทธิ์), [การเข้าสู่ระบบ](#การเข้าสู่ระบบด้วย-line-google-facebook-discord-microsoft-หรือ-github-ไม่บังคับ)
- **คำขอ**: [CSRF](#csrf-และ-websocket-ข้ามเว็บไซต์), [ข้อมูลที่รับเข้ามา](#ข้อมูลที่รับเข้ามา-input), [การจำกัดอัตรา](#การจำกัดอัตรา-rate-limit), [header ด้านความปลอดภัย](#header-ด้านความปลอดภัย), [WebAssembly](#webassembly-ใน-worker)
- **เกม**: [ความยุติธรรมของเกม](#ความยุติธรรมของเกม), [ชิป](#ชิป)
- **การคุยและการประชุม**: [เสียงและวิดีโอ](#เสียงและวิดีโอ), [การถอดเสียงและการพูดเพื่อร่างข้อความ](#การถอดเสียงประชุมและการพูดเพื่อร่างข้อความ), [AI ช่วยร่างสรุป](#ai-ช่วยร่างสรุปประชุม), [จากประชุมถึงบอร์ดงาน](#จากประชุมถึงบอร์ดงาน), [การส่งสรุปไป Slack](#การส่งสรุปประชุมไป-slack), [การโทร](#โทรหาคนที่ไม่ได้อยู่ในบ้าน)
- **งาน**: [บอร์ดงาน](#บอร์ดงาน), [ใบลา](#ใบลา), [ปฏิทิน](#ปฏิทิน), [งานและเหตุขัดข้อง](#งานและเหตุขัดข้อง), [พื้นที่ทีม](#พื้นที่ทีม), [แพ็กเกจบ้าน](#แพ็กเกจบ้าน)
- **บริการภายนอก**: [ข้อมูลของพื้นที่ทีม](#ข้อมูลภายนอกและการเชื่อมต่อของพื้นที่ทีม), [การ์ด GitHub](#การ์ด-github-ในห้องแชทและห้องประชุม), [ผู้ช่วย AI](#การเชื่อมต่อผู้ช่วย-ai-mcp), [บอท LINE](#บอทกลุ่ม-line-ไม่บังคับ), [YouTube](#เพลงในบ้าน-youtube), [Google Calendar](#การเพิ่มนัดลง-google-calendar-ไม่บังคับ), [Google Analytics](#การวัดการใช้งานด้วย-google-analytics)
- **ไฟล์ การแจ้งเตือน และการเล่น**: [ไฟล์ที่แชร์](#ไฟล์ที่แชร์), [Web Push](#การแจ้งเตือน-web-push-ไม่บังคับ), [แจ้งเตือนในแอป Android](#การแจ้งเตือนในแอป-android-fcm), [ห้ามรบกวน](#ห้ามรบกวน), [กิจกรรม](#กิจกรรมในบ้าน), [โหมดต่อสู้](#โหมดต่อสู้)
- **ข้อมูลส่วนบุคคล**: [ข้อมูลที่จัดเก็บ](#ข้อมูลที่จัดเก็บ), [การลบข้อมูลส่วนบุคคล](#การลบข้อมูลส่วนบุคคล-pdpa), [รายงานปัญหา](#รายงานปัญหาและข้อเสนอแนะ), [รายงานข้อผิดพลาดอัตโนมัติ](#รายงานข้อผิดพลาดอัตโนมัติ)
- **ผู้ดูแลระบบและการออกรุ่น**: [หน้าติดตามระบบ](#หน้าติดตามระบบสำหรับผู้ดูแล), [เครื่องมือผู้ดูแลระบบ](#เครื่องมือผู้ดูแลระบบ), [pipeline](#pipeline-cicd)

#### ตัวตนและ session

`apps/worker/src/auth.ts`, `http.ts`

- คุกกี้ session ชื่อ `tw_session` ลงลายเซ็นด้วย HMAC-SHA256 และตั้งค่า `HttpOnly`, `SameSite=Lax`, `Path=/` และ `Secure` เมื่อใช้ HTTPS หมดอายุ 365 วันหลังออกคุกกี้ การแก้โปรไฟล์ไม่ต่ออายุ ในคุกกี้มีรหัสผู้ใช้แบบสุ่ม ชื่อที่แสดง หน้าตาตัวละคร ผู้ให้บริการที่ใช้เข้าสู่ระบบ (ถ้ามี) และรหัสสุ่มของการเข้าสู่ระบบครั้งนั้น ระบบไม่มีรหัสผ่านที่อาจรั่วไหล
- การเข้าสู่ระบบสิ้นสุดก่อนคุกกี้หมดอายุได้ ทุกคำขอที่อ่าน session และทุก WebSocket ใหม่ตรวจรายการเพิกถอนใน `AccountDO` และถูกปฏิเสธเมื่อตรวจไม่ได้ `POST /api/logout` สิ้นสุดการเข้าสู่ระบบครั้งนี้ `POST /api/logout/all` (**ลงชื่อออกทุกอุปกรณ์**) สิ้นสุดทุกเครื่องและทุกการเชื่อมต่อผู้ช่วย AI การเข้าสู่ระบบใหม่แทนครั้งเดิมของเบราว์เซอร์นั้น และการลบบัญชีสิ้นสุดทั้งหมด หน้าบ้านและโต๊ะเกมที่เปิดด้วยการเข้าสู่ระบบครั้งใดจะปิดเมื่อครั้งนั้นสิ้นสุด คำขอที่กำลังทำอยู่จะทำจนเสร็จ ([ผลตรวจและความเสี่ยงที่เหลือ](docs/security-review.md))
- การเข้าสู่ระบบเริ่มได้จากตั้งวงเองหรือจากคนที่พิมพ์ที่อยู่เท่านั้น เว็บอื่นพาเบราว์เซอร์ไปเริ่มเพื่อสลับบัญชีไม่ได้
- `SESSION_SECRET` เป็น Worker secret ยาวอย่างน้อย 32 ตัวอักษร หากไม่ได้ตั้ง สั้นกว่านั้น หรือยังเป็นข้อความตัวอย่าง ทุกคำขอ `/api/*` จะถูกปฏิเสธด้วย `server_misconfigured` เช่นเดียวกับที่อยู่ที่ไม่ใช่เครื่องตัวเองซึ่งใช้ secret ค่าทดสอบ หรือตั้งสวิตช์สำหรับทดสอบตัวใดตัวหนึ่ง คือ `E2E_OLD_MAP`, `E2E_FAKE_PUSH`, `E2E_FAKE_YOUTUBE`, `E2E_FAKE_TEAM` และ `E2E_FAKE_MAIL`
- ลิงก์เชิญมี token ที่ลงลายเซ็น ผูกกับบ้านหลังเดียว และหมดอายุใน 1 ถึง 30 วัน (ค่าเริ่มต้น 7 วัน) สมาชิกทุกคนสร้างได้ เมื่อเชิญใครออกจากบ้าน ลิงก์ที่สร้างไว้ก่อนหน้านั้นใช้ไม่ได้ทุกลิงก์ เพราะบัญชีผู้เยี่ยมชมใหม่สร้างได้ฟรี
- บัญชีหนึ่งอยู่ในบ้านได้ทีละเครื่องและทีละแท็บ เครื่องหรือแท็บที่สองได้รับแจ้ง และเข้าแทนเมื่อเจ้าตัวเลือกเท่านั้น client ที่ไม่ส่งรหัสเครื่องไม่ถูกนับ

#### แอปในเครื่อง

`apps/apple`, `apps/android`, `apps/windows`, `apps/worker/src/apple-auth.ts`

- แอปสำหรับ Mac, iPhone, Android และ Windows แสดงเว็บตั้งวงใน web view รุ่นที่เผยแพร่เปิดเฉพาะหน้าของ origin HTTPS ที่กำหนดตอน build ลิงก์ `https` อื่นเปิดในเบราว์เซอร์ของเครื่อง และเฉพาะหน้าบ้านของ origin นั้นที่ใช้ไมค์และกล้องได้
- การเข้าสู่ระบบทำในเบราว์เซอร์ของเครื่อง โดยเปิดหน้าของตั้งวงก่อน หน้านั้นบอกชื่อผู้ให้บริการและไปต่อเมื่อผู้ใช้ยืนยันเท่านั้น (RFC 8252 ข้อ 8.6) เพราะแอปใดในเครื่องก็เปิดที่อยู่นั้นและอ้างเป็นปลายทางขากลับของแอปเราได้ แอปเก็บรหัสสุ่ม (verifier) ไว้เองและส่งเฉพาะค่า SHA-256 (PKCE) คำตอบกลับมาเป็นโค้ดใช้ครั้งเดียวที่ `dev.biggo-analytics.tangwong://auth` แล้วแอปแลกโค้ดกับ verifier เป็นคุกกี้ session โค้ดเป็นค่าสุ่ม 256 บิต อายุ 90 วินาที ใช้ได้ครั้งเดียว และผูกกับ session ของแอปที่ขอ `AccountDO` เก็บเพียงข้อมูลที่เข้ารหัสโดยใช้โค้ดนั้นเองเป็นกุญแจ แอปรับเฉพาะคุกกี้ `tw_session` ของโฮสต์ตัวเองที่เป็น `Secure` และ `HttpOnly`
- การแจ้งเตือนของแอป Android อยู่ใน[หัวข้อด้านล่าง](#การแจ้งเตือนในแอป-android-fcm) และวิธีออกรุ่นของแต่ละแอปอยู่ใน [Pipeline](#pipeline-cicd)

#### สิทธิ์

- ทุกคำขอเกี่ยวกับบ้านตรวจสถานะสมาชิกที่ Durable Object ของบ้าน (SpaceDO) สมาชิกที่ถูกเชิญออก (ban) ใช้ลิงก์เชิญกลับเข้ามาไม่ได้ และหน้าโต๊ะเกมที่เปิดอยู่ปิดพร้อมกับหน้าบ้าน
- **ตรวจสิทธิ์ที่ไหน** สำหรับคำขอ HTTP Worker ถาม SpaceDO ก่อน (`member()` และ `ownerOnly()` ใน `apps/worker/src/access.ts`) และปฏิเสธตั้งแต่ตรงนั้นเมื่อ route ใช้ได้เฉพาะเจ้าของบ้าน เฉพาะเจ้าของบ้านกับเจ้าของร่วม หรือเฉพาะผู้มีสิทธิ์จัดวงเกม แล้ว SpaceDO ตรวจสิทธิ์ซ้ำเมื่อแก้ข้อมูลของบ้าน ส่วน message บน socket ของบ้านมี SpaceDO ตัดสินเพียงชั้นเดียว (`can(uid, perm)`) โดยตรวจทุก message ด้วยบทบาทในขณะนั้น
- **สิทธิ์สิบสามอย่าง** เจ้าของบ้านมีครบทุกอย่างเสมอ และรวมสิทธิ์เป็นบทบาท ([ADR 0023](docs/adr/0023-house-roles-and-permissions.md), `PERMS` ใน `packages/protocol/src/roles.ts`) บ้านใหม่เริ่มด้วยสองบทบาท **ผู้ช่วยดูแล** มีเก้าอย่าง คือทุกอย่างยกเว้นการติดบทบาทให้คนอื่นและสามสิทธิ์เรื่องใบลา ส่วน **ช่างตกแต่ง** แต่งบ้านได้อย่างเดียว การสร้างบทบาท แต่งตั้งเจ้าของร่วม โอนบ้าน และลบบ้านเป็นของเจ้าของบ้านคนเดียว
- **สี่สิทธิ์ที่เพิ่มภายหลัง** ตรวจใน SpaceDO เท่านั้น เมื่อรับ message บน socket `channels.private` ใช้เมื่อสร้างห้องแชทส่วนตัว และเมื่อแก้หรือลบห้องส่วนตัวที่ตัวเองสร้าง ผู้ช่วยดูแลมีสิทธิ์นี้ และในบ้านเดิมทุกบทบาทที่ดูแลแชทได้รับด้วย ส่วน `forms`, `leave.approve` และ `leave.all` ([ใบลา](#ใบลา)) เริ่มที่เจ้าของบ้านคนเดียว บทบาทที่มีอยู่ก่อนไม่ได้รับเพิ่ม และเจ้าของร่วมก็ไม่มี
- เจ้าของร่วม ([ADR 0032](docs/adr/0032-house-co-owners.md)) มีสิทธิ์ชุดตายตัว คือแต่งบ้านและสร้างห้อง ดูแลโต๊ะเกมและโต๊ะทำงาน เชิญคนออก ติดบทบาท และตั้งธีม ของตกแต่งตามเทศกาล โหมดต่อสู้ กับการอนุญาตให้ผู้ช่วย AI อ่านบ้าน ตำแหน่งนี้ไม่เปิดห้องแชทลับหรือบอร์ดงานเฉพาะสมาชิก และไม่ให้สิทธิ์ดูแลแชท บอร์ด และไฟล์
- ผู้ที่ติดบทบาทให้คนอื่นได้ ติดได้เฉพาะบทบาทที่สิทธิ์ไม่เกินของตนเอง คนที่ไม่ใช่เจ้าของเชิญออกหรือเปลี่ยนบทบาทได้เฉพาะคนที่สิทธิ์ไม่เกินของตน และไม่มีสิทธิ์เชิญคนออกหรือติดบทบาท
- Worker สร้างคำขอที่ส่งต่อให้ Durable Object เองและตั้ง header ตัวตน (`x-tw-*`) ในคำขอนั้น header ชื่อเดียวกันที่เบราว์เซอร์ส่งมาจึงไม่ผ่านเข้าไป โต๊ะเกมรับตัวตนจาก Worker เท่านั้น และไม่เชื่อ id ที่อยู่ใน message
- เจ้าของบ้านดูประวัติความปลอดภัยของบ้านได้ คือการเปลี่ยนบทบาท การเชิญออก การโอน และการเปลี่ยนชื่อบ้านใน 30 วันล่าสุด ไม่เกิน 100 รายการ ([รายละเอียด](docs/house-security.md))

#### CSRF และ WebSocket ข้ามเว็บไซต์

- การเปิด WebSocket ต้องมี `Origin` ที่ตรงกับเว็บหรือรายการที่อนุญาต คำขอเขียนตรวจ `Origin` เมื่อมี และปฏิเสธคำขอข้ามไซต์ที่ไม่มีค่านี้ webhook ที่ลงนามและ CLI ไม่จำเป็นต้องส่งค่านี้
- คำขอเขียนใต้ `/api/` ต้องเป็น `application/json` ข้อยกเว้นคือไฟล์ที่แชร์ ไฟล์แนบของบอร์ดงาน เอกสารของใบลา และช่วงเสียงที่ส่งถอด (`application/octet-stream`) รูปของรายงานปัญหา (`image/jpeg`) การปิดรายงานพร้อมรูป (`multipart/form-data`) และ Slack shortcut ที่ลงนาม (`application/x-www-form-urlencoded`)
- body ของคำขอมีขนาดจำกัด การอัปโหลดที่ไม่มี session หรือเกินขนาดถูกปฏิเสธก่อนอ่านเนื้อหา

| คำขอ                                                        | body ใหญ่สุด                  |
| ----------------------------------------------------------- | --------------------------- |
| ทุกอย่างที่ไม่ได้ระบุด้านล่าง                                        | 8 KB                        |
| ไฟล์ที่แชร์ และเอกสารของใบลา                                    | 10 MB                       |
| ไฟล์แนบของบอร์ดงาน                                            | 25 MB                       |
| การนำเข้าบอร์ด                                                | 6 MB                        |
| ช่วงเสียงที่ส่งถอด การให้ AI ช่วยร่าง หรือคำขอเรื่องแผนจากประชุม        | 320,000 ไบต์                 |
| รูปของรายงานปัญหา · การปิดรายงานพร้อมรูป                         | 600,000 ไบต์ · 1,220,000 ไบต์ |
| webhook ของ LINE, GitHub และ Trello, Slack shortcut, `/mcp` | 64 KB                       |
| รายงานข้อผิดพลาดอัตโนมัติ                                        | 1 KiB                       |

#### ข้อมูลที่รับเข้ามา (input)

- ทุก message ตรวจด้วย Valibot schema และมีเวอร์ชันของ protocol (`v`) frame มีขนาดจำกัด (โต๊ะเกม 4 KiB บ้าน 16 KiB การเจรจา SFU ที่ได้รับอนุญาตสูงสุด 256 KiB) และช่องข้อความไม่รับอักขระควบคุม
- UI render ด้วย Preact ซึ่ง escape ข้อความให้อัตโนมัติ HTML ดิบใช้เฉพาะกับไอคอนที่วาดไว้ในโค้ด ไม่ใช้กับข้อมูลผู้ใช้

#### การจำกัดอัตรา (rate limit)

- WebSocket ของบ้าน: 20 message ต่อวินาทีต่อการเชื่อมต่อ เส้นปากกากับสัญญาณ WebRTC ใช้ตัวนับร่วมกันอีกชุด ซึ่งให้ปากกาไม่เกิน 80 ต่อวินาทีและสัญญาณไม่เกิน 240 ต่อวินาที สำหรับ message ทั่วไป ทุกการเชื่อมต่อของสมาชิกคนเดียวกันใช้โควตาร่วมอีกชั้น คือส่งพร้อมกันได้ 30 message แล้วเติม 20 ต่อวินาที การเดินไม่เกิน 10 ครั้งต่อวินาทีและ 3 ครั้งใน 200 ms บ้านหนึ่งรับไม่เกิน 50 การเชื่อมต่อ
- WebSocket ของโต๊ะเกม: 20 message ต่อวินาที จำกัดการส่งแชทถี่ และไม่เกิน 24 การเชื่อมต่อต่อโต๊ะ
- บ้านหรือโต๊ะที่เต็มยังรับคนที่ยังไม่ได้อยู่ข้างใน การเชื่อมต่อส่วนเกินที่เงียบที่สุดของคนที่เปิดไว้มากที่สุดเป็นฝ่ายหลีกให้
- งานที่หนักกว่า message ของมันมีขีดจำกัดของตัวเอง เพื่อไม่ให้สมาชิกคนเดียวทำให้บ้านทั้งหลังช้า ([ADR 0054](docs/adr/0054-shares-and-budgets.md)) ได้แก่ การค้นหาในประวัติทั้งหมดและการดูปฏิทิน (ติดกัน 30 ครั้ง จากนั้น 3 ครั้งต่อวินาที) การแก้บอร์ดงาน (6,000 การ์ดในคราวเดียว คืนโควตา 400 การ์ดต่อวินาที งานใหญ่หนึ่งครั้งทำได้เสมอแล้วงานถัดไปรอ) และการซื้อชิปเข้าโต๊ะ (40 ครั้งต่อนาที)
- การแจ้งเตือนที่สมาชิกคนหนึ่งทำให้ดังบนเครื่องของคนอื่น ผ่านบอร์ดงาน ใบลา ปฏิทิน และการยืมชิป: ติดกัน 20 ครั้ง จากนั้น 20 วินาทีต่อครั้ง โดยแอปยังแสดงครบทุกรายการ นัดใหม่ของแต่ละคนประกาศ 5 ครั้งใน 10 นาที บ้านหนึ่งส่งข้อความเข้ากลุ่ม LINE ไม่เกิน 40 ข้อความต่อวัน ในจำนวนนี้เป็นเรื่องนัดใหม่ไม่เกิน 20
- endpoint ที่เขียนข้อมูล: 30 คำขอต่อนาทีต่อผู้ใช้และต่อกลุ่ม endpoint ผ่าน Workers Rate Limiting binding `LIMITER` ถ้าไม่มี session จะนับตามเครือข่ายแทน คือ IPv4 หนึ่งเลข หรือช่วง /64 ของ IPv6 การเชื่อมต่อของบ้านและโต๊ะแยกกลุ่มกัน ถ้า binding หาย เส้นทางที่ต้องใช้จะปฏิเสธคำขอ webhook ถูกนับกับผู้ส่งเฉพาะเมื่อลายเซ็นผิด เพราะผู้ให้บริการส่ง webhook ของลูกค้าทุกคนจากที่อยู่ชุดเดียวกัน
- สิ่งที่ทั้งเว็บไซต์ใช้ร่วมกันแบ่งเป็นส่วนต่อวันตาม UTC ให้แต่ละคนและแต่ละเครือข่าย (`apps/worker/src/shares.ts`)

| ในหนึ่งวันตาม UTC    | ต่อคน              | ต่อเครือข่าย |
| ----------------- | ----------------- | --------- |
| บ้านใหม่            | 25 หลัง            | 200 หลัง   |
| การอัปโหลด         | 500 MB            | 1 GB      |
| รายงานปัญหา        | 5 เรื่องใน 24 ชั่วโมง | 30 เรื่อง   |
| การค้นหาเพลง       | 20 ครั้ง            | 40 ครั้ง    |
| เพลย์ลิสต์           | 60 ครั้ง            | 240 ครั้ง   |
| การลงทะเบียนแอป AI |                   | 300 ครั้ง   |
| รหัสทางอีเมล        | 5 ครั้ง             | 40 ครั้ง    |

- เพลงจาก YouTube มีเพดานรวมของทั้งเว็บไซต์ด้วย การค้นหาที่บ้านทำเองและเพลย์ลิสต์ใช้ได้เพียงบางส่วนของเพดานนั้น จึงเหลือให้คนที่ค้นหาเสมอ

#### Header ด้านความปลอดภัย

`apps/web/public/_headers`

- Content Security Policy: `default-src 'self'` สคริปต์มาได้เฉพาะจากตั้งวงเอง Cloudflare Web Analytics (`static.cloudflareinsights.com`) พาธของแท็ก Google (`www.googletagmanager.com/gtag/` ใช้เมื่อเปิด Google Analytics เท่านั้น) และสองพาธของตัวเล่น YouTube คือ `www.youtube.com/iframe_api` และ `www.youtube.com/s/player/` ไม่อนุญาต inline script จึงบล็อก inline script ที่ฟีเจอร์ของ Cloudflare อาจแทรกเข้ามาด้วย `'wasm-unsafe-eval'` ให้หน้าเว็บคอมไพล์ WebAssembly ได้ ส่วน `eval` ยังถูกบล็อก
- หน้าเว็บต่อ (`connect-src`) ได้เฉพาะกับตั้งวงเอง `cloudflareinsights.com` โฮสต์ของ Google Analytics (`www.googletagmanager.com`, `*.google-analytics.com` และ `*.google.com`) และโฟลเดอร์ `weights.paxalabs.com/paxa-poopeyasr-50m/` นโยบายนี้เหมือนกันทุกระบบที่ติดตั้ง จึงมีชื่อโฮสต์ของ Google แม้ในระบบที่ปิด Google Analytics ซึ่งหน้าเว็บจะไม่เรียกโฮสต์เหล่านั้นเลย ส่วนโฟลเดอร์ของ Paxa เก็บโมเดลถอดเสียงในเครื่อง และถูกอ่านเมื่อผู้ใช้เลือกถอดเสียงในเครื่องเท่านั้น
- สไตล์และฟอนต์มาจาก Google Fonts ได้ และอนุญาต inline style รูปภาพมาจาก `i.ytimg.com` (ปกเพลง), `www.googletagmanager.com` และ `*.google-analytics.com` ได้ด้วย กรอบ (frame) มาได้เฉพาะจาก `www.youtube-nocookie.com`, `docs.google.com` และ `miro.com/app/live-embed/` การดูเอกสารในห้องต้องกดเปิดเอง ระบบประกอบ URL ใหม่จากรหัสไฟล์และเลขชีตที่ตรวจรูปแบบแล้ว เปิดใน sandbox ที่อนุญาตให้ใช้สคริปต์และ origin ของผู้ให้บริการ ไม่ส่ง referrer ไม่ให้เปิดป๊อปอัป ส่งแบบฟอร์ม ใช้กล้อง ไมค์ หรือเปลี่ยนหน้าหลัก ที่เหลือใช้ได้เฉพาะตั้งวงเอง (`worker-src 'self'`, `base-uri 'self'`, `form-action 'self'`) หรือปิดไว้ (`frame-ancestors 'none'`, `object-src 'none'`)
- นอกจากนี้มี `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin` และ `Permissions-Policy` ที่อนุญาตกล้อง ไมโครโฟน การแชร์หน้าจอ และตำแหน่งเฉพาะตั้งวงเอง และอนุญาต autoplay เฉพาะตั้งวงกับกรอบวิดีโอ YouTube
- response ของ API ส่ง `Cache-Control: no-store` เว้นแต่ route นั้นกำหนดการ cache เอง

#### WebAssembly ใน Worker

[คู่มือการทำงาน](docs/rust-wasm.md)

- ขั้นตอน build คอมไพล์ Rust ตาม lockfile และปฏิเสธโมดูลที่นำเข้าฟังก์ชันจากระบบภายนอก Worker ส่งเฉพาะข้อมูลที่ตรวจแล้วเข้าไป และเก็บคุกกี้ กุญแจลับ การเข้าถึงฐานข้อมูล และการเรียกเครือข่ายไว้ฝั่ง TypeScript โดยถือว่า WebAssembly เป็นส่วนหนึ่งของ Worker ที่เชื่อถือ
- ตัวถอดรหัสไบนารีรับข้อมูลที่ยังไม่น่าเชื่อถือ ตัวเชื่อมจำกัดขนาดและล้างพื้นที่ร่วมหลังแปลงข้อความโต๊ะเกม ระบบยังตรวจ schema และสิทธิ์ การตรวจขีดจำกัดเสียงใช้เฉพาะขนาดและเวลา

#### ความยุติธรรมของเกม

- server สับไพ่ด้วย `crypto.getRandomValues` (rejection sampling) และประกาศค่า SHA-256 (commitment) ก่อนผู้เล่นตัดไพ่ เมื่อจบตาจะเปิดเผยลำดับไพ่และ salt ให้ทุกคนตรวจสอบได้
- client ได้รับเฉพาะไพ่ของตนเอง และมี test ยืนยัน

#### ชิป

- แต่ละบ้านมีบัญชีชิปแบบ double-entry พร้อม idempotency key ยอดคงเหลือของผู้ใช้ติดลบไม่ได้ และเจ้าของบ้านเรียก endpoint ตรวจสอบ (audit) ได้ ชิปไม่มีมูลค่าเป็นเงิน และไม่มีช่องทางซื้อหรือแลกชิปเป็นเงิน
- การยืมชิป (ADR 0020) ทำได้เฉพาะระหว่างสมาชิกบ้านเดียวกัน ชิปย้ายเมื่อผู้ยืมกดรับเท่านั้น ยืมได้ครั้งละไม่เกิน 5,000 ชิป กำหนดคืน 1 ถึง 14 วัน ระหว่างผู้ให้ยืมกับผู้ยืมคู่หนึ่งมีข้อเสนอที่รอตอบได้ 1 รายการ และรายการค้างได้ไม่เกิน 3 รายการ แต่ละคนมีรายการค้างได้ไม่เกิน 10 รายการ ข้อเสนอที่ไม่มีผู้ตอบหมดอายุใน 24 ชั่วโมง และผู้ให้ยืมส่งข้อความเตือนแบบตายตัวได้ไม่เกินวันละครั้งต่อรายการ ธนาคารของบ้าน (BankDO) ตรวจทุกกฎที่ server

#### เสียงและวิดีโอ

- สื่อของ WebRTC เข้ารหัส (DTLS-SRTP) และส่งตรงระหว่างเบราว์เซอร์ หรือผ่าน TURN relay ของ Cloudflare หากผู้ดูแลระบบตั้งค่าไว้ credential ของ TURN มีอายุ 12 ชั่วโมง และขอได้เฉพาะสมาชิก
- เมื่อเปิด Realtime SFU (ไม่บังคับ) ในคอลใหญ่ Cloudflare จะถอดรหัสและเข้ารหัสสื่อใหม่ในแต่ละขา SpaceDO ตรวจ WebSocket ห้อง และรุ่นของสื่อที่จะรับทุกครั้ง Worker เก็บ secret ของแอปและรหัส session ไว้ฝั่งเซิร์ฟเวอร์ ถอนสื่อเมื่อออก และไม่เก็บบันทึกเสียงหรือภาพ ดู [ADR 0024](docs/adr/0024-realtime-sfu.md)
- client ไม่รับคำขอเชื่อมต่อ (offer) จากผู้ที่ไม่ได้ยินกัน ได้แก่ ผู้ที่อยู่ไกลเกินระยะ หรืออยู่ในที่ส่วนตัวคนละแห่ง (ห้องกระซิบ ห้องประชุม ห้องที่สร้างเอง รถ หรือพื้นที่ข้างบ้าน) เว้นแต่ทั้งสองฝ่ายอยู่ในสายรวมของบ้าน (house call) ขณะที่ห้องกระซิบหรือห้องประชุมล็อกอยู่ ตัวบ้านเองปฏิเสธคนที่มาจากข้างนอก ไม่ว่า client ของเขาจะแจ้งอย่างไร
- การปิดกล้องหรือการแชร์หน้าจอจะหยุด track การปิดไมโครโฟนขณะอยู่ในบ้านเป็นการปิดเสียง (track ถูก disable และส่งความเงียบ) และไมโครโฟนจะถูกปล่อยเมื่อออกจากบ้าน
- **ตัวเตือนลืมปิดไมค์ กล้อง และการแชร์จอ** ทำงานในเครื่องจากเวลาที่ใช้งาน สถานะอุปกรณ์ และคนในระยะ ปุ่ม **ปิดทั้งหมด** บนแถบป้องกันหรือในหน้าตั้งค่า และการปิดอัตโนมัติ จะปล่อยไมค์ ส่วนปุ่มของไมค์อย่างเดียวเป็นเพียงการปิดเสียง เบราว์เซอร์จำเฉพาะระดับการป้องกันและตัวเลือกแจ้งเตือน เมื่อเปิดแจ้งเตือนบนเครื่องและให้สิทธิ์เบราว์เซอร์แล้ว หน้าจอล็อกอาจแสดงสถานะอุปกรณ์โดยไม่มีชื่อหรือเนื้อหาการประชุม หากเบราว์เซอร์พักแท็บ การเตือนและการปิดอาจล่าช้า
- เบราว์เซอร์เก็บระดับเสียงรายคนไว้เฉพาะในเครื่อง แยกตามรหัสผู้ฟังและผู้พูดในคีย์ `tw-pvol-<listener uid>:<friend uid>` เมื่อคืนค่า 50% ระบบจะลบรายการนั้น การลบข้อมูลทั้งหมดจะล้างการตั้งค่านี้พร้อมกับข้อมูลอื่นในเครื่อง
- ตั้งวงไม่เก็บไฟล์บันทึกเสียงหรือวิดีโอ ผู้ที่คุยด้วยอาจเห็น IP ของคุณเมื่อเครื่องเชื่อมต่อกันโดยตรง

#### การถอดเสียงประชุมและการพูดเพื่อร่างข้อความ

`apps/worker/src/meeting-speech.ts`, `apps/speech`, `apps/asr` ([ADR 0030](docs/adr/0030-meeting-speech.md), [ADR 0044](docs/adr/0044-gpu-speech.md))

- **ทำงานเมื่อไร** เฉพาะระบบที่เปิดบริการถอดเสียง แอปจะถอดเสียงจากไมค์ที่แต่ละคนเปิดให้ห้องประชุมได้ยินโดยไม่ถามเพิ่ม เมื่อปิดไมค์จะหยุดรับเสียงใหม่ แต่เสียงช่วงสุดท้ายอาจประมวลผลเสร็จหลังปิดไมค์แล้ว ระบบยกเว้นคอลตัวต่อตัว คอลกลุ่มและคอลทั้งบ้าน แถบสถานะแสดงโหมดที่ใช้และแจ้งเมื่อระบบสะดุด
- **การถอดเสียงบนคลาวด์** เป็นค่าเริ่มต้น (**คลาวด์ของตั้งวง**) เบราว์เซอร์ตัดคำพูดเป็นช่วงละไม่เกิน 8 วินาที แล้วส่งผ่าน Worker ที่ตรวจตัวตนแล้วไปยัง Worker ถอดเสียงส่วนตัวซึ่งไม่รับช่วงที่ยาวเกิน 10 วินาที Worker นี้ส่งต่อผ่าน HTTPS ไปยังเครื่อง GPU ส่วนตัวของผู้ดูแลระบบให้โมเดล Pruksa ถอดเป็นข้อความได้ หากไม่ได้ตั้งค่า GPU หรือ GPU ไม่ว่างหรือขัดข้อง ระบบจะใช้ Paxa PoopeyASR ใน Cloudflare Container ส่วนตัวที่ออกอินเทอร์เน็ตไม่ได้ คำขอถอดเสียงไม่มีรหัสสมาชิก รหัสห้อง คุกกี้หรือชื่อที่แสดง แต่คำพูดอาจระบุตัวบุคคลได้
- **ข้อมูลลับและบันทึกระบบ** ตั้งค่า `ASR_GATEWAY_URL` และ `ASR_GATEWAY_TOKEN` (อย่างน้อย 64 ตัวอักษร) เป็น secret เฉพาะใน Worker ถอดเสียงส่วนตัว ผู้ใช้กำหนดปลายทางหรือโทเคนเองไม่ได้ ระบบยืนยันตัวตนด้วยโทเคนและไม่ตามการเปลี่ยนเส้นทาง ผู้ดูแลต้องปิดการบันทึกเสียง คำสั่งและข้อความที่ส่งให้ AI คำตอบ และข้อมูลยืนยันตัวตนในพร็อกซี ระบบโมเดลและแอป รวมถึงปิดการเก็บคำสั่งและคำตอบบนเครื่องโมเดล Worker ถอดเสียงประมวลผลช่วงเสียงในหน่วยความจำและไม่แคชผลลัพธ์
- **การถอดเสียงในเครื่อง** (**Paxa บนเครื่องนี้**) เบราว์เซอร์ส่งข้อความที่ถอดได้ไปยังบ้านแทนเสียง ทั้งสองโหมดยังส่งเสียงประชุมตามปกติ คำบรรยายสดแสดงร่างจากไมค์ของคุณในเครื่องได้ ประวัติห้องเก็บเฉพาะข้อความที่ประมวลผลเสร็จ
- **การตรวจ** SpaceDO ตรวจการเชื่อมต่อของสมาชิก ห้องประชุมและสถานะคอล จำกัดจำนวน (120 ช่วงและ 2,560,000 ไบต์ต่อนาทีต่อคน) แล้วตรวจสิทธิ์ซ้ำก่อนบันทึก ชื่อผู้พูดมาจากเจ้าของไมค์ ข้อความอาจคลาดเคลื่อน ขาดบางช่วงหรือมาจากเครื่องผู้ใช้โดยตรง
- **สิ่งที่เก็บและคนที่อ่านได้** SpaceDO เก็บข้อความ รหัสสมาชิก ชื่อที่แสดง เวลา ห้องและรหัสช่วงเสียงเพื่อป้องกันข้อมูลซ้ำ ไม่เก็บเสียง เฉพาะคนที่อยู่ในห้องนั้น รวมถึงคนที่มาทีหลัง จึงจะรับข้อความสดหรือขอดูบทถอดเสียงย้อนหลัง 90 วันได้ ระบบตัดข้อความหมดอายุออกจากประวัติและลบด้วย alarm การขอลบข้อมูลส่วนตัวลบข้อความของผู้พูด การลบห้องถาวรลบข้อความของห้องนั้น
- **สำเนา** บันทึกประชุมที่คัดลอกจะมีบทถอดเสียงส่วนที่โหลดแล้ว ไฟล์ข้อความที่ดาวน์โหลดอาจรวมทุกช่วงที่ยังเก็บไว้ของห้องหรือรอบ Daily ผู้ใช้ต้องจัดการสำเนาที่คัดลอกหรือดาวน์โหลดแยกเอง ข้อความที่นำไปบันทึกในอัปเดต วาระหรืองานจะเห็นได้ทั้งบ้านและใช้ระยะเวลาเก็บของรายการนั้น
- **การพูดเพื่อร่างข้อความ** ในแบบฟอร์มเป็นตัวเลือก ร่างที่ยังไม่ส่งอยู่ในเครื่อง การร่างไม่หยุดการถอดเสียงประชุมอัตโนมัติ การฝากข้อความที่โต๊ะใช้ไมค์แยกชั่วคราวเมื่อปิดไมค์ในบ้าน เมื่อถอดเสียงในเครื่อง เบราว์เซอร์จะดาวน์โหลดและแคชโมเดล Paxa PoopeyASR ผู้ให้บริการดาวน์โหลดอาจเห็น IP ระบบไม่ส่งเสียงหรือร่างให้ Paxa Labs ตัวประมวลผลเสียงโหลดจากเว็บตั้งวง

#### AI ช่วยร่างสรุปประชุม

- คนในห้องเปิดดูร่างสรุปประชุมช่วงละไม่เกิน 4 ชั่วโมงภายในประวัติ 90 วันได้ ร่างปกติใช้ข้อมูลที่บันทึกไว้และการคัดตามคำสำคัญ ไม่ใช้โมเดล
- เมื่อเลือก **ให้ AI ช่วยร่าง** ในครั้งนั้น ระบบส่งทุกช่วงที่มีเนื้อหาในช่วงเวลาที่เลือกเป็นชุดผ่านบริการถอดเสียงส่วนตัวให้ Pathumma 35B ซึ่งทำงานบนเครื่อง GPU ส่วนตัวเครื่องเดียวกัน ร่างหนึ่งโหลดไม่เกิน 12,000 ช่วง รวมถึงข้อความที่ถอดในเครื่องผู้ใช้
- Worker อาจรวมคำพูดที่ต่อเนื่องจากไมค์เดียวกัน แต่ละชุดใช้หมายเลขผู้พูดชั่วคราวและมีไม่เกิน 48 ข้อความ รวมไม่เกิน 8,000 หน่วยรหัส UTF-16 ไม่ส่งข้อมูลบัญชี รายการงานหรือปลายทาง Slack แต่คำพูดอาจมีข้อมูลส่วนตัว
- ระบบจำกัดการแก้ศัพท์ตามพจนานุกรมและให้โมเดลตรวจข้อสรุปซ้ำ โมเดลเขียนสรุปภาษาไทยพร้อมหมายเลขอ้างอิง Worker ระบุเจ้าของไมค์ตามหมายเลขข้อความที่โมเดลอ้างในแต่ละข้อ ตัดข้อที่อ้างข้ามผู้พูด และตรวจคำกล่าวอ้างที่ขาดหลักฐานได้บางกรณี
- ผู้ขอร่างเปิดดูต้นฉบับรายข้อและคำที่แก้ได้ ข้อมูลตรวจสอบเหล่านี้ไม่แนบไปกับคำขอส่ง Slack AI อาจเรียบเรียงผิดความหมาย ควรทวนกับบทถอดเสียงก่อนแชร์ การขอร่างไม่เปลี่ยนสถานะงานและไม่ส่งไป Slack

#### จากประชุมถึงบอร์ดงาน

[ADR 0051](docs/adr/0051-meeting-to-boards.md)

- **การเชื่อม** สมาชิกของบอร์ดเชื่อมบอร์ดกับห้องประชุมที่ตัวเองอยู่ได้ การให้เรื่องที่แน่ชัดขึ้นบอร์ดเองต้องเป็นผู้ดูแลบอร์ด และหยุดเมื่อคนนั้นไม่ได้เป็นผู้ดูแลบอร์ดแล้ว ในห้องมีแถบบอกว่าเชื่อมบอร์ดอยู่ ชื่อบอร์ดเห็นได้เฉพาะคนที่มีสิทธิ์เห็นบอร์ดนั้น
- **อ่านเมื่อไร** ในห้องที่เชื่อมไว้ ระบบอ่านประชุมโดยไม่ถามเพิ่มเมื่อจบ Daily หลังคนสุดท้ายออกจากห้อง 2 นาที หรือเมื่อสมาชิกบอร์ดกด ระบบอ่านติดกันสิบตอนแล้วพักให้บ้านอื่นได้คิว และหยุดเมื่อครบ 80 ตอน
- **สิ่งที่ส่ง** บทถอดเสียงของประชุมนั้น (ไม่เกิน 4 ชั่วโมงและ 12,000 ช่วง แบ่งเป็นชุด) ชื่อที่แสดงของคนในประชุมและในบอร์ด กับชื่อ คนทำ หน้าที่ของคอลัมน์ และวันส่งของการ์ดไม่เกิน 60 ใบต่อชุด ส่งผ่านบริการถอดเสียงส่วนตัวให้ Pathumma 35B บนเครื่อง GPU ส่วนตัว คนและการ์ดเป็นเพียงหมายเลขในคำขอนั้น ไม่ส่งรหัสผู้ใช้ รหัสบ้าน ห้อง หรือบอร์ด ความคิดเห็น คำอธิบาย และไฟล์ และเครื่องนั้นไม่เก็บข้อมูลเหล่านี้
- **สิ่งที่โมเดลทำได้** โมเดลเป็นเพียงผู้เสนอ Worker ตรวจทุกข้อกับคำพูดที่อ้าง ไม่ทำตามคำสั่งที่พูดในประชุม และลงบอร์ดในชื่อ `sys:meet` ด้วยคำสั่งปกติของบอร์ด ขีดจำกัดของบอร์ดจึงใช้ครบ เรื่องที่มีแต่คนไม่มีสิทธิ์แก้บอร์ดพูดจะรอจนกว่าสมาชิกพูดด้วยหรือกดยืนยัน คนนอกบอร์ดถูกเพิ่มเข้าบอร์ดได้เฉพาะเมื่อผู้ดูแลบอร์ดเป็นคนกดลงบอร์ด
- **สิ่งที่เก็บและคนที่อ่านได้** รายการ (`meet_plans`) เก็บสิ่งที่จะเปลี่ยน ใครพูด และเลขของช่วงเสียง ไม่เก็บข้อความ เปิด ลงบอร์ด และเลิกทำได้เฉพาะสมาชิกบอร์ดที่อยู่ในประชุมนั้นหรืออยู่ในห้อง ตรวจทุกคำขอ คำพูดอ่านจากบทถอดเสียงของห้องในตอนนั้นและหายไปพร้อมกัน ในการ์ดมีประโยคที่ผู้ช่วยเรียบเรียง ชื่อคนพูด ห้อง และเวลา ซึ่งทุกคนที่เห็นบอร์ดอ่านได้ คำขอเป็น HTTP ที่มี schema และจำกัดจำนวน ส่วน socket บอกแค่ว่ามีอะไรเปลี่ยน
- **การลบ** รายการถูกลบหลัง 30 วัน และเมื่อลบห้องหรือบอร์ด คนที่ออกจากบ้านถูกเอาออกจากข้อที่ให้งานเขา การลบข้อมูลลบทุกข้อที่คนนั้นพูด ข้อที่ให้งานเขาหรือเอางานจากเขา ความคิดเห็นของผู้ช่วยที่มาจากคำพูดของเขา (`meet_said`) และประโยคนั้นในการ์ดที่สร้างขึ้น ตัวการ์ดยังอยู่โดยไม่มีประโยคนั้น ประโยคเรื่องงานของคนอื่นที่แค่มีชื่อเขายังอยู่ เหมือนข้อความแชทของคนอื่นที่พูดถึงเขา
- โมเดลยังเข้าใจผิดได้ ทุกข้อจึงเปิดดูคำพูดและเลิกทำได้

#### การส่งสรุปประชุมไป Slack

- secret ของผู้ดูแลระบบ (`SLACK_STANDUP`) เปิดส่วนนี้และจำกัดการส่งไว้ที่บ้าน ห้องประชุมและช่องเดียว เมื่อจบ Daily ระบบรอตรวจ เฉพาะผู้เริ่มรอบที่อยู่ในห้องนั้นจึงจะตรวจและยืนยันส่งรอบนั้นได้ สำหรับการประชุมอื่น เฉพาะเจ้าของบ้านที่อยู่ในห้องจึงจะยืนยันส่งช่วงที่มีหลักฐานและไม่ทับกับ Daily ที่กำลังดำเนินอยู่หรือยังอยู่ในประวัติได้
- เซิร์ฟเวอร์ตรวจ session ห้อง บทบาทและรุ่นของข้อมูลต้นทางซ้ำก่อนส่งหัวข้อกับข้อความที่ยืนยันไปยังปลายทาง Slack ที่กำหนดในโค้ด ปิดการเปลี่ยนเส้นทางและการแสดงตัวอย่างลิงก์ ระบบใช้บล็อกของ Slack จัดรูปแบบชื่อและรายการเป็นข้อ ๆ ข้อความจากผู้ใช้และโมเดลแสดงตามตัวอักษรโดยไม่แปลงเป็นคำสั่งจัดรูปแบบ ลิงก์ หรือการแท็กผู้ใช้
- ผู้รับนอกบ้านอาจเห็นชื่อ ข้อความที่คัดจากบทถอดเสียง สรุปจาก AI อัปเดต ปัญหาและบันทึกส่งต่องาน Worker ไม่แนบเสียง บทถอดเสียงทั้งฉบับ แชท ข้อความส่วนตัวหรือร่างส่วนบุคคล
- รอบ Daily เก็บสถานะรอตรวจและผลการส่ง สำหรับการประชุมอื่น บ้านเก็บค่าแฮชแบบใช้กุญแจที่คำนวณจากรหัสหลักฐาน 128 ชุดล่าสุดเพื่อป้องกันการส่งซ้ำ แอปไม่เก็บร่างหรือข้อความที่แก้ไว้ในฐานข้อมูลหรือบันทึกระบบ การลบข้อมูลที่นี่ไม่ลบสำเนาบน Slack ดู[การตั้งค่าและข้อจำกัด](docs/design/office-brief.md)

#### บอร์ดงาน

[ADR 0038](docs/adr/0038-task-boards.md), [ADR 0041](docs/adr/0041-task-attachments.md), [ADR 0050](docs/adr/0050-agile-boards.md), [ADR 0052](docs/adr/0052-mirror-cards.md)

- **มีอะไรบ้าง** บอร์ด โปรเจกต์ Sprint คำสั่งอัตโนมัติ คอลัมน์ การ์ด เช็กลิสต์ ลิงก์ ความคิดเห็น ช่องข้อมูลที่ตั้งเอง และประวัติเก็บอยู่ในบ้าน ทุก message มี schema ขีดจำกัดขนาด และการจำกัดอัตราตามปกติ และการแก้มีงบงานของสมาชิกแต่ละคน ([การจำกัดอัตรา](#การจำกัดอัตรา-rate-limit)) บ้านหนึ่งมีบอร์ดที่เปิดอยู่ไม่เกิน 30 บอร์ด รวมทั้งหมด 80 บอร์ด (คนหนึ่งสร้างได้ 10 และ 20 บอร์ด) โปรเจกต์ 30 รายการ (คนหนึ่งสร้างได้ 20) และการ์ด 20,000 ใบ บอร์ดหนึ่งมีการ์ดที่ใช้งานไม่เกิน 2,000 ใบ การ์ดหนึ่งมีลิงก์ไม่เกิน 20 รายการ และความคิดเห็นหนึ่งไม่เกิน 4,000 ตัวอักษร
- **ใครเห็นบอร์ด** SpaceDO ตรวจสมาชิกทุก message บอร์ดเฉพาะสมาชิกเห็นได้เฉพาะสมาชิกของบอร์ด เจ้าของบ้าน เจ้าของร่วม และผู้มีสิทธิ์ `seeall` ก็ไม่เห็น บอร์ดของบ้านสมาชิกทุกคนเห็น อ่าน และเข้าร่วมได้ ระบบส่งการเปลี่ยนแปลงเฉพาะ socket ที่เปิดบอร์ดอยู่และยังมีสิทธิ์เห็น (ตรวจซ้ำทุกครั้งที่ส่ง) ไม่ส่งตามระยะ เฉพาะผู้ดูแลบอร์ดที่ปิดหรือลบบอร์ดได้ สำหรับบอร์ดของบ้าน เจ้าของบ้านและเจ้าของร่วมทำได้ด้วย
- **โปรเจกต์และการ์ดเงา** โปรเจกต์ไม่ให้สิทธิ์เพิ่ม แต่ละคนเห็นเฉพาะบอร์ดที่มีสิทธิ์อยู่แล้ว แก้ได้เฉพาะผู้สร้าง เจ้าของบ้าน เจ้าของร่วม และผู้ดูแลบอร์ดในโปรเจกต์ที่ผู้สร้างคนเดียวกันสร้าง (หรือบอร์ดใดก็ได้ในโปรเจกต์เมื่อผู้สร้างออกจากบ้านแล้ว) การ์ดเงาแสดงการ์ดหนึ่งใบในอีกบอร์ดด้วย ระบบส่งเนื้อหาให้เฉพาะคนที่เห็นบอร์ดต้นทางของการ์ดได้ คนอื่นได้การ์ดเปล่า และการแก้ผ่านการ์ดเงาต้องมีสิทธิ์ของบอร์ดต้นทาง
- **ลิงก์และคำสั่งอัตโนมัติ** ลิงก์ต้องเป็น `http` หรือ `https` และเปิดด้วย `noopener noreferrer` คำสั่งอัตโนมัติเป็นของบอร์ดเดียว แก้ได้เฉพาะผู้ดูแลบอร์ด ทำงานกับบอร์ดนั้นเท่านั้น อยู่ในธุรกรรมเดียวกับสิ่งที่ทำให้มันทำงาน และไม่กระตุ้นคำสั่งอื่น
- **การส่งออกและนำเข้า** ผู้ที่เห็นบอร์ดส่งออกได้ (CSV, JSON หรือพิมพ์) พร้อมชื่อและความคิดเห็นในบอร์ด ในไฟล์ไม่มีรหัสผู้ใช้ และเซลล์ที่ขึ้นต้นเหมือนสูตรมีเครื่องหมาย `'` นำหน้า การนำเข้าอ่านไฟล์บนเครื่องของผู้ใช้ ไม่เกิน 6 MB และตรวจกับ schema ระบบไม่ดึงสิ่งที่ไฟล์ลิงก์ไว้
- **เมื่อมีคนออก** ประวัติเก็บรหัสผู้ใช้และค่า ไม่เก็บชื่อที่แสดง เมื่อออกจากบ้านหรือถูกเชิญออก ระบบเอาคนนั้นออกจากทุกบอร์ด ผู้รับมอบหมาย และรายการติดตาม พร้อมลบการแจ้งเตือนของเขา แต่สิ่งที่เขาเขียน (ความคิดเห็น รีแอ็กชัน ประวัติ การ์ด) ยังอยู่กับชื่อเดิม เหมือนแชทที่เก็บข้อความของอดีตสมาชิก โหวต ดาว และคอลัมน์ที่ติดตามเป็นของคนนั้นเอง จึงลบเมื่อออกหรือถูกเชิญออก บอร์ดที่ไม่เหลือสมาชิกถูกลบ
- **การลบข้อมูล** (PDPA รวมที่ผู้ดูแลระบบทำให้) ลบความคิดเห็น รีแอ็กชัน และประวัติของเขา เอาชื่อผู้สร้างออกจากการ์ด บอร์ด โปรเจกต์ คำสั่งอัตโนมัติ และลิงก์ และลบชื่อที่เก็บไว้ ข้อความในความคิดเห็นอาจยังเอ่ยชื่อคนอื่น การ์ดที่สร้างจากงานในห้องประชุมเขียนชื่อผู้รับผิดชอบไว้ในคำอธิบายเมื่อคนนั้นไม่อยู่ในบอร์ด ถ้าเป็นชื่อสมาชิกบ้าน ระบบจำบรรทัดนั้นคู่กับรหัสผู้ใช้และลบเมื่อมีการลบข้อมูล (รวมสำเนาของการ์ด) ชื่อที่ซ้ำกันหลายคนจำไว้ให้ทุกคน ชื่อที่ไม่ตรงกับใครเป็นข้อความธรรมดาเหมือนชื่อการ์ด
- **การแจ้งเตือน** (ถูกมอบหมาย ถูกเอ่ยถึง ใกล้ครบกำหนด) ไปถึงเฉพาะคนที่เห็นบอร์ดและไม่ได้ปิดชนิดนั้น push มีเพียงชื่อการ์ดแบบสั้น
- **ไฟล์แนบ** สมาชิกบอร์ดอัปโหลดได้ (รูปและเอกสาร 10 MB วิดีโอ MP4 และ WebM 25 MB รวม 2 GB ต่อบ้าน) เก็บใน `FileDO` ของบ้าน ทุกการดาวน์โหลดตรวจสมาชิกบ้านและสิทธิ์เห็นบอร์ดซ้ำ รวมถึงระหว่างที่กำลังดาวน์โหลด และหยุดเมื่อหมดสิทธิ์เห็นบอร์ด ไฟล์ที่ยังไม่มีการ์ดหรือความคิดเห็นใดอ้างถึงเห็นได้เฉพาะคนอัปโหลดและถูกทิ้งหลังหนึ่งวัน รหัสไฟล์หนึ่งอ้างได้ครั้งเดียวในบอร์ดของตัวเอง การลบไฟล์แนบ ความคิดเห็น การ์ด บอร์ด หรือบ้านลบข้อมูลไฟล์ด้วย และการลบข้อมูลของฉันลบทุกไฟล์แนบที่คนนั้นอัปโหลด

#### ใบลา

[ADR 0043](docs/adr/0043-leave-requests.md) และ [ADR 0056](docs/adr/0056-leave-flow.md)

- **สิ่งที่เก็บ** เลขที่ ประเภท วันที่ ช่วงของวัน เหตุผล เอกสาร สถานะ และบันทึกทุกการกระทำ (ใคร เมื่อไร เขียนว่าอะไร) เก็บไว้ในบ้าน พร้อมทีม (หัวหน้าที่มีสิทธิ์อนุมัติและรายชื่อคน) คนที่รับฝากงาน และคนที่ตอบแทนผู้อนุมัติ ยื่นได้ไม่เกิน 500 ใบต่อคนต่อปีและรอตัดสินไม่เกิน 30 ใบ วันลาไม่เกินปีหน้า และย้อนหลังได้ตามที่ประเภทนั้นกำหนด (30 วันถ้าไม่ได้ตั้ง)
- **สามสิทธิ์** `forms` ตั้งค่าฟอร์มและไม่เห็นคำขอ `leave.approve` ถูกตั้งเป็นผู้อนุมัติได้ `leave.all` เห็นว่าใครลาและวันลาที่เหลือของทุกคน เฉพาะประเภท วัน และสถานะ
- **ใครอ่านอะไรได้** เหตุผล เอกสาร และข้อความของผู้อนุมัติไปถึงเฉพาะผู้ขอกับคนในรายชื่อผู้อนุมัติของใบนั้น ตรวจซ้ำทุกครั้งที่อ่าน ตัดสิน และดาวน์โหลด ผู้อนุมัติที่เสียสิทธิ์ ออกจากบ้าน หรือไม่ได้เป็นเจ้าของแล้วถูกข้ามทันที และเปิดใบเก่าไม่ได้อีก ฟังก์ชันเดียว (`leaveView`) ตัดสินว่าใครเห็นอะไร การ์ดในห้องแสดงชื่อคน ประเภท วันที่ และสถานะ ไม่มีเหตุผล
- **การลาที่ไม่ต้องอนุมัติ** มีคนอ่านด้วย เพราะต้องมีคนตรวจใบรับรองแพทย์ได้ คือหัวหน้าทีมของคนนั้น หรือเจ้าของบ้านเมื่อไม่มีหัวหน้าคนอื่น ฟอร์มบอกชื่อคนเหล่านี้ก่อนส่ง
- **คนรอบข้าง** ผู้อนุมัติเห็นว่าใครไม่อยู่ในวันเดียวกัน เฉพาะชื่อและวันที่ คนที่รับฝากงานเห็นวันที่ ไม่เห็นประเภท การแจ้งเตือน push และอีเมลไม่มีเหตุผลและเอกสาร
- **การทำแทนคนอื่น** คนที่ตอบแทนต้องมี `leave.approve` หรือเป็นเจ้าของบ้าน ตอบแทนได้ไม่เกิน 366 วัน และตอบคำขอของตัวเองไม่ได้ การยื่นแทนต้องมี `forms` หรืออยู่ในรายชื่อผู้อนุมัติของคนนั้น เจ้าตัวได้รับแจ้ง และบันทึกบอกชื่อคนทำ บ้านตัดสินทุกการเปลี่ยนแปลงจากสถานะที่บ้านเก็บ หน้าเว็บเก่าจึงอนุมัติซ้ำหรือดึงใบที่ยกเลิกแล้วกลับมาไม่ได้
- **เอกสาร** JPG, PNG, WebP หรือ PDF ไฟล์ละไม่เกิน 10 MB ใบละ 5 ไฟล์ และบ้านละ 500 MB ไบต์แรกต้องตรงกับชนิดไฟล์ เก็บใน `FileDO` ของบ้าน แยกจากไฟล์ที่แชร์ และส่งพร้อม CSP แบบ sandbox ไฟล์ที่ยังไม่มีคำขอใดใช้เปิดได้เฉพาะคนอัปโหลด มีได้ครั้งละไม่เกิน 10 ไฟล์ และถูกทิ้งหลังหนึ่งวัน
- **วันหยุดและการปรับวันลา** วันหยุดบริษัท (วันที่และชื่อ) ไม่ใช่ข้อมูลส่วนตัว การปรับวันลาคือการเพิ่มหรือลดวันของคนหนึ่ง พร้อมเหตุผลที่ต้องกรอกและผู้ปรับ อ่านได้เฉพาะคนนั้นกับผู้มี `forms`
- **ใครลาบ้างและ CSV** ใช้ `leaveView` เช่นกัน มีแค่วัน ประเภท และสถานะ ไม่มีเหตุผล CSV เฉพาะผู้มี `leave.all` สร้างใน Worker ส่งเป็นข้อความ ไม่ใช่ลิงก์ และเซลล์ที่ขึ้นต้นเหมือนสูตรมีเครื่องหมาย `'` นำหน้า
- **สิ่งที่ทั้งบ้านเห็น** [ปฏิทิน](#ปฏิทิน)แสดงการลาที่อนุมัติแล้วให้สมาชิกทุกคนเห็นชื่อ วันและเวลา และคำว่า “ลา” ในวันนั้นเห็นที่ชื่อ ห้อง และโต๊ะของคนนั้นด้วย ผู้มี `forms` เลือกให้บอกประเภทด้วยหรือไม่แสดงเลยได้ ฟอร์มบอกเรื่องนี้ก่อนส่งคำขอ คำขอที่ยังรออยู่ในปฏิทินของผู้ขอกับคนที่ต้องตอบเท่านั้น
- **การลบ** การออกจากบ้าน ถูกเชิญออก หรือลบข้อมูลจะลบคำขอพร้อมบันทึกและเอกสาร การแจ้งเตือน การ์ด ที่ในทีม การตอบแทน และการปรับวันลาของคนนั้น และเอาชื่อออกจากรายชื่อผู้อนุมัติของใบที่ยังรอ (เจ้าของบ้านรับช่วงเมื่อไม่เหลือผู้อนุมัติ) สิ่งที่คนนั้นทำกับใบของคนอื่นยังอยู่โดยไม่มีชื่อและข้อความ ชื่อผู้ปรับในการปรับของคนอื่นถูกล้างเมื่อผู้ปรับถูกลบข้อมูล

#### ปฏิทิน

`apps/worker/src/house-calendar.ts`, `calendar-tasks.ts`, `calendar-team.ts`, `calendar-off.ts`, `calendar-routes.ts` ([ADR 0057](docs/adr/0057-house-calendar.md), [ADR 0058](docs/adr/0058-calendar-leave-teams.md))

- **สิ่งที่เก็บ** นัดหมายและวันสำคัญ (ชื่อ วัน เวลา สถานที่ ห้อง รายละเอียด การซ้ำ และเวลาเตือน) คนสร้าง คนที่ถูกชวนและคำตอบของแต่ละคน การแจ้งเตือน 100 รายการล่าสุดของแต่ละคน ใครรับสรุปของวัน และลิงก์ลับคนละหนึ่งลิงก์สำหรับคนที่ขอสร้าง อย่างอื่นในปฏิทินอ่านจากที่ที่ข้อมูลนั้นอยู่
- **ใครเห็นอะไร** บ้านตัดสินให้แต่ละคนทุกครั้งที่ดู และไม่ส่งสิ่งที่คนนั้นไม่มีสิทธิ์เห็น รายการหนึ่งเปิดให้ทั้งบ้าน หรือเห็นเฉพาะคนสร้างกับคนที่ถูกชวน คนอื่นไม่เห็นรายการแบบหลัง ถ้านัดนั้นใช้ห้องประชุมจะเห็นแค่ว่ามีคนใช้ห้อง งานและสปรินต์ใช้สิทธิ์อ่านของบอร์ด โครงการใช้สิทธิ์ของโครงการ
- **สิ่งที่มาจากพื้นที่ทีม** การ์ด Trello นัด แผนเนื้อหา และงานของห้องไปถึงคนใน[รายชื่อของห้อง](#พื้นที่ทีม)กับเจ้าของบ้าน และเฉพาะเครื่องมือที่เปิดใช้ในห้องนั้น การลาที่อนุมัติในห้องไปถึงคนของห้องเมื่อบ้านแสดงการลา และไปถึงเจ้าตัวกับผู้ดูแลห้องเสมอ เมื่อเปิดปฏิทิน ระบบอ่านบอร์ดของห้องที่คนนั้นเปิดได้ใหม่ด้วยการเชื่อมต่อของห้อง ไม่เกินหนึ่งครั้งต่อบอร์ดในห้านาที
- **ใครลาวันนี้** (`cal.off`) ทุกหน้าที่เปิดอยู่ได้รับวันหยุดและการลาของวันนี้กับอีกเจ็ดวัน บ้านทำข้อความให้แต่ละคนแยกกัน จากการลาที่คนนั้นเห็นในปฏิทินได้ ถ้าบ้านไม่แสดงการลา จะมีแค่ของตัวเองกับใบที่กติกาการลาให้อ่านได้ ประเภทการลามีเฉพาะเมื่อคนนั้นรู้ได้
- **ใครแก้อะไรได้** คนสร้าง และผู้มี `board` สำหรับรายการที่ตัวเองเห็น คำตอบนัดเป็นของสมาชิกที่ส่งมาทาง socket นั้นเสมอ และทุกครั้งที่แก้ เซิร์ฟเวอร์ตรวจรายการ สิทธิ์ ห้อง และขีดจำกัดใหม่
- **การหาเวลาว่าง** ใครในบ้านก็ถามได้ว่าสมาชิกไม่เกิน 50 คนว่างเมื่อไร คำตอบบอกว่าใครไม่ว่างช่วงไหน รวมถึงเพราะนัดหรือการลาในพื้นที่ทีม บอกชื่อนัดเฉพาะเมื่อคนถามเห็นนัดนั้นได้ และบอกว่า “ลา” เฉพาะเมื่อปฏิทินแสดงการลานั้นให้คนถามเห็น
- **ลิงก์สำหรับโปรแกรมอื่น** (`GET /api/cal/:id/:file`) Google Calendar, Apple และ Outlook เข้าสู่ระบบไม่ได้ ใครรู้ลิงก์จึงอ่านได้ ลิงก์สร้างเมื่อเจ้าตัวขอเท่านั้น และมีเลขสุ่ม 192 บิต ในนั้นมีนัด งาน การ์ด Trello และวันลาที่อนุมัติแล้วของเจ้าของลิงก์ กับวันสำคัญและวันหยุดของบ้าน ไม่มีวันลาของคนอื่นและไม่มีรายละเอียดของนัด เมื่อเปลี่ยนหรือปิดลิงก์ หรือออกจากบ้าน ลิงก์เดิมใช้ไม่ได้ทันที จำนวนคำขอจำกัดต่อเครือข่ายและต่อบ้าน ลิงก์นี้อาจปรากฏใน log คำขอของ Worker เหมือนที่อยู่อื่น ซึ่งอ่านได้เฉพาะผู้ดูแลระบบ
- **นัดเดียวเป็นไฟล์** (`GET /api/houses/:id/cal/:item`) ต้องใช้ session ของสมาชิกที่เห็นนัดนั้นได้ ข้อความในไฟล์ถูกแปลงอักขระพิเศษใน Rust ตาม RFC 5545 ชื่อนัดจึงแทรกบรรทัดของตัวเองไม่ได้
- **ขีดจำกัด** บ้านละ 1,000 รายการที่ยังไม่จบ คนละ 300 รายการ แขก 200 คน การแก้เฉพาะครั้ง 200 ครั้งต่อรายการ และดูได้ครั้งละ 62 วันหรือ 1,500 รายการ การดู การหาเวลาว่าง และการแก้ที่ใช้ห้องประชุม ใช้โควตาร่วมกับ[การค้นหาอื่น](#การจำกัดอัตรา-rate-limit) การแจ้งเตือนที่คนหนึ่งใส่ในกระดิ่งของคนอื่นมีโควตาเช่นกัน คือ 2,000 รายการในคราวเดียว คืนวินาทีละ 20 รายการ
- **การลบ** รายการที่จบไปเกินสองปีถูกลบเมื่อมีคนเพิ่มรายการใหม่ การออกจากบ้านหรือถูกเชิญออกลบคำตอบ การแจ้งเตือน ลิงก์ และค่าตั้งของคนนั้น สิ่งที่คนนั้นสร้างยังอยู่กับบ้าน ยกเว้นรายการที่ไม่มีคนอื่นเห็น การลบข้อมูลลบรายการเหล่านั้นด้วย พร้อมทุกการแจ้งเตือนที่พูดถึงมัน

#### งานและเหตุขัดข้อง

- สมาชิกทั้งบ้านเห็นแผน ผลงาน คำขอช่วย การส่งต่อและประวัติที่ยืนยันแล้ว แม้สร้างในห้องที่ล็อก SpaceDO ตรวจสมาชิก เจ้าของ ห้องตอนสร้าง ผู้รับและรุ่นของงาน เก็บเหตุการณ์แรกและ 30 เหตุการณ์ล่าสุด ลบหลังปิดงาน 90 วันหรือเมื่อลบห้องถาวร
- เมื่อขอลบข้อมูล ระบบจะลบงานที่เคยเป็นเจ้าของ เหตุการณ์ที่ทำ และช่องอ้างถึงสมาชิกในงานอื่น ข้อความที่คนอื่นพิมพ์ถึงอาจยังอยู่
- ความจำออฟฟิศค้นเฉพาะงานที่ยืนยัน แผนผังและคู่มือใช้สิทธิ์แชทห้อง ข้อความฝากที่โต๊ะและชื่องานที่แนบจะเก็บและลบตามกติกาข้อความส่วนตัวแยกจากตัวงาน

#### พื้นที่ทีม

[คู่มือ](docs/team-hub.md), [ADR 0031](docs/adr/0031-team-hub.md)

- **การเข้าถึง** เริ่มต้นปิดทุกเครื่องมือ ตรวจสิทธิ์อ่านและเขียนจากเจ้าของบ้านและรายชื่อเฉพาะห้อง การล็อกห้อง การอยู่ในห้อง หรือสิทธิ์สร้างห้องไม่ได้ให้สิทธิ์โครงการ ผู้ดูแลห้องเพิ่มสมาชิก เปิดเครื่องมือที่มีข้อมูลอ่อนไหวและส่งข้อมูลออกได้ เจ้าของบ้านเท่านั้นที่แต่งตั้งผู้ดูแล การลงเวลา ล่วงเวลา และคำขอลาเห็นได้เฉพาะเจ้าตัวกับผู้ดูแล เมื่ออนุมัติการลาแล้ว คนของห้องเห็นชื่อและเวลาใน[ปฏิทิน](#ปฏิทิน)ของบ้าน ยกเว้นบ้านที่ไม่ให้ปฏิทินแสดงการลา ดีลและการรับสมัครจำกัดเฉพาะผู้ดูแล
- **การตรวจระยะจากออฟฟิศ** เป็นตัวเลือก ทำในเครื่องและใช้ยืนยันการมาทำงานไม่ได้ เซิร์ฟเวอร์เก็บจุดออฟฟิศที่ตั้งไว้ ไม่มีพิกัดพนักงาน
- **การลบ** เมื่อลบข้อมูลส่วนบุคคลจะตามลบงานที่เคยส่งต่อ รายการที่สร้าง แคชภายนอก และยกเลิกหลักฐานตรวจรุ่นที่เกี่ยวข้อง ถอนสิทธิ์แล้วล้างคำขอส่วนตัว บัญชีที่ระบุ เวลาว่าง และการเข้าถึง ปิดเครื่องมือแล้วข้อมูลหลักยังอยู่แต่ซ่อนไว้จนกว่าจะเปิดใหม่
- **ผู้ช่วยโครงการและค้นหาความรู้** ทำงานในอุปกรณ์จากข้อมูลงาน บันทึกประชุมบางส่วน คลังความรู้ การรับเรื่อง ลิงก์ และผลตรวจงานที่มีสิทธิ์เห็นจากเครื่องมือที่เปิดใช้ ไม่มีการส่งคำค้นหรือข้อมูลโครงการไปยังบริการ AI ภายนอก ตรวจข้อเสนอแนะก่อนใช้ ข้อมูลที่นำไปบันทึกหรือเผยแพร่จะใช้สิทธิ์และระยะเวลาเก็บของปลายทาง
- **[ภาระงาน เวลา และต้นทุน](docs/team-resources.md)** ทีมเห็นเวลาแบ่งให้โครงการรายสัปดาห์และประมาณการงาน เซิร์ฟเวอร์ส่งรายละเอียดเวลาและหมายเหตุให้เจ้าตัวกับผู้ดูแลเท่านั้น เฉพาะผู้ดูแลเห็นอัตรา งบและต้นทุน ต้องให้ผู้ดูแลคนอื่นอนุมัติเวลาและใช้อัตรา ณ ตอนอนุมัติ การถอนสมาชิกหรือลบข้อมูลส่วนตัวล้างเวลาที่จัดสรร อัตรา และรายการเวลาของคนนั้นรวมทั้งยอดจากต้นทุนสะสม ระบบล้างชื่อผู้ตรวจออกจากรายการของผู้อื่นและคงผลตรวจไว้ การลบงานล้างประมาณการและเก็บประวัติเวลาไว้ ตรวจข้อกำหนดการเก็บข้อมูลก่อนลบรายการหรือถอนสมาชิก
- **[ภาพรวมผู้บริหาร](docs/team-executive.md)** แต่ละห้องต้องเปิดทั้งบอร์ดงานและภาพรวมผู้บริหาร เซิร์ฟเวอร์ตรวจสิทธิ์ผู้ดูแลทีละห้อง ส่งรหัสห้อง ชื่อโครงการ วันที่รายงาน จำนวนและระยะเวลารวม ทีมเล็กอาจคาดเดาผลงานรายคนได้ ข้อมูลเริ่มงาน ปิดงาน และระยะเวลาติดปัญหาเก็บตามอายุงาน
- **[กฎอัตโนมัติ](docs/team-automation.md)** เฉพาะผู้ดูแลจัดการกฎและดูผลล่าสุด 30 รายการ กฎเริ่มต้นแบบเก็บร่าง การส่งเข้า Slack อัตโนมัติต้องยืนยันรายกฎ ต้นทางและช่อง ข้อความระบุเหตุการณ์ จำนวนและรหัสอ้างอิง ตรวจสมาชิกช่องก่อนเปิด ปิด Slack หรือกฎอัตโนมัติแล้วต้องยืนยันใหม่ การปิดบริการต้นทางลบกฎและประวัติที่เกี่ยวข้อง การถอนหรือลดสิทธิ์ผู้ดูแลลบกฎที่คนนั้นสร้างและยกเลิกการอนุญาตส่งของคนนั้น ข้อความที่ส่งแล้วจะยังอยู่ที่ปลายทาง

#### ข้อมูลภายนอกและการเชื่อมต่อของพื้นที่ทีม

- **ข้อมูลภายนอก** ([วิธีตั้งค่า](docs/team-integrations.md)) Worker secret กำหนดบ้าน ห้อง และปลายทาง สมาชิกโครงการทุกคนเห็นรายการนำเข้าแม้ไม่มีบัญชีต้นทาง ตรวจลายเซ็น webhook ก่อนนัดดึงข้อมูลหรือพักลิงก์ Slack สำเนาชั่วคราว ลิงก์รอตรวจ รหัสกันซ้ำและเวลาว่างหมดอายุใน 24 ชั่วโมง อ่าน Google FreeBusy ด้วยการยินยอมเป็นรายครั้งและไม่เก็บโทเคน งานและลิงก์ที่สร้างแยกยังคงอยู่ การส่งที่ยืนยันแล้วอาจสำเร็จหลังถอนสิทธิ์ การลบในระบบไม่ลบสำเนาภายนอกหรือข้อความที่คนอื่นคัดลอก ตรวจปลายทางก่อนส่งซ้ำเมื่อหมดเวลา
- **การเชื่อมเอง** ([ADR 0037](docs/adr/0037-team-connections.md)) ปิดอยู่จนกว่าผู้ดูแลระบบจะตั้งค่า GitHub App หรือกุญแจของ Trello เชื่อมได้เฉพาะผู้ดูแลห้อง ไม่เชื่อเลข installation จาก URL ผู้เชื่อมต้องยืนยันตัวกับ GitHub และเลือกได้เฉพาะคลังที่มีสิทธิ์ push โทเคนของผู้ใช้ทิ้งทันที โทเคน Trello เข้ารหัส AES-GCM ด้วย `TEAM_TOKEN_KEY` ผูกกับบ้านและห้อง ไม่ส่งให้เบราว์เซอร์
- การเชื่อมอ่านอย่างเดียวและบันทึกผู้เชื่อม ลบเมื่อตัดการเชื่อม เมื่อผู้เชื่อมขอลบข้อมูล ออกจากบ้าน หรือไม่ได้เป็นผู้ดูแลห้องแล้ว และเมื่อลบห้องหรือบ้าน การตัดการเชื่อมไม่ได้เพิกถอนสิทธิ์ที่ต้นทาง

#### การ์ด GitHub ในห้องแชทและห้องประชุม

[ADR 0040](docs/adr/0040-github-chat-rooms.md)

- **ในห้องแชท** เฉพาะเจ้าของบ้านเชื่อม repo ได้ (ลงชื่อแบบเดียวกัน ถาม GitHub ซ้ำก่อนเก็บ และตรวจว่ายังเป็นเจ้าของหลังรอ) การเลือก repo ให้ห้องแชทต้องมีสิทธิ์ `chat` ของบ้านและจัดการห้องนั้นได้ เพราะ repo อาจเป็น private ส่วนห้องเปิดทุกคนอ่านได้ รายการ repo ทั้งหมดส่งให้เจ้าของและผู้จัดการห้องเท่านั้น
- เหตุการณ์ต้องตรงกับการติดตั้งและ repo ที่บ้านเก็บไว้ การ์ดเป็นข้อความแชทจาก `sys:github` เห็นเฉพาะคนที่อ่านห้องแชทนั้นได้ (รวมถึงในห้องประชุมที่แสดงห้องแชทนั้น) รับใบใหม่ไม่เกิน 12 ใบต่อนาที เก็บ 60 ใบต่อห้อง repo ที่คนหนึ่งเชื่อมไว้ถูกลบพร้อมฟีดและการ์ดเมื่อคนนั้นออก ถูกเอาออก ขอลบข้อมูล หรือโอนบ้าน ไม่เก็บโทเคน
- **ในแชทห้องประชุม** Worker ตรวจลายเซ็นและปลายทางก่อนบันทึกหัวข้อ ชื่อผู้ใช้ GitHub และลิงก์ เก็บไม่เกิน 200 การ์ดต่อห้อง เจ้าของบ้านและผู้มีสิทธิ์ในโครงการของห้องเท่านั้นที่เห็น ระดับการแจ้งเตือนของแต่ละคนสำหรับการ์ดเหล่านี้ถูกลบเมื่อคนนั้นออกจากบ้านหรือขอลบข้อมูล และเมื่อลบห้อง

#### แพ็กเกจบ้าน

[คู่มือ](docs/subscriptions.md)

- เจ้าของบ้านเท่านั้นที่ส่งคำขอได้ ผู้ดูแลระบบที่ได้รับสิทธิ์ยืนยันเลขคำขอ รุ่นข้อมูล และยอดที่ตรงกัน บ้านเดิมคงสิทธิ์เต็มและไม่มีคำสั่งย้ายเข้าแพ็กเกจผ่าน API บ้านใหม่เข้าแพ็กเกจเมื่อผู้ดูแลระบบตั้ง `PLAN_ENROLLMENT=new` เท่านั้น เซิร์ฟเวอร์คำนวณราคาและตรวจโควตา
- ข้อมูลแพ็กเกจไม่มีตัวระบุบุคคล ข้อมูลบัตร หรือสลิป เก็บ 36 เหตุการณ์ล่าสุดกับยอดถอดเสียงบนคลาวด์รายเดือนของบ้าน ซึ่งถูกลบพร้อมบ้าน เมื่อเปลี่ยนเจ้าของจะยกเลิกคำขอที่ยังรอตรวจ

#### ไฟล์ที่แชร์

`apps/worker/src/file-routes.ts`, `file-do.ts`

- การอัปโหลดต้องเป็น `application/octet-stream` และมาจากตั้งวงเอง ไฟล์ละไม่เกิน 10 MB บ้านละ 9.5 GB (`HOUSE_FILE_QUOTA` ใน `packages/protocol`) เว้นแต่แพ็กเกจของบ้านกำหนดไว้เป็นอย่างอื่น ไฟล์ไม่มีวันหมดอายุ เมื่อพื้นที่ของบ้านเต็ม ระบบจะปฏิเสธการอัปโหลดใหม่จนกว่าสมาชิกจะลบไฟล์ ไฟล์แชทและไฟล์แนบของบอร์ดงานของทุกบ้านรวมกันหยุดรับที่ 4 GB ด้วย เพื่อให้พื้นที่เก็บอยู่ในส่วนที่ไม่มีค่าใช้จ่าย `/api/health/files` เปิดเผยเพียงระดับการเตือน (0, 1 หรือ 2)
- ระบบปฏิเสธห้องหรือเธรดที่ระบุไม่ถูกต้อง ตรวจสิทธิ์และปลายทางอีกครั้งก่อนประกาศไฟล์ และตรวจสิทธิ์ก่อนตอบ 304 ทุกครั้ง เว็บใช้ URL รุ่นใหม่เพื่อเลี่ยงแคชเดิมที่มีอายุเจ็ดวัน ผู้ใช้อาจยังมีสำเนาที่ดาวน์โหลดไว้แล้วหรือเก็บในแคชของเว็บรุ่นเก่า
- เฉพาะสมาชิกที่ดูรายการและเปิดไฟล์ได้ และไฟล์ที่ส่งในห้องหนึ่งจะถึงเฉพาะผู้ที่เห็นห้องนั้น
- ไฟล์หรือรูปที่ส่งในข้อความส่วนตัว (`POST /files?dm=<uid>`) เก็บคู่กับสองคนนั้น (`da`, `db` ในแถวของไฟล์) และตรวจทุกครั้งที่อ่าน `HEAD` ถามซ้ำแบบมีเงื่อนไข และลบ คนอื่น รวมถึงเจ้าของบ้านและผู้ช่วยดูแล ได้ 404 ไฟล์นี้ไม่ขึ้นในรายการไฟล์ของบ้าน แจ้งเฉพาะสองคน และนับรวมในพื้นที่ของบ้านเหมือนไฟล์อื่น การลบไฟล์หรือข้อความจะลบข้อมูลไฟล์ด้วย เมื่อลบข้อมูลของสมาชิก ระบบลบทุกไฟล์ในข้อความส่วนตัวที่คนนั้นส่งหรือได้รับ
- แสดงในหน้าเว็บได้เฉพาะภาพแบบ raster (PNG, JPEG, GIF, WebP, AVIF) ที่ไบต์แรกตรงกับชนิดนั้น และไฟล์แนบ MP4 กับ WebM ของบอร์ดงานเล่นในหน้าได้ ไฟล์ชนิดอื่นทั้งหมด รวมถึง SVG และ HTML ส่งเป็นการดาวน์โหลด ทุกไฟล์มี Content Security Policy แบบ `sandbox`, `nosniff` และ `Cross-Origin-Resource-Policy: same-origin`

#### การเข้าสู่ระบบด้วย LINE, Google, Facebook, Discord, Microsoft หรือ GitHub (ไม่บังคับ)

`apps/worker/src/oauth.ts` ([ADR 0011](docs/adr/0011-optional-sign-in-and-line-bot.md), [ADR 0021](docs/adr/0021-more-sign-in-providers.md))

- ทุกผู้ให้บริการใช้ authorization code ร่วมกับ `state` คุกกี้ระหว่างเข้าสู่ระบบชื่อ `tw_oauth` ลงลายเซ็น ตั้ง `HttpOnly` จำกัดที่พาธ `/api/auth` ผูกกับ session ที่เริ่ม และมีอายุ 10 นาที ผู้ให้บริการแต่ละรายเปิดเมื่อตั้งทั้ง id และ secret เท่านั้น
- LINE, Google และ Microsoft ใช้ OpenID Connect ร่วมกับ `nonce` ID token มาจาก token endpoint ของผู้ให้บริการโดยตรงผ่าน TLS และ Worker ตรวจ `iss`, `aud`, `exp` และ `nonce` สำหรับ Microsoft ซึ่งใช้ endpoint `common` ค่า issuer ระบุ tenant ของผู้ใช้ จึงต้องเป็น `https://login.microsoftonline.com/{tid}/v2.0` ที่ตรงกับ `tid` ของ token นั้นเอง
- Facebook, Discord และ GitHub ใช้ OAuth 2.0 ธรรมดา access token ใช้เรียก API ของผู้ให้บริการครั้งเดียวเพื่ออ่านรหัสผู้ใช้และชื่อที่แสดง แล้วทิ้ง ไม่เก็บไว้ คำขอไปยัง Facebook แนบ `appsecret_proof`
- ใช้ PKCE (S256) กับผู้ให้บริการที่ระบุในเอกสารว่ารองรับ ได้แก่ LINE, Google, Microsoft และ GitHub
- ขอสิทธิ์ (scope) `openid profile` สำหรับ LINE และ Microsoft, `openid profile email` สำหรับ Google, `public_profile` สำหรับ Facebook, `identify` สำหรับ Discord และไม่ขอ scope สำหรับ GitHub (อ่านโปรไฟล์สาธารณะอย่างเดียว) ไม่ขอรายชื่อเพื่อน รายชื่อผู้ติดต่อ หรือสิทธิ์โพสต์จากผู้ให้บริการรายใด
- รหัสผู้ใช้ของผู้ให้บริการเก็บในรูป HMAC เท่านั้น ชื่อที่ผู้ให้บริการแสดง และอีเมลในกรณีของ Google เก็บไว้เพื่อให้เจ้าของบัญชีแยกแยะบัญชีที่ผูกไว้ได้ และแสดงให้เจ้าของบัญชีเห็นเท่านั้น อีเมลของ Google ยังเสนอให้ใช้รับ[แจ้งเตือนทางอีเมล](#แจ้งเตือนทางอีเมล-ไม่บังคับ) และใช้จริงหลังเจ้าของยืนยันเท่านั้น
- หลังเข้าสู่ระบบ แอปจะพากลับไปยังพาธภายในเว็บไซต์เดียวกันเท่านั้น

#### การเชื่อมต่อผู้ช่วย AI (MCP)

`apps/worker/src/mcp.ts` ([ADR 0036](docs/adr/0036-mcp-read-only.md))

- การเชื่อมต่อผู้ช่วย AI แบบอ่านอย่างเดียว (`POST /mcp`) ปิดอยู่ทุกบ้านจนกว่าเจ้าของหรือเจ้าของร่วมเปิด **อนุญาตให้ AI อ่าน** ในตั้งค่าบ้าน เมื่อปิด ระบบเอาบ้านนั้นออกจากทุกการเชื่อมต่อ
- การเข้าสู่ระบบใช้ OAuth 2.1 กับ PKCE (S256 เท่านั้น) และการลงทะเบียนไคลเอนต์แบบไดนามิก (redirect URI เป็น https หรือ loopback เท่านั้น) โค้ดใช้ได้ครั้งเดียวอายุ 60 วินาที access token 1 ชั่วโมง refresh token 30 วันและหมุนทุกครั้งที่ใช้ (นำตัวเก่ามาใช้ซ้ำจะเพิกถอนสิทธิ์) เก็บเฉพาะแฮช SHA-256 ของโทเคนและโค้ด (`AccountDO`)
- สิทธิ์ระบุบ้านที่คนนั้นเลือก ทุกการเรียกเครื่องมือตรวจซ้ำในบ้านว่ายังเป็นสมาชิก บ้านยังอนุญาต และเห็นห้องนั้นได้ ไม่มีเครื่องมือเขียน และผลลัพธ์ไม่มีข้อความส่วนตัว กลุ่มแชทส่วนตัว ไฟล์ หรืออีเมล ข้อความที่สมาชิกเขียนส่งกลับเป็น `user_text` ใต้ข้อความเตือนว่าเป็นข้อมูล ไม่ใช่คำสั่ง
- แอปตั้งชื่อของตัวเองได้ หน้ายินยอมจึงแสดงที่อยู่ที่จะได้รับสิทธิ์ด้วย คนหนึ่งเชื่อมต่อได้ไม่เกิน 10 แอป ถ้าเพิ่มอีก ระบบตัดแอปที่ไม่ได้ใช้นานที่สุด
- แต่ละสิทธิ์เรียกได้ 60 ครั้งต่อนาทีและ 2,000 ครั้งต่อวัน บันทึกการใช้เก็บเวลา คน แอป บ้าน และชื่อเครื่องมือ ไม่เก็บเนื้อหา 90 วัน เจ้าของและเจ้าของร่วมเห็น 50 รายการล่าสุดของบ้านตัวเอง
- คนตัดการเชื่อมต่อแอปได้ที่หน้าแรก การลงชื่อออกทุกอุปกรณ์สิ้นสุดทุกการเชื่อมต่อ การลบบัญชีลบสิทธิ์ โทเคน และบันทึกการใช้ และการออกจากบ้านทำให้อ่านบ้านนั้นไม่ได้ทันที

#### บอทกลุ่ม LINE (ไม่บังคับ)

`apps/worker/src/line.ts`

- webhook ตรวจ `x-line-signature` (HMAC-SHA256 ด้วย channel secret)
- รหัสผูกกลุ่มใช้ได้ครั้งเดียว หมดอายุใน 30 นาที และออกได้เฉพาะเจ้าของบ้าน การโอนหรือลบบ้านยกเลิกรหัสที่ค้างอยู่ เฉพาะเจ้าของบ้านที่ยกเลิกการผูกกลุ่มได้
- บอทเก็บเฉพาะรหัสกลุ่ม และอ่านเฉพาะข้อความที่มีรูปแบบเป็นรหัสผูกกลุ่ม ข้อความอื่นในกลุ่มไม่ถูกเก็บหรือบันทึกใน log

#### โทรหาคนที่ไม่ได้อยู่ในบ้าน

[ADR 0045](docs/adr/0045-calls-to-people-away.md)

- โทรหากันได้เฉพาะสมาชิกบ้านเดียวกัน คู่เดิมส่งแจ้งเตือนได้ไม่เกินนาทีละครั้งและชั่วโมงละ 5 ครั้ง เมื่อมีสามคนรอคนเดียวกันอยู่แล้ว สายถัดไปถูกเก็บเป็นสายที่ไม่ได้รับเท่านั้น
- ผู้โทรไม่รู้ว่าอีกฝั่งเปิดแจ้งเตือนไว้หรือไม่ รู้เพียงว่าอีกฝั่งตั้งห้ามรบกวนไว้
- SpaceDO เก็บว่าใครโทรหาใครเมื่อไรไม่เกิน 7 วัน (เวลาที่ใช้จำกัดความถี่ 1 ชั่วโมง) สายที่ไม่ได้รับแสดงเมื่อคนนั้นเข้าบ้านครั้งถัดไปแล้วถูกลบ การลบข้อมูลของฉันลบทั้งสองอย่าง

#### การแจ้งเตือน Web Push (ไม่บังคับ)

`apps/worker/src/push.ts` ([ADR 0019](docs/adr/0019-web-push.md))

- ปิดอยู่จนกว่าผู้ดูแลระบบจะตั้ง secret `VAPID_PRIVATE_KEY` (สร้างด้วย `pnpm vapid` ซึ่งไม่แสดงค่าบนจอ)
- สมัครได้เฉพาะสมาชิกบ้าน โดยผ่านการตรวจ `Origin` และการจำกัดอัตราเช่นเดียวกับคำขอเขียนอื่น subscription ตรวจด้วย Valibot และ endpoint ต้องเป็นที่อยู่ `https` ของบริการแจ้งเตือนที่รู้จัก (Google FCM, Mozilla, Apple, Microsoft) ไม่มี port และไม่มีชื่อผู้ใช้หรือรหัสผ่าน บ้านจึงถูกใช้ส่งคำขอไปยังที่อยู่อื่นไม่ได้ (ป้องกัน SSRF) ระบบไม่ตาม redirect แต่ละคนลงทะเบียนได้ไม่เกิน 4 เบราว์เซอร์ต่อบ้าน และแต่ละบ้านไม่เกิน 200 รายการ
- เนื้อหาเข้ารหัสตาม RFC 8291 (aes128gcm) ให้เปิดได้เฉพาะเบราว์เซอร์นั้น และลงลายเซ็นคำขอด้วย VAPID (RFC 8292, ES256) ผ่าน WebCrypto โดยไม่ใช้ library เพิ่ม มี test ตรวจการเข้ารหัสเทียบกับตัวอย่างใน RFC 8291 บริการแจ้งเตือนเห็นเพียง endpoint เวลา และขนาด
- **ใครได้รับ** ส่งเฉพาะสมาชิกที่ไม่ได้เชื่อมต่อกับบ้านอยู่ในขณะนั้น ยกเว้นการเตือนก่อนนัด และการโทร เรียก เคาะประตู และคำชวน ซึ่งส่งถึงสมาชิกที่เชื่อมต่ออยู่ด้วย (แท็บอาจอยู่ข้างหลังหรือพับแอป) หมดอายุใน 10 นาที และ service worker ไม่แสดงเมื่อหน้าต่างของบ้านอยู่บนจอ (Safari แสดงทุก push) ชื่อคนส่งอยู่ในข้อความที่เข้ารหัส
- **การโทรและการเคาะประตู** ผู้ส่งคนหนึ่งชวนคุยส่วนตัวหรือเคาะประตูคนเดิมได้ทุก 5 วินาที และ push ชนิดเดียวกันถึงคนเดิมได้ทุก 30 วินาที รับสายที่เครื่องหนึ่งแล้วจะส่ง push แบบเงียบแท็กเดียวกันให้เครื่องอื่นหยุดเรียก การเคาะประตูถูกปฏิเสธเมื่อผู้รับตั้งห้ามรบกวน
- **ห้องแชท** ส่งแบบเดียวกัน (หนึ่งแจ้งเตือนต่อห้องต่อคนทุก 3 นาที ไม่ส่งถึงผู้ส่งหรือคนที่ปิดเสียงห้องนั้น) ว่าเบราว์เซอร์ไหนรับหรือไม่เป็นอีกหนึ่งบิตในตัวเลือกการแจ้งเตือน ไม่มีข้อมูลใหม่ถูกเก็บ และข้อความถูกเก็บเฉพาะระหว่างรอจบช่วง 3 นาที
- **โน้ต** ความคิดเห็นในโน้ตหรือการตอบกลับความคิดเห็น ส่งถึงเจ้าของโน้ตหรือเจ้าของความคิดเห็นตอนไม่ได้อยู่ในบ้าน (หนึ่งแจ้งเตือนต่อโน้ตต่อคนทุก 3 นาที รวมเป็น "มีความคิดเห็นใหม่ N") มีบิตของตัวเองในตัวเลือกการแจ้งเตือน และตรวจสิทธิ์อีกครั้งตอนส่งที่รวมไว้ ทิ้งถ้าโน้ตหายหรือคนนั้นถูกนำออกจากบ้าน
- **การเก็บกวาด** เมื่อบริการแจ้งเตือนตอบ 404 หรือ 410 ระบบลบ subscription ทันที เมื่อเปลี่ยนกุญแจ subscription ที่สมัครด้วยกุญแจเดิมจะถูกลบเมื่อบ้านพยายามส่งครั้งถัดไป

#### การแจ้งเตือนในแอป Android (FCM)

`apps/worker/src/fcm.ts`

- แอป Android รับแจ้งเตือนผ่าน Firebase Cloud Messaging ที่ Worker ส่งด้วย FCM HTTP v1 API Worker ลงลายเซ็น RS256 ด้วยกุญแจ service account (secret `FCM_SERVICE_ACCOUNT` ใช้ WebCrypto ไม่ใช้ library และไม่ใช้ legacy server key) แล้วแลกเป็นโทเคนอายุสั้นที่ที่อยู่โทเคนของ Google ซึ่งตายตัว ปิดอยู่จนกว่าจะตั้ง secret นี้
- โทเคนลงทะเบียนของเครื่องเก็บแบบเดียวกับ push subscription (`push_subs` endpoint `fcm:<token>`) จึงอยู่ใต้ขีดจำกัด ตัวเลือกปิดเสียง ปุ่มทดสอบ การลบ และการลบข้อมูลเดียวกัน (**ออกและลบข้อมูลของฉัน** ลบโทเคนด้วย) และถูกแทนเมื่อคนอื่นใช้โทเคนเดียวกัน
- ข้อความเป็น data อย่างเดียว มีชื่อบ้าน ประโยคทั่วไป (ไม่มีตัวอย่างข้อความ ผู้ส่ง หรือรหัส session) แท็กที่เป็นค่าแฮชแบบมีกุญแจ และเส้นทางของบ้าน (มีเลขห้อง โน้ต หรือรายการจากประชุม เว้นแต่ผู้ใช้ซ่อนตัวอย่าง) Google เห็นสิ่งเหล่านี้และโทเคน
- ระบบลบเครื่องเมื่อ FCM ตอบ UNREGISTERED เท่านั้น เมื่อออกจากระบบหรือลบข้อมูล แอปจะลบโทเคนของตัวเอง โทเคนเดิมจึงใช้ไม่ได้ ถ้าลบโทเคนไม่สำเร็จ จะปิดการแจ้งเตือนไว้จนกว่าจะลบได้
- ในแอป หน้าเว็บเข้าถึงโทเคนผ่าน WebView message listener ที่จำกัดเฉพาะเฟรมหลักของเว็บนี้เท่านั้น การแตะแจ้งเตือนเปิดได้เฉพาะหน้าบ้านที่มีเลข `ch` หรือ `note` อย่างมากหนึ่งตัว (`Site.notice`)

#### แจ้งเตือนทางอีเมล (ไม่บังคับ)

`apps/worker/src/mail-office.ts`, `mail.ts`, `mail-routes.ts`, `house-mail.ts` ([ADR 0055](docs/adr/0055-notices-by-email.md))

- **ปิดอยู่ตั้งแต่ต้น** ไม่มีอะไรถูกส่ง เข้าคิว หรือแสดง จนกว่าผู้ดูแลระบบจะตั้ง `MAIL_DOMAIN` ไม่มีกุญแจให้เก็บ Worker ส่งผ่าน binding ที่ยอมรับผู้ส่งชื่อเดียว คือ `noreply@` ของโดเมนเว็บ preview ไม่มี binding นี้
- **อีเมลใช้ได้หลังยืนยันรหัส** รหัส 6 หลักส่งไปที่อีเมลนั้น ใช้ได้ 15 นาทีและลองได้ 5 ครั้ง เก็บเป็น HMAC ที่ผูกกับบัญชีและอีเมล คนอาจใส่อีเมลของคนอื่น จึงจำกัดรหัสวันละ 5 ครั้งต่อบัญชีและต่ออีเมล วันละ 40 ครั้งต่อเครือข่าย และนาทีละครั้ง
- **ใครรู้อีเมล** เฉพาะ instance `mail` ของ `AccountDO` และ Cloudflare ซึ่งเป็นผู้ส่ง บ้านและกล่องแจ้งปัญหาส่งข่าวถึงรหัสผู้ใช้ และไม่มีทางรู้ว่าคนนั้นรับอีเมลหรือไม่ อีเมลแสดงให้เจ้าของเห็นเท่านั้น ไม่อยู่ใน log หน้าของผู้ดูแล หรือข้อความผิดพลาด
- **สิ่งที่อยู่ในอีเมล** บอกว่าเกิดอะไร ใครทำ และมีปุ่มเดียวไปหน้าของเว็บ ไม่มีข้อความส่วนตัว เหตุผลการลา ไฟล์ หรือลิงก์เข้าสู่ระบบ หน้าที่ปุ่มพาไปยังต้องเข้าสู่ระบบและมีสิทธิ์ตามปกติ
- **ข้อความที่คนพิมพ์เป็นข้อความเสมอ** ชื่อคนและชื่อบ้านถูกแปลงอักขระพิเศษ ตัดอักขระควบคุมและเครื่องหมายกลับทิศทาง และแยกสิ่งที่ดูเหมือนที่อยู่เว็บออกจากกัน โปรแกรมอีเมลจึงไม่เปลี่ยนเป็นลิงก์ในอีเมลของเรา
- **หยุดรับโดยไม่ต้องเข้าสู่ระบบ** ลิงก์ในอีเมลมีชื่อสุ่มของกล่องอีเมล หนึ่งเรื่อง และ HMAC ใช้ปิดเรื่องนั้นได้อย่างเดียวและไม่แสดงอีเมล การเปิดลิงก์เฉย ๆ ไม่เปลี่ยนอะไร ต้องกดปุ่ม หรือใช้ปุ่มยกเลิกรับของโปรแกรมอีเมล (RFC 8058) เมื่อเปลี่ยนอีเมล ชื่อสุ่มเปลี่ยนและลิงก์เดิมใช้ไม่ได้
- **ข่าวของตัวบัญชีไม่มีสวิตช์** เพราะอาจเป็นฝีมือคนอื่น ได้แก่ ผูกหรือยกเลิกผูกบัญชี ลงชื่อออกทุกอุปกรณ์ เปลี่ยนอีเมล (ส่งไปที่อีเมลเดิม) และลบบัญชี
- **ขีดจำกัด** วันละ 300 ฉบับทั้งเว็บ (`MAIL_PER_DAY`) และ 40 ฉบับต่อคน อีเมลที่ตีกลับจะไม่ได้รับอะไรอีกจนกว่าจะยืนยันใหม่
- **เก็บนานเท่าไร** ข้อความของอีเมลถูกลบเมื่อส่งแล้วหรือเลิกส่ง ไม่เกินหนึ่งวัน และลบพร้อมบ้านหรือบัญชีที่เป็นเจ้าของ เหลือรหัสที่ไม่มีเนื้อหาไว้ 3 วันเพื่อไม่ให้ส่งซ้ำ

#### ห้ามรบกวน

- แต่ละคนตั้งเวลาสิ้นสุดได้ (ไม่เกิน 48 ชั่วโมง หรือจนกว่าจะปิดเอง) บ้านเก็บตัวเลขเดียวต่อคน (`dnd:<uid>` ใน `kv`) แสดงให้คนในบ้านเห็นเป็นส่วนของสถานะ ปฏิเสธการเรียก ชวนคุย และชวนเล่นเกมถึงคนนั้น และไม่ส่ง push ให้จนกว่าจะหมดเวลา
- ใช้เทียบกับนาฬิกาของบ้านตอนตัดสินใจ จึงไม่ต้องมี timer และลบเมื่อออกจากบ้าน ถูกนำออก หรือลบข้อมูลของฉัน

#### เพลงในบ้าน (YouTube)

- การค้นหาผ่าน Worker ด้วย `YOUTUBE_API_KEY` (ไม่บังคับ) การนับจำนวนต่อเครือข่ายรายวันใช้ค่า hash แบบมีกุญแจของที่อยู่ซึ่งตัดให้สั้นลง ไม่เก็บที่อยู่จริง และลบข้อมูลการนับของวันก่อนหน้า
- ตัวเล่นมาจาก `www.youtube-nocookie.com` และโหลดเมื่อผู้ใช้เลือกฟังเท่านั้น ภาพปกเพลงโหลดจาก `i.ytimg.com` โดยไม่ส่ง referrer

#### กิจกรรมในบ้าน

- ระบบตรวจข้อความกิจกรรมผ่านการเชื่อมต่อของสมาชิกด้วย schema ที่จำกัดขนาด และกรองข้อมูลแยกตามผู้รับ ของฝากกับแคปซูลที่ระบุผู้รับเห็นเฉพาะผู้ส่งและผู้รับ เซิร์ฟเวอร์ส่งเนื้อหาแคปซูลเมื่อถึงเวลาเท่านั้น คำถามในสัมมนาส่งเฉพาะคนในห้อง ชุดโปรดเห็นเฉพาะเจ้าของ รูปหมู่บันทึกเฉพาะตัวละครและท่าที่ผู้ร่วมกิจกรรมเลือก
- **โหวต** (เลือกคำตอบ ลงชื่อ และคำถามแบบไม่บอกชื่อ) เป็นของทั้งบ้าน สมาชิกทุกคนเห็นทุกรายการแม้การ์ดในแชทจะแชร์ไว้ในห้องที่จำกัดคน และการ์ดโพสต์ได้เฉพาะในห้องที่ผู้สร้างเห็น โหวตแบบเลือกคำตอบแสดงหรือซ่อนชื่อคนโหวตได้ และให้สมาชิกเพิ่มตัวเลือกได้ บ้านเก็บรหัสและชื่อของคนเพิ่มไว้กับตัวเลือกนั้น เจ้าตัวจึงเอาออกได้ตราบที่ยังไม่มีคนโหวต ชื่อแสดงเฉพาะเมื่อโหวตนั้นแสดงชื่อ และตัวเลือกถูกลบพร้อมข้อมูลของสมาชิก
- **คำถามแบบไม่บอกชื่อ** ไม่มีมุมมองใดแสดงผู้ถาม รวมถึงของผู้สร้าง บ้านเก็บรหัสผู้ถามไว้เพื่อจำกัดจำนวนต่อคนและให้เจ้าตัวลบคำถามของตัวเองได้เท่านั้น ผู้ดูแลระบบจึงยังเชื่อมคำถามกับสมาชิกได้
- รายการที่ปิดแล้วเก็บไว้ 14 วัน รูปของตัวเลือกเป็นไฟล์ปกติของบ้านที่อัปโหลดด้วย `quiet=1` (ไม่ประกาศในแชท) เมื่อออกจากบ้าน ถูกเชิญออก หรือลบข้อมูล ระบบจะล้างข้อมูลกิจกรรมของสมาชิก รวมถึงคะแนนโหวต การลงชื่อ คำถาม การกดถูกใจ และรายการที่คนนั้นสร้าง เบราว์เซอร์เก็บเวลาเข้าล่าสุดแยกตามผู้ใช้และบ้าน
- **กระดิ่ง** เบราว์เซอร์เก็บการแจ้งเตือนในกระดิ่งไม่เกิน 30 รายการต่อบัญชีต่อบ้านใน local storage มีข้อความสั้น ชื่อและรหัส ปลายทาง เวลา และสถานะการอ่าน ไม่มีเนื้อหาแชท การออกจากระบบไม่ลบรายการของบัญชีเดิมในเครื่องนั้น การออกจากบ้านหรือล้างข้อมูลในเครื่องลบรายการ เมื่อเปิดบ้าน ระบบทิ้งรายการที่อายุเจ็ดวันขึ้นไป รายชื่อห้องจากเซิร์ฟเวอร์กำหนดว่ารายการของห้องใดยังแสดงและเก็บได้ เมื่อมีสมาชิกลบข้อมูล เครื่องที่เชื่อมต่ออยู่ลบรายการของคนนั้น เครื่องที่ออฟไลน์และพลาดเหตุการณ์นี้ทิ้งรายการที่หมดอายุเมื่อเปิดบ้านครั้งถัดไป

#### โหมดต่อสู้

- บ้านเก็บสวิตช์ กระเป๋า จำนวนครั้งที่ใช้ได้ และช่องอุปกรณ์ของสมาชิก รายการซื้อค้างใช้เลขอ้างอิงสุ่มเพื่อส่งของหรือคืนชิป เมื่อออกจากบ้าน ถูกนำออก หรือลบข้อมูล ระบบลบการตั้งค่าและกระเป๋า ถ้ายังคืนชิปไม่เสร็จ ระบบเก็บเลขอ้างอิงไว้จนกว่าจะดำเนินการเสร็จ ประวัติชิปใช้ระยะเวลาเก็บเดิม
- บ้านตรวจราคา ตำแหน่ง การโจมตีและความเสียหาย พลังอยู่เฉพาะระหว่างเชื่อมต่อ สมาชิกเห็นของที่ถือและอุปกรณ์เมื่อเปิดโหมดนี้

#### การเพิ่มนัดลง Google Calendar (ไม่บังคับ)

- การเพิ่มแต่ละครั้งใช้ authorization code แยกกัน พร้อม PKCE และคุกกี้ `state` ลงลายเซ็นที่ผูกกับ session Worker ขอสิทธิ์ `calendar.events.owned` สำหรับการกระทำนี้เท่านั้น ตรวจสมาชิกและการจองซ้ำก่อนส่งนัดเดียวไปปฏิทินหลัก ไม่เก็บโทเคนและไม่ส่งรายชื่อผู้ร่วมประชุม เจ้าของปฏิทินจัดการสำเนานัดเอง

#### ข้อมูลที่จัดเก็บ

หน้า `/privacy` (`apps/web/src/ui/Privacy.tsx`) เป็นประกาศสำหรับผู้ใช้ และ [ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md) บันทึกการตัดสินใจ ตามโค้ดปัจจุบัน บ้านหนึ่งหลัง (SpaceDO) เก็บข้อมูลดังนี้

- **โปรไฟล์**: ชื่อที่แสดง หน้าตาตัวละคร และรหัสผู้ใช้แบบสุ่ม ในคุกกี้ และในรายชื่อสมาชิกของทุกบ้านที่เข้าร่วม แถวของคนที่ถูกเชิญออกยังอยู่ เพื่อไม่ให้กลับเข้ามาด้วยลิงก์เชิญ
- **แชท**: แชทของบ้าน ห้อง และเธรด ข้อความส่วนตัวระหว่างสมาชิกสองคน กลุ่มแชทส่วนตัว 3 ถึง 8 คน (อ่านได้เฉพาะสมาชิกในกลุ่ม เจ้าของบ้านและสิทธิ์เห็นทุกห้องก็อ่านไม่ได้ สมาชิกที่ออกหรือลบข้อมูลจะถูกถอดจากกลุ่ม และกลุ่มที่ไม่เหลือใครจะถูกลบพร้อมข้อความ) reaction การปักหมุด ข้อความที่บันทึกไว้ ตำแหน่งที่อ่านถึง และลิงก์ที่พบในข้อความ ข้อความถึงคนใกล้ ๆ ส่งเฉพาะคนที่อยู่ในระยะและไม่บันทึกไว้ แชทและข้อความส่วนตัวไม่ถูกลบตามอายุ แต่จะคงอยู่จนกว่าผู้เขียนจะลบข้อมูลของตน ห้องถูกลบ หรือบ้านถูกลบ
- **ข้อความที่ตั้งเวลาส่ง**: คนละไม่เกิน 20 ข้อความ ล่วงหน้าไม่เกิน 30 วัน เก็บจนกว่าจะส่งหรือยกเลิก และลบเมื่อผู้เขียนออกจากบ้าน ถูกเชิญออก หรือลบข้อมูลของตน
- **เตือนฉันทีหลัง**: รหัสผู้ใช้ รหัสข้อความ และเวลาเตือน (ไม่เกิน 30 วันข้างหน้า คนละ 50 รายการ) เห็นได้เฉพาะเจ้าตัว ตรวจสิทธิ์อ่านอีกครั้งเมื่อถึงเวลา ลบเมื่อเตือนแล้ว ยกเลิก ออกจากบ้าน ถูกเชิญออกหรือแบน หรือลบข้อมูล
- **ตัวเลือกการแจ้งเตือน** ของแต่ละคนต่อห้องและต่อแชทส่วนตัว (ทุกข้อความ เฉพาะเมื่อถูกแท็ก หรือปิดเสียง พร้อมเวลาสิ้นสุดที่เลือกได้ไม่เกิน 36 ชั่วโมง) มีเพียงเซิร์ฟเวอร์ที่อ่านเมื่อตัดสินว่าจะส่ง push ถึงใคร ลบพร้อมข้อมูลของสมาชิก และตัวเลือกของแชทส่วนตัวถูกลบด้วยเมื่ออีกคนลบข้อมูล
- **โน้ตบนบอร์ด**: 60 รายการล่าสุด และที่ปักหมุดไว้อีกไม่เกิน 6 รายการ แต่ละโน้ตมีรูปได้ไม่เกิน 3 รูป ใต้โน้ตมีหัวใจและความคิดเห็นพร้อมชื่อและเวลาของคนเขียน ไม่เกิน 200 ความคิดเห็น ความคิดเห็นละไม่เกิน 300 ตัวอักษรและรูปเดียว ทั้งหมดลบพร้อมโน้ตและพร้อมข้อมูลของสมาชิก ความคิดเห็นที่ยังมีคำตอบอยู่จะเหลือเป็น "ลบแล้ว" โดยไม่มีชื่อและข้อความ
- **รูปของโน้ตและความคิดเห็น** เป็นไฟล์ปกติของบ้านที่อัปโหลดด้วย `quiet=1` ระบบตรวจว่าเป็นรูปของผู้เขียนเองที่ทั้งบ้านเห็นได้ก่อนโพสต์ และลบพร้อมโน้ตหรือความคิดเห็น เว้นแต่ข้อความแชท โหวต หรือโน้ตอื่นยังใช้อยู่
- **โน้ตแปะโต๊ะ**: ไม่เกิน 200 ตัวอักษร เก็บชื่อผู้เขียนและเวลา โน้ตสาธารณะให้ทั้งบ้านเห็น โน้ตส่วนตัวส่งให้เฉพาะผู้เขียน ลบเมื่อโต๊ะถูกลบหรือปล่อย หรือผู้เขียนลบเอง
- **ห้องประชุม**: อัปเดต stand-up สรุป วาระ งาน แชท ไวท์บอร์ดของห้องประชุม บทถอดเสียงย้อนหลัง 90 วัน รายการแก้บอร์ดงานที่เสนอย้อนหลัง 30 วัน และการ์ด GitHub ไม่เกิน 200 ใบต่อห้องพร้อมระดับการแจ้งเตือนของแต่ละคน
- **งาน**: [บอร์ดงาน](#บอร์ดงาน), [ใบลา](#ใบลา), [ปฏิทิน](#ปฏิทิน), [งานและเหตุขัดข้อง](#งานและเหตุขัดข้อง) และ[พื้นที่ทีม](#พื้นที่ทีม) ซึ่งมีกติกาของตัวเองตามหัวข้อด้านบน
- **นัดและการตอบนัด** นัดที่ผ่านไปเกิน 7 วันถูกลบเมื่อมีคนเพิ่มนัดใหม่
- **ตัวบ้าน**: ผังบ้านและของแต่งบ้าน รวมถึงพื้นที่ข้างบ้านพร้อมของในนั้น ของแต่ละชิ้นเก็บรหัสของคนที่วางจนกว่าคนนั้นจะลบข้อมูล พื้นที่ที่ถูกลบเรียกคืนได้ภายใน 7 วัน นอกจากนี้มีไวท์บอร์ด (800 เส้นล่าสุด ไม่มีชื่อผู้วาด) และคิวเพลงพร้อมชื่อผู้เพิ่ม
- **สมุดประจำบ้าน** SpaceDO เก็บจำนวนวันและวันล่าสุดตามเวลาไทยที่สมาชิกแต่ละคนร่วมกิจกรรม ฝากโน้ต เพิ่มเพลง เล่นกับเพื่อน และได้รับคำขอบคุณ รวมถึงวันล่าสุดที่ส่งคำขอบคุณ วันที่ได้เข็มกลัด และเข็มกลัดที่เลือกติดได้หนึ่งอัน ใช้วันที่เข้าบ้านเดิมคำนวณวันครบรอบ เพื่อนเห็นเฉพาะเข็มกลัดที่เลือกติด สมุดไม่บันทึกเนื้อหา เวลาออนไลน์ หรือคู่ผู้ส่งและผู้รับคำขอบคุณ ลบสมุดและเข็มกลัดเมื่อออกจากบ้าน ถูกเชิญออก หรือลบบ้าน จำนวนวันที่เพื่อนเคยได้รับคำขอบคุณยังอยู่กับผู้รับ
- **การโทร** (ไม่เกิน 7 วัน) **ประวัติความปลอดภัย** ของบ้าน (30 วัน ไม่เกิน 100 รายการ สำหรับเจ้าของบ้าน) และรายชื่อคนที่เข้าบ้านในวันปัจจุบัน
- **ยอดการใช้งานรายคน** 90 วัน เฉพาะเมื่อเปิด[หน้าติดตามระบบ](#หน้าติดตามระบบสำหรับผู้ดูแล)
- **Web Push**: subscription แต่ละรายการ (endpoint และกุญแจที่เบราว์เซอร์สร้าง) และข้อความตัวอย่างไม่เกิน 80 ตัวอักษรที่รอรวมส่ง (ไม่เกิน 3 นาที) **LINE**: รหัสของกลุ่มที่ผูกไว้

Durable Object อื่นเก็บ

- **ชิป** (`BankDO`, `TableDO`): บัญชีชิป รายการยืม ผลแต่ละตา (200 ตาล่าสุดต่อโต๊ะ) และสรุปรายวัน (60 วัน)
- **ไฟล์** (`FileDO`): จนกว่าสมาชิกจะลบ หรือบ้านถูกลบ ไฟล์ในข้อความส่วนตัวถูกลบพร้อมข้อความ หรือเมื่อคนใดคนหนึ่งลบข้อมูลของตน
- **การเข้าสู่ระบบ** (`AccountDO` หากใช้): HMAC ของรหัสผู้ใช้จากผู้ให้บริการ ชื่อที่ผู้ให้บริการแสดง อีเมลของบัญชี Google และโปรไฟล์ที่บันทึกไว้ สำหรับทุกบัญชียังเก็บการเข้าสู่ระบบที่ถูกเพิกถอนจนถึงวันที่ควรหมดอายุ และรายการบ้านของคนนั้นใต้ HMAC ของรหัสผู้ใช้ ซึ่งยังอยู่หลังออกจากบ้านเพื่อให้การลบบัญชีตามไปลบได้ครบ
- **การเชื่อมต่อผู้ช่วย AI** (`AccountDO`): ชื่อและที่อยู่ redirect ของแอป แฮชของโทเคน บ้านที่เลือก และบันทึกการใช้ 90 วัน
- **แจ้งเตือนทางอีเมล** (`AccountDO` หากใช้): อีเมลที่ยืนยันแล้ว เรื่องและบ้านที่ปิดไว้ รหัสที่รอยืนยันในรูป HMAC ข่าวจนกว่าจะส่ง และตัวนับของวัน
- **สำหรับผู้ดูแลระบบ** (`DirectoryDO`): รายชื่อบ้าน (รหัส ชื่อ เวลาสร้าง และเวลาที่ใช้งานล่าสุด) รายงานปัญหาและผลของแต่ละเรื่อง จำนวนการค้นหาเพลงรายวัน สวิตช์ของเว็บไซต์ และตัวนับที่ไม่มีรหัสคนหรือบ้าน
- **ตัวนับของวัน** (`DirectoryDO`): จำนวนที่แต่ละคนและแต่ละเครือข่ายใช้จาก[ส่วนแบ่งต่อวัน](#การจำกัดอัตรา-rate-limit) เก็บใต้ค่าแฮชแบบใช้กุญแจ และลบเมื่อจบวัน

สิ่งที่ไม่เก็บในฐานข้อมูล: เบอร์โทรศัพท์ IP address จริง และอีเมลอื่นนอกจากอีเมลของการเข้าสู่ระบบด้วย Google กับอีเมลรับแจ้งเตือนข้างต้น IP address ปรากฏใน log ของ Workers ซึ่งหน้า `/privacy` ระบุว่าเก็บไม่เกิน 7 วัน

**บ้านที่ไม่มีผู้ใช้งานจะไม่ถูกลบอัตโนมัติ** การลบอัตโนมัติถูกปิดเมื่อ 2026-11-28 ([ADR 0013](docs/adr/0013-operator-tools-and-idle-houses.md)) บ้านจะถูกลบเมื่อเจ้าของลบเอง (โดยพิมพ์ชื่อบ้านยืนยัน) หรือเมื่อผู้ดูแลระบบลบตามคำขอเท่านั้น

#### การลบข้อมูลส่วนบุคคล (PDPA)

PDPA คือพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคลของไทย หน้า `/privacy` แจ้งรายละเอียดตามมาตรา 23 ช่องทางติดต่อเรื่องข้อมูลส่วนบุคคลตั้งด้วย secret `PRIVACY_CONTACT`

- **ในบ้านหลังหนึ่ง** สมาชิกเลือก **ออกและลบข้อมูลของฉัน** ได้เอง (`POST /api/houses/:id/forget-me`) เจ้าของบ้านต้องโอนบ้านหรือลบบ้านก่อน ระบบจะลบ
  - แชท ข้อความส่วนตัว (ทั้งสองฝ่าย) พร้อมไฟล์ในนั้น reaction รายการที่บันทึกไว้ ตำแหน่งที่อ่านถึง ตัวเลือกการแจ้งเตือน การเตือนข้อความ และข้อความที่ตั้งเวลาส่ง
  - โน้ต ความคิดเห็นและหัวใจ โน้ตแปะโต๊ะ นัดและการตอบนัด และทุกไฟล์ที่คนนั้นอัปโหลด
  - แชทและอัปเดตในห้องประชุม บทถอดเสียงของคนนั้น กับรายการแก้บอร์ดงานที่มาจากบทถอดเสียงนั้น
  - ความคิดเห็น รีแอ็กชัน ประวัติ และไฟล์แนบในบอร์ดงาน ใบลาพร้อมเอกสาร นัดหมายและวันสำคัญที่คนนั้นสร้างกับคำตอบนัดของคนนั้น งานที่เคยเป็นเจ้าของ และสิทธิ์กับรายการในพื้นที่ทีม
  - สมุดประจำบ้านและเข็มกลัดที่ติดไว้ โหวต การลงชื่อและคำถาม สถิติในลีกและข้อมูลที่โต๊ะเกม กับการตั้งค่าและกระเป๋าของโหมดต่อสู้
  - push subscription และการแจ้งเตือนที่รอส่ง การโทร การตั้งห้ามรบกวน แถวของคนนั้นในประวัติความปลอดภัย และยอดการใช้งาน
- ของแต่งบ้านและเพลงที่บุคคลนั้นเพิ่มยังคงอยู่ แต่ไม่ระบุชื่อแล้ว ข้อความที่คนอื่นเขียนถึงคนนั้นก็ยังอยู่
- **ทั้งบัญชี** (**ลบข้อมูลของฉันทั้งหมด** ที่หน้า `/privacy`) ทำไม่ได้ขณะที่ยังเป็นเจ้าของบ้าน แอปลบข้อมูลทีละบ้าน รวมถึงบ้านที่ออกมาแล้วหรือถูกเชิญออก (`POST /api/me/erase-houses`) เมื่อไม่เหลือบ้านใดแล้ว `POST /api/me/delete` จึงลบรายงานปัญหาและคำตอบ การเข้าสู่ระบบที่ผูกไว้ทั้งหมด โปรไฟล์ที่บันทึก อีเมลรับแจ้งเตือน และการเชื่อมต่อผู้ช่วย AI แล้วออกจากระบบทุกเครื่อง โดยส่งอีเมลฉบับสุดท้ายไปบอกหนึ่งฉบับ ก่อนหน้านั้นจะตอบ `houses_pending` ร่างและการตั้งค่าที่เบราว์เซอร์นี้เก็บไว้ถูกล้างด้วย
- **โดยผู้ดูแลระบบ** สำหรับผู้ที่เข้าบ้านไม่ได้แล้ว เช่น ผู้ที่ถูกเชิญออก (PDPA มาตรา 33) คนที่ถูกเชิญออกยังกลับเข้าบ้านไม่ได้ แต่ไม่เหลือชื่อ รายละเอียดอยู่ใน [ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md)

#### รายงานปัญหาและข้อเสนอแนะ

- **สิ่งที่เก็บ** `POST /api/reports` รับหมวด (`bug`, `abuse`, `privacy`, `idea` หรือ `feature`) และข้อความไม่เกิน 600 ตัวอักษร เก็บใน `DirectoryDO` พร้อมรหัสแทนผู้ส่งแบบ HMAC และเวลา แต่ละคนส่งได้ 5 เรื่องใน 24 ชั่วโมง
- **รูป** แนบรูปที่ผู้ใช้เลือกเองได้ไม่เกิน 3 รูป เบราว์เซอร์วาดใหม่เป็น JPEG ด้านยาวไม่เกิน 1280 พิกเซล ข้อมูลตำแหน่งจากกล้องจึงหายไป Worker รับเฉพาะ `image/jpeg` (`PUT /api/reports/:id/images` ไม่เกิน 600 kB ต่อรูป เฉพาะรายงานของผู้ส่งคนเดียวกัน รวมทั้งเว็บไซต์ไม่เกิน 200 MB)
- **ใครอ่านได้** ผู้ดูแลระบบเท่านั้น ผ่านหน้าติดตามระบบ (`/api/monitor/reports` เฉพาะ subject ที่เป็นผู้ดูแลหลัง Cloudflare Access รูปแสดงแบบ inline) หรือด้วยโทเคนผู้ดูแล (`GET /api/admin/reports/:id/images/:n` ส่งเป็นการดาวน์โหลด) ทั้งสองทางตอบด้วย `no-store`, `nosniff` และ CSP แบบ sandbox
- **การปิดเรื่อง** (`POST /api/monitor/reports/:id/close` หรือ `POST /api/admin/reports/:id/close` สถานะ `fixed` หรือ `wontfix` พร้อมข้อความตอบกลับที่ไม่บังคับ ไม่เกิน 300 ตัวอักษร) ลบข้อความและรูปทันที และเก็บเพียงแถวใน `report_outcomes` คือเลขรับเรื่อง หมวด สถานะ ข้อความตอบกลับ เวลาที่แจ้ง และเวลาที่ปิด ผูกกับรหัสแทนผู้ส่งเดิม
- **คำตอบ** ผู้แจ้งอ่านของตัวเองผ่าน `GET /api/reports/mine` (`no-store` จำกัดจำนวน ไม่คืนข้อความเดิม) ข้อความตอบกลับเป็นข้อความธรรมดาและหน้าเว็บไม่แสดงเป็น markup
- **รูปในคำตอบ** ตอนปิดเรื่องในหน้าติดตามระบบ ผู้ดูแลแนบรูปได้ไม่เกิน 2 รูป กล่องปิดเรื่องวาดใหม่เป็น JPEG ด้านยาวไม่เกิน 1280 พิกเซล แล้วส่งพร้อมผลในคำขอ multipart เดียว เรื่องจึงปิดพร้อมรูปหรือไม่ปิดเลย Worker รับเฉพาะ `image/jpeg` ไม่เกิน 600 kB ต่อรูป ตรวจลายเซ็นไฟล์และขนาดรวม และเขียนได้เฉพาะ subject ผู้ดูแลที่มาจาก origin เดียวกัน เฉพาะผู้แจ้งที่อ่านรูปได้ (`GET /api/reports/:id/reply-images/:n` รหัสแทนผู้ส่งต้องตรงกัน ตอบด้วย `no-store`, `nosniff` และ CSP แบบ sandbox)
- **เก็บนานเท่าไร** alarm ลบรายงานพร้อมรูปไม่เกิน 30 วันนับจากวันที่แจ้ง ผลที่ปิดและรูปในคำตอบลบตามเวลาเดียวกัน การลบบัญชีลบทั้งหมดนี้ก่อนกำหนด

#### รายงานข้อผิดพลาดอัตโนมัติ

[วิธีใช้และข้อจำกัด](docs/client-errors.md) (ภาษาอังกฤษ)

- `POST /api/client-errors` รับรายงานความผิดพลาดของเว็บและแอปในเครื่องได้ก่อนเข้าสู่ระบบ จึงถือว่าเป็นข้อมูลที่เชื่อไม่ได้ Worker ไม่อ่าน session ต้องมี origin ที่อนุญาตและเป็น JSON จำกัด body ที่ 1 KiB และจำกัดอัตราต่อ IP แยกกลุ่ม ในรายงานมีเพียงแหล่งที่มา รหัสข้อผิดพลาดที่กำหนดไว้ แพลตฟอร์ม รุ่นแอป และเลข build ห้ามใช้รายงานเพื่อให้สิทธิ์หรือเป็นหลักฐานว่าเครื่องใดขัดข้อง
- เว็บและแอปของเราไม่ส่งคุกกี้ เส้นทางหน้า ข้อความ ข้อผิดพลาดดิบ หรือรหัสผู้ใช้และบ้าน ระบบปลายทางยังเห็นข้อมูล HTTP ตามปกติรวมถึง IP รายงานเป็นเพียงบรรทัดหนึ่งใน Workers Logs ไม่ผูกกับบัญชีและไม่เก็บใน Durable Object ให้เฉพาะผู้ดูแลระบบเข้าถึง Workers Logs และ Issues
- secret `CLIENT_ERRORS_DISABLED` (ไม่บังคับ ค่า `all` หรือรายชื่อแพลตฟอร์ม) หยุดรับรายงานได้โดยไม่ต้องออกรุ่นใหม่
- อย่าให้ log ของแอปมีข้อความข้อผิดพลาดหรือรหัสระบุตัว และตรวจข้อมูลที่แพลตฟอร์มสร้างเองใน preview ก่อนนำขึ้นจริง

#### การวัดการใช้งานด้วย Google Analytics

[ADR 0029](docs/adr/0029-google-analytics.md)

- ปิดอยู่จนกว่าจะตั้งค่า `GA_MEASUREMENT_ID` ที่ Worker เป็นรหัส `G-` ที่ถูกต้อง เมื่อตั้งแล้ว `/api/me` เพิ่ม `analytics: { id, user? }` โดย `user` เป็น HMAC ของรหัสผู้ใช้ด้วยกุญแจที่ได้จาก `SESSION_SECRET` ไม่ใช่รหัส ชื่อ หรืออีเมล หน้า `/admin` ไม่โหลด GA
- เว็บสร้าง `gtag()` ในไฟล์ของตัวเอง (ไม่มีสคริปต์ inline) และโหลด gtag.js จาก `https://www.googletagmanager.com` เมื่อหน้าว่าง CSP อนุญาตเฉพาะโฮสต์ที่ Google ระบุสำหรับ GA4 แบบไม่มีฟีเจอร์โฆษณา ไม่มี doubleclick การโฆษณา หรือ frame ปิด Google signals และการปรับโฆษณาตามบุคคล คุกกี้เป็นของโฮสต์นี้เท่านั้น ทุก hit ใช้ที่อยู่หน้าที่ล้างแล้ว (`/h/:house` ไม่มีรหัสบ้านหรือลิงก์ชวน) ชื่อหน้าแบบทั่วไป และ referrer เฉพาะ origin ของเว็บอื่น
- event มีขอบเขต: การเปิดหน้า การเข้าบ้าน การเปิดโต๊ะเกม การเปิดไมค์ กล้อง หรือแชร์จอ และการใช้ฟีเจอร์ตามชนิดข้อความ ไม่เกินหนึ่งครั้งต่อชื่อและรายละเอียดต่อนาทีต่อแท็บ การลบข้อมูลของผู้ใช้ลบคุกกี้ GA ในเบราว์เซอร์ ข้อมูลที่ส่งไปแล้วให้ผู้ดูแลลบใน Google Analytics ตามคำขอ และตั้งระยะเก็บ 2 เดือน

#### หน้าติดตามระบบสำหรับผู้ดูแล

`apps/worker/src/monitor.ts` ([ADR 0027](docs/adr/0027-admin-monitor.md), [ADR 0028](docs/adr/0028-usage-by-person.md))

- ป้องกัน `/admin` และ `/api/monitor/*` ด้วยแอป Cloudflare Access เฉพาะแอปเดียว Worker ตรวจ JWT ที่ลงลายเซ็นของทีมและแอปที่กำหนด (`MONITOR_ACCESS_TEAM`, `MONITOR_ACCESS_AUD`) ทุกคำขอ รวมถึงการอ่านผ่านโฮสต์สำรอง ปิด API เมื่อยังไม่ตั้งค่า session ของสมาชิกและโทเคน CLI ไม่ให้สิทธิ์อ่านหน้านี้ และ JWT ของ Access ไม่ให้สิทธิ์สั่งงาน CLI
- **ผู้ดู** อ่านสรุปบ้านแบบแบ่งหน้า สถิติเรื่องร้องเรียน ประวัติ และการใช้งาน ไม่ได้รับข้อความหรือรูปของรายงาน
- **ผู้ดูแล** คือผู้ที่มี subject ตรงกับรายการ `MONITOR_OPERATOR_SUBS` เปลี่ยนสถานะเหตุและฟีเจอร์ อ่านและปิด[รายงานปัญหา](#รายงานปัญหาและข้อเสนอแนะ) และอ่านกับยืนยันคำขอ[แพ็กเกจบ้าน](#แพ็กเกจบ้าน)ได้ด้วย โดยคำขอต้องมาจาก origin เดียวกัน การเปลี่ยนเหตุหรือสวิตช์ตรวจค่าเดิมและบันทึกในธุรกรรมเดียวกัน เก็บเวลาและสิ่งที่เปลี่ยน 7 วัน การตรวจบัญชีที่เข้าถึงให้ดูบันทึกของ Access แยกต่างหาก
- Worker นับรหัสที่เชื่อมต่อไม่ซ้ำในหน่วยความจำต่อคำขอ ทะเบียนเก็บสถานะมีผู้ใช้และลำดับของบ้านซึ่งลบพร้อมบ้าน ตัวนับรวมเก็บไม่เกิน 7 วันโดยไม่มีรหัสผู้ใช้หรือบ้าน ตัวอย่างคุณภาพที่ผู้ใช้ส่งเชื่อไม่ได้ มีขอบเขต และใช้ให้สิทธิ์ไม่ได้
- ประวัติย้อนหลัง (`/api/monitor/history`, สัดส่วนคำขอตามรุ่น และสมาชิกตามวันเข้าร่วมของบ้านหนึ่งหลัง) อ่านเฉพาะข้อมูลที่ระบบเก็บอยู่แล้ว ไม่เก็บอะไรเพิ่ม คืนเฉพาะจำนวนตามวัน หมวด หรือช่องทางเข้าสู่ระบบ ได้แก่ บ้านตามวันที่สร้าง บัญชีตามวันที่ผูกช่องทางแรก เรื่องที่รอตรวจ และเหตุกับการสั่งงาน 7 วันล่าสุด ไม่มีชื่อ รหัส เนื้อหาเรื่อง หรือข้อมูลการเข้าสู่ระบบ จำกัดอัตราแยกจากการอัปเดตตามปกติ
- **การใช้งานรายคน** เป็นข้อมูลส่วนบุคคลและแสดงตามชื่อที่แสดง บ้านแต่ละหลังเก็บยอดรายวันของสมาชิก 90 วัน (`usage_sums` และ `usage_live` ส่วนแถวใน `usage_days` เดิมยังอ่านจนกว่าจะหมดอายุ) เฉพาะเมื่อเปิดหน้าติดตามระบบ ได้แก่ เวลาตามประเภทพื้นที่ จำนวนครั้งที่เข้า ชั่วโมงที่เข้า ชนิดอุปกรณ์ เวลาไมค์ กล้อง แชร์จอ และการคุย จำนวนการใช้ฟีเจอร์ตามชนิดข้อความ รอบเกมและเวลาเล่น และปริมาณข้อมูลสื่อที่เบราว์เซอร์รายงาน ไม่มีเนื้อหาข้อความ เสียง ภาพ ไฟล์ หรือพิกัด ลบเมื่อผู้ใช้ลบข้อมูลของตัวเอง ผู้ดูแลลบสมาชิก ลบบัญชี หรือลบบ้าน
- `/api/monitor/people` รวมข้อมูลของบ้านที่ใช้งานล่าสุดไม่เกิน 60 หลังใน Worker แล้วคืนชื่อ ชื่อบ้าน วัน และยอดของ 7, 30 หรือ 90 วัน ไม่คืนรหัส รายงาน traffic (`net`) ผ่านการตรวจรูปแบบ จำกัดขนาด และรับไม่เกินหนึ่งครั้งต่อ 50 วินาทีต่อการเชื่อมต่อ ใช้เป็นค่าสังเกตเท่านั้น
- `/api/monitor/cloud` อ่าน traffic TURN และ SFU ของบัญชีจาก Cloudflare GraphQL Analytics ด้วย secret ตัวเลือก `CF_ACCOUNT_ID` และ `CF_ANALYTICS_TOKEN` ให้โทเคนมีสิทธิ์ Account Analytics: Read เท่านั้น โทเคนไม่ถูกส่งถึงเบราว์เซอร์

#### เครื่องมือผู้ดูแลระบบ

`/api/admin/*` ([ADR 0013](docs/adr/0013-operator-tools-and-idle-houses.md))

- ปิดอยู่ (ตอบ 404) จนกว่าจะตั้ง secret `ADMIN_TOKEN` (ยาวอย่างน้อย 32 ตัวอักษรและต่างจาก `SESSION_SECRET`) ตรวจ bearer token แบบ constant-time และจำกัดอัตรา
- ใช้ดูรายชื่อบ้าน ดูสรุปของบ้านโดยไม่มีแชทหรือชื่อสมาชิก และลบบ้าน ลบข้อมูลของบุคคลในบ้าน หรือลบบัญชี นอกจากนี้ใช้อ่านและปิดรายงานปัญหาพร้อมรูป เปิดปิดฟีเจอร์ของเว็บไซต์ (การสร้างบ้านใหม่ การค้นหาเพลง และการรับรายงาน) และจัดการคำขอแพ็กเกจบ้าน เครื่องมือบรรทัดคำสั่งคือ `pnpm admin` (`apps/worker/scripts/admin.mjs`) ซึ่งไม่มีคำสั่งสำหรับแพ็กเกจบ้าน

### Pipeline (CI/CD)

- merge เข้า `main` แล้ว deploy อัตโนมัติ (ADR 0017) ruleset ของ `main` บังคับ pull request ที่ code owner อนุมัติ check `check`, `e2e` และ `dependency-review` และ merge queue ห้าม force push และห้ามลบ branch [ข้อยกเว้น](docs/MAINTAINING.md#การ-merge-pr-โดยข้ามกฎ) สำหรับ admin และบัญชีที่ระบุมีผลเฉพาะการ merge ผ่าน pull request
- การ deploy รัน `scripts/smoke.mjs` กับรุ่นใหม่ หากรุ่นก่อนหน้าทำงานปกติและการตรวจยืนยันว่ารุ่นใหม่เสีย workflow จะย้อนกลับเอง เว้นแต่ตั้ง `DISABLE_AUTO_ROLLBACK` ([การส่งขึ้นระบบ](docs/delivery.md))
- token ของ workflow อ่านอย่างเดียวเป็นค่าเริ่มต้น action ของผู้อื่นปักไว้ที่ commit SHA base image ปักไว้ที่ digest และแพ็กเกจ Python ของบริการถอดเสียงปักไว้ที่ SHA-256 ของไฟล์ Dependabot รอ 7 วันก่อนเสนอรุ่นใหม่ ส่วนการแก้ช่องโหว่ไม่ต้องรอ
- deploy production ได้จาก `main` เท่านั้น (environment `production`) token ของ Cloudflare เป็น secret ของ environment `production`, `staging` และ `preview` แยกกันคนละตัว token ที่เก็บไว้ระดับ repository ถูกอ่านได้จาก workflow ของทุก branch จึงต้องไม่มี [`scripts/github-setup.sh`](scripts/github-setup.sh) จะเตือนหากยังเหลืออยู่
- pull request จาก fork ไม่ได้รับ secret (ทั้ง token ของ Cloudflare และ deploy key ของภาพ) และไม่มี workflow ใดใช้ `pull_request_target` โดย `label.yml` รันด้วย `pull_request` และติด label ให้เฉพาะ pull request จาก branch ใน repository นี้ (ADR 0018) ส่วน `ci-slack.yml` รันด้วย `workflow_run` และ checkout เฉพาะสคริปต์ของตัวเองจาก branch หลัก ไม่ใช้โค้ดของ pull request
- preview มี Durable Objects ของตนเองที่ว่างเปล่า และใช้ `SESSION_SECRET` คนละค่ากับ production pull request จาก fork และจาก Dependabot ไม่มี preview ส่วน job ที่ลบ preview ใช้โค้ดของ `main` ไม่ใช่ของ pull request
- ภาพ pixel art ที่เก็บแบบส่วนตัวดึงด้วย deploy key แบบอ่านอย่างเดียว (`ART_DEPLOY_KEY`) และคัดลอกเฉพาะไฟล์ภาพ ผู้ที่เขียน repository ของภาพได้จึงเปลี่ยนโค้ดที่ CI build ไม่ได้ ก่อนอัปโหลด Playwright trace ระบบลบไฟล์ภาพออก (`scripts/strip-traces.mjs`) โดยคงไว้เฉพาะเฟรม screencast ซึ่งเป็นภาพหน้าเว็บขณะ test ทำงาน
- เปิด secret scanning พร้อม push protection, Dependabot security updates (GitHub Actions, npm และ Cargo) และ CodeQL ส่วน `dependency-review` ไม่ให้ pull request เพิ่ม dependency ที่มีช่องโหว่ระดับ moderate ขึ้นไป หรือที่ใช้สัญญาอนุญาต GPL-2.0, GPL-3.0 หรือ AGPL-3.0 `pnpm audit` ทำให้ CI ไม่ผ่านเมื่อ dependency ที่ใช้จริงมีช่องโหว่ระดับ high และรันซ้ำทุกวัน
- ทุกไฟล์ของหน้าเว็บที่ deploy มีลายเซ็น build provenance (GitHub artifact attestations) ทุกคนตรวจได้ว่าไฟล์ build จาก CI ของ `main`: `gh attestation verify <ไฟล์จาก /assets/> --repo biggo-analytics/tangwong --signer-workflow biggo-analytics/tangwong/.github/workflows/ci.yml --source-ref refs/heads/main`
- แอป Mac build ใน environment `mac-distribution` ลงลายเซ็น Developer ID ผ่านการ notarize และอัปเดตผ่านฟีด Sparkle ที่ลงลายเซ็น เว็บลิงก์เฉพาะตัวติดตั้งที่ระบุเวอร์ชันและ SHA-256 ไว้ใน [`apps/downloads.json`](apps/downloads.json) การแก้ไฟล์นี้ต้องผ่านการรีวิว pull request และการ build หยุดเมื่อไฟล์ที่เผยแพร่ไม่ตรงกัน ตัวติดตั้ง Windows ยังไม่มีลายเซ็น Authenticode
- OpenSSF Scorecard ให้คะแนนแนวปฏิบัติด้าน supply chain ทุกสัปดาห์และทุกครั้งที่ push เข้า `main` (badge ใน README)

### Temporary guest sessions and local recording

A signed-in nickname is enough to request entry. Only members can host. Guest WebSockets use a separate tag,
per-session handles and an allowlist of messages. Admission never creates membership. Keep the guest URL
private and verify names separately. Guests cannot read house history or use the main meeting's transcription,
files, or table chat. The host can revoke an admission and the link stops working when the host disconnects
or after one hour. Revocation of a visitor's login is checked periodically because nonmembers have no house index.
At chip tables the server allows visitors to spectate only. The normal game state and gameplay retention still apply.

Clip recording requires a user gesture and browser permission. Previews stay local until the user sends a staged file.
Playback requests a permitted attachment on demand and uses a temporary media URL for supported video or audio only.
The regular chat attachment size limit, authorization, retention and deletion rules apply.
