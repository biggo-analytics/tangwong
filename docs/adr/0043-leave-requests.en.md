# ADR 0043: Leave requests (forms) inside the house

[ภาษาไทย](0043-leave-requests.md)

- Status: Accepted · 2026-12-28 · Changed 2026-12-31 and 2027-01-01 · Extended by ADR 0056 · Changed by ADR 0057

## Context

A house that is used as a small office needs a leave form: a person asks for leave, the right people approve it, the
result shows up in the bell and in a chat room, and everyone can see their balance. The design is mockup tab 16
(`mock-out/new-features`). This ADR fixes where the data lives, who the "team lead" is, who may see what, and what is
deferred. It adds no Durable Object class and no `wrangler.jsonc` migration.

What the survey of the house found:

- **Roles** ([ADR 0023](0023-house-roles-and-permissions.md)): ten permissions in `PERMS`, roles made by the owner, a member may hold
  several, permissions are checked in the Worker and again in `SpaceDO.can()`. There is **no team, department or
  "reports to" anywhere** in the house, so a team lead does not exist yet.
- **Bell**: the `activity` table is tied to chat messages (`kind` c/d plus `mid`). Task boards ([ADR 0038](0038-task-boards.md))
  therefore keep their own notice table and `tk.notices` message and use the same Web Push pipeline. Leave does the same.
- **Chat rooms**: a room is a `channels` row. GitHub cards ([ADR 0040](0040-github-chat-rooms.md)) are chat rows from a
  system sender, updated in place, with a separate table that keeps which row belongs to what.

## Decision

### Permissions

Three new house permissions are appended to `PERMS` (tier "ดูแล") and handled by the existing role system: the owner
gives them to roles, and `canGrant` and the co-owner rules apply unchanged. Roles that already exist do not get them, and
the default helper role does not (`DEFAULT_ROLES` lists them out); only the owner has them from the start. Every member may
ask for leave.

| Permission  | Id              | Allows                                                                                                                                                                                                                                                                                                        |
| ----------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| จัดการฟอร์ม   | `forms`         | set leave types, approval steps, leads and the card room. **Not** reading anyone's requests.                                                                                                                                                                                                                  |
| อนุมัติการลา   | `leave.approve` | be named in an approval step. A `role` or `member` step may only name a role or person that holds this permission: the settings list only those, and the Worker checks again when saving and when a request is filed (a holder who lost it is skipped). A lead (`lv_leads`) and the owner approve without it. |
| ดูการลาทั้งหมด | `leave.all`     | the "who is on leave" view of everyone in the house: dates, type, state. **Never reasons.**                                                                                                                                                                                                                   |

The permission to approve is not the permission to see: "waiting for approval" shows only requests that list the person
in the stored approvers.

### Who is the team lead

Nothing in the house models it, so we add the smallest thing: a table **`lv_leads(uid, lead)`**, "my lead", set by a person
with `forms` in a list of members (one lead per member, no cycles, a lead must be a member). Alternatives considered:

1. **`lv_leads` (chosen).** Explicit, easy to explain, works for any house, and a person with no lead simply skips that
   step. A later "team" feature can fill the same table.
2. A role per team ("ทีม A") whose first holder is the lead. Needs a convention nobody enforces and breaks when a person
   is in two teams.
3. Use task-board admins. Boards are about work, not reporting lines; wrong for HR data.

### Approval steps

The house has an ordered list of at most 4 steps; each is `lead` (the requester's lead), `role` (any one holder of a
role, such as HR), `member` (one named person) or `owner`. A request goes through the steps in order and one approval per
step is enough. When a request is filed the Worker **resolves every step to people and stores that list on the request**,
so changing leads later never shows an old request to someone new. A step that resolves to nobody, or only to the
requester, is skipped; a request with no step left is approved by the owner. A leave type set to **"ลาได้เลย"** skips all
steps and is approved at once; the lead still gets a notice.

### Storage

Tables created by `CREATE TABLE IF NOT EXISTS` in a new `leave-schema.ts` that runs when the object wakes, like
`gh_house_repos`, so existing houses get them with no `MIGRATIONS` entry:

| Table        | Holds                                                                                                                                                                                                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lv_types`   | id, name, `days` a year, `mode` (`approve` or `auto`), `advance` days, `hourly` flag, `pos`                                                                                                                                                                                                                               |
| `lv_steps`   | `pos`, `kind`, `ref` (role id or uid)                                                                                                                                                                                                                                                                                     |
| `lv_leads`   | `uid`, `lead`                                                                                                                                                                                                                                                                                                             |
| `lv_reqs`    | id, `uid`, `type`, `from`, `to` (Bangkok dates), `part` (full, first-day afternoon, last-day morning, hours), `t1`, `t2`, `mins` (working minutes, 480 = one day), `reason`, `status` (`wait`, `ok`, `no`, `cancelled`), `step`, `approvers` (JSON of uids per step), `by`, `note`, `at`, `decided_at`, `chat` (card row) |
| `lv_notice`  | `uid`, `kind`, `req`, `actor`, `at`, `read` (newest 100 a person)                                                                                                                                                                                                                                                         |
| kv `lv:room` | the chat room that gets cards, or none                                                                                                                                                                                                                                                                                    |

Days are counted by one pure function in `packages/protocol` that the client previews and the Worker enforces: Monday to
Friday only; by hours 8 hours is one day and 12:00 to 13:00 is not counted; the balance is per leave type and calendar
year (Bangkok). The balance counts approved requests; a waiting request is checked against `days - used - waiting` so two
requests cannot together go over. Limits: 500 requests a person a year, 20 leave types, 20 leads edits a minute.

### Who sees what

One pure function in `packages/protocol`, `leaveView(request, viewer)`, answers `full` (reason included), `summary` (no
reason) or `none`. Both the Worker and the client use it, and a new rule (such as another permission) is one more line there.

| Person                                          | Sees                                                                                |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| the requester                                   | their own requests, with reason, state and note (`full`)                            |
| an approver of a request (from the stored list) | that request with the reason, and the balance of that person for that type (`full`) |
| a lead or approver, "who is on leave"           | dates, type and days of the people whose request they approve (`summary`)           |
| a person with `leave.all`                       | the same for everyone in the house (`summary`)                                      |
| a person with `forms`                           | the settings only: types, steps, leads, room. **No requests.**                      |
| the owner                                       | requests only where they are an approver (as step `owner`), like anyone else        |
| readers of the card room                        | name, type, dates and state; **never the reason**                                   |

Choosing the room is the admin's call: the room's readers learn who is on leave. A private room is the way to limit that,
and the setting says so. Every handler checks in the Durable Object; an id in a message never grants a view.

### Notifications and cards

The bell gets `lv.notices` (new message, old clients ignore it) with the kinds: waiting for you, approved, not approved,
cancelled, and "someone on your team is on leave" (the notice for a "ลาได้เลย" type). Web Push uses the existing pipeline
and each person's notice switches, with batching. One chat card per request in the chosen room, from a system sender,
updated in place when the state changes and deleted when the request is. Nobody is notified of their own action.

### Protocol (additive only)

New client messages `lv.cfg` (types, steps, leads, room; needs `forms`), `lv.new`, `lv.cancel`, `lv.decide`,
`lv.mine`, `lv.inbox`, `lv.team`; new server messages `lv.state`, `lv.req`, `lv.notices`. Each has a Valibot schema, a
size limit and the rate limit. `PROTOCOL_VERSION` does not change.

### Privacy and erasure

Reasons and leave dates are personal data. `Privacy.tsx` and `privacy-rows.json` get a row, and `SECURITY.md` (English and
Thai) a paragraph. When a person leaves, is removed or asks to be forgotten, their requests, notices, lead rows and
cards are deleted; a decision they made on someone else's request stays, shown as a former member. A removed
approver is dropped from the stored lists of waiting requests, and a request left with none goes to the owner.

### UI

A lazy chunk (`LeaveForms`) with its own size budget in `pwa.test.mjs`, outside the player budget like the other tools,
and kept out of `index.html` and `sw.js`. Only a small entry button is in the player bundle. The screens follow the
mockup: ขอลา, คำขอของฉัน, รออนุมัติ, ใครลาบ้าง, กฎวันลา, ผู้อนุมัติ.

### Stages

1. **This stage**: the form (day, half day, hours), my requests, waiting for approval, approve or refuse with a reason,
   cards in the room, bell for approver and requester, basic types and approvers, leads.
2. **Later**: detailed balances and per-person adjustment, company holidays, the monthly "who is on leave" view, CSV.

## Consequences

Houses that never use the form pay for three empty tables. The lead table is a new thing to keep up to date by hand
until a team feature exists. Keeping reasons from the card room and from the "who is on leave" view means a lead has to
open the request to read why. A house owner who is not in the chain cannot read requests; they add themselves as the
`owner` step if they want to. Ten permissions become thirteen, so the role editor grows by three rows.

## Amendment: teams, entry point, one message (before merge)

These points replace the matching ones above.

- **Teams instead of `lv_leads`.** A person with `forms` makes teams (`lv_groups`: name, one head; `lv_group_members`: a
  person is in at most one team). The head must hold `leave.approve`, so "จัดการฟอร์ม" alone never lets someone read
  reasons. A `lead` step means "the head of the requester's team". The head sees and approves only requests from people
  in their own team. If the head loses the permission or leaves, the step is passed over to the next one; after the
  last step the current owner decides. A head's own leave skips the head step (the head is not in their own approval
  list). One team a person and one head a team keep the chain unambiguous. The word "team" in the product already means
  workspaces (TeamHub), so tables and code say `groups`.
- **Only the owner needs no permission.** A step that is not a head, role or named person is the owner's, and means the
  owner at the time of reading, not at filing. Approvers are stored per request together with a mark of which steps need
  `leave.approve`; every read and every decision re-checks it, so a role taken away cuts off at once.
- **Entry point:** a row "ฟอร์มและคำขอ" in the "อื่น ๆ" menu (a red count on that button) and the chat command `/ลา`.
  The bottom dock is untouched.
- **One client message `lv`** with an `op` (`state`, `badge`, `cfg`, `group`, `group.del`, `new`, `cancel`, `decide`,
  `read`) instead of the several messages listed above; server messages are `lv.state`, `lv.badge`, `lv.notices`,
  `lv.card`. The owner holds every permission like any permission, so sees summaries; reasons only when in the chain.
- **Limits:** 500 requests a person a year, 30 waiting at once, a date no later than the end of next year, 30 teams.
  (The "20 lead edits a minute" limit is dropped; the ordinary message rate limit applies.)
- **Budget:** the lazy chunk is at most 24 KiB gzip, outside the player budget.

## Amendment: a team may have several heads (leave-match-mockup)

- **Several heads a team.** A new table `lv_heads(grp, uid)` holds the heads. The `lead` step lists every head of the
  requester's team who is still a member and still holds `leave.approve`; any one of them lets the request through. A
  head who lost the permission or left is dropped from the list; with none left the step is passed over. A head's own
  leave leaves themselves out and goes to the other heads of the team, or past the step when there are none.
- **Storage.** `lv_groups.head` stays as a column and is emptied. When the house wakes, a head kept there is copied
  once into `lv_heads` and the column is cleared, so removing a head later is not undone by the next wake. No
  `MIGRATIONS` entry is needed. Forgetting or removing a person deletes them from `lv_heads`.
- **Protocol (optional fields only).** The `group` action takes `heads` (all of them must hold `leave.approve`, else
  `lv_head`); the older `head` is still accepted and means one head, and `LvGroup` carries `heads` next to `head` (the
  first head) for older clients. The approvers of a request are stored per request as before, so a request already
  waiting keeps the head it was filed with, re-checked on every read.
- **Also in this change:** `LvState.route` (who a request from this person goes to) and `LvReq.left` (what is left of
  the requester's days, for an approver) so the form can name the real approver and the inbox can show the balance.

## Amendment: phase 2

Five pages: the year start, company holidays, a per-person adjustment of days, a CSV export, and a monthly "who is
away" page. The mockup is `mock-out/leave/phase2/index.html` (outside the repository).

- **Holiday CSV import.** Columns date (Gregorian `YYYY-MM-DD` or Buddhist `DD/MM/YYYY`) and name; a heading row is skipped automatically; a preview comes before confirming; a day twice in the file uses the first row; a day that already exists is skipped or has its name updated, as chosen; at most 200 rows. It is read in the browser by `lvParseHolidays`.
- **Holidays.** A new table `lv_holidays(day, name)`. `lvMinutes(span, holidays)` already skips them in `packages/protocol`
  (the Worker and the form will pass the same set), so a holiday is not a working day: it is not counted, and a half day
  is not taken off it. Requests already filed keep the minutes they were filed with.
- **Year start.** One setting per house (`lv:ys`, `01-01` or `10-01`). Balances are computed by year as now; only
  the range of "this year" changes, and it applies from the next period on, never to requests already filed.
- **Carry over.** Off by default; when on, the days left at the end of a period move to the next one, up to a limit the
  manager sets (`lv:carry`, days), from the one period before only (never chained). When a request is filed the Worker also checks that the next period is not overdrawn by days carried into it.
- **Adjustment.** A new table `lv_adj(uid, type, period, days, reason, by, at)`, for people with `forms` only, the reason
  required and shown to the person it concerns. It is personal data, so it is added to `Privacy.tsx`, to the forget-me
  erasure (`gone`) and to `SECURITY.md`.
- **Who is away.** The same visibility function `leaveView` decides: `leave.all` sees everyone, an approver sees the
  people they approve (summary, never the reason). No new permission.
- **CSV.** Built in the Worker for people with `leave.all` and shaped by `leaveView` (so a summary row has no reason, and
  the reason column does not exist); sent as a new message type, never as a link.
- **Decided:** fixed year start per house, not each person's start date (that would
  store the start date of everyone); no carry over at first; start with no holidays and let the manager add them;
  adjustment only by `forms`, with a reason; CSV without reasons, by `leave.all`; approvers see only their own people.
- Everything is additive: new tables in `LEAVE_SCHEMA`, new optional fields and message types, no `MIGRATIONS` entry and
  no `PROTOCOL_VERSION` change.

## Changed 2026-12-31

- The code applies a new year start as soon as it is saved, not from the next period on as phase 2 says. Requests already
  filed keep their dates and minutes, but the days they used are counted in the new period of their first day
  (`yearStart()` in `apps/worker/src/leave.ts` and `lvPeriod()` in `packages/protocol/src/leave.ts`).

## Changed 2027-01-01

[ADR 0056](0056-leave-flow.en.md) adds the history of a request, sending back, changing, stand-ins, reminders, documents and mail.
It changes three rules of this ADR:

- Leave that needs no approval can now be read, with its reason, by the heads of the team, or by the owner when there is no other
  head. Before, they got a notice only.
- What was approved can be cancelled: at once before it begins, and with the word of the last approver afterwards.
- The days that count are chosen by the house (Monday to Friday at first), and a type may count every day of the calendar.

The code also re-checks the permission of an approver when they read a decided request. This ADR asked for that ("every read and
every decision"), but the code did it only while a request waited.

[ADR 0057](0057-house-calendar.en.md) changes who sees that somebody is away: the calendar of the house shows every member the name,
the days and the word ลา. Holders of `forms` can let it name the type too, or show nothing. The reason, the documents and the days
that are left stay with the people who could see them before.
