# ADR 0038: Task boards (Trello-style) inside the house

[ภาษาไทย](0038-task-boards.md)

- Status: Accepted · 2026-12-25 · Extended by [ADR 0041](0041-task-attachments.en.md) and [ADR 0050](0050-agile-boards.en.md) · Changed 2026-12-31

## Context

Friends and small teams who live in a house want to keep track of work: a board with lists, cards you drag between
lists, checklists, comments and due dates. The preview UI (`feat/task-boards-preview`, mockup tab 17) already shows the
behaviour with fake data. This ADR fixes what the server stores, who can do what, how clients stay in sync, and what
limits and privacy rules apply, so the UI helpers can build on a stable contract.

The notes board (`notes`, permission `board`) and the team hub ([ADR 0031](0031-team-hub.md)) stay as they are. Task
boards are a new feature of `SpaceDO`; they add no Durable Object class and no `wrangler.jsonc` migration.

## Decision

### Entities

| Entity               | Holds                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| board                | name, colour, `vis` (`members` or `house`), `tpl` flag (board template), creator, created/archived time                                        |
| board member         | board, uid, `role` (`admin` or `member`), `watch` (watching the whole board)                                                                   |
| list                 | board, name, fractional `pos`, `collapsed` is client-only, `archived_at`                                                                       |
| card                 | board, list, title, description, fractional `pos`, start/due date and time, reminder, repeat, `done`, cover, `tpl`, `archived_at`, `active_at` |
| card assignee, label | join tables; assignees must be board members; labels belong to the board (id, name, colour)                                                    |
| checklist and item   | card, title, items with `done`, text, **one optional assignee and one optional due date per item**, fractional `pos`                           |
| comment              | card, author, text, optional attachment reference (image), `edited_at`; reactions are `(comment, uid, emoji)` rows                             |
| activity log         | board, card (nullable), actor, `kind`, small JSON of ids and values (never names), time                                                        |
| custom field         | board, name, type `text`/`number`/`date`/`check`/`drop`, options (drop only), `front` (show on the card face), fractional `pos`                |
| field value          | `(card, field)` to a JSON scalar; removed when the field or card is deleted                                                                    |
| watch                | `(card, uid)`; a card also notifies board watchers                                                                                             |

Card order uses **fractional indexes**: `pos` is a base-62 string that sorts as text. The client sends the neighbours it
dropped between (`after`, `before` ids); the Worker computes the key, so two people moving cards at once never
renumber each other's cards. When a key grows past 48 characters the Worker re-spreads that one list in one
transaction and broadcasts the new keys. Lists, checklist items and fields use the same helper.

Templates: a card with `tpl = 1` is hidden from the lists and offered when adding a card (it copies title, description,
labels, checklists, field values and no dates or assignees). A board with `tpl = 1` can be copied with
`tk.board.copy` (lists, labels, fields and template cards, optionally the cards). Copy works across boards the person
can see.

Archive: cards and lists get `archived_at`. An archived list keeps its cards (they are hidden with it). Restore puts an
item back at its old position (or the end if that list is gone). **Permanent delete** removes the row and everything
under it; it is for admins, and for a card's creator within the card's own archive view. Deleting is never a side effect
of anything else except removing a whole board.

### Permissions

- **Who sees a board.** `vis = members`: only its members. Not the owner, not co-owners, not a holder of `seeall` (the
  same rule as private group chats in ADR 0023's appendix: privacy of people's work is not a moderation power).
  `vis = house`: every house member sees it and can join it (`tk.join`) as a `member`. A person who is not a member
  can read it but cannot change it.
- **Who edits.** Members: add, edit, move, archive and restore cards and lists, checklists, labels, field values,
  comment (edit or delete their own), react, watch. Admins also: rename or delete the board, change `vis` and colour,
  add or remove members and set roles, define or delete custom fields, permanently delete archived items, delete any
  comment, mark a board as a template. The creator is the first admin; the last admin cannot leave while members
  remain (the Worker promotes the oldest member instead).
- **House roles.** No new permission in v1. Any house member may create boards (limits below). The house owner and
  co-owners can see and delete `house` boards (so a stray board can be cleaned up) but have no special view into
  `members` boards. A board with no members left is deleted. Leaving, being kicked or forgetting removes a person from
  every board and from assignee and watch lists (what they wrote stays unless they forget themselves, see Privacy). Open question for review: add an eleventh permission `tasks`
  (create boards) if owners want to restrict who may start one; the model above does not need it.
- Every handler checks membership in the Durable Object (the Worker already authenticated the person). Ids in a
  message never grant access: a card id is resolved to its board and checked there.

### Storage

New SQLite tables in `SpaceDO`, all prefixed `tk_` (the name `activity` already belongs to the social feed):
`tk_boards`, `tk_members`, `tk_lists`, `tk_cards`, `tk_card_members`, `tk_card_labels`, `tk_labels`, `tk_checks`,
`tk_items`, `tk_comments`, `tk_reacts`, `tk_log`, `tk_fields`, `tk_values`, `tk_watch`, with indexes on
`(board, archived_at, pos)`, `(card, pos)` and `(due)`. They are created by **one appended entry in `MIGRATIONS`** (never
reordered; idempotent `CREATE TABLE IF NOT EXISTS`). The log is pruned on insert: newest 100 per card, newest 1000 per
board. Deleting a card or board deletes its rows in one transaction; there is no soft delete beyond the archive.

### Sync (protocol, additive only)

All new messages are new `t` values with `v: 1`; `PROTOCOL_VERSION` does not change, old clients ignore them, and every
inbound message has a Valibot schema, a size limit and the existing rate limit.

- Client to server: `tk.boards` (my list), `tk.open {board}` / `tk.close {board}`, `tk.card.open {id}`, and one message
  per change: `tk.board.add|edit|del|copy|join|leave|member`, `tk.list.add|edit|move|archive|restore|del`,
  `tk.card.add|edit|move|copy|archive|restore|del`, `tk.label.add|edit|del`, `tk.check.add|edit|del`,
  `tk.item.add|edit|move|del`, `tk.com.add|edit|del|react`, `tk.field.add|edit|del`, `tk.val.set`, `tk.watch`,
  `tk.archive {board}` (archived items), `tk.search {q?, f?, sort?, dir?, limit?}` (text and/or filters over every board I can
  see: who, label, board, list, due range, has, is, and `not`), `tk.list.copy`, `tk.list.sort`, `tk.list.clear {id, to?}`
  (every card of a list to another list, or to the archive, in one message: one message per card ran into the rate limit and
  lost cards), `tk.items.mine`. `tk.item.add` takes `more`, the other lines of a paste, for the same reason. `tk.card.add` takes
  optional `who`/`due`/`dueTime`, `tk.board.add`/`copy` an optional `ref` echoed in `tk.board.created`, and `tk.card.move` may
  target a list of another board the person is on (labels and field values are dropped; only the card's maker or a board admin
  may do it). Answers: `tk.found`, `tk.myitems`; `tk.card` carries `next` (first open checklist item).
- A new board can include up to four starting column names in `initialLists`. The Worker commits them with the board and confirms `listsCreated` in `tk.board.created`. Both fields are optional. A client that receives no confirmation can still add the columns separately.
- Server to client: `tk.boards {boards}` (summaries: name, colour, counts, my role), `tk.board {board, members, lists,
  cards, labels, fields}` (full snapshot after `tk.open`), then deltas `tk.list`, `tk.card` (a card summary: face data,
  checklist counts, comment count), `tk.gone {kind, id}`, and `tk.detail {card, checks, items, comments, log, values}` for
  clients that opened that card, with its own deltas `tk.d`. Errors are `error` messages with `tk_*` codes.
- **Broadcast only to people who may see the board**: the Durable Object keeps, per socket, the set of boards it opened
  and the card it has open. A change goes to sockets whose person is a member of the board (or the board is `house` and
  they opened it). Removing a member sends `tk.gone` for the board to that person and drops their subscription.
- A reconnecting client sends `tk.open` again and gets a fresh snapshot; there is no replay log.
- Moves are last-writer-wins on the card row; the server rejects a move to a list that was archived or deleted.

### Limits (per house unless noted)

| Limit                          | Value       | Limit                               | Value  |
| ------------------------------ | ----------- | ----------------------------------- | ------ |
| boards per house               | 30          | boards a person creates             | 10     |
| active cards per board         | 2,000       | all cards per house (incl. archive) | 20,000 |
| lists per board                | 50          | labels per board                    | 50     |
| custom fields per board        | 50          | options per dropdown field          | 50     |
| checklists per card            | 20          | items per checklist                 | 100    |
| members per board              | house size  | comments per card                   | 500    |
| comment length                 | 4,000 chars | description length                  | 4,000  |
| title length (board/list/card) | 100/100/200 | field value text                    | 500    |

A refused limit returns `tk_limit`. Comment and description are 4,000 characters because a house frame is at most 16 KiB (Thai is 3 bytes a character), so a longer text could not be sent at all.

### Privacy

Stored and new: who made a board, card, comment and log entry (uid), who is a member, an assignee or a watcher, comment
and description text, due dates, the activity log, and (`tk_former`) the display name a person had when they left. The
log stores ids and values, never display names. The two exits differ, as in chat:

- **Leaving or being removed** (`TaskBoards.leave`): the person is removed from all boards, assignee and watch lists, and
  their notices and notice switches go. What they wrote **stays**, as chat keeps a former member's messages: comments,
  reactions, log entries and the cards they made. Their name at the time is kept in `tk_former`, only while something
  they wrote is left, and the detail message carries it as `former` so the screen can still show it.
- **Forgetting** (PDPA erasure, `eraseContent` then `TaskBoards.erase`, also the operator's erasure of someone already
  removed): comments and reactions are deleted, log entries that name them are deleted, the cards and boards they made
  lose the creator, notices that name them go, and so does their `tk_former` row.

The implementation updates `Privacy.tsx`/`privacy-rows.json`, the forget-me flow with tests, and `SECURITY.md`. Task data
is never in push payloads beyond a short title.

### Attachments

Cards and comments carry an optional `att` list of opaque attachment ids (`^[a-z0-9_-]{8,64}$`) and cards a `cover`
that may name one. The Worker stores and returns the strings and checks only their shape and count (20 per card, 1 per
comment). Upload, access, limits and deletion are in [ADR 0041](0041-task-attachments.en.md); every delete path above
calls `releaseAttachments(ids)`.

### Notifications

Three kinds, all through the existing bell (`activity` table) and Web Push pipeline and the notify settings (one new
setting group "งาน" with a switch per kind, default on, in the same list as the existing kinds):

- `task.assign`: you were added to a card or to a checklist item.
- `task.mention`: `<@uid>` in a comment or description (same token as chat), only for people who can see the board.
- `task.due`: a card or an item you are on is due within 24 hours or late. A single alarm in `SpaceDO` is set for the
  earliest upcoming due time and re-set after each run, like the other alarms; each card and item notifies once per
  due-date value.

Watchers also get `task.update` (comment, move, due change on a watched card), batched like other social notices. Nobody
is notified of their own action.

## Consequences

- No new Durable Object, binding or secret; one migration entry. Rolling back the code leaves the `tk_` tables unused
  and harmless.
- `space-do.ts` grows. The handlers go in a new module (`apps/worker/src/tasks.ts`) that `SpaceDO` calls, so the file
  does not grow by thousands of lines.
- Full snapshot on open is simple and bounded by the card limit (2,000 cards, summaries only).
- Attachments and the UI are separate pieces of work; the server contract above is what they build on.
- Not in v1: automation rules, calendar or timeline views, mirror cards, CSV export (all possible later as new
  messages).

## Changed 2026-12-31

- Everything that was not in v1 exists since 2026-12-30. Rules, the calendar, the timeline and the CSV export are in
  ADR 0050, mirror cards in [ADR 0052](0052-mirror-cards.en.md).
- The limit of 30 boards a house counts open boards only. Closed boards can stay as well, up to 80 boards in all
  (`TK_MAX_BOARDS` and `TK_MAX_BOARDS_ALL` in `packages/protocol/src/tasks.ts`).
- A meeting room that is linked to a board can make and change its cards from the result of a meeting
  ([ADR 0051](0051-meeting-to-boards.en.md)).
