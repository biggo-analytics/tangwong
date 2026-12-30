# ADR 0050: Agile boards: sprints, projects, column purposes and rules

[ภาษาไทย](0050-agile-boards.md)

- Status: Accepted · 2026-12-30 · Extends [ADR 0038](0038-task-boards.en.md) · Extended by [ADR 0051](0051-meeting-to-boards.en.md) and [ADR 0052](0052-mirror-cards.en.md) · Changed 2026-12-31

## Context

The boards of ADR 0038 hold cards well, but a team that runs its work on them still lacked what it knows from Trello and
from agile tools: a board that is ready to use, a goal and an end date for a round of work, points, a view of what is
late, buttons and rules that do the repeated work, and a place above boards for one project. Two promises were also
broken: the reminder and the repeat of a card were stored, and did nothing.

Constraints: a merge is a deployment, so stored boards must stay readable and pages left open must keep working. The
free plan's limits hold. Nothing may run on a tick.

## Decision

### A board starts from a kit, and the first choice is Agile Sprint

`tk.board.add` takes `kit`. A kit is the columns, labels, fields, rules, template cards and one example card of a
ready-made board (`apps/worker/src/task-kits.ts`; the names and colours both sides show are `TK_KIT_INFO` in
`@tangwong/protocol/task-logic`). The kits are Agile Sprint, Kanban, bug tracking, retrospective, roadmap, event, week
and blank. The new-board window opens with Agile Sprint chosen, and an empty house offers it as one button. An old
client sends no kit and gets the board it always got.

### A column has a purpose

`tk_lists.stage` is one of backlog, to do, doing, review, done, or nothing. It is what makes moving a card mean
something, and it is data, not a name, so renaming a column changes nothing:

- a card that enters a `done` column is finished, and one that leaves it is open again;
- on an agile board a card that enters the backlog leaves its sprint, and one that enters a working column joins the
  sprint of the moment. So do the cards that come with a whole column (a copied column, a copied board, a column sent
  to another board), except the finished ones.

A column can also have a limit (a warning, never a refusal: a team that must exceed it should see that it does), a colour
and people who watch it.

### Sprints

`tk_sprints` belongs to a board: name, goal, first and last day, and a state (planned, running, done). One sprint runs
at a time on a board. A card is in at most one sprint and carries points (`pts`, 0–100, halves allowed).

- Starting a sprint can bring cards in. Ending it finishes it, sends what is left to the next sprint or to the backlog,
  can archive what was finished, and stores the numbers of the round (`stat`) so that history does not change when cards
  are edited or deleted later.
- The burndown and the velocity are **computed, not recorded**: `sprintStat` counts finished cards by the day of
  `done_at`, and `velocity` averages the last three rounds. Both are in the protocol package, so the server's stored
  numbers and the client's live chart are the same function. No daily job writes snapshots.

### Projects

A project (`tk_projects`) is a name, a colour, a description and two dates above boards. It grants nothing: who sees a
board is still only the board's own rule, and a project shows each person the boards that person may see.

### Rules (automation)

`tk_rules` holds a trigger and up to eight actions. Triggers: a button on the card, a button on the board, a card added to
or moved to a column, finished, reopened, given a label, given a person, all checklists done, a time before the due date,
and a time of the day, the week or the month. Actions: move, finish, label, assign, set the due date, add a checklist,
comment, archive, add a card, sort a column, clear a column.

- A rule acts in the name `sys:rule`, inside the **same transaction** as what set it off. A failure undoes both.
- A rule never sets off another rule. That is less than Trello offers, and it means that no pair of rules can run for
  ever and that the cost of a message has a ceiling: 8,000 actions. A full board moved at once with four actions for
  every card fits, in less than a second. Beyond that, whoever made the change is told how many cards are left
  (`tk.rule.left`).
- Rules by the clock use the Durable Object's alarm. A house with no such rule is not woken for them. One that fails is
  undone by itself, so the other rules and the reminders of the house still run.
- Only the admins of a board change its rules; every member of the board can press its buttons.

### Reminders and repeats work

The reminder is the number of minutes before the due time, and "none" sends nothing. Finishing a card that repeats
makes the next one with its dates moved on, its checklists unticked and its people kept. A card for the 31st goes back
to the 31st after a shorter month, and one that is finished late never makes a next one that is late already.

### Closing instead of deleting

A board and a project can be closed: off the list, readable, unchangeable and quiet, and opened again by an admin.
Deleting for good stays where it was.

### On the card

Links (up to 20, `http` and `https` only, opened with `noopener noreferrer`), votes, several checklists with order, and
finished time. A link to another card of the same house opens that card.

### A board as a file

Whoever may see a board can take it out as CSV (one row a card) or JSON (everything a new board can be made from), or
print it. A new board can be made from our JSON, from the JSON that Trello exports, or from a CSV
(`apps/worker/src/task-io.ts`, `apps/web/src/ui/tasks/tools/read.ts`).

- The page reads the file on the person's own device and sends only what a board can hold. The Worker checks it against
  a schema and the ordinary limits, and makes the board whole or not at all. Nothing is fetched from anywhere: an
  attachment in Trello becomes a link.
- In a file, people are names and never ids. The person who imports chooses who is who among the members of the house.
  Comments come in under the name of the person who imports, with the first author and the day in the text.
- A cell that a spreadsheet would run as a formula gets a quote mark in front.
- A reminder that was already due does not ring after an import.
- A board has room for 50 columns. Of a file with more, the open ones come first, and the cards of those that do not fit
  go to the last open column. A rule about a column, a label or a person that stays behind does what is left of it, or
  stays behind too. The import window says all of this before the board is made.

### The page

- Cards and columns are carried with pointer events, because HTML drag and drop does not exist for fingers. A mouse
  lifts after a few pixels, a finger after a short press, so a swipe still scrolls. The board shows the card where it
  was dropped until the server answers, and puts it back when the server refuses.
- Trello's keyboard shortcuts work by the place of the key and not its letter, so they work with a Thai layout.
- Z takes back what the person did to cards of the open board (the last 50 things), and Shift + Z does it again. The page
  remembers what a card had and sends an ordinary change of the card, so the server knows nothing of undoing. What a rule
  did because of it stays, with one exception: a card whose tick had sent it to the column for finished work goes back to
  where it lay (`apps/web/src/lib/task-undo.ts`).
- The open card, the calendar with the timeline and the summary, and the seldom used windows are chunks of their own.
  Opening a board downloads only the board.

### Storage and compatibility

Seven tables and eleven columns, added by one step of `MIGRATIONS` that can run twice. New messages and optional fields
only; `PROTOCOL_VERSION` does not change. A page from before this change shows the columns and cards and ignores the rest.
The Durable Object keeps its class, so no `wrangler.jsonc` migration is needed.

## Not done

- Rules that set off rules, rules across boards, and rules that call other systems.
- A refusal when a column is over its limit.
- Sprints shared by several boards. A project shows them side by side instead.
- Power-ups, stickers, a map view and board pictures.

## Consequences

- A board that is moved, finished or planned by a rule shows it in the history as the house's own helper.
- Votes, stars and watched columns are personal: they are erased with the person. Links, projects and rules stay with
  the board and lose the name of the person who made them. See `SECURITY.md` and the privacy page.
- `done_at` of cards that were finished before this change is the day they were last changed, which is the nearest known
  day. The first burndown of an old board can therefore be a little off.

## Changed 2026-12-31

- A project is changed, closed and opened again by its maker, the owner and co-owners of the house, and the admins of a board
  in it that the same person made (of any board in it once the maker has left the house) (`apps/worker/src/task-projects.ts`).
- One person makes at most 10 of the open boards, 20 with the closed ones, and 20 of the projects. Work on boards has a budget
  for each member ([ADR 0054](0054-shares-and-budgets.en.md)).
