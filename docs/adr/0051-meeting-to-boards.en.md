# ADR 0051: From a meeting to task cards

[ภาษาไทย](0051-meeting-to-boards.md)

- Status: Accepted · 2026-12-30 · Extends [ADR 0050](0050-agile-boards.en.md) · Partially supersedes [ADR 0044](0044-gpu-speech.en.md) and [ADR 0046](0046-speaker-recaps.en.md) · Changed 2026-12-31

## Context

A meeting is transcribed ([ADR 0030](0030-meeting-speech.md)) and can be summed up by speaker (ADR 0046), and there it
stopped: somebody still had to copy who does what, what is finished and what is stuck onto the board. Only action items
typed during the meeting could be sent there. People expect the result of a meeting to be on the board when it ends.

Constraints:

- The model on the GPU host reads Thai speech well, but it sometimes gives work to the wrong person, misses a negation
  or invents a task. A wrong change on a board costs more than a missing one.
- What was said in a room may be read by the people of that meeting. A board has other readers.
- A merge is a deployment, nothing may run on a tick, and the speech service is optional.

## Decision

### A meeting room feeds one board

A member of a board links it to the meeting room they are in (`meet_links`). Two modes:

- **ลงบอร์ดให้เลย** (preselected): what is certain goes to the board at once, the rest waits for a person. Only an admin
  of the board can choose it, and it falls back to asking when that person no longer runs the board.
- **ให้ฉันตรวจก่อน**: everything waits.

People who may not see the board learn only that the room is linked, never the board's name.

### It reads when a meeting ends

A plan starts 45 seconds after a Daily round ends, two minutes after the last person leaves the room, or when a member
presses **อัปเดตบอร์ดจากประชุมนี้**. The wait lets the last clips arrive. It covers the speech since the previous plan, up
to four hours and 12,000 clips, in parts when it is long. The house's one alarm starts it and every step is stored, so a
house that sleeps in between carries on (`apps/worker/src/meet-plan.ts`).

If the assistant is busy or away, the alarm tries again five times within about 45 minutes. After that the page says that
it is not ready and offers to try again. That reads every meeting of the last four hours that could not be read, each as a
plan of its own and never together with the next one, because other people may have been there. There is no result without the
model: keyword matching is good enough for a draft that a person reads, not for changes to a board.

### The model proposes, the Worker decides

`format: "tasks"` is a third answer of the existing private `/summarize` route, so the tunnel and its credentials stay as
they are ([the service](../../apps/asr/README.md)). The model gets numbered passages with speaker numbers, the display names
of the people, and up to 60 cards of the linked board (title, who, purpose of the column, due date). It answers with
changes: a new card, done, progress, stuck, a helper, a new due date, a new person, open again, put away. Each names its
passages. A second pass looks at every change again.

Nothing of that is trusted (`meet-plan-check.ts`, `meet-plan-words.ts`, `meet-plan-date.ts`):

- The passages, people and cards must exist, and the title must be in the cited words.
- Negations, questions, refusals, "almost", other people's words, open calls ("ใครก็ได้") and numbers nobody said are found
  with rules, not with the model.
- The model returns the words for a date as they were spoken. A deterministic parser turns them into a day, and looks in the
  passage itself when they are not there. The day something starts is not the day it is due, and a day that was only
  mentioned does not replace the card's own without a person. Loose words ("the middle of next week") give a fair guess
  that a person looks at, and never choose between days that were named.
- Work that already has a card becomes a change of that card. Two lines about one thing are put together. The day and each
  person then stay as certain as the line that brought them.
- What only people outside the board said waits for a person. Somebody who may not write on it cannot do so by talking.

A line that passes every rule is **certain**. Any other keeps its reasons, and the page shows them. The rules were tuned
until no recorded answer of the model put a wrong line among the certain ones, then measured on meetings they had not
seen ([method and numbers](../../apps/asr/benchmarks/README.md)). The recorded answers are a test of the Worker.

### It works on the board like a member with a name of its own

Lines are applied as `sys:meet` (**ผู้ช่วยประชุม**) through the same operations as a person's (`TaskBoards.act`,
`task-ops.ts`), in one transaction. Sprints, history, notices and push therefore behave as usual. The person who was asked,
or who promised, gets the card, with the due date and a line saying which meeting it came from. Finished work moves to the
done column. Progress and trouble become a comment, trouble also a label, and a helper joins the card. Putting a card away
is always asked. Someone who is not on the board can be added only by its admin.

Every line keeps what it changed. One line or the whole plan can be taken back, and what people changed since stays.

### The words stay with the meeting

A plan can be opened by members of the board who took part in that meeting (in the room after its first words) or are in
the room now. It stores the numbers of
the clips, not their text: the quotes come from the transcript when somebody looks, and are gone when it is. The card gets
only the assistant's own sentence, who said it and when.

Plans are deleted after 30 days. Leaving the house removes a person from the lines that gave them work. **Forget me**
removes every line they said and those that give them work or take it from them, with the assistant's comments that carry
their words (`meet_said`). A sentence about somebody else's work that only mentions their name stays. A plan that is being
read at that moment starts over without their words, and an answer that was on its way is not used. Deleting the room or
the board deletes its links and plans.

### HTTP for the plan, the socket for the news

`POST /api/houses/:id/meet-plan` carries every request, because a plan is larger than a socket frame. The socket only says
that something changed (`mt.plan`). The shapes are an entry point of their own (`@tangwong/protocol/meet-plan`). The strip in
the meeting panel and the window are two chunks outside the shell.

## Not done

- Two rooms feeding one board as one meeting, or one room feeding several boards.
- Acting on commands spoken to the assistant. Speech is only ever evidence.
- Learning from what people correct.
- Synchronising with trello.com. The boards are the house's own.

## Consequences

- ADR 0044 and ADR 0046 said that no draft closes a task and that no work history goes to inference. Both still hold for
  the Slack drafts. In a room that somebody linked, a meeting can now change cards, and display names and the titles of that
  board's cards are sent with the passages.
- A certain line can still be wrong. That is why every line shows its words, says whose name it is under, and can be taken
  back.
- Members of the board who were not in the meeting read the assistant's sentences on the cards. Whoever links a room chooses
  who that is by choosing the board.
- People who share a microphone are credited to its owner, here as in the transcript.
- The gateway on the GPU host must be updated before the first plan. An older one answers that it does not know the format,
  and the page says that the assistant is not ready.

## Changed 2026-12-31

- A plan rests for 30 seconds after ten parts, so that the one model serves other houses too. It ends after 80 parts and says
  that something was not read (`apps/worker/src/meet-plan.ts`).
- What people outside the board said becomes certain only when a member of the board says so too (`meet-plan-check.ts`).
