# 0058: Leave, holidays and the work of teams in the calendar of the house

- Status: Accepted · 2027-01-01 · Extends ADR 0057 · Changes ADR 0031 on who sees leave in a team space

[ภาษาไทย](0058-calendar-leave-teams.md)

## Context

[ADR 0057](0057-house-calendar.en.md) brought what has a date into one calendar. Four things were missing:

- The team space of a meeting room ([ADR 0031](0031-team-hub.md)) has a Trello board, appointments, a content plan, tasks and
  leave of its own. None of it reached the calendar of the house.
- Leave that waits for an answer was not in the calendar, and to ask for leave somebody had to open another window.
- The calendar knew who was on leave and when the house was closed. People walking about in the house did not, unless they
  opened it.
- Annual leave could only be taken in days and half days, although the leave form knew hours already.

## Decision

### The calendar reads the team spaces too

The rule of ADR 0057 holds: everything is read where it lives each time, nothing is copied, and who may see it is still
decided there.

| Shown                             | Comes from                                                  | Who sees it                                                                                    |
| --------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Trello cards                      | The board a room is connected to: its cards with a due date | Whoever may open the team space of that room, and the owner of the house                       |
| A team's appointments and content | The calendar and the content plan of the room               | As with Trello cards                                                                           |
| A team's tasks                    | The tasks of the room that have a day                       | As with Trello cards                                                                           |
| Approved leave of a team space    | The leave of the room                                       | The people of that room, as the house has set it. Whoever is away and the room's admins always |
| Leave that waits                  | The leave form of the house, and the leave of the room      | Whoever asked, and whoever has to answer                                                       |

- The tool has to be switched on in the room, and the plan of the house has to include it.
- A task made from a Trello card is not shown beside that card when both are on the same day.
- The search for a free time counts the appointments and the leave of team spaces. It names an appointment only to people who
  may open that room.
- The address for other calendar programs and the list of the day have the Trello cards and team tasks of that person.

### A Trello board is read again when somebody opens the calendar or comes back to it

A board that a room connected by itself ([ADR 0037](0037-team-connections.en.md)) has no webhook to tell us of a change. So
the house reads it again when somebody opens the calendar or comes back to one that stood open. Whoever moved a card on
Trello sees its new day on their return. What was read less than 15 seconds ago is used as it is, or less than an hour ago
when another calendar program reads its address. The calendar shows what is there and draws it again when the board has come.
A board is never read twice at once, and one that could not be read is tried again after five minutes.

Such a read also sets off the [rules of the room](../team-automation.en.md), like one that follows a webhook. Rules compare
with what was read before, so a change that the calendar saw first would be lost to them. The rules of a board that a room
connected by itself never found anything until now; with this they do.

Of a big board we keep 100 cards, first those that are still due. A card opens on Trello. It cannot be changed from the
calendar, because this kind of connection asks for the right to read and nothing else.

### Asking for leave, and answering, from the calendar

- Pick a day and then **ขอลา**: the form opens with that day. From a stretch of time that was drawn it takes the time as
  well.
- Leave that waits is in the calendar of whoever asked, and under **รอคุณตอบ** of whoever has to approve it. It opens the
  request. Nobody else sees it until it is approved.
- **Annual leave can be taken by the hour**, like sick and personal leave, from 08:00 to 18:00 in half hours. A working day
  has 8 hours, and lunch from 12:00 to 13:00 does not count: leave from 10:00 to 12:00 takes two hours. Houses that exist had
  this switched on once. Whoever manages the form can switch it off, and it stays off.

### Said at the rooms and beside the people

- The house sends **the holidays and who is away**, today and for the seven days after it, to every open page: in the message
  `cal.off`, on connecting and whenever it changes. Everybody gets only what they may see in the calendar. Where the house
  does not show leave, that is their own and the requests they may read.
- **At the rooms** there is a line over the list of rooms, such as "วันนี้วันหยุด · วันขึ้นปีใหม่", and a sign **วันหยุด** or **ลา 2 คน**
  at the meeting rooms, in the list and on the map.
- **Beside the person** it says "ลาวันนี้", "ลาถึง 12:00", "ลาตั้งแต่ 13:00" or "ลา 10:00–12:00": at the name, the private room, the
  desk, in the list of members and in the round of a standup. It goes away by itself when the leave is over.
- On a day that the house does not work nobody is shown as on leave. Everybody is off.
- A sign does not touch the status that somebody set, and forbids nothing. People on leave can come in and be invited as
  always.

### An older page gets only what it knows

The first calendar stopped at a kind of entry that it did not know. So a page names in its question (`also`) what more it can
show, and the house sends those kinds only. An older page sees what it saw before. `cal.off` is a new message, which older
pages pass over.

### Rust and TypeScript

`rust/src/leave/away.rs` works out who is away on which day and from when to when: from whole days, half days, hours, and the
leave of team spaces that runs over days. Times that touch, or that only lunch keeps apart, become one.
`rust/src/calendar/moments.rs` puts the moments of cards and appointments on days in Thai time. Rights, storage, messages and
the screens are TypeScript, as [ADR 0034](0034-rust-wasm.en.md) divides them.

## Alternatives

- **Copy Trello cards onto a board of the house.** Two sets that have to be kept the same. Whoever wants to move to a board
  of the house can import it already.
- **Read the boards every few minutes.** It would wake houses with nobody in them, against the rule that a Durable Object
  works only when something happens.
- **Send leave along with the list of members.** Everybody gets the same list, but not everybody may see the same leave.
- **Work out in the browser who is away.** The rules about working days, lunch and half days would exist twice. The browser
  only compares the times with the clock.
- **Set the status of a person to "on leave".** A status is that person's own, and we would have to remember the old one.
- **Forbid inviting somebody who is on leave.** Sometimes it has to be. The form and the details say so, and that is all.

## Consequences

- There is no new table, no migration and no new Durable Object, so a rollback works. The value `lv:hours` remembers that
  annual leave by the hour was switched on.
- Approved leave of a team space is now seen by the people of that room in the calendar of the house, where the house shows
  leave. Before, only the person and the room's admins saw it. `SECURITY.md` and the privacy page say so.
- The calendar of a task board shows the holidays and the leave of its members.
- What says who is away is a file of its own, `OffDays`, of 1.5 kB. It is fetched only when there is a holiday or somebody on
  leave within these eight days. The size budget of a house went from 742 to 743 KiB.
- Not there yet: moving a due date on Trello from the calendar, holidays for a part of the house, and working days of other
  than eight hours.
