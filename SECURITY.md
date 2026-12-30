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
fixes. Releases on GitHub are date-tagged summaries of `main`, not versions that are maintained separately.
Self-hosted copies should update from `main`.

### Scope

This policy covers the TangWong app at https://tangwong.biggo-analytics.dev and this repository, including its CI/CD
pipeline. Problems in third-party services that TangWong uses (Cloudflare, Google, LINE, Facebook, Discord, Microsoft, GitHub, YouTube, push services) should
be reported to those providers. The sections below describe what we protect. If you find a way around any of it,
please report it.

### Security model

The main code is in `apps/worker/src/` (the Worker and its Durable Objects) and `apps/web/public/_headers`.

**Worker WebAssembly** ([implementation guide](docs/rust-wasm.en.md))

- The release build compiles locked Rust source and rejects module imports from the host. The Worker supplies validated inputs and keeps session cookies, secret keys, the database and network access on the TypeScript side. WebAssembly is part of the trusted Worker.
- The binary decoder processes untrusted data. The adapter bounds input sizes and clears the shared region after table decoding. Schema and permission checks still apply. Speech limit checks receive lengths and timing information only.

**Identity and sessions** (`apps/worker/src/auth.ts`)

- The session cookie `tw_session` is signed with HMAC-SHA256 and set with `HttpOnly`, `SameSite=Lax`, `Path=/`, and
  `Secure` over HTTPS. It lasts one year and holds a random user id, the display name and the character's look.
  There are no passwords to leak.
- `SESSION_SECRET` is a Worker secret of at least 32 characters. If it is missing or shorter, every `/api/*` request
  is refused with `server_misconfigured`.
- Invite links carry a signed token that is bound to one house and expires after 1 to 30 days (7 by default).

**Permissions**

- Every house request checks membership in the house's Durable Object (SpaceDO). Removed (banned) members cannot
  rejoin with an invite. Owner-only actions, and actions that need one of the nine house-role permissions, are
  checked on the server (`can(uid, perm)` in SpaceDO; [ADR 0023](docs/adr/0023-house-roles-and-permissions.md)). A
  member who may give roles can give only roles within their own permissions, and a non-owner can remove or change the
  roles of only people whose permissions are within their own and who cannot remove people or give roles.
- The Worker passes identity to a Durable Object in `x-tw-*` headers that it sets itself, after deleting any `x-tw-*`
  headers sent by the client. Game tables take identity only from the Worker and never trust an id inside a message.

**CSRF and cross-site WebSockets**

- A WebSocket upgrade requires `Origin` to match the site or a configured origin exactly. Writes check any
  supplied origin and reject cross-site requests that omit it. Signed webhooks and CLI requests may omit it.
  The Worker only forwards the upgrade and server-derived identity and capabilities to the Durable Object.
- Writes must be `application/json`. The only exception is a file upload, which must be `application/octet-stream`.
- Request bodies are limited to 8 KB (file uploads to 10 MB, task attachment uploads to 25 MB, the LINE webhook to 64 KB).

**Input**

- Every message is validated with a Valibot schema and carries a protocol version `v`. Frames are size-limited
  (4 KiB on a game table, 16 KiB in a house, up to 256 KiB for authorized SFU negotiation), and text fields reject control characters.
- The UI renders with Preact, which escapes text, and never uses `innerHTML` with user data.

**Rate limits**

- House WebSocket: 20 messages per second per connection (WebRTC signalling 80 per second) and movement at most
  10 times per second. Game table WebSocket: 20 messages per second, plus a limit on chat bursts.
- Write endpoints: 30 requests per minute per user and per endpoint group (per IP address without a session), using
  the Workers Rate Limiting binding `LIMITER`. House and table upgrades have separate buckets. A missing binding blocks protected routes.
- Music search (YouTube): per day, 20 searches per person and 40 per IP address, under a site-wide cap.

**Security headers** (`apps/web/public/_headers`)

- Content Security Policy: `default-src 'self'`; scripts only from TangWong itself, Cloudflare Web Analytics
  (`static.cloudflareinsights.com`) and the two YouTube player paths `www.youtube.com/iframe_api` and
  `www.youtube.com/s/player/`. No inline scripts are allowed, so inline scripts that a Cloudflare feature might insert
  are blocked too.
- Frames only from `www.youtube-nocookie.com` (`frame-src`), images also from `i.ytimg.com` (song covers),
  `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'` and `form-action 'self'`.
- Also `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Cross-Origin-Opener-Policy: same-origin`, and a `Permissions-Policy` that allows camera, microphone and screen
  capture only for TangWong itself and autoplay only for TangWong and the YouTube frame.
- API responses are sent with `Cache-Control: no-store` unless a route sets its own caching.

**Fair dealing**

- The server shuffles with `crypto.getRandomValues` (rejection sampling) and publishes a SHA-256 commitment before
  players cut. After the round it reveals the deck and salt so that anyone can verify the deal.
- A client receives only its own cards, and tests confirm this.

**Chips**

- Each house has a double-entry chip ledger with idempotency keys. User balances cannot go negative, and the owner can
  call an audit endpoint. Chips have no money value, and there is no way to buy or cash out chips.
- Chip loans (ADR 0020) are only between members of the same house. Chips move only after the borrower accepts.
  A loan is at most 5,000 chips for 1 to 14 days. Between one lender and one borrower there can be one waiting offer
  and at most 3 open loans, and each person can have at most 10 open loans. An unanswered offer lapses after 24 hours,
  and a lender can send a reminder with fixed text at most once a day per loan. The bank (BankDO) checks every rule on
  the server.

**Voice and video**

- WebRTC media is encrypted (DTLS-SRTP) and sent directly between browsers, or through Cloudflare's TURN relay when the
  deployment configures it. TURN credentials are short-lived and only members can request them.
- With optional Realtime SFU, Cloudflare terminates DTLS-SRTP on each leg of large calls. SpaceDO authorizes each subscription against the current WebSocket, room and publication revision. The Worker keeps the app secret and session IDs server-side, withdraws media on exit and stores no recordings. See [ADR 0024](docs/adr/0024-realtime-sfu.md).
- The client ignores connection offers from people it cannot hear: people too far away, in a different private room
  (the whisper room, a meeting room or a private built room), unless both are in the house call.
- Switching the camera or screen share off stops the track. Switching the microphone off mutes it (the track is
  disabled and silence is sent) while you stay in the house; the microphone is released when you leave the house.
- **Media reminders** run locally using activity times, active tracks and the current audience. Stopping the mic from the protection bar or an automatic shutdown releases capture. Only the protection level and notification preference persist in the browser. Device notifications require opt-in and browser permission. They can show device status on a locked screen and omit names and meeting content. Suspended tabs can delay reminders and shutdown.
- Per-person playback levels are stored only in this browser, under `tw-pvol-<listener uid>:<friend uid>`. Restoring 50% removes the entry. Account erasure clears these preferences along with other local settings.
- TangWong keeps no audio or video recordings. Direct connections may expose your IP address to other participants.
- **Automatic meeting transcription.** On deployments with the speech service enabled, the app starts processing each participant’s published microphone in a meeting room without a separate prompt. Muting stops new capture. A final segment may finish processing after mute. One-to-one, group and house-wide calls are excluded. A status indicator shows the processing mode and interruptions.
- **Cloud transcription.** The default mode sends up to ten seconds of audio per clip through the authenticated Worker. The private speech Worker can send the clip over HTTPS to the configured Pruksa GPU service. It uses Paxa PoopeyASR in a private Cloudflare Container if the GPU is disabled, busy or unavailable. The inference request carries no member or room ID, cookies or display name. Spoken content can itself identify people.
- **Inference secrets and logs.** Set `ASR_GATEWAY_URL` and `ASR_GATEWAY_TOKEN` only as secrets on the private speech Worker. The client cannot supply a destination or credentials. Requests use bearer authentication and never follow redirects. Keep audio, prompts, responses and authorization headers out of proxy, model and application logs. Disable prompt and response storage on the model host. The speech Worker processes clips in memory and returns uncached results.
- **Local recognition.** With on-device Paxa, the browser sends recognized text to the house. Either mode leaves the normal meeting audio path active. Live captions can show a local preview of your microphone. Only processed lines enter room history. SpaceDO checks the member’s live connection, room and call state, limits submissions and rechecks access before writing. Names identify the microphone owner. Recognition errors, missing clips and client-supplied text are possible.
- **Room access.** SpaceDO stores each line with the member ID, display name, time, room and a clip ID for duplicate detection. Only people currently in that room can receive live text or retrieve the previous 90 days of transcript, including later arrivals. Expired rows are excluded from history and an alarm deletes them. Personal erasure removes the speaker’s lines. Permanent room deletion removes the room’s lines. Copied minutes include loaded lines. A text download can include the entire retained room or Daily transcript. Manage downloaded and copied data separately. Text saved as an update, agenda item or task becomes visible across the house and follows that item’s retention rules.
- **Local dictation.** Optional form dictation keeps the unsaved draft on the device. It does not pause automatic meeting transcription. A desk note uses a separate temporary mic while the house mic is off. For local recognition the browser downloads and caches Paxa PoopeyASR weights. The download host may see an IP address. Paxa Labs receives neither audio nor drafts. The CSP allows the model folder and CPU fallback via WebAssembly. Audio processors load from this origin.
- **Task boards** (ADR 0038, 0050, 0052). Boards, projects, sprints, rules, lists, cards, checklists, links, comments, custom fields and a history live in the house. SpaceDO checks membership on every message: a members-only board is visible only to its members, not to the owner, co-owners or holders of `seeall`; a house board is visible to every member, who can read it and join it. Changes go only to sockets that opened the board and are still allowed to see it (re-checked on each send), never by distance. Every message has a schema, a size limit and the ordinary rate limit; limits are 30 open boards and 80 in all a house, 2,000 active cards a board, 20,000 cards a house, 20 links a card and 4,000 characters a comment. A project grants nothing: it shows each person only the boards that person may already see. A mirror card (ADR 0052) shows a card on another board as well: each person is sent what is on it only if they may see the card's own board, and an empty card otherwise, and a change through it needs the rights of that board. A link must be `http` or `https` and opens with `noopener noreferrer`. A rule belongs to one board, is changed only by its admins, acts on that board alone, runs in the transaction of what set it off and never sets off another rule. Whoever may see a board can export it (CSV, JSON or print) with the names and comments on it; user IDs are never in a file, and a cell that starts like a formula is quoted. An import is read on the person's device, limited to 6 MB and checked against a schema; nothing it links to is fetched. The history stores user IDs and values, never display names. Leaving or removal takes the person off every board, assignee and watch list and deletes their notices, but what they wrote (comments, reactions, history, cards) stays with the name they had, as chat keeps a former member's messages. Votes, stars and watched lists are the person's own and are deleted when they leave or are removed. Forgetting (PDPA erasure, also the operator's) deletes their comments, reactions and history entries, removes them as creator of cards, boards, projects, rules and links, and drops the kept name. A board with no members left is deleted. Comment text can still mention people by name. A card made from a meeting action item writes the responsible person's name into its description when they are not on the board; when that name is a house member's, the line is recorded with their user ID and removed by forgetting (copies of the card too). A name shared by several members is recorded for each of them; a name that matches none is free text like a title. Notices (assigned, mentioned, due soon) go only to people who can see the board and have not switched that kind off; a push carries a short card title. Attachments (ADR 0041) are uploaded by board members (images and documents 10 MB, MP4 and WebM video 25 MB, 2 GB a house) and kept in the house's `FileDO`; every download re-checks house membership and the board's visibility, an upload no card or comment names yet is visible only to its uploader and is dropped after a day, and an ID can be named once, on its own board. Deleting an attachment, comment, card, board or house deletes the bytes; forgetting yourself deletes every attachment you uploaded.
- **From a meeting to a task board** (ADR 0051). A member of a board can link it to the meeting room they are in; only an admin of the board can let certain changes go to it by themselves, and that stops when they no longer run the board. The room shows that it is linked; the board's name is shown only to people who may see the board. In a linked room the house reads a meeting without another prompt when a Daily ends, two minutes after the last person leaves, or when a board member asks. It sends the transcript passages of that meeting (at most four hours and 12,000 clips, in batches), the display names of the people of the meeting and of the board, and the titles, assignees, column purposes and due dates of up to 60 cards per batch through the private speech service to Pathumma 35B on the transcription VM. Everybody and every card is a number of that request; user IDs, house, room and board IDs, comments, descriptions and files are never sent, and the host stores none of it. The model only proposes. The Worker checks every proposal against the words it cites, never follows an instruction that was spoken, and applies lines through the ordinary board operations as `sys:meet`, so every limit of a board holds. Someone who is not on the board is added to it only when its admin applies the line. A plan (`meet_plans`) holds what would change, who said it and the numbers of the transcript clips, not their text. It can be opened, applied and undone only by members of the board who took part in that meeting or are in its room, checked on every request; the quotes come from the room's transcript at that moment and disappear with it. The card shows the assistant's own sentence, the speaker's name, the room and the time to everyone who can see the board. Requests are HTTP with a schema and a rate limit, the socket only says that something changed. Plans are deleted after 30 days, and with the room or the board. Leaving takes a person off the lines that gave them work. Forgetting deletes the lines they said and those that give them work or take it from them, the assistant's comments that carry their words (`meet_said`) and the sentence in a card made from them; the card itself stays without it. A sentence about somebody else's work that only mentions their name stays, like a chat message of another member that does. The model can still misunderstand: every line shows its words and can be taken back.
- **ใบลา** (ADR 0043) เก็บประเภท วันที่ ช่วงของวัน เหตุผล สถานะ ผู้ตัดสิน และเหตุผลที่ไม่อนุมัติไว้ในบ้าน พร้อมทีมและหัวหน้าทีม มีสามสิทธิ์: `forms` (ตั้งค่าฟอร์ม ไม่เห็นคำขอ) `leave.approve` (ถูกตั้งเป็นผู้อนุมัติได้) และ `leave.all` (เห็นว่าใครลา เฉพาะวันและสถานะ) เหตุผลและโน้ตไปถึงเฉพาะผู้ขอกับคนในสายอนุมัติ ตรวจซ้ำทุกครั้งที่อ่านและตัดสิน ฟังก์ชัน `leaveView` ตัดสินว่าใครเห็นอะไร การ์ดในห้องไม่มีเหตุผล ช่วงที่ 2 เพิ่มวันหยุดบริษัท (วันที่และชื่อ ไม่ใช่ข้อมูลส่วนตัว) ปีเริ่มนับ ขีดจำกัดการยกวันลา และการปรับวันลารายคน (จำนวนวันที่เพิ่มหรือลด เหตุผลที่ต้องกรอก และผู้ปรับ) อ่านได้เฉพาะคนนั้นกับผู้มี `forms` และลบพร้อมข้อมูลการลาอื่นของคนนั้น (ชื่อผู้ปรับในการปรับของคนอื่นจะถูกล้างเมื่อผู้ปรับถูกลบ) "ใครลาบ้าง" และ CSV ใช้ `leaveView` เช่นกัน มีแค่วัน ประเภท และสถานะ ไม่มีเหตุผล CSV เฉพาะผู้มี `leave.all` สร้างใน Worker ส่งเป็นข้อความ ไม่ใช่ลิงก์ และเซลล์ที่ขึ้นต้นเหมือนสูตรจะถูกครอบด้วยเครื่องหมายอัญประกาศ
- **Leave requests** (ADR 0043). Request type, dates, part of the day, reason, status, who decided and a refusal note live in the house, with teams (a head who holds the approve permission and a list of people). Three permissions: `forms` (set it up, sees no request), `leave.approve` (may be named as an approver) and `leave.all` (sees who is away, dates and status only). A request's reason and refusal note go only to the requester and the people on its approver list, re-checked on every read and decision: an approver who lost the permission, left, or stopped being the owner is passed over at once; one function (`leaveView`) decides what each person sees. The room card names the person, type, dates and status, never the reason. Filing is limited to 500 a person a year, 30 waiting, dates no later than next year. Leaving, removal or forgetting deletes the person's requests, notices, cards and team place, and drops them from waiting approver lists (the owner takes over an empty list). Phase 2 adds company holidays (dates and names, no personal data), a year start and a carry-over limit, and per-person adjustments: days added or taken off, a required reason and who made it, readable only by the person and holders of `forms`, deleted with the person's other leave data (the name of the adjuster in an adjustment about someone else is cleared when the adjuster is erased). "Who is away" and the CSV export use `leaveView` again: dates, type and status, never a reason; the CSV is only for `leave.all`, is built in the Worker, sent as text and never as a link, and a cell that starts like a formula is quoted.
- **Work and incidents**. Confirmed plans, progress, requests, handovers and event snapshots are house-wide even if the originating room is locked. SpaceDO checks membership, ownership, room on creation, target and revision. It retains the first and latest 30 events, expires closed work after 90 days and removes work when its room is permanently deleted. Forgetting a member removes work they ever owned, their authored events and structured references in other items. Free text written by other people may still mention them. Office Memory searches confirmed work only. Diagrams and guides follow room chat visibility. Desk notes, including a copy of a linked title, follow private message retention and erasure independently of the task.
- **House plans** ([guide](docs/subscriptions.en.md)). Only the owner can request a plan. An authorized operator
  confirms the matching order, revision and amount. Existing houses retain full access and cannot be enrolled through the API. The server computes prices and enforces quotas. Plan records
  contain no personal identifiers, card details or receipts. The most recent 36 events and aggregate monthly cloud
  transcription use belong to the house and are erased with it. Transferring ownership cancels pending orders.
- **Team workspaces** ([guide](docs/team-hub.en.md)). All tools start off. The house owner and the separate
  per-room access list control reads and writes. Meeting locks, presence and house building permissions grant no
  access. Room admins can add members, enable sensitive tools and publish. Only the owner grants admin roles.
  Personal check-ins, leave and overtime are restricted to the author and admins. CRM and recruiting are admin only.
  The optional office distance check runs on the device and cannot prove attendance. The server stores the shared
  office point, never a worker's GPS reading. Author erasure follows reassigned tasks, removes authored records,
  clears cached integrations and invalidates affected release evidence. Removing membership clears personal requests,
  identity mappings, slots and access. A feature switch hides durable records until re-enabled.
- **Project assistance and search** run on the device using visible tasks, selected meeting records,
  knowledge, support, links and review data from enabled tools. Neither tool sends
  queries or project data to an external AI service. Treat suggestions as drafts. Saving or sharing an excerpt
  subjects it to the destination's access and retention rules.
- **[Workload and time](docs/team-resources.en.md)**. Project members see weekly capacity and task estimates.
  The server returns detailed time and notes only to the author and admins. Only admins receive budgets, rates
  and approved costs. A different admin must approve an entry. The rate is fixed at approval. Removing a member
  or erasing their data removes their capacity, rates and time, including approved amounts from project totals.
  Their reviewer identity is removed from other entries while decisions remain. Deleting a task drops the estimate
  and preserves time history. Check retention requirements before deleting entries or removing members.
- **[Executive overview](docs/team-executive.en.md)**. Each room must enable the board and executive overview.
  The server checks admin access per room and returns room IDs, project names, reporting dates and aggregate
  counts and durations. Small teams can reveal individual activity through totals. Start, completion and blocked
  time records follow task retention.
- **[Team automation](docs/team-automation.en.md)**. Only admins manage rules and see the latest 30 results.
  Rules start in draft mode. Automatic Slack posts require explicit approval for the rule, source and channel.
  Posts include the event, count and reference IDs. Review channel membership first. Disabling Slack or automation
  revokes approvals. Disabling a source removes its rules and history. Removing or demoting an admin removes
  their rules and revokes their authorizations. Delivered messages remain at the destination.
- **External data** ([configuration](docs/team-integrations.en.md)). A Worker secret restricts routes to a house,
  meeting zone and destination. Imports are shared with the whole project regardless of upstream account access.
  Signed webhooks trigger bounded refreshes or stage Slack links. Provider snapshots, pending links, delivery
  receipts and Google free slots expire after 24 hours. FreeBusy uses one consent flow with no persisted tokens.
  Imported tasks and manually copied links persist separately. A confirmed write may finish after access changes.
  Remote copies and other people's free text cannot be recalled. Check the destination before retrying a timeout.
- **Self-service connections** ([ADR 0037](docs/adr/0037-team-connections.en.md)). Only a room admin can connect.
  A GitHub redirect's installation ID is never trusted: the person signs in and may pick only repositories they can
  push to. The user token is discarded. Trello tokens are stored with AES-GCM under `TEAM_TOKEN_KEY`, bound to one
  house and room, and never sent to clients. Connections are read-only, record who made them, and are removed on
  disconnect, on that person's erasure, when they leave the house or lose the room's admin role, and with the room or house. Disconnecting does not revoke access at the provider.
- **GitHub in chat rooms** ([ADR 0040](docs/adr/0040-github-chat-rooms.en.md)). Only the house owner links repositories
  (the same sign-in; GitHub is asked again before they are stored, and the owner is checked again after the wait). Choosing
  a repository for a chat room needs the house `chat` permission and the right to manage that room, because a repository
  can be private and an open room is readable by every member; the whole repository list goes only to the owner and a
  room's managers. A delivery must match the installation and the repository the house holds. Cards are chat messages
  from `sys:github`, shown only to people who can read the chat room (also in a meeting room that shows them); at most 12
  new cards a minute and 60 kept per room. The repositories a person linked are removed, with their feeds and cards,
  when they leave, are removed, are erased (forget-me) or hand the house over. Nothing here keeps a token.
- **Optional AI review.** People in the room can preview a meeting summary for up to four hours within the 90-day history. The default draft uses saved data and keyword selection. Selecting **ให้ AI ช่วยร่าง** for a preview sends substantive clips from the selected window to Pathumma 35B in batches via the private speech service. The preview loads at most 12,000 clips. This can include locally transcribed lines. The Worker can combine adjacent clips from one microphone. Each batch uses temporary speaker numbers and up to 48 passages totaling at most 8,000 UTF-16 code units. A dictionary limits spelling corrections. A second review checks generated statements. The private preview shows which clips the statements cite and which terms changed. Neither the evidence nor spelling notes accompany a Slack approval. Account details, task records and the Slack destination are omitted. The words may contain personal data. Pathumma runs on the transcription VM and writes Thai summaries with numbered references. The Worker assigns each point to the microphone owner using the cited passages. It rejects mixed speakers and checks for some unsupported claims. Generated wording can still misrepresent the speaker. Review the transcript before sharing. This action never changes task status or posts to Slack.
- **Optional Slack export.** An operator secret restricts delivery to one house, room and channel. Closing a Daily queues it for review. Only the starter in that room can review and authorize that round. For a separate meeting, only the house owner in the room can approve a report with evidence outside ongoing or retained Daily rounds. The server rechecks the session, room, role and source revision. It sends the header and confirmed text to a fixed Slack endpoint with redirects and link previews disabled. Slack blocks format names and bullets. User and model text stays literal, with no markup, link or mention elements from the content. People outside the house may see names, transcript excerpts, AI summaries, updates, blockers and handovers. The Worker does not attach audio, full transcripts, chat, private messages or personal drafts.
- **Report retention.** Daily rounds record review and delivery status. To suppress duplicate sends of other meeting summaries the house keeps the last 128 keyed fingerprints of evidence IDs. The app does not persist or log review drafts or edited text. Erasure here does not recall Slack copies. See [setup and limits](docs/design/office-brief.en.md).

**Shared files**

- Uploads must be `application/octet-stream` and come from TangWong itself. Each file is at most 10 MB, and each house
  has about 10 GB (`HOUSE_FILE_QUOTA` in `packages/protocol`). Files do not expire. When a house is full, new uploads
  are refused until members delete files. Chat files and task attachments of all houses together also stop at 4 GB, so that
  storage stays inside what costs nothing; `/api/health/files` publishes only a warning level (0, 1 or 2).
- A malformed room or thread is rejected. Membership and destination are checked again when announcing a file.
  The client uses versioned URLs to avoid the old seven-day cache. Every revalidation checks room access before
  returning 304. This cannot revoke files that were already downloaded or older clients' cached copies.
- Only members can list or open files, and a file posted in a room only reaches people who can see that room.
- A file or picture sent in a private chat (`POST /files?dm=<uid>`) is stored with its two people (`da`, `db` in the
  file row) and checked on every read, `HEAD`, conditional request and delete: anyone else, including the owner and
  staff, gets 404. It is never listed in the house library, only announced to the two people, and counts toward the
  house quota like other files. Deleting the file or the message removes the bytes. Forgetting a member removes every
  private-chat file they sent or received.
- Only raster images (PNG, JPEG, GIF, WebP, AVIF) are shown in the page. Every other type, including SVG and HTML, is
  served as a download, with a `sandbox` Content Security Policy, `nosniff` and `Cross-Origin-Resource-Policy: same-origin`.

**Optional sign-in with LINE, Google, Facebook, Discord, Microsoft or GitHub** (ADR 0011, ADR 0021,
`apps/worker/src/oauth.ts`)

- Every provider uses the authorization code flow with `state`. The sign-in cookie `tw_oauth` is signed, `HttpOnly`,
  limited to the path `/api/auth`, and lasts 10 minutes. A provider is on only when both its id and secret are set.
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
  stored so that the account owner can tell linked sign-ins apart. They are shown only to the owner.
- After sign-in, the app redirects only to a relative path on the same site.

**Optional LINE group bot** (`apps/worker/src/line.ts`)

- The webhook checks `x-line-signature` (HMAC-SHA256 with the channel secret).
- A link code is single-use, expires after 30 minutes, and only the house owner can create one.
- The bot stores only the group id. It reads only messages that look like a link code; nothing else from the group is
  stored or logged.

**Calls to someone away** (ADR 0045). Only members of the same house can call each other. SpaceDO keeps who called
whom and when, at most 7 days (ring times for the limit: 1 hour), deleted by forget-me. The caller is not told whether
the person takes notifications. A pair rings devices at most once a minute and 5 times an hour.

**Optional Web Push notifications** (ADR 0019, `apps/worker/src/push.ts`)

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
- Notifications go only to members who are not connected to the house at that moment, except meeting reminders and
  calls, pokes, knocks and invitations: those are also pushed to a connected member (their tab may be behind another or
  the app folded away), expire after 10 minutes, and the service worker drops them when a window of the house is on
  screen (Safari shows every push). The sender's name is in the encrypted text; the Android app gets a title without a
  name. A sender is limited to one private-talk request or knock per person every 5 seconds and one such push of a kind
  per person every 30 seconds. Answering on one device sends a silent push under the same tag so the others stop
  ringing. A knock is refused while the person asked not to be disturbed. A subscription is deleted at
  once when the push service answers 404 or 410. After a key change, subscriptions made with the old key are deleted
  when the house next tries to send to them.
- Chat-room messages are pushed the same way (one notification per room and person per 3 minutes, never to the sender or
  to a person who muted that room). Whether a browser wants them is one more bit in its notification choices; no new
  data is stored, and the text of a message is kept only while it waits for that window to end.
- A comment on a note, or a reply to a comment, is pushed to the writer of the note or of that comment when they are away
  (one notification per note and person per 3 minutes, counted into "new comments N"). It has its own bit in the notification
  choices. The access is checked again when a counted notification is sent: it is dropped when the note is gone or the
  person was removed.
- **Android app (FCM).** The Android app gets its notifications through Firebase Cloud Messaging, sent from the Worker
  with the FCM HTTP v1 API: the Worker signs an RS256 assertion with the service account key (secret
  `FCM_SERVICE_ACCOUNT`, WebCrypto, no library; the legacy server key is never used) and exchanges it for a short-lived
  token at Google's fixed token address. Off until that secret is set. The device's registration token is stored like a
  push subscription (`push_subs`, endpoint `fcm:<token>`), so it is covered by the same limits, mute choices, test,
  delete and erasure ("ออกและลบข้อมูลของฉัน" deletes it), and it is replaced when another person uses the same token.
  Messages are data only and carry the house name, a generic line (never a message preview, a sender or a session id),
  an opaque keyed-hash tag and the house path (with a room number unless the person hid previews); Google sees these
  and the token. A device is deleted only when FCM answers UNREGISTERED. Signing out or erasing
  asks the app to delete its token, so the old one stops working. In the app the page reaches the token only through a
  WebView message listener limited to this site's own main frame; a tapped notification can open only a house page with at
  most one `ch` or `note` number (`Site.notice`). Deleting a token that fails keeps notifications off until it succeeds.
- Do not disturb: a person can set an end time (at most 48 hours, or until they turn it off). The house keeps that one
  number per person (`dnd:<uid>` in `kv`), shows it to the house as part of presence, refuses rings, talk and game
  invitations to that person and sends them no push until it ends. It is compared with the house's clock when needed,
  so there is no timer, and it is deleted when the person leaves, is removed or erases their data.
- Fight mode stores the member's switch, inventory, remaining uses and equipped slots in house storage.
  A pending purchase links one request to a random receipt until the house delivers the item or reverses the debit.
  Leaving, removal and erasure clear the member's settings and bag. An outstanding refund retains a receipt until settled.
  The chip ledger follows its existing retention rules. The house checks purchase prices, positions, hits and damage.
  Power lasts for the connection. Other members see held items and gear while the mode is on.

**House music (YouTube)**

- Searches go through the Worker with the optional `YOUTUBE_API_KEY`. The daily per-IP count uses a keyed hash of the
  address, cut short; the raw address is not stored, and counts of earlier days are deleted.
- The player comes from `www.youtube-nocookie.com` and loads only when a person chooses to listen. Song covers load
  from `i.ytimg.com` without a referrer.

**House activities and optional Google Calendar export**

Activity commands use the authenticated house socket and bounded schemas. The house projects the state for each viewer. Gift text and addressed capsules are private to the two parties. The server withholds capsule contents until due. Seminar questions are scoped to the socket's room. Outfits are private per member. Photos store opted-in avatar appearances and poses only. Votes (choice, sign-up, anonymous questions) are house-wide: every member sees every item even when its chat card is shared into a restricted room, and a card is posted only into a room the creator can see. Choice votes can show voter names or hide them. A choice vote can let members add options: the house keeps the adder's ID and name on that option so the adder can drop it while it has no votes, the name is shown only when the vote shows names, and the option goes with the member's data. For anonymous questions no view, including the creator's, carries the author; the house keeps the author ID only for the per-person limit and so authors can delete their own question, so an operator can still link a question to a member. Closed items are kept 14 days. Option pictures are ordinary house files uploaded with `quiet=1` (no chat announcement). Leaving, removal and erasure clear the member's activity data, including their votes, sign-ups, questions, likes and the items they created. The browser keeps a last-visit timestamp by house and user.

The browser keeps up to 30 bell notices per account and house in local storage. These contain a short label, names and IDs, a target, a timestamp and the read state. Chat bodies are excluded. Signing out retains the list for the same account on that device. Leaving the house or erasing local data removes it. On load, entries at least seven days old are discarded. The server's room list controls which room notices are shown and retained. Receiving a member erasure event removes their notices on connected clients. Offline devices that miss that event discard expired notices when the house is next opened.

Each Calendar export requires a separate authorization code flow with PKCE and a session-bound signed state cookie. The Worker requests `calendar.events.owned` for this action only, checks current membership and the booking again at callback, and sends a single event to the primary calendar. No tokens are stored. No attendee list is sent. Calendar copies remain under the user's control.

**Data we store**

The `/privacy` page (`apps/web/src/ui/Privacy.tsx`) is the notice for users, and ADR 0012 records the decisions.
According to the code:

- **Profile**: display name, character look and a random user id, in the cookie and in the member list of each house
  you join.
- **House journal**. Per member and house, SpaceDO stores counts and latest Bangkok calendar days for participation,
  notes, songs, shared games and thanks received, the last day thanks were sent, badge award days and one optional
  displayed badge. Membership age uses the existing join date. Only the selected badge is shared with other members.
  No journal entry contains message text, time online or a sender-recipient pair. Leaving, removal and house deletion
  clear the journal and displayed badge. The recipient's aggregate count stays with them.
- **Message reminders**: member ID, message ID and due time (up to 30 days ahead, 50 per person), visible only to that
  person. Read access is checked again when due. Deleted when it fires, on cancel, leave, kick, ban or erasure.
- **House content**: house, room and thread chat (nearby messages are delivered only to people in range and are never stored); private messages between two members; private group chats of 3 to 8 members (readable only by their members, not even by the owner or roles with the see-all-rooms permission; a member leaving or erasing their data is removed from the group, and a group with nobody left is deleted with its messages); reactions, pins, saved
  messages and read markers; messages a person wrote to be posted later (up to 20 each, at most 30 days ahead, kept only until they are posted or cancelled; deleted when the writer leaves, is removed or erases their data); each person's own per-room and per-private-chat notification setting (every message, only when tagged, or
  muted, with an optional end time of at most 36 hours; read only by the server when it decides whom to push, never
  shown to anyone else, erased with the member's data, and a private-chat setting is also removed when the other person is erased); links found in messages; notes (latest 60, plus up to 6 pinned ones; each may carry up to 3 pictures, stored as ordinary house files uploaded with `quiet=1`, checked to be the writer's own house-wide images before the note is posted, deleted with the note unless still referenced by a chat message, vote or another note, and erased with the member's data; hearts and comments under a note, up to 300 characters and 200 per note (a note or a comment may be a picture alone; a comment carries at most one picture, stored like a note picture as an ordinary house file uploaded with `quiet=1`, checked to be the writer's own house-wide image before the comment is posted, deleted with the comment or its note unless still referenced elsewhere, and erased with the member's data), with the commenter's name and time, deleted with the note and erased with the member's data, where a comment that still has replies stays as "deleted" without the name or text); whiteboard strokes (latest 800); GitHub cards in a meeting room's chat (a title, a branch or PR number, the GitHub login that GitHub names and github.com links from a signed webhook delivery; shown only to the house owner and the people the room's project is open to, checked each time, at most 200 kept per room, shown as the system row `sys:github`, never as a member); each person's own per-room level for those cards (off, failures only, everything), read only by the server when it decides whom to push or tell, and erased with the member's data and when they leave; meeting room
  data (stand-up updates, summaries, agenda, tasks, meeting chat, 90-day transcripts, 30-day lists of task changes and the meeting whiteboard); events and replies
  (deleted 7 days after the event); the music queue with who added each song; notes stuck on desks (up to 200 characters each, with the writer's name and time; public ones are shown to the house, private ones only to their writer and never sent to anyone else; deleted with the desk, when the desk is released, or by the writer); the house layout and decor, and the areas beside the house with theirs (a piece keeps the member id of whoever placed it until they erase their data; a deleted area can be brought back for 7 days). Chat and
  private messages are not deleted by age: they stay until the author erases their data, the room is deleted, or the
  house is deleted.
- **Chips**: the ledger, loans, round results (latest 200 per table) and daily summaries (60 days).
- **Files**: until a member deletes them or the house is deleted. A file in a private chat is also deleted with its
  message, or when either person erases their data.
- **Sign-in** (if used): the HMAC of the provider's user id, the provider's display name, the Google email address,
  and the saved profile.
- **LINE**: the id of a linked group. **Web Push**: each subscription (endpoint and the keys the browser created) and
  previews of at most 80 characters that wait to be batched (at most 3 minutes).
- **For operators**: a directory of houses (id, name, created and last active time).
- Not stored in the database: phone numbers, raw IP addresses, and email addresses other than the Google sign-in email
  above. IP addresses appear in the Workers logs, which the privacy page states are kept for at most 7 days.

**Google Analytics** (ADR 0029)

- Off unless the optional Worker setting `GA_MEASUREMENT_ID` holds a valid `G-` id. `/api/me` then adds `analytics: { id, user? }`; `user` is an HMAC of the member id under a key derived from `SESSION_SECRET`, never the id, a name or an e-mail address. `/admin` never loads it.
- The client defines `gtag()` in its own file (no inline script) and loads gtag.js from `https://www.googletagmanager.com` when idle. The CSP allows only the hosts Google lists for GA4 without ads features; no doubleclick, ad syndication or frames. Google signals and ad personalisation are off, cookies are host-only, and every hit carries a cleaned page address (`/h/:house`, no house id or invite token), a generic title and only another site's origin as referrer.
- Events are bounded: page views, house entry, game table opened, mic/camera/screen turned on and feature use by message type, at most one per name and detail per minute and tab. Erasing your data removes the GA cookies from the browser; data already sent is deleted in Google Analytics by the operator on request, and retention is set to two months.

**Admin monitor** (ADR 0027)

- Protect `/admin` and `/api/monitor/*` with one dedicated Cloudflare Access application. The Worker verifies the signed application JWT against the configured team and audience on each request, including requests through alternate hostnames. Missing configuration disables the API.
- The browser receives bounded house summaries and aggregate report counts. Member sessions and the CLI bearer token do not grant monitor access. The viewer cannot invoke CLI actions with its Access assertion.
- Read-only by default. Only an exact subject in the optional `MONITOR_OPERATOR_SUBS` allowlist may update incidents or feature switches via same-origin JSON. Each change checks the previous value and records the change atomically. The last seven days of monitor actions contain time and change only. Use Access logs separately for identity review.
- Online totals deduplicate socket identities in Worker memory for one request. The directory keeps a house occupancy bit and sequence, removed on house erasure. Seven-day counters have no identity or house dimension. Authenticated quality samples are untrusted, bounded observations and cannot authorize an action.
- The history view (`/api/monitor/history`, the per-release rollout and members by join day in one house) reads only what is already kept and stores nothing new. It returns counts by day, category or sign-in provider: houses by creation day, accounts by their first linked sign-in, open reports, and the last seven days of incidents and monitor actions. No names, ids, report text or sign-in details. It has its own rate limit, apart from the regular refresh.
- Usage by person (ADR 0028) is personal data and is shown by display name. Each house keeps daily totals per member for 90 days (`usage_days`, `usage_live`), only while the monitor is configured: time by area kind, visits, start hour, device class, media and call time, feature counts by message type, game rounds and play time, and browser-reported media bytes. No message content, media, files or positions. Forget-me, member erasure by an operator, account erasure and house deletion remove it. `/api/monitor/people` merges houses in the Worker and returns names, house names, days and totals, never ids. Traffic reports (`net`) are bounded, schema-checked and kept at most once per socket per 50 seconds; they are observations and never authorize anything.
- `/api/monitor/cloud` reads account-level TURN and SFU traffic from Cloudflare GraphQL Analytics with the optional secrets `CF_ACCOUNT_ID` and `CF_ANALYTICS_TOKEN`. Give the token only Account Analytics: Read. The token never reaches the browser.

**Operator tools** (`/api/admin/*`, ADR 0013)

- Disabled (404) unless the secret `ADMIN_TOKEN` (at least 32 characters) is set. The bearer token is compared in
  constant time, and the endpoints are rate-limited.
- They list houses, show a house summary without chat or member names, and erase a house, a person's data in a house,
  or an account. The command-line client is `pnpm admin` (`apps/worker/scripts/admin.mjs`).

**Houses are not deleted for being idle.** Automatic deletion was switched off on 2026-11-28 (ADR 0013). A house is
deleted only when its owner deletes it (by typing its name) or when an operator deletes it on request.

**PDPA (Thailand's Personal Data Protection Act)**

- The `/privacy` page gives the notice required by section 23. The contact for data requests is set with the secret
  `PRIVACY_CONTACT`.
- **Problem reports and suggestions** (`POST /api/reports`, category `bug`, `abuse`, `privacy` or `idea`) hold the category, up to 600 characters, a keyed-HMAC sender code and the time. A report may carry up to three pictures the person picked: the browser redraws each as a JPEG of at most 1280 px (so camera metadata such as location is dropped), and the Worker accepts only `image/jpeg` bodies (`PUT /api/reports/:id/images`, at most 600 kB each, only for a report of the same sender, with a site-wide cap). Pictures are stored in `DirectoryDO` (`report_images`) next to the report, are readable only through the operator bearer token (`GET /api/admin/reports/:id/images/:n`, served as an attachment with `no-store`, `nosniff` and a sandbox CSP), never appear in the browser monitor, and are deleted with the report: when an operator closes it, when the account is erased (forget-me and account deletion), or at the latest after 30 days by alarm. Operators read waiting reports and open their pictures in the browser monitor too (`/api/monitor/reports`, only for an operator subject behind Cloudflare Access, same-origin for writes; a picture is served inline with `no-store`, `nosniff` and the sandbox CSP, and no other page of the site embeds it). Closing a report (`POST /api/monitor/reports/:id/close` or `POST /api/admin/reports/:id/close`, with a status `fixed` or `wontfix` and an optional reply of at most 300 characters) deletes the message and the pictures at once and keeps only a row in `report_outcomes`: id, category, status, the reply, the report time and the close time, tied to the same keyed-HMAC sender code. The reporter reads their own rows through `GET /api/reports/mine` (`no-store`, bounded, never the original text); the reply is plain text and the page never renders it as markup. When closing, the operator may attach up to two pictures to the reply (the monitor dialog redraws each as a JPEG of at most 1280 px and sends them with the result in one multipart request, so the report closes with its pictures or not at all; the Worker accepts only `image/jpeg` bodies of at most 600 kB each, checks the file signature and total size, and only an operator subject, same-origin, can write). They are stored in `DirectoryDO` (`report_reply_images`) tied to the outcome and read only by the reporter through `GET /api/reports/:id/reply-images/:n` (the keyed-HMAC sender code must match; `no-store`, `nosniff` and the sandbox CSP). `MyReport.replyImages` is an optional count. Outcomes and their reply pictures are deleted 30 days after the report was made, by the same alarm, and by forget-me and account deletion.
- A member can leave and erase their data in a house ("ออกและลบข้อมูลของฉัน", `POST /api/houses/:id/forget-me`). This
  deletes their chat, private messages (both sides), reactions, saved items, pending message reminders, notes, notes stuck on desks, events and replies, meeting chat,
  their transcript lines and the task changes proposed from them, files, house journal, displayed badge, league statistics, data at game tables, push subscriptions and pending notifications. Furniture and songs
  they added stay but no longer name them. An owner must hand over or delete the house first.
- A person can delete their account (`POST /api/me/delete`), which deletes every linked sign-in and the saved profile
  and signs them out.
- Operators can erase data for people who can no longer reach a house, for example after removal (PDPA section 33).
  Details are in ADR 0012.
- Read-only AI connections (`POST /mcp`, ADR 0036) are off for every house until the owner or a co-owner turns on "allow AI
  to read". Sign-in is OAuth 2.1 with PKCE (S256 only) and dynamic client registration (https or loopback redirect URIs
  only); a code is single use and lives 60 seconds, an access token one hour, a refresh token 30 days and rotates on every
  use (showing an old one again revokes the grant). Only SHA-256 hashes of tokens and codes are stored (`AccountDO`). A grant
  names the houses the person picked and every tool call checks again, inside the house, that the person is still a member,
  the house still allows it and the room is visible to them. There are no write tools, and no direct messages, files or
  e-mail addresses in results. Text written by members is returned as `user_text` under a notice that it is data, not
  instructions. Each grant has 60 calls per minute and 2,000 per day. The audit log keeps time, person, app, house and tool
  name, never content, for 90 days. A person disconnects an app on the home page. Erasing an account deletes its grants,
  tokens and audit rows, and leaving a house stops reading it at once.

### CI/CD pipeline

- Every merge to `main` deploys automatically (ADR 0017). The `main` ruleset requires a pull request approved by a code
  owner, the checks `check`, `e2e` and `dependency-review`, and the merge queue. Force pushes and deletion are blocked.
  The [merge exceptions](docs/MAINTAINING.en.md#merging-a-pr-with-bypass) for admins and the designated account apply only inside pull requests.
- Workflow tokens are read-only by default. Third-party actions are pinned to a commit SHA. Production deploys only from
  `main` (environment `production`).
- Pull requests from forks receive no secrets (neither the Cloudflare token nor the art deploy key), and no workflow
  uses `pull_request_target`. `label.yml` runs on `pull_request` and labels only pull requests from branches in this
  repository (ADR 0018).
- Previews have their own Durable Objects and a `SESSION_SECRET` different from production.
- The private pixel art is fetched with a read-only deploy key (`ART_DEPLOY_KEY`). Only image files are copied from
  it, so write access to the art repository cannot change the code that CI builds. Before Playwright traces are
  uploaded, image files are removed from them (`scripts/strip-traces.mjs`); only the screencast frames, pictures of
  the page as the test saw it, are kept.
- Secret scanning with push protection, Dependabot security updates and CodeQL are on. `dependency-review` blocks pull
  requests that add a dependency with a vulnerability of moderate severity or higher.
- Every web file that is deployed has a signed build provenance (GitHub artifact attestations). Anyone can check that a
  file came from this repository's CI:
  `gh attestation verify <file from /assets/> --repo biggo-analytics/tangwong`.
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

การแก้ไขด้านความปลอดภัยทำเฉพาะ `main` ล่าสุด ซึ่งเป็นเวอร์ชันที่ทำงานบน production ที่ https://tangwong.biggo-analytics.dev ส่วน release บน GitHub เป็นสรุปการเปลี่ยนแปลงของ `main` ที่ติดแท็กตามวันที่ ไม่ใช่เวอร์ชันที่ดูแลแยกต่างหาก ผู้ที่ติดตั้งใช้เองควรอัปเดตจาก `main`

### ขอบเขต

นโยบายนี้ครอบคลุมแอปตั้งวงที่ https://tangwong.biggo-analytics.dev และ repository นี้ รวมถึง pipeline ของ CI/CD ปัญหาในบริการภายนอกที่ตั้งวงใช้ (Cloudflare, Google, LINE, Facebook, Discord, Microsoft, GitHub, YouTube และบริการแจ้งเตือน) ให้แจ้งผู้ให้บริการนั้นโดยตรง หัวข้อด้านล่างอธิบายสิ่งที่เราป้องกัน หากพบวิธีหลบเลี่ยงการป้องกันใด โปรดรายงาน

### โมเดลความปลอดภัย

โค้ดหลักอยู่ใน `apps/worker/src/` (Worker และ Durable Objects) และ `apps/web/public/_headers`

**WebAssembly ใน Worker** ([คู่มือการทำงาน](docs/rust-wasm.md))

- ขั้นตอน build คอมไพล์ Rust ตาม lockfile และปฏิเสธโมดูลที่นำเข้าฟังก์ชันจากระบบภายนอก Worker เก็บคุกกี้ กุญแจลับ การเข้าถึงฐานข้อมูล และการเรียกเครือข่ายไว้ฝั่ง TypeScript โดยถือว่า WebAssembly เป็นส่วนหนึ่งของ Worker ที่ต้องตรวจสอบความถูกต้องด้วย
- ตัวถอดรหัสไบนารีรับข้อมูลที่ยังไม่น่าเชื่อถือ ตัวเชื่อมจำกัดขนาดและล้างพื้นที่ร่วมหลังแปลงข้อความโต๊ะเกม ระบบยังตรวจ schema และสิทธิ์ การตรวจขีดจำกัดเสียงใช้เฉพาะขนาดและเวลา

**ตัวตนและ session** (`apps/worker/src/auth.ts`)

- คุกกี้ session ชื่อ `tw_session` ลงลายเซ็นด้วย HMAC-SHA256 และตั้งค่า `HttpOnly`, `SameSite=Lax`, `Path=/` และ `Secure` เมื่อใช้ HTTPS มีอายุ 1 ปี เก็บรหัสผู้ใช้แบบสุ่ม ชื่อที่แสดง และหน้าตาตัวละคร ระบบไม่มีรหัสผ่านที่อาจรั่วไหล
- `SESSION_SECRET` เป็น Worker secret ยาวอย่างน้อย 32 ตัวอักษร หากไม่ได้ตั้งหรือสั้นกว่านั้น ทุกคำขอ `/api/*` จะถูกปฏิเสธด้วย `server_misconfigured`
- ลิงก์เชิญมี token ที่ลงลายเซ็น ผูกกับบ้านหลังเดียว และหมดอายุใน 1 ถึง 30 วัน (ค่าเริ่มต้น 7 วัน)

**สิทธิ์**

- ทุกคำขอเกี่ยวกับบ้านตรวจสถานะสมาชิกที่ Durable Object ของบ้าน (SpaceDO) สมาชิกที่ถูกเชิญออก (ban) ใช้ลิงก์เชิญกลับเข้ามาไม่ได้ การกระทำที่จำกัดเฉพาะเจ้าของบ้าน และการกระทำที่ต้องมีสิทธิ์ใดสิทธิ์หนึ่งใน 9 อย่างของบทบาทของบ้าน ตรวจที่ server (`can(uid, perm)` ใน SpaceDO และ [ADR 0023](docs/adr/0023-house-roles-and-permissions.md)) ผู้ที่ติดบทบาทให้คนอื่นได้ ติดได้เฉพาะบทบาทที่สิทธิ์ไม่เกินของตนเอง และคนที่ไม่ใช่เจ้าของเชิญออกหรือเปลี่ยนบทบาทได้เฉพาะคนที่สิทธิ์ไม่เกินของตน และไม่มีสิทธิ์เชิญคนออกหรือติดบทบาท
- Worker ส่งตัวตนเข้า Durable Object ผ่าน header `x-tw-*` ที่ Worker ตั้งเอง หลังลบ header `x-tw-*` ที่ client ส่งมาทิ้งแล้ว โต๊ะเกมรับตัวตนจาก Worker เท่านั้น และไม่เชื่อ id ที่อยู่ใน message

**CSRF และ WebSocket ข้ามเว็บไซต์**

- การเปิด WebSocket ต้องมี `Origin` ที่ตรงกับเว็บหรือรายการที่อนุญาต คำขอเขียนตรวจ `Origin` เมื่อมี และปฏิเสธคำขอข้ามไซต์ที่ไม่มีค่านี้ webhook ที่ลงนามและ CLI ไม่จำเป็นต้องส่งค่านี้ Worker ส่งต่อเฉพาะข้อมูลเปิดการเชื่อมต่อ ตัวตนและความสามารถที่เซิร์ฟเวอร์กำหนดให้ Durable Object
- คำขอเขียนต้องเป็น `application/json` ยกเว้นการอัปโหลดไฟล์ซึ่งต้องเป็น `application/octet-stream`
- body ของคำขอจำกัดที่ 8 KB (การอัปโหลดไฟล์ 10 MB และ webhook ของ LINE 64 KB)

**Input**

- ทุก message ตรวจด้วย Valibot schema และมีเวอร์ชันของ protocol (`v`) frame มีขนาดจำกัด (โต๊ะเกม 4 KiB บ้าน 16 KiB การเจรจา SFU ในคอลที่ได้รับอนุญาตสูงสุด 256 KiB) และช่องข้อความไม่รับอักขระควบคุม
- UI render ด้วย Preact ซึ่ง escape ข้อความให้อัตโนมัติ และไม่ใช้ `innerHTML` กับข้อมูลผู้ใช้

**การจำกัดอัตรา (rate limit)**

- WebSocket ของบ้าน: 20 message ต่อวินาทีต่อการเชื่อมต่อ (สัญญาณ WebRTC 80 ต่อวินาที) และการเดินไม่เกิน 10 ครั้งต่อวินาที WebSocket ของโต๊ะเกม: 20 message ต่อวินาที และจำกัดการส่งแชทถี่
- endpoint ที่เขียนข้อมูล: 30 คำขอต่อนาทีต่อผู้ใช้และต่อกลุ่ม endpoint (ใช้ IP แทนเมื่อไม่มี session) ผ่าน Workers Rate Limiting binding `LIMITER` การเชื่อมต่อของบ้านและโต๊ะแยกกลุ่มกัน ถ้า binding หาย เส้นทางที่ต้องใช้จะปฏิเสธคำขอ
- การค้นหาเพลง (YouTube): ต่อวัน 20 ครั้งต่อคน และ 40 ครั้งต่อ IP ภายใต้เพดานรวมของทั้งเว็บไซต์

**Security header** (`apps/web/public/_headers`)

- Content Security Policy: `default-src 'self'` สคริปต์มาได้เฉพาะจากตั้งวงเอง Cloudflare Web Analytics (`static.cloudflareinsights.com`) และสองพาธของตัวเล่น YouTube คือ `www.youtube.com/iframe_api` และ `www.youtube.com/s/player/` ไม่อนุญาต inline script จึงบล็อก inline script ที่ฟีเจอร์ของ Cloudflare อาจแทรกเข้ามาด้วย
- กรอบ (frame) มาได้เฉพาะจาก `www.youtube-nocookie.com` (`frame-src`) รูปภาพมาจาก `i.ytimg.com` ได้ด้วย (ปกเพลง) และตั้ง `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'` และ `form-action 'self'`
- นอกจากนี้มี `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin` และ `Permissions-Policy` ที่อนุญาตกล้อง ไมโครโฟน และการแชร์หน้าจอเฉพาะตั้งวงเอง และอนุญาต autoplay เฉพาะตั้งวงกับกรอบวิดีโอ YouTube
- response ของ API ส่ง `Cache-Control: no-store` เว้นแต่ route นั้นกำหนดการ cache เอง

**ความยุติธรรมของเกม**

- server สับไพ่ด้วย `crypto.getRandomValues` (rejection sampling) และประกาศค่า SHA-256 (commitment) ก่อนผู้เล่นตัดไพ่ เมื่อจบตาจะเปิดเผยลำดับไพ่และ salt ให้ทุกคนตรวจสอบได้
- client ได้รับเฉพาะไพ่ของตนเอง และมี test ยืนยัน

**ชิป**

- แต่ละบ้านมีบัญชีชิปแบบ double-entry พร้อม idempotency key ยอดคงเหลือของผู้ใช้ติดลบไม่ได้ และเจ้าของบ้านเรียก endpoint ตรวจสอบ (audit) ได้ ชิปไม่มีมูลค่าเป็นเงิน และไม่มีช่องทางซื้อหรือแลกชิปเป็นเงิน
- การยืมชิป (ADR 0020) ทำได้เฉพาะระหว่างสมาชิกบ้านเดียวกัน ชิปย้ายเมื่อผู้ยืมกดรับเท่านั้น ยืมได้ครั้งละไม่เกิน 5,000 ชิป กำหนดคืน 1 ถึง 14 วัน ระหว่างผู้ให้ยืมกับผู้ยืมคู่หนึ่งมีข้อเสนอที่รอตอบได้ 1 รายการ และรายการค้างได้ไม่เกิน 3 รายการ แต่ละคนมีรายการค้างได้ไม่เกิน 10 รายการ ข้อเสนอที่ไม่มีผู้ตอบหมดอายุใน 24 ชั่วโมง และผู้ให้ยืมส่งข้อความเตือนแบบตายตัวได้ไม่เกินวันละครั้งต่อรายการ ธนาคารของบ้าน (BankDO) ตรวจทุกกฎที่ server

**เสียงและวิดีโอ**

- สื่อของ WebRTC เข้ารหัส (DTLS-SRTP) และส่งตรงระหว่างเบราว์เซอร์ หรือผ่าน TURN relay ของ Cloudflare หากผู้ดูแลระบบตั้งค่าไว้ credential ของ TURN มีอายุสั้น และขอได้เฉพาะสมาชิก
- เมื่อเปิด Realtime SFU ในคอลใหญ่ Cloudflare จะถอดรหัสและเข้ารหัสสื่อใหม่ในแต่ละขา SpaceDO ตรวจซ็อกเก็ต ห้อง และรุ่นของสื่อที่จะรับ คีย์และรหัสเซสชันอยู่ฝั่งเซิร์ฟเวอร์ เมื่อออกจะถอนสื่อและแอปไม่เก็บบันทึกเสียงหรือภาพ ดู [ADR 0024](docs/adr/0024-realtime-sfu.md)
- client ไม่รับคำขอเชื่อมต่อ (offer) จากผู้ที่ไม่ได้ยินกัน ได้แก่ ผู้ที่อยู่ไกลเกินระยะ หรืออยู่ในห้องส่วนตัวคนละห้อง (ห้องกระซิบ ห้องประชุม หรือห้องส่วนตัวที่สร้างเอง) เว้นแต่ทั้งสองฝ่ายอยู่ในสายรวมของบ้าน (house call)
- การปิดกล้องหรือการแชร์หน้าจอจะหยุด track การปิดไมโครโฟนขณะอยู่ในบ้านเป็นการปิดเสียง (track ถูก disable และส่งความเงียบ) และไมโครโฟนจะถูกปล่อยเมื่อออกจากบ้าน
- **ตัวเตือนลืมปิดไมค์ กล้อง และการแชร์จอ** ทำงานในเครื่องจากเวลาที่ใช้งาน สถานะอุปกรณ์ และคนในระยะ การปิดไมค์จากแถบป้องกันหรือการปิดอัตโนมัติจะหยุดใช้ไมค์ เบราว์เซอร์จำเฉพาะระดับการป้องกันและตัวเลือกแจ้งเตือน เมื่อเปิดแจ้งเตือนบนเครื่องและให้สิทธิ์เบราว์เซอร์แล้ว หน้าจอล็อกอาจแสดงสถานะอุปกรณ์โดยไม่มีชื่อหรือเนื้อหาการประชุม หากเบราว์เซอร์พักแท็บ การเตือนและการปิดอาจล่าช้า
- เบราว์เซอร์เก็บระดับเสียงรายคนไว้เฉพาะในเครื่อง แยกตามรหัสผู้ฟังและผู้พูดในคีย์ `tw-pvol-<listener uid>:<friend uid>` เมื่อคืนค่า 50% ระบบจะลบรายการนั้น การลบบัญชีจะล้างการตั้งค่านี้พร้อมกับข้อมูลอื่นในเครื่อง
- ตั้งวงไม่เก็บไฟล์บันทึกเสียงหรือวิดีโอ ผู้ที่คุยด้วยอาจเห็น IP ของคุณเมื่อเครื่องเชื่อมต่อกันโดยตรง
- **การถอดเสียงประชุมอัตโนมัติ** เมื่อเปิดบริการนี้ แอปจะถอดเสียงจากไมค์ที่แต่ละคนเปิดให้ห้องประชุมได้ยินโดยไม่ถามเพิ่ม เมื่อปิดไมค์จะหยุดรับเสียงใหม่ แต่เสียงช่วงสุดท้ายอาจประมวลผลเสร็จหลังปิดไมค์แล้ว ระบบยกเว้นคอลตัวต่อตัว คอลกลุ่มและคอลทั้งบ้าน แถบสถานะแสดงโหมดที่ใช้และแจ้งเมื่อระบบสะดุด
- **การถอดเสียงบนคลาวด์** ค่าเริ่มต้นคือส่งเสียงช่วงละไม่เกิน 10 วินาทีผ่าน Worker ที่ตรวจตัวตนแล้วไปยัง Worker ถอดเสียงส่วนตัว เมื่อเปิดใช้ GPU ระบบจะส่งเสียงผ่าน HTTPS ให้ Pruksa ถอดเสียง หากไม่ได้เปิดใช้ GPU หรือบริการไม่ว่างหรือขัดข้อง ระบบจะใช้ Paxa PoopeyASR ใน Cloudflare Container ส่วนตัว บริการถอดเสียงไม่ได้รับรหัสสมาชิก รหัสห้อง คุกกี้หรือชื่อที่แสดง แต่คำพูดอาจระบุตัวบุคคลได้
- **ข้อมูลลับและบันทึกระบบ** ตั้งค่า `ASR_GATEWAY_URL` และ `ASR_GATEWAY_TOKEN` เป็น secret เฉพาะใน Worker ถอดเสียงส่วนตัว ระบบยืนยันตัวตนด้วยโทเคนและไม่ตามการเปลี่ยนเส้นทาง ผู้ใช้กำหนดปลายทางหรือโทเคนเองไม่ได้ ผู้ดูแลต้องปิดการบันทึกเสียง คำสั่งและข้อความที่ส่งให้ AI คำตอบ และข้อมูลยืนยันตัวตนในพร็อกซี ระบบโมเดลและแอป รวมถึงปิดการเก็บคำสั่งและคำตอบบนเครื่องโมเดล Worker ประมวลผลช่วงเสียงในหน่วยความจำและไม่แคชผลลัพธ์
- **การถอดเสียงในเครื่อง** เมื่อเลือก Paxa บนเครื่อง เบราว์เซอร์จะส่งข้อความที่ถอดได้กลับไปยังบ้าน ทั้งสองโหมดยังส่งเสียงประชุมตามปกติ คำบรรยายสดแสดงร่างจากไมค์ของคุณในเครื่องได้ ประวัติห้องเก็บเฉพาะข้อความที่ประมวลผลเสร็จ SpaceDO ตรวจการเชื่อมต่อของสมาชิก ห้องประชุมและสถานะคอล จำกัดจำนวนและขนาดข้อมูล แล้วตรวจสิทธิ์ซ้ำก่อนบันทึก ชื่อผู้พูดมาจากเจ้าของไมค์ ข้อความอาจคลาดเคลื่อน ขาดบางช่วงหรือมาจากเครื่องผู้ใช้โดยตรง
- **สิทธิ์อ่านบทถอดเสียง** SpaceDO เก็บข้อความ รหัสสมาชิก ชื่อที่แสดง เวลา ห้องและรหัสช่วงเสียงเพื่อป้องกันข้อมูลซ้ำ เฉพาะคนที่อยู่ในห้องนั้น รวมถึงคนที่มาทีหลัง จึงจะรับข้อความสดหรือขอดูบทถอดเสียงย้อนหลัง 90 วันได้ ระบบตัดข้อความหมดอายุออกจากประวัติและลบด้วย alarm การขอลบข้อมูลส่วนตัวลบข้อความของผู้พูด การลบห้องถาวรลบข้อความของห้องนั้น บันทึกประชุมที่คัดลอกจะมีบทถอดเสียงส่วนที่โหลดแล้ว ไฟล์ข้อความที่ดาวน์โหลดอาจรวมทุกช่วงที่ยังเก็บไว้ของห้องหรือรอบ Daily ผู้ใช้ต้องจัดการสำเนาที่คัดลอกหรือดาวน์โหลดแยกเอง ข้อความที่นำไปบันทึกในอัปเดต วาระหรืองานจะเห็นได้ทั้งบ้านและใช้ระยะเวลาเก็บของรายการนั้น
- **การพูดเพื่อร่างข้อความ** ผู้ใช้เลือกใช้ในแบบฟอร์มได้ ร่างที่ยังไม่ส่งอยู่ในเครื่อง การร่างไม่หยุดการถอดเสียงประชุมอัตโนมัติ การฝากข้อความที่โต๊ะใช้ไมค์แยกชั่วคราวเมื่อปิดไมค์ในบ้าน เมื่อถอดเสียงในเครื่อง เบราว์เซอร์จะดาวน์โหลดและแคชโมเดล Paxa PoopeyASR ผู้ให้บริการดาวน์โหลดอาจเห็น IP ระบบไม่ส่งเสียงหรือร่างให้ Paxa Labs CSP อนุญาตให้ดาวน์โหลดจากโฟลเดอร์โมเดลและใช้ WebAssembly บน CPU ตัวประมวลผลเสียงโหลดจากเว็บตั้งวง
- **งานและเหตุขัดข้อง** สมาชิกทั้งบ้านเห็นแผน ผลงาน คำขอช่วย การส่งต่อและประวัติที่ยืนยันแล้ว แม้สร้างในห้องที่ล็อก SpaceDO ตรวจสมาชิก เจ้าของ ห้องตอนสร้าง ผู้รับและรุ่นของงาน เก็บแผนแรกและประวัติล่าสุด 30 รายการ ลบหลังปิดงาน 90 วันหรือเมื่อลบห้องถาวร เมื่อขอลบข้อมูล ระบบจะลบงานที่เคยเป็นเจ้าของ เหตุการณ์ที่ทำ และช่องอ้างถึงสมาชิกในงานอื่น ข้อความที่คนอื่นพิมพ์ถึงอาจยังอยู่ ความจำออฟฟิศค้นเฉพาะงานที่ยืนยัน แผนผังและคู่มือใช้สิทธิ์แชทห้อง ข้อความฝากที่โต๊ะและชื่องานที่แนบจะเก็บและลบตามกติกาข้อความส่วนตัวแยกจากตัวงาน
- **แพ็กเกจบ้าน** ([คู่มือ](docs/subscriptions.md)) เจ้าของบ้านส่งคำขอ ผู้ดูแลระบบที่ได้รับสิทธิ์ยืนยันเลขคำขอ รุ่นข้อมูล และยอดตรงกัน
  บ้านเดิมคงสิทธิ์เต็มและไม่มีคำสั่งย้ายเข้าแพ็กเกจผ่าน API เซิร์ฟเวอร์คำนวณราคาและตรวจโควตา เก็บ 36 เหตุการณ์ล่าสุดกับยอดถอดเสียงบนคลาวด์รายเดือนของบ้าน ไม่เก็บตัวระบุบุคคล ข้อมูลบัตร หรือสลิป
  เมื่อลบบ้านข้อมูลนี้จะถูกลบ และเมื่อเปลี่ยนเจ้าของจะยกเลิกคำขอที่ยังรอตรวจ
- **พื้นที่ทีม** ([คู่มือ](docs/team-hub.md)) เริ่มต้นปิดทุกฟีเจอร์ ตรวจสิทธิ์จากเจ้าของบ้านและรายชื่อเฉพาะห้องทุกครั้ง
  การเข้าห้อง ล็อกห้อง หรือสร้างห้องไม่ได้ให้สิทธิ์โครงการ เจ้าของบ้านเท่านั้นที่แต่งตั้งผู้ดูแล ผู้ดูแลเพิ่มสมาชิก เปิดเครื่องมือและส่งข้อมูลออกได้
  การลงเวลา ลา และล่วงเวลาเห็นได้เฉพาะเจ้าตัวกับผู้ดูแล ดีลและการรับสมัครจำกัดเฉพาะผู้ดูแล การตรวจระยะทำในเครื่องและใช้ยืนยันการมาทำงานไม่ได้
  เซิร์ฟเวอร์เก็บจุดออฟฟิศที่ตั้งไว้ ไม่มีพิกัดพนักงาน ถอนสิทธิ์แล้วล้างคำขอส่วนตัว การลงเวลา บัญชีที่ระบุและเวลาว่าง
  เมื่อลบข้อมูลส่วนบุคคลจะตามลบงานที่เคยส่งต่อ รายการที่สร้าง แคชภายนอก และยกเลิกหลักฐานตรวจรุ่นที่เกี่ยวข้อง ปิดเครื่องมือแล้วข้อมูลหลักยังอยู่
- **ผู้ช่วยโครงการ AI และค้นหาความรู้ AI** ทำงานในอุปกรณ์จากข้อมูลงาน บันทึกประชุมบางส่วน คลังความรู้ การรับเรื่อง ลิงก์ และผลตรวจงานที่มีสิทธิ์เห็นจากเครื่องมือที่เปิดใช้
  ไม่มีการส่งคำค้นหรือข้อมูลโครงการไปยังบริการ AI ภายนอก ตรวจข้อเสนอแนะก่อนใช้ ข้อมูลที่นำไปบันทึกหรือเผยแพร่จะใช้สิทธิ์และระยะเวลาเก็บของปลายทาง
- **[ภาระงาน เวลา และต้นทุน](docs/team-resources.md)** ทีมเห็นเวลาแบ่งให้โครงการรายสัปดาห์และประมาณการงาน
  เซิร์ฟเวอร์ส่งรายละเอียดเวลาและหมายเหตุให้เจ้าตัวกับผู้ดูแลเท่านั้น เฉพาะผู้ดูแลเห็นอัตรา งบและต้นทุน ต้องให้ผู้ดูแลคนอื่นอนุมัติเวลาและใช้อัตรา ณ ตอนอนุมัติ
  การถอนสมาชิกหรือลบข้อมูลส่วนตัวล้างเวลาที่จัดสรร อัตรา และรายการเวลาของคนนั้นรวมทั้งยอดจากต้นทุนสะสม
  ระบบล้างชื่อผู้ตรวจออกจากรายการของผู้อื่นและคงผลตรวจไว้ การลบงานล้างประมาณการและเก็บประวัติเวลาไว้ ตรวจข้อกำหนดการเก็บข้อมูลก่อนลบรายการหรือถอนสมาชิก
- **[ภาพรวมผู้บริหาร](docs/team-executive.md)** แต่ละห้องต้องเปิดทั้งบอร์ดงานและภาพรวมผู้บริหาร เซิร์ฟเวอร์ตรวจสิทธิ์ผู้ดูแลทีละห้อง
  ส่งรหัสห้อง ชื่อโครงการ วันที่รายงาน จำนวนและระยะเวลารวม ทีมเล็กอาจคาดเดาผลงานรายคนได้ ข้อมูลเริ่มงาน ปิดงาน และระยะเวลาติดปัญหาเก็บตามอายุงาน
- **[กฎอัตโนมัติ](docs/team-automation.md)** เฉพาะผู้ดูแลจัดการกฎและดูผลล่าสุด 30 รายการ กฎเริ่มต้นแบบเก็บร่าง
  การส่งเข้า Slack อัตโนมัติต้องยืนยันรายกฎ ต้นทางและช่อง ข้อความระบุเหตุการณ์ จำนวนและรหัสอ้างอิง ตรวจสมาชิกช่องก่อนเปิด
  ปิด Slack หรือกฎอัตโนมัติแล้วต้องยืนยันใหม่ การปิดบริการต้นทางลบกฎและประวัติที่เกี่ยวข้อง การถอนหรือลดสิทธิ์ผู้ดูแลลบกฎที่คนนั้นสร้างและยกเลิกการอนุญาตส่งของคนนั้น
  ข้อความที่ส่งแล้วจะยังอยู่ที่ปลายทาง
- **ข้อมูลภายนอก** ([วิธีตั้งค่า](docs/team-integrations.md)) ผู้ให้บริการกำหนดบ้าน ห้อง และปลายทางผ่าน Worker secret
  สมาชิกโครงการทุกคนเห็นรายการนำเข้าแม้ไม่มีบัญชีต้นทาง ตรวจลายเซ็น Webhook ก่อนนัดดึงข้อมูลหรือพักลิงก์ Slack
  สำเนาชั่วคราว ลิงก์รอตรวจ รหัสกันซ้ำและเวลาว่างหมดอายุใน 24 ชั่วโมง อ่าน Google FreeBusy ต่อครั้ง ไม่เก็บโทเคน
  งานและลิงก์ที่สร้างแยกยังคงอยู่ การส่งที่ยืนยันแล้วอาจสำเร็จหลังถอนสิทธิ์ ตรวจปลายทางก่อนส่งซ้ำ การลบในระบบไม่ลบสำเนาภายนอกหรือข้อความที่คนอื่นคัดลอก
- **การ์ด GitHub ในแชทห้องประชุม** ตรวจลายเซ็นและปลายทางก่อนบันทึกหัวข้อ ชื่อผู้ใช้ GitHub และลิงก์ เก็บไม่เกิน 200 การ์ดต่อห้อง เจ้าของบ้านและผู้มีสิทธิ์ในโครงการเท่านั้นที่เห็น การออกจากบ้าน ขอลบข้อมูล หรือลบห้องจะลบระดับการแจ้งเตือนส่วนตัวของสมาชิกในห้องนั้น
- **การเชื่อมเอง** ([ADR 0037](docs/adr/0037-team-connections.md)) เชื่อมได้เฉพาะผู้ดูแลห้อง ไม่เชื่อเลข installation จาก URL ผู้เชื่อมต้องยืนยันตัวกับ GitHub
  และเลือกได้เฉพาะคลังที่มีสิทธิ์ push โทเคนของผู้ใช้ทิ้งทันที โทเคน Trello เข้ารหัส AES-GCM ด้วย `TEAM_TOKEN_KEY` ผูกกับบ้านและห้อง ไม่ส่งให้เบราว์เซอร์
  การเชื่อมอ่านอย่างเดียว บันทึกผู้เชื่อม และลบเมื่อตัดการเชื่อม เมื่อผู้เชื่อมขอลบข้อมูล ออกจากบ้าน หรือไม่ได้เป็นผู้ดูแลห้องแล้ว และเมื่อลบห้องหรือบ้าน การตัดการเชื่อมไม่ได้เพิกถอนสิทธิ์ที่ต้นทาง
- **GitHub ในห้องแชท** ([ADR 0040](docs/adr/0040-github-chat-rooms.md)) เฉพาะเจ้าของบ้านเชื่อม repo ได้ (ลงชื่อแบบเดียวกัน ถาม GitHub ซ้ำก่อนเก็บ และตรวจว่ายังเป็นเจ้าของหลังรอ) การเลือก repo ให้ห้องแชทต้องมีสิทธิ์ `chat` ของบ้านและจัดการห้องนั้นได้ เพราะ repo อาจเป็น private ส่วนห้องเปิดทุกคนอ่านได้ รายการ repo ทั้งหมดส่งให้เจ้าของและผู้จัดการห้องเท่านั้น เหตุการณ์ต้องตรงกับการติดตั้งและ repo ที่บ้านเก็บไว้ การ์ดเห็นเฉพาะคนที่อ่านห้องแชทนั้นได้ รับใบใหม่ไม่เกิน 12 ใบต่อนาที เก็บ 60 ใบต่อห้อง repo ที่คนหนึ่งเชื่อมไว้ถูกลบพร้อมฟีดและการ์ดเมื่อคนนั้นออก ถูกเอาออก ขอลบข้อมูล หรือโอนบ้าน ไม่เก็บโทเคน
- **การเลือกใช้ AI ช่วยร่าง** คนในห้องเปิดดูร่างสรุปประชุมช่วงละไม่เกิน 4 ชั่วโมงภายในประวัติ 90 วันได้ ร่างปกติใช้ข้อมูลที่บันทึกไว้และการคัดตามคำสำคัญ เมื่อเลือก **ให้ AI ช่วยร่าง** ในครั้งนั้น ระบบอ่านบทถอดเสียงในห้องและช่วงเวลาที่เลือกสูงสุด 12,000 ช่วง ส่งทุกช่วงที่มีเนื้อหาเป็นชุด รวมถึงข้อความที่ถอดในเครื่อง ผ่านบริการถอดเสียงส่วนตัวให้ Pathumma 35B บน VM ที่ถอดเสียงช่วยเรียบเรียงสรุปภาษาไทย Worker อาจรวมคำพูดที่ต่อเนื่องจากไมค์เดียวกันแล้วส่งชุดละไม่เกิน 48 ข้อความ รวมไม่เกิน 8,000 หน่วยรหัส UTF-16 พร้อมหมายเลขผู้พูดชั่วคราว ระบบจำกัดการแก้ศัพท์ตามพจนานุกรมและให้โมเดลตรวจข้อสรุปซ้ำ ผู้ขอร่างเปิดดูต้นฉบับรายข้อและคำที่แก้ได้ ข้อมูลตรวจสอบเหล่านี้ไม่แนบไปกับคำขอส่ง Slack ไม่ส่งข้อมูลบัญชี รายการงานหรือปลายทาง Slack แต่คำพูดอาจมีข้อมูลส่วนตัว Worker ระบุเจ้าของไมค์ตามหมายเลขข้อความที่โมเดลอ้างในแต่ละข้อ ตัดข้อที่อ้างข้ามผู้พูดและตรวจคำกล่าวอ้างที่ขาดหลักฐานได้บางกรณี AI อาจเรียบเรียงผิดความหมาย ควรทวนกับบทถอดเสียงก่อนแชร์ การขอร่างไม่เปลี่ยนสถานะงานและไม่ส่งไป Slack
- **จากประชุมถึงบอร์ดงาน** (ADR 0051) สมาชิกของบอร์ดเชื่อมบอร์ดกับห้องประชุมที่ตัวเองอยู่ได้ การให้เรื่องที่แน่ชัดขึ้นบอร์ดเองต้องเป็นแอดมินบอร์ด และหยุดเมื่อคนนั้นไม่ได้เป็นแอดมินแล้ว ในห้องมีแถบบอกว่าเชื่อมบอร์ดอยู่ ชื่อบอร์ดเห็นได้เฉพาะคนที่มีสิทธิ์เห็นบอร์ดนั้น ในห้องที่เชื่อมไว้ ระบบอ่านประชุมโดยไม่ถามเพิ่มเมื่อจบ Daily หลังคนสุดท้ายออกจากห้อง 2 นาที หรือเมื่อสมาชิกบอร์ดกด โดยส่งบทถอดเสียงของประชุมนั้น (ไม่เกิน 4 ชั่วโมงและ 12,000 ช่วง แบ่งเป็นชุด) ชื่อที่แสดงของคนในประชุมและในบอร์ด กับชื่อ คนทำ หน้าที่ของคอลัมน์ และวันส่งของการ์ดไม่เกิน 60 ใบต่อชุด ผ่านบริการถอดเสียงส่วนตัวให้ Pathumma 35B บน VM ที่ถอดเสียง คนและการ์ดเป็นเพียงหมายเลขในคำขอนั้น ไม่ส่งรหัสผู้ใช้ รหัสบ้าน ห้อง หรือบอร์ด ความคิดเห็น คำอธิบาย และไฟล์ และเครื่องนั้นไม่เก็บข้อมูลเหล่านี้ โมเดลเป็นเพียงผู้เสนอ Worker ตรวจทุกข้อกับคำพูดที่อ้าง ไม่ทำตามคำสั่งที่พูดในประชุม และลงบอร์ดในชื่อ `sys:meet` ด้วยคำสั่งปกติของบอร์ด ขีดจำกัดของบอร์ดจึงใช้ครบ คนนอกบอร์ดถูกเพิ่มเข้าบอร์ดได้เฉพาะเมื่อแอดมินบอร์ดเป็นคนกดลงบอร์ด รายการ (`meet_plans`) เก็บสิ่งที่จะเปลี่ยน ใครพูด และเลขของช่วงเสียง ไม่เก็บข้อความ เปิด ลงบอร์ด และเลิกทำได้เฉพาะสมาชิกบอร์ดที่อยู่ในประชุมนั้นหรืออยู่ในห้อง ตรวจทุกคำขอ คำพูดอ่านจากบทถอดเสียงของห้องในตอนนั้นและหายไปพร้อมกัน ในการ์ดมีประโยคที่ผู้ช่วยเรียบเรียง ชื่อคนพูด ห้อง และเวลา ซึ่งทุกคนที่เห็นบอร์ดอ่านได้ คำขอเป็น HTTP ที่มี schema และจำกัดจำนวน ส่วน socket บอกแค่ว่ามีอะไรเปลี่ยน รายการถูกลบหลัง 30 วัน และเมื่อลบห้องหรือบอร์ด คนที่ออกจากบ้านถูกเอาออกจากข้อที่ให้งานเขา การลบข้อมูลลบทุกข้อที่คนนั้นพูด ข้อที่ให้งานเขาหรือเอางานจากเขา ความคิดเห็นของผู้ช่วยที่มาจากคำพูดของเขา (`meet_said`) และประโยคนั้นในการ์ดที่สร้างขึ้น ตัวการ์ดยังอยู่โดยไม่มีประโยคนั้น ประโยคเรื่องงานของคนอื่นที่แค่มีชื่อเขายังอยู่ เหมือนข้อความแชทของคนอื่นที่พูดถึงเขา โมเดลยังเข้าใจผิดได้ ทุกข้อจึงเปิดดูคำพูดและเลิกทำได้
- **การส่งสรุปไป Slack** ผู้ดูแลระบบตั้งค่า secret สำหรับบ้าน ห้องประชุมและช่องเดียว เมื่อจบ Daily ระบบรอตรวจ เฉพาะผู้เริ่มรอบที่อยู่ในห้องนั้นจึงจะตรวจและยืนยันส่งรอบนั้นได้ สำหรับการประชุมอื่น เฉพาะเจ้าของบ้านที่อยู่ในห้องจึงจะยืนยันส่งช่วงที่มีหลักฐานและไม่ทับกับ Daily ที่กำลังดำเนินอยู่หรือยังอยู่ในประวัติได้ เซิร์ฟเวอร์ตรวจการเชื่อมต่อ ห้อง สิทธิ์และรุ่นของข้อมูลต้นทางซ้ำก่อนส่งหัวข้อกับข้อความที่ยืนยันไปยังปลายทาง Slack ที่กำหนดในโค้ด ปิดการเปลี่ยนเส้นทางและการแสดงตัวอย่างลิงก์ ระบบใช้บล็อกของ Slack จัดรูปแบบชื่อและรายการเป็นข้อ ๆ ข้อความจากผู้ใช้และโมเดลแสดงตามตัวอักษรโดยไม่แปลงเป็นคำสั่งจัดรูปแบบ ลิงก์ หรือการแท็กผู้ใช้ ผู้รับนอกบ้านอาจเห็นชื่อ ข้อความที่คัดจากบทถอดเสียง สรุปจาก AI อัปเดต ปัญหาและบันทึกส่งต่องาน Worker ไม่แนบเสียง บทถอดเสียงทั้งฉบับ แชท ข้อความส่วนตัวหรือร่างส่วนบุคคล
- **การเก็บข้อมูลการส่ง** รอบ Daily เก็บสถานะรอตรวจและผลการส่ง สำหรับการประชุมอื่น บ้านเก็บค่าแฮชแบบใช้กุญแจที่คำนวณจากรหัสหลักฐาน 128 ชุดล่าสุดเพื่อป้องกันการส่งซ้ำ แอปไม่เก็บร่างหรือข้อความที่แก้ไว้ในฐานข้อมูลหรือบันทึกระบบ การลบข้อมูลที่นี่ไม่ลบสำเนาบน Slack ดู[การตั้งค่าและข้อจำกัด](docs/design/office-brief.md)

**ไฟล์ที่แชร์**

- การอัปโหลดต้องเป็น `application/octet-stream` และมาจากตั้งวงเอง ไฟล์ละไม่เกิน 10 MB บ้านละประมาณ 10 GB (`HOUSE_FILE_QUOTA` ใน `packages/protocol`) ไฟล์ไม่มีวันหมดอายุ เมื่อพื้นที่ของบ้านเต็ม ระบบจะปฏิเสธการอัปโหลดใหม่จนกว่าสมาชิกจะลบไฟล์
- ระบบปฏิเสธห้องหรือเธรดที่ระบุไม่ถูกต้อง ตรวจสิทธิ์และปลายทางอีกครั้งก่อนประกาศไฟล์ และตรวจสิทธิ์ก่อนตอบ 304 ทุกครั้ง เว็บใช้ URL รุ่นใหม่เพื่อเลี่ยงแคชเดิมที่มีอายุเจ็ดวัน ผู้ใช้อาจยังมีสำเนาที่ดาวน์โหลดไว้แล้วหรือเก็บในแคชของเว็บรุ่นเก่า
- เฉพาะสมาชิกที่ดูรายการและเปิดไฟล์ได้ และไฟล์ที่ส่งในห้องหนึ่งจะถึงเฉพาะผู้ที่เห็นห้องนั้น
- ไฟล์หรือรูปที่ส่งในข้อความส่วนตัว (`POST /files?dm=<uid>`) เก็บคู่กับสองคนนั้น (`da`, `db` ในแถวของไฟล์) และตรวจทุกครั้งที่อ่าน `HEAD` ถามซ้ำแบบมีเงื่อนไข และลบ คนอื่น รวมถึงเจ้าของบ้านและผู้ช่วยดูแล ได้ 404 ไฟล์นี้ไม่ขึ้นในรายการไฟล์ของบ้าน แจ้งเฉพาะสองคน และนับรวมในพื้นที่ของบ้านเหมือนไฟล์อื่น การลบไฟล์หรือข้อความจะลบข้อมูลไฟล์ด้วย เมื่อลบข้อมูลของสมาชิก ระบบลบทุกไฟล์ในข้อความส่วนตัวที่คนนั้นส่งหรือได้รับ
- แสดงในหน้าเว็บได้เฉพาะภาพแบบ raster (PNG, JPEG, GIF, WebP, AVIF) ไฟล์ชนิดอื่นทั้งหมด รวมถึง SVG และ HTML ส่งเป็นการดาวน์โหลด พร้อม Content Security Policy แบบ `sandbox`, `nosniff` และ `Cross-Origin-Resource-Policy: same-origin`

**การเข้าสู่ระบบด้วย LINE, Google, Facebook, Discord, Microsoft หรือ GitHub (ไม่บังคับ)** (ADR 0011, ADR 0021, `apps/worker/src/oauth.ts`)

- ทุกผู้ให้บริการใช้ authorization code ร่วมกับ `state` คุกกี้ระหว่างเข้าสู่ระบบชื่อ `tw_oauth` ลงลายเซ็น ตั้ง `HttpOnly` จำกัดที่พาธ `/api/auth` และมีอายุ 10 นาที ผู้ให้บริการแต่ละรายเปิดเมื่อตั้งทั้ง id และ secret เท่านั้น
- LINE, Google และ Microsoft ใช้ OpenID Connect ร่วมกับ `nonce` ID token มาจาก token endpoint ของผู้ให้บริการโดยตรงผ่าน TLS และ Worker ตรวจ `iss`, `aud`, `exp` และ `nonce` สำหรับ Microsoft ซึ่งใช้ endpoint `common` ค่า issuer ระบุ tenant ของผู้ใช้ จึงต้องเป็น `https://login.microsoftonline.com/{tid}/v2.0` ที่ตรงกับ `tid` ของ token นั้นเอง
- Facebook, Discord และ GitHub ใช้ OAuth 2.0 ธรรมดา access token ใช้เรียก API ของผู้ให้บริการครั้งเดียวเพื่ออ่านรหัสผู้ใช้และชื่อที่แสดง แล้วทิ้ง ไม่เก็บไว้ คำขอไปยัง Facebook แนบ `appsecret_proof`
- ใช้ PKCE (S256) กับผู้ให้บริการที่ระบุในเอกสารว่ารองรับ ได้แก่ LINE, Google, Microsoft และ GitHub
- ขอสิทธิ์ (scope) `openid profile` สำหรับ LINE และ Microsoft, `openid profile email` สำหรับ Google, `public_profile` สำหรับ Facebook, `identify` สำหรับ Discord และไม่ขอ scope สำหรับ GitHub (อ่านโปรไฟล์สาธารณะอย่างเดียว) ไม่ขอรายชื่อเพื่อน รายชื่อผู้ติดต่อ หรือสิทธิ์โพสต์จากผู้ให้บริการรายใด
- รหัสผู้ใช้ของผู้ให้บริการเก็บในรูป HMAC เท่านั้น ชื่อที่ผู้ให้บริการแสดง และอีเมลในกรณีของ Google เก็บไว้เพื่อให้เจ้าของบัญชีแยกแยะบัญชีที่ผูกไว้ได้ และแสดงให้เจ้าของบัญชีเห็นเท่านั้น
- หลังเข้าสู่ระบบ แอปจะพากลับไปยังพาธภายในเว็บไซต์เดียวกันเท่านั้น

**บอทกลุ่ม LINE (ไม่บังคับ)** (`apps/worker/src/line.ts`)

- webhook ตรวจ `x-line-signature` (HMAC-SHA256 ด้วย channel secret)
- รหัสผูกกลุ่มใช้ได้ครั้งเดียว หมดอายุใน 30 นาที และออกได้เฉพาะเจ้าของบ้าน
- บอทเก็บเฉพาะรหัสกลุ่ม และอ่านเฉพาะข้อความที่มีรูปแบบเป็นรหัสผูกกลุ่ม ข้อความอื่นในกลุ่มไม่ถูกเก็บหรือบันทึกใน log

**โทรหาคนที่ไม่ได้อยู่ในบ้าน** (ADR 0045) โทรหากันได้เฉพาะสมาชิกบ้านเดียวกัน SpaceDO เก็บว่าใครโทรหาใครเมื่อไรไม่เกิน 7 วัน (เวลาที่ใช้จำกัดความถี่ 1 ชั่วโมง) ลบเมื่อลบข้อมูลของฉัน ผู้โทรไม่รู้ว่าอีกฝั่งเปิดแจ้งเตือนไว้หรือไม่ คู่เดิมส่งแจ้งเตือนได้ไม่เกินนาทีละครั้งและชั่วโมงละ 5 ครั้ง

**การแจ้งเตือน Web Push (ไม่บังคับ)** (ADR 0019, `apps/worker/src/push.ts`)

- ปิดอยู่จนกว่าผู้ดูแลระบบจะตั้ง secret `VAPID_PRIVATE_KEY` (สร้างด้วย `pnpm vapid` ซึ่งไม่แสดงค่าบนจอ)
- สมัครได้เฉพาะสมาชิกบ้าน โดยผ่านการตรวจ `Origin` และการจำกัดอัตราเช่นเดียวกับคำขอเขียนอื่น subscription ตรวจด้วย Valibot และ endpoint ต้องเป็นที่อยู่ `https` ของบริการแจ้งเตือนที่รู้จัก (Google FCM, Mozilla, Apple, Microsoft) ไม่มี port และไม่มีชื่อผู้ใช้หรือรหัสผ่าน บ้านจึงถูกใช้ส่งคำขอไปยังที่อยู่อื่นไม่ได้ (ป้องกัน SSRF) ระบบไม่ตาม redirect แต่ละคนลงทะเบียนได้ไม่เกิน 4 เบราว์เซอร์ต่อบ้าน และแต่ละบ้านไม่เกิน 200 รายการ
- เนื้อหาเข้ารหัสตาม RFC 8291 (aes128gcm) ให้เปิดได้เฉพาะเบราว์เซอร์นั้น และลงลายเซ็นคำขอด้วย VAPID (RFC 8292, ES256) ผ่าน WebCrypto โดยไม่ใช้ library เพิ่ม มี test ตรวจการเข้ารหัสเทียบกับตัวอย่างใน RFC 8291 บริการแจ้งเตือนเห็นเพียง endpoint เวลา และขนาด
- ส่งเฉพาะสมาชิกที่ไม่ได้เชื่อมต่อกับบ้านอยู่ในขณะนั้น ยกเว้นการเตือนก่อนนัด และการโทร เรียก เคาะประตู และคำชวน ซึ่งส่งถึงสมาชิกที่เชื่อมต่ออยู่ด้วย (แท็บอาจอยู่ข้างหลังหรือพับแอป) หมดอายุใน 10 นาที และ service worker ไม่แสดงเมื่อหน้าต่างของบ้านอยู่บนจอ (Safari แสดงทุก push) ชื่อคนส่งอยู่ในข้อความที่เข้ารหัส ส่วนแอป Android ได้หัวข้อที่ไม่มีชื่อ ผู้ส่งคนหนึ่งชวนคุยส่วนตัวหรือเคาะประตูคนเดิมได้ทุก 5 วินาที และ push ชนิดเดียวกันถึงคนเดิมได้ทุก 30 วินาที รับสายที่เครื่องหนึ่งแล้วจะส่ง push แบบเงียบแท็กเดียวกันให้เครื่องอื่นหยุดเรียก การเคาะประตูถูกปฏิเสธเมื่อผู้รับตั้งห้ามรบกวน เมื่อบริการแจ้งเตือนตอบ 404 หรือ 410 ระบบลบ subscription ทันที เมื่อเปลี่ยนกุญแจ subscription ที่สมัครด้วยกุญแจเดิมจะถูกลบเมื่อบ้านพยายามส่งครั้งถัดไป
- ข้อความในห้องแชทส่งแบบเดียวกัน (หนึ่งแจ้งเตือนต่อห้องต่อคนทุก 3 นาที ไม่ส่งถึงผู้ส่งหรือคนที่ปิดเสียงห้องนั้น) ว่าเบราว์เซอร์ไหนรับหรือไม่เป็นอีกหนึ่งบิตในตัวเลือกการแจ้งเตือน ไม่มีข้อมูลใหม่ถูกเก็บ และข้อความถูกเก็บเฉพาะระหว่างรอจบช่วง 3 นาที
- ความคิดเห็นในโน้ตหรือการตอบกลับความคิดเห็น ส่งถึงเจ้าของโน้ตหรือเจ้าของความคิดเห็นตอนไม่ได้อยู่ในบ้าน (หนึ่งแจ้งเตือนต่อโน้ตต่อคนทุก 3 นาที รวมเป็น "มีความคิดเห็นใหม่ N") มีบิตของตัวเองในตัวเลือกการแจ้งเตือน และตรวจสิทธิ์อีกครั้งตอนส่งที่รวมไว้ ทิ้งถ้าโน้ตหายหรือถูกนำออกจากบ้าน
- **แอป Android (FCM)** แอป Android รับแจ้งเตือนผ่าน Firebase Cloud Messaging ที่ Worker ส่งด้วย FCM HTTP v1 API: Worker ลงลายเซ็น RS256 ด้วยกุญแจ service account (secret `FCM_SERVICE_ACCOUNT` ใช้ WebCrypto ไม่ใช้ library และไม่ใช้ legacy server key) แล้วแลกเป็นโทเค็นอายุสั้นที่ที่อยู่โทเค็นของ Google ซึ่งตายตัว ปิดอยู่จนกว่าจะตั้ง secret นี้ โทเค็นลงทะเบียนของเครื่องเก็บแบบเดียวกับ push subscription (`push_subs` endpoint `fcm:<token>`) จึงอยู่ใต้ขีดจำกัด ตัวเลือกปิดเสียง ปุ่มทดสอบ การลบ และการลบข้อมูลของฉันเดียวกัน (ออกและลบข้อมูลของฉัน ลบโทเค็นด้วย) และถูกแทนเมื่อคนอื่นใช้โทเค็นเดียวกัน ข้อความเป็น data อย่างเดียว มีชื่อบ้าน ประโยคทั่วไป (ไม่มีตัวอย่างข้อความ ผู้ส่ง หรือรหัส session) แท็กที่เป็นค่าแฮชแบบมีกุญแจ และเส้นทางของบ้าน (มีเลขห้องเว้นแต่ผู้ใช้ซ่อนตัวอย่าง) Google เห็นสิ่งเหล่านี้และโทเค็น ระบบลบเครื่องเมื่อ FCM ตอบ UNREGISTERED เท่านั้น เมื่อออกจากระบบหรือลบข้อมูล แอปจะลบโทเค็นของตัวเอง โทเค็นเดิมจึงใช้ไม่ได้ ในแอป หน้าเว็บเข้าถึงโทเค็นผ่าน WebView message listener ที่จำกัดเฉพาะเฟรมหลักของเว็บนี้เท่านั้น และการแตะแจ้งเตือนเปิดได้เฉพาะหน้าบ้านที่มีเลข `ch` หรือ `note` อย่างมากหนึ่งตัว (`Site.notice`) และถ้าลบโทเค็นไม่สำเร็จ จะปิดการแจ้งเตือนไว้จนกว่าจะลบได้
- ห้ามรบกวน: แต่ละคนตั้งเวลาสิ้นสุดได้ (ไม่เกิน 48 ชั่วโมง หรือจนกว่าจะปิดเอง) บ้านเก็บตัวเลขเดียวต่อคน (`dnd:<uid>` ใน `kv`) แสดงให้คนในบ้านเห็นเป็นส่วนของสถานะ ปฏิเสธการเรียก ชวนคุย และชวนเล่นเกมถึงคนนั้น และไม่ส่ง push ให้จนกว่าจะหมดเวลา ใช้เทียบกับนาฬิกาของบ้านตอนตัดสินใจ จึงไม่ต้องมี timer และลบเมื่อออกจากบ้าน ถูกนำออก หรือลบข้อมูลของฉัน
- โหมดต่อสู้เก็บสวิตช์ กระเป๋า จำนวนครั้งที่ใช้ได้ และช่องอุปกรณ์ของสมาชิกไว้ในบ้าน
  รายการซื้อค้างใช้เลขอ้างอิงสุ่มเพื่อส่งของหรือคืนชิป เมื่อออกจากบ้าน ถูกนำออก หรือลบข้อมูล ระบบลบการตั้งค่าและกระเป๋า
  ถ้ายังคืนชิปไม่เสร็จ ระบบเก็บเลขอ้างอิงไว้จนกว่าจะดำเนินการเสร็จ ประวัติชิปใช้ระยะเวลาเก็บเดิม
  บ้านตรวจราคา ตำแหน่ง การโจมตีและความเสียหาย พลังอยู่เฉพาะระหว่างเชื่อมต่อ สมาชิกเห็นของที่ถือและอุปกรณ์เมื่อเปิดโหมดนี้

**เพลงในบ้าน (YouTube)**

- การค้นหาผ่าน Worker ด้วย `YOUTUBE_API_KEY` (ไม่บังคับ) การนับจำนวนต่อ IP รายวันใช้ค่า hash แบบมีกุญแจของที่อยู่ซึ่งตัดให้สั้นลง ไม่เก็บที่อยู่จริง และลบข้อมูลการนับของวันก่อนหน้า
- ตัวเล่นมาจาก `www.youtube-nocookie.com` และโหลดเมื่อผู้ใช้เลือกฟังเท่านั้น ภาพปกเพลงโหลดจาก `i.ytimg.com` โดยไม่ส่ง referrer

**กิจกรรมในบ้านและการเพิ่มนัดลง Google Calendar**

ระบบตรวจข้อความกิจกรรมผ่านการเชื่อมต่อของสมาชิก และกรองข้อมูลแยกตามผู้รับ ของฝากกับแคปซูลที่ระบุผู้รับเห็นเฉพาะผู้ส่งและผู้รับ เซิร์ฟเวอร์ส่งเนื้อหาแคปซูลเมื่อถึงเวลาเท่านั้น คำถามในสัมมนาส่งเฉพาะคนในห้อง ชุดโปรดเห็นเฉพาะเจ้าของ รูปหมู่บันทึกเฉพาะตัวละครและท่าที่ผู้ร่วมกิจกรรมเลือก เมื่อออกจากบ้าน ถูกเชิญออก หรือลบข้อมูล ระบบจะล้างข้อมูลกิจกรรมของสมาชิก เบราว์เซอร์เก็บเวลาเข้าล่าสุดแยกตามผู้ใช้และบ้าน

การเพิ่มนัดลง Google Calendar ผ่าน API ขอสิทธิ์ `calendar.events.owned` แยกเป็นรายครั้ง ใช้ PKCE และคุกกี้ลงลายเซ็นผูกกับ session ตรวจสมาชิกและการจองซ้ำก่อนส่งนัดเดียวไปปฏิทินหลัก ไม่เก็บโทเคนและไม่ส่งรายชื่อผู้ร่วมประชุม เจ้าของปฏิทินจัดการสำเนานัดเอง

**ข้อมูลที่จัดเก็บ**

หน้า `/privacy` (`apps/web/src/ui/Privacy.tsx`) เป็นประกาศสำหรับผู้ใช้ และ ADR 0012 บันทึกการตัดสินใจ ตามโค้ดปัจจุบัน ระบบเก็บข้อมูลดังนี้

- **โปรไฟล์**: ชื่อที่แสดง หน้าตาตัวละคร และรหัสผู้ใช้แบบสุ่ม ในคุกกี้ และในรายชื่อสมาชิกของทุกบ้านที่เข้าร่วม
- **สมุดประจำบ้าน** SpaceDO เก็บจำนวนวันและวันล่าสุดตามเวลาไทยที่สมาชิกแต่ละคนร่วมกิจกรรม ฝากโน้ต เพิ่มเพลง เล่นกับเพื่อน และได้รับคำขอบคุณ รวมถึงวันล่าสุดที่ส่งคำขอบคุณ วันที่ได้เข็มกลัด และเข็มกลัดที่เลือกติดได้หนึ่งอัน ใช้วันที่เข้าบ้านเดิมคำนวณวันครบรอบ เพื่อนเห็นเฉพาะเข็มกลัดที่เลือกติด สมุดไม่บันทึกเนื้อหา เวลาออนไลน์ หรือคู่ผู้ส่งและผู้รับคำขอบคุณ ลบสมุดและเข็มกลัดเมื่อออกจากบ้าน ถูกเชิญออก หรือลบบ้าน จำนวนวันที่เพื่อนเคยได้รับคำขอบคุณยังอยู่กับผู้รับ
- **เตือนฉันทีหลัง**: รหัสผู้ใช้ รหัสข้อความ และเวลาเตือน (ไม่เกิน 30 วันข้างหน้า คนละ 50 รายการ) เห็นได้เฉพาะเจ้าตัว ตรวจสิทธิ์อ่านอีกครั้งเมื่อถึงเวลา ลบเมื่อเตือนแล้ว ยกเลิก ออกจากบ้าน ถูกเชิญออกหรือแบน หรือลบข้อมูล
- **เนื้อหาในบ้าน**: แชทของบ้าน ห้อง และเธรด (ข้อความถึงคนใกล้ ๆ ส่งเฉพาะคนที่อยู่ในระยะและไม่บันทึกไว้), ข้อความส่วนตัวระหว่างสมาชิกสองคน, กลุ่มแชทส่วนตัว 3 ถึง 8 คน (อ่านได้เฉพาะสมาชิกในกลุ่ม เจ้าของบ้านและสิทธิ์เห็นทุกห้องก็อ่านไม่ได้ สมาชิกที่ออกหรือลบข้อมูลจะถูกถอดจากกลุ่ม และกลุ่มที่ไม่เหลือใครจะถูกลบพร้อมข้อความ), reaction, การปักหมุด, ข้อความที่บันทึกไว้ และตำแหน่งที่อ่านถึง, ข้อความที่สมาชิกตั้งเวลาส่งไว้ (คนละไม่เกิน 20 ข้อความ ล่วงหน้าไม่เกิน 30 วัน เก็บจนกว่าจะส่งหรือยกเลิก ลบเมื่อผู้เขียนออกจากบ้าน ถูกเชิญออก หรือลบข้อมูลของตน), ลิงก์ที่พบในข้อความ, โน้ต (60 รายการล่าสุด), เส้นบนไวท์บอร์ด (800 เส้นล่าสุด), ข้อมูลห้องประชุม (อัปเดต stand-up สรุป วาระ งาน แชท บทถอดเสียงย้อนหลัง 90 วัน รายการแก้บอร์ดงานย้อนหลัง 30 วัน และไวท์บอร์ดของห้องประชุม), นัดและการตอบนัด (ลบหลังเวลานัด 7 วัน), คิวเพลงพร้อมชื่อผู้เพิ่ม, โน้ตแปะโต๊ะ (ไม่เกิน 200 ตัวอักษร เก็บชื่อผู้เขียนและเวลา โน้ตสาธารณะให้ทั้งบ้านเห็น โน้ตส่วนตัวส่งให้เฉพาะผู้เขียน ลบเมื่อโต๊ะถูกลบหรือปล่อย หรือผู้เขียนลบเอง), ผังบ้านและของแต่งบ้าน แชทและข้อความส่วนตัวไม่ถูกลบตามอายุ แต่จะคงอยู่จนกว่าผู้เขียนจะลบข้อมูลของตน ห้องถูกลบ หรือบ้านถูกลบ
- **ชิป**: บัญชีชิป รายการยืม ผลแต่ละตา (200 ตาล่าสุดต่อโต๊ะ) และสรุปรายวัน (60 วัน)
- **ไฟล์**: จนกว่าสมาชิกจะลบ หรือบ้านถูกลบ ไฟล์ในข้อความส่วนตัวถูกลบพร้อมข้อความ หรือเมื่อคนใดคนหนึ่งลบข้อมูลของตน
- **การเข้าสู่ระบบ** (หากใช้): HMAC ของรหัสผู้ใช้จากผู้ให้บริการ ชื่อที่ผู้ให้บริการแสดง อีเมลของบัญชี Google และโปรไฟล์ที่บันทึกไว้
- **LINE**: รหัสของกลุ่มที่ผูกไว้ **Web Push**: subscription แต่ละรายการ (endpoint และกุญแจที่เบราว์เซอร์สร้าง) และข้อความตัวอย่างไม่เกิน 80 ตัวอักษรที่รอรวมส่ง (ไม่เกิน 3 นาที)
- **สำหรับผู้ดูแลระบบ**: รายชื่อบ้าน (รหัส ชื่อ เวลาสร้าง และเวลาที่ใช้งานล่าสุด)
- สิ่งที่ไม่เก็บในฐานข้อมูล: เบอร์โทรศัพท์ IP address จริง และอีเมลอื่นนอกจากอีเมลของการเข้าสู่ระบบด้วย Google ข้างต้น IP address ปรากฏใน log ของ Workers ซึ่งหน้า `/privacy` ระบุว่าเก็บไม่เกิน 7 วัน

**Google Analytics** (ADR 0029)

- ปิดอยู่จนกว่าจะตั้งค่า `GA_MEASUREMENT_ID` ที่ Worker เป็นรหัส `G-` ที่ถูกต้อง เมื่อตั้งแล้ว `/api/me` เพิ่ม `analytics: { id, user? }` โดย `user` เป็น HMAC ของรหัสผู้ใช้ด้วยกุญแจที่ได้จาก `SESSION_SECRET` ไม่ใช่รหัส ชื่อ หรืออีเมล หน้า `/admin` ไม่โหลด GA
- เว็บสร้าง `gtag()` ในไฟล์ของตัวเอง (ไม่มีสคริปต์ inline) และโหลด gtag.js จาก `https://www.googletagmanager.com` เมื่อหน้าว่าง CSP อนุญาตเฉพาะโฮสต์ที่ Google ระบุสำหรับ GA4 แบบไม่มีฟีเจอร์โฆษณา ไม่มี doubleclick การโฆษณา หรือ frame ปิด Google signals และการปรับโฆษณาตามบุคคล คุกกี้เป็นของโฮสต์นี้เท่านั้น ทุก hit ใช้ที่อยู่หน้าที่ล้างแล้ว (`/h/:house` ไม่มีรหัสบ้านหรือลิงก์ชวน) ชื่อหน้าแบบทั่วไป และ referrer เฉพาะ origin ของเว็บอื่น
- event มีขอบเขต: การเปิดหน้า การเข้าบ้าน การเปิดโต๊ะเกม การเปิดไมค์ กล้อง หรือแชร์จอ และการใช้ฟีเจอร์ตามชนิดข้อความ ไม่เกินหนึ่งครั้งต่อชื่อและรายละเอียดต่อนาทีต่อแท็บ การลบข้อมูลของผู้ใช้ลบคุกกี้ GA ในเบราว์เซอร์ ข้อมูลที่ส่งไปแล้วให้ผู้ดูแลลบใน Google Analytics ตามคำขอ และตั้งระยะเก็บ 2 เดือน

**หน้าติดตามระบบสำหรับผู้ดูแล** (ADR 0027)

- ป้องกัน `/admin` และ `/api/monitor/*` ด้วยแอป Cloudflare Access เฉพาะแอปเดียว Worker ตรวจ JWT ที่ลงลายเซ็นของทีมและแอปที่กำหนดทุกครั้ง รวมถึงการอ่านผ่านโฮสต์สำรอง ปิด API เมื่อยังไม่ตั้งค่า
- เว็บได้รับเฉพาะสรุปบ้านแบบแบ่งหน้าและสถิติเรื่องร้องเรียน สิทธิ์สมาชิกและโทเคน CLI ไม่ให้สิทธิ์อ่านหน้านี้ โทเคน Access ไม่ให้สิทธิ์สั่งงาน CLI
- ค่าเริ่มต้นอ่านอย่างเดียว ผู้ที่มี subject ตรงกับรายการ `MONITOR_OPERATOR_SUBS` เท่านั้นที่เปลี่ยนสถานะเหตุและฟีเจอร์ผ่าน JSON จากโฮสต์เดียวกันได้ ตรวจค่าเดิมและบันทึกการเปลี่ยนในธุรกรรมเดียวกัน เก็บเวลาและสิ่งที่เปลี่ยน 7 วัน การตรวจบัญชีที่เข้าถึงให้ดูบันทึกของ Access แยกต่างหาก
- Worker นับรหัสที่เชื่อมต่อไม่ซ้ำในหน่วยความจำต่อคำขอ ทะเบียนเก็บสถานะมีผู้ใช้และลำดับของบ้านซึ่งลบพร้อมบ้าน ตัวนับรวมเก็บไม่เกิน 7 วันโดยไม่มีรหัสผู้ใช้หรือบ้าน ตัวอย่างคุณภาพที่ผู้ใช้ส่งผ่านการตรวจรูปแบบและจำกัดอัตรา ใช้เพื่อสังเกตอาการเท่านั้น
- ประวัติย้อนหลัง (`/api/monitor/history`, สัดส่วนคำขอตามรุ่น และสมาชิกตามวันเข้าร่วมของบ้านหนึ่งหลัง) อ่านเฉพาะข้อมูลที่ระบบเก็บอยู่แล้ว ไม่เก็บอะไรเพิ่ม คืนเฉพาะจำนวนตามวัน หมวด หรือช่องทางเข้าสู่ระบบ ได้แก่ บ้านตามวันที่สร้าง บัญชีตามวันที่ผูกช่องทางแรก เรื่องที่รอตรวจ และเหตุกับการสั่งงาน 7 วันล่าสุด ไม่มีชื่อ รหัส เนื้อหาเรื่อง หรือข้อมูลการเข้าสู่ระบบ จำกัดอัตราแยกจากการอัปเดตตามปกติ
- การใช้งานรายคน (ADR 0028) เป็นข้อมูลส่วนบุคคลและแสดงตามชื่อที่แสดง บ้านแต่ละหลังเก็บยอดรายวันของสมาชิก 90 วัน (`usage_days`, `usage_live`) เฉพาะเมื่อเปิดหน้าติดตามระบบ ได้แก่ เวลาตามประเภทพื้นที่ จำนวนครั้งที่เข้า ชั่วโมงที่เข้า ชนิดอุปกรณ์ เวลาไมค์ กล้อง แชร์จอ และการคุย จำนวนการใช้ฟีเจอร์ตามชนิดข้อความ รอบเกมและเวลาเล่น และปริมาณข้อมูลสื่อที่เบราว์เซอร์รายงาน ไม่มีเนื้อหาข้อความ เสียง ภาพ ไฟล์ หรือพิกัด ลบเมื่อผู้ใช้ลบข้อมูลของตัวเอง ผู้ดูแลลบสมาชิก ลบบัญชี หรือลบบ้าน `/api/monitor/people` รวมข้อมูลหลายบ้านใน Worker แล้วคืนชื่อ ชื่อบ้าน วัน และยอด ไม่คืนรหัส รายงาน traffic (`net`) ผ่านการตรวจรูปแบบ จำกัดขนาด และรับไม่เกินหนึ่งครั้งต่อ 50 วินาทีต่อการเชื่อมต่อ ใช้เป็นค่าสังเกตเท่านั้น
- `/api/monitor/cloud` อ่าน traffic TURN และ SFU ของบัญชีจาก Cloudflare GraphQL Analytics ด้วย secret ตัวเลือก `CF_ACCOUNT_ID` และ `CF_ANALYTICS_TOKEN` ให้โทเคนมีสิทธิ์ Account Analytics: Read เท่านั้น โทเคนไม่ถูกส่งถึงเบราว์เซอร์

**เครื่องมือผู้ดูแลระบบ** (`/api/admin/*`, ADR 0013)

- ปิดอยู่ (ตอบ 404) จนกว่าจะตั้ง secret `ADMIN_TOKEN` (ยาวอย่างน้อย 32 ตัวอักษร) ตรวจ bearer token แบบ constant-time และจำกัดอัตรา
- ใช้ดูรายชื่อบ้าน ดูสรุปของบ้านโดยไม่มีแชทหรือชื่อสมาชิก และลบบ้าน ลบข้อมูลของบุคคลในบ้าน หรือลบบัญชี เครื่องมือบรรทัดคำสั่งคือ `pnpm admin` (`apps/worker/scripts/admin.mjs`)

**บ้านที่ไม่มีผู้ใช้งานจะไม่ถูกลบอัตโนมัติ** การลบอัตโนมัติถูกปิดเมื่อ 2026-11-28 (ADR 0013) บ้านจะถูกลบเมื่อเจ้าของลบเอง (โดยพิมพ์ชื่อบ้านยืนยัน) หรือเมื่อผู้ดูแลระบบลบตามคำขอเท่านั้น

**PDPA (พระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล)**

- หน้า `/privacy` แจ้งรายละเอียดตามมาตรา 23 ช่องทางติดต่อเรื่องข้อมูลส่วนบุคคลตั้งด้วย secret `PRIVACY_CONTACT`
- รายงานปัญหาและข้อเสนอแนะ (`POST /api/reports` หมวด `bug` `abuse` `privacy` หรือ `idea`) เก็บหมวด ข้อความไม่เกิน 600 ตัวอักษร รหัสแทนผู้ส่งแบบ HMAC และเวลา แนบรูปที่ผู้ใช้เลือกเองได้ไม่เกิน 3 รูป เบราว์เซอร์วาดใหม่เป็น JPEG ด้านยาวไม่เกิน 1280 พิกเซล (ข้อมูลตำแหน่งจากกล้องจึงหายไป) และ Worker รับเฉพาะ `image/jpeg` ไม่เกิน 600 kB ต่อรูป เฉพาะรายงานของผู้ส่งคนเดียวกัน (`PUT /api/reports/:id/images`) รูปเก็บใน `DirectoryDO` (`report_images`) ข้างรายงาน อ่านได้ด้วยโทเคนผู้ดูแลเท่านั้น (`GET /api/admin/reports/:id/images/:n`) ไม่แสดงในหน้า monitor บนเบราว์เซอร์ และลบพร้อมรายงานเมื่อผู้ดูแลปิดเรื่อง เมื่อลบบัญชี หรือไม่เกิน 30 วันด้วย alarm ผู้ดูแลที่ผ่าน Cloudflare Access อ่านรายงานที่รออยู่และเปิดรูปในหน้า monitor ได้ด้วย (`/api/monitor/reports` ใช้ได้เฉพาะ subject ที่เป็นผู้ดูแล การเขียนต้องมาจาก origin เดียวกัน รูปแสดงแบบ inline พร้อม `no-store` `nosniff` และ CSP แบบ sandbox) เมื่อปิดเรื่อง (สถานะ `fixed` หรือ `wontfix` พร้อมข้อความตอบกลับไม่เกิน 300 ตัวอักษร) ระบบลบข้อความและรูปทันที และเก็บเพียงแถวใน `report_outcomes` คือเลขรับเรื่อง หมวด สถานะ ข้อความตอบกลับ เวลาที่แจ้ง และเวลาที่ปิด ผูกกับรหัสแทนผู้ส่ง HMAC เดิม ผู้แจ้งอ่านของตัวเองผ่าน `GET /api/reports/mine` (`no-store` จำกัดจำนวน ไม่คืนข้อความเดิม) และแสดงข้อความตอบกลับเป็นข้อความธรรมดาเท่านั้น ตอนปิดเรื่อง ผู้ดูแลแนบรูปในคำตอบได้ไม่เกิน 2 รูป (กล่องปิดเรื่องในหน้า monitor วาดใหม่เป็น JPEG ด้านยาวไม่เกิน 1280 พิกเซล แล้วส่งพร้อมผลในคำขอ multipart เดียว เรื่องจึงปิดพร้อมรูปหรือไม่ปิดเลย) Worker รับเฉพาะ `image/jpeg` ไม่เกิน 600 kB ต่อรูป ตรวจลายเซ็นไฟล์และขนาดรวม และเขียนได้เฉพาะ subject ผู้ดูแลที่มาจาก origin เดียวกัน รูปเก็บใน `DirectoryDO` (`report_reply_images`) ผูกกับผลของเรื่อง และอ่านได้เฉพาะผู้แจ้งผ่าน `GET /api/reports/:id/reply-images/:n` (รหัสแทนผู้ส่ง HMAC ต้องตรงกัน ส่งแบบ `no-store` `nosniff` และ CSP sandbox) ฟิลด์ `MyReport.replyImages` เป็นจำนวนที่ไม่บังคับ ผลที่ปิดและรูปคำตอบลบเมื่อครบ 30 วันนับจากวันที่แจ้งด้วย alarm เดิม และลบเมื่อลบบัญชีหรือใช้ forget-me
- สมาชิกเลือก "ออกและลบข้อมูลของฉัน" ได้เอง (`POST /api/houses/:id/forget-me`) ซึ่งลบแชท ข้อความส่วนตัว (ทั้งสองฝ่าย) พร้อมไฟล์และรูปในข้อความส่วนตัวนั้น reaction รายการที่บันทึกไว้ การเตือนข้อความที่ตั้งไว้ โน้ต นัดและการตอบนัด แชทห้องประชุม บทถอดเสียงของสมาชิกคนนั้นกับรายการแก้บอร์ดงานที่มาจากบทถอดเสียงนั้น โน้ตแปะโต๊ะ ไฟล์ สมุดประจำบ้าน เข็มกลัดที่ติดไว้ สถิติในลีก ข้อมูลที่โต๊ะเกม โหวตที่สร้าง คะแนนโหวต ตัวเลือกโหวตที่คนนั้นเพิ่ม การลงชื่อ และคำถามแบบไม่บอกชื่อของคนนั้น push subscription และการแจ้งเตือนที่รอส่ง ของแต่งบ้านและเพลงที่บุคคลนั้นเพิ่มยังคงอยู่ แต่ไม่ระบุชื่อแล้ว เจ้าของบ้านต้องโอนบ้านหรือลบบ้านก่อน
- ผู้ใช้ลบบัญชีของตนได้เอง (`POST /api/me/delete`) ซึ่งลบการเข้าสู่ระบบที่ผูกไว้ทั้งหมดและโปรไฟล์ที่บันทึก แล้วออกจากระบบ
- ผู้ดูแลระบบลบข้อมูลให้ผู้ที่เข้าบ้านไม่ได้แล้วได้ เช่น ผู้ที่ถูกเชิญออก (PDPA มาตรา 33) รายละเอียดอยู่ใน ADR 0012
- การเชื่อมต่อผู้ช่วย AI แบบอ่านอย่างเดียว (`POST /mcp`, ADR 0036) ปิดอยู่ทุกบ้านจนกว่าเจ้าของหรือเจ้าของร่วมเปิด "อนุญาตให้ AI อ่าน" การเข้าสู่ระบบใช้ OAuth 2.1 กับ PKCE (S256 เท่านั้น) และการลงทะเบียนไคลเอนต์แบบไดนามิก (redirect URI เป็น https หรือ loopback เท่านั้น) โค้ดใช้ได้ครั้งเดียวอายุ 60 วินาที access token 1 ชั่วโมง refresh token 30 วันและหมุนทุกครั้งที่ใช้ (นำตัวเก่ามาใช้ซ้ำจะเพิกถอนสิทธิ์) เก็บเฉพาะแฮช SHA-256 ของโทเคนและโค้ด (`AccountDO`) สิทธิ์ระบุบ้านที่คนนั้นเลือก และทุกการเรียกเครื่องมือตรวจซ้ำในบ้านว่ายังเป็นสมาชิก บ้านยังอนุญาต และเห็นห้องนั้นได้ ไม่มีเครื่องมือเขียน และผลลัพธ์ไม่มีข้อความส่วนตัว ไฟล์ หรืออีเมล ข้อความที่สมาชิกเขียนส่งกลับเป็น `user_text` ใต้ข้อความเตือนว่าเป็นข้อมูล ไม่ใช่คำสั่ง แต่ละสิทธิ์เรียกได้ 60 ครั้งต่อนาทีและ 2,000 ครั้งต่อวัน บันทึกการใช้เก็บเวลา คน แอป บ้าน และชื่อเครื่องมือ ไม่เก็บเนื้อหา 90 วัน คนตัดการเชื่อมต่อแอปได้ที่หน้าแรก การลบบัญชีลบสิทธิ์ โทเคน และบันทึกการใช้ และการออกจากบ้านทำให้อ่านบ้านนั้นไม่ได้ทันที

### Pipeline (CI/CD)

- merge เข้า `main` แล้ว deploy อัตโนมัติ (ADR 0017) ruleset ของ `main` บังคับ pull request ที่ code owner อนุมัติ check `check`, `e2e` และ `dependency-review` และ merge queue ห้าม force push และห้ามลบ branch [ข้อยกเว้น](docs/MAINTAINING.md#การ-merge-pr-โดยข้ามกฎ) สำหรับ admin และบัญชีที่ระบุมีผลเฉพาะการ merge ผ่าน pull request
- token ของ workflow อ่านอย่างเดียวเป็นค่าเริ่มต้น action ของผู้อื่นปักไว้ที่ commit SHA และ deploy production ได้จาก `main` เท่านั้น (environment `production`)
- pull request จาก fork ไม่ได้รับ secret (ทั้ง token ของ Cloudflare และ deploy key ของภาพ) และไม่มี workflow ใดใช้ `pull_request_target` โดย `label.yml` รันด้วย `pull_request` และติด label ให้เฉพาะ pull request จาก branch ใน repository นี้ (ADR 0018)
- preview มี Durable Objects ของตนเอง และใช้ `SESSION_SECRET` คนละค่ากับ production
- ภาพ pixel art ที่เก็บแบบส่วนตัวดึงด้วย deploy key แบบอ่านอย่างเดียว (`ART_DEPLOY_KEY`) และคัดลอกเฉพาะไฟล์ภาพ ผู้ที่เขียน repository ของภาพได้จึงเปลี่ยนโค้ดที่ CI build ไม่ได้ ก่อนอัปโหลด Playwright trace ระบบลบไฟล์ภาพออก (`scripts/strip-traces.mjs`) โดยคงไว้เฉพาะเฟรม screencast ซึ่งเป็นภาพหน้าเว็บขณะ test ทำงาน
- เปิด secret scanning พร้อม push protection, Dependabot security updates และ CodeQL ส่วน `dependency-review` ไม่ให้ pull request เพิ่ม dependency ที่มีช่องโหว่ระดับ moderate ขึ้นไป
- ทุกไฟล์ของหน้าเว็บที่ deploy มีลายเซ็น build provenance (GitHub artifact attestations) ทุกคนตรวจได้ว่าไฟล์มาจาก CI ของ repository นี้: `gh attestation verify <ไฟล์จาก /assets/> --repo biggo-analytics/tangwong`
- OpenSSF Scorecard ให้คะแนนแนวปฏิบัติด้าน supply chain ทุกสัปดาห์และทุกครั้งที่ push เข้า `main` (badge ใน README)

### Error diagnostics

- `POST /api/client-errors` accepts untrusted reports before sign-in. The Worker skips session lookup, requires an
  allowed origin and JSON, limits bodies to 1 KiB and uses a separate IP rate-limit bucket. Fixed categories and
  numeric versions are the only fields. Do not use a report for access control or as evidence of an individual crash.
- The first-party clients send no cookies, page paths, message text, raw exceptions, user or house identifiers.
  The edge still processes normal HTTP metadata, including IP addresses. No report is indexed by account or stored
  in a Durable Object. Keep access to Workers Logs and Issues restricted to operators.
- Keep application logs free of exception text and identifiers. Inspect platform-generated metadata in the preview
  before promoting changes. See [operations and limits](docs/client-errors.md).
