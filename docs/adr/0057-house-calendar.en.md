# 0057: One calendar for the house

- Status: Accepted · 2027-01-01 · Changes ADR 0043 on who sees leave · Extended by ADR 0058

[ภาษาไทย](0057-house-calendar.md)

## Context

What has a date lay in many places of a house. Standups and booked rooms were on the page of the meetings, plans to play had
a window of their own, the due dates of cards, sprints and projects were in each board, and leave and holidays in the leave
form. To know what a week held, somebody had to open six windows, and no two people saw the same.

Appointments did not really exist:

- A booking needed a room, and a plan to meet was made for games. Neither could be changed, only deleted and made again.
- Only one thing could repeat, every week, and a single time could not be moved.
- Nobody knew whether a colleague had time or was on leave, short of asking.
- An important date, such as a delivery or a training week, had no place at all.

The aim is a calendar as people know it from Google Calendar, in which everybody in the house sees the same schedule in the
same form and in the same place.

## Decision

### A view of what is there, not a copy

The calendar keeps two things of its own, **appointments** and **important dates**. The rest is read where it lives each time
somebody looks. Who may see it is still decided there, and no second copy can disagree with the first.

| Shown                | Comes from                                                  | Who sees it                                     |
| -------------------- | ----------------------------------------------------------- | ----------------------------------------------- |
| Appointments, dates  | The calendar's own tables, `cal_*`                          | The house, or the people in it only             |
| Meeting rooms        | The time of the daily standup, and booked rooms             | The house                                       |
| Plans to play        | นัดวง                                                        | The house                                       |
| Due tasks            | Cards with a due date, and the checklist items of who looks | Whoever may open that board                     |
| Projects and sprints | The due date of a project, the days of a sprint             | Whoever may open that board or project          |
| Leave                | Approved requests                                           | The house: the name and the word ลา (see below) |
| Holidays             | The company holidays of the leave form                      | The house                                       |

### Appointments and important dates

- **Every member can make one.** Its maker and holders of **ดูแลบอร์ด โน้ต ไฟล์** (`board`) can change and delete it. A house
  needs no new role before it can begin.
- **An appointment has guests**: people picked by name, or the whole house with everybody who joins later. They answer yes,
  maybe or no, for every time or for one. When the day or the time changes the answers go, because it is another question.
- **An important date is for the whole house.** It has no guests and takes nobody's time.
- **It can be for its people only.** Others do not see it, unless it takes a meeting room of the house: then they see that the
  room is taken and nothing else.
- **A meeting room cannot be used twice.** Appointments and the older bookings check each other.

### What repeats is one rule with exceptions

- A rule says every how many days, weeks (on chosen weekdays), months, months on the same weekday, or years, and ends on a day,
  after a number of times, or never.
- **Holidays are part of the rule.** Each item says whether a time on a day off stays, is left out, or moves to the working
  day before or after. When the house changes its holidays or its working days, the item follows by itself.
- Each time is named by the day the rule gives it (`own`), which stays the same when the time is moved. Times that were changed
  or deleted on their own are in `cal_moves`.
- **We ask which times are meant before the form opens** (this one, this and the following, all), since one time has less to
  change. "This and the following" makes two items out of one. A change of the first day or the rule of all of it brings the
  times that were changed on their own back to the rule.

### The same for everybody

There are views by month, week, day and list. Every house begins with the month, and holders of `forms` can choose another
first view for it. Each person can hide some kinds or see only their own, on their device and without a change for anybody
else. All times are Thai time.

### Finding a time

The search goes through the working hours and working days of the house and looks for times in which everybody, and the chosen
room, is free. When there are too few, it offers those that miss the fewest people and names them. Somebody who has not
answered an appointment counts as busy then. Whoever searches sees who is busy, but not the title of an appointment that is
closed to them.

### The house sees leave, as a name and the word ลา

[ADR 0043](0043-leave-requests.en.md) showed leave only to people with a right to it. Whoever makes an appointment has to know
who is away, so the calendar shows the name, the days and the word ลา at first, and **never the type, the reason or the
number**. Holders of `forms` can show the type too, or nothing at all. The leave form says so before a request is sent.

### Telling people

- Guests hear of a new appointment, of another day, time or place, and of a cancellation, in the bell, by push and by e-mail
  (the calendar topic of [ADR 0055](0055-notices-by-email.en.md)). The maker gets the answers in the bell, except for an
  appointment of the whole house, where the list shows them. What is over already is announced to nobody.
- **One reminder** for each item, from its start to a week before. Whole days count from nine in the morning. A reminder that
  is more than an hour late is dropped.
- **A list of the day at 07:30** on working days for those who switch it on, with appointments, due tasks and who is on leave.
  It is off at first.

### Other calendar programs read a secret address

- Each member can make one address for Google Calendar, Apple or Outlook. It holds that person's appointments, tasks and leave,
  and the important dates and holidays of the house, but nobody else's leave. It can be replaced or closed at any time.
- The address holds a random number of 192 bits. Whoever has it can read it, because these programs cannot sign in.
- **It is on the `workers.dev` address of the Worker**, not on the domain of the site. Bot Fight Mode on that domain challenges
  requests from data centres, and Cloudflare's documentation does not say that Google's reader of calendars is exempt. The
  variable `FEED_ORIGIN` sets it.
- One appointment can be downloaded as an `.ics` file or handed to Google's own form.

### Rust and TypeScript

`rust/src/calendar/` has four parts: the days of what repeats (`repeat.rs`), free times and rooms that clash (`free.rs`), the
columns of entries that overlap (`columns.rs`) and the iCalendar text of RFC 5545 (`ics.rs`). The Worker uses three of them. The
browser has a module of its own, `agenda`, of 23 KB, for the columns and for the preview of days in the form.

**There is no TypeScript twin.** A browser that cannot load WebAssembly shows weeks and days as a list, and its form shows no
preview. The rest works. Rights, storage, words, notices and the screens are TypeScript, as [ADR 0034](0034-rust-wasm.en.md)
divides them.

## Alternatives

- **Copy everything into one table.** It reads faster, but every part of the house would have to keep the copy right, and the
  rules about who sees what would be written twice.
- **Write a row for every time of what repeats.** We would have to choose how far ahead, and rewrite them all when a holiday
  changes.
- **Keep it in Google Calendar.** Everybody would need a Google account, the app would need Google's verification, and the
  tasks and the leave of a house would have to go out.
- **Sync both ways with Google.** We would have to keep a lasting token of every person and decide which side is right. An
  address to read from covers most of the need without either.
- **A ready-made calendar library.** Too large for the size budget of the page, and it would not look like the house.
- **A Durable Object of its own.** Every view would still have to ask `SpaceDO`, and a rollback cannot cross a migration.
- **Hide leave at first.** More private, but most houses would never learn that it can be shown, and would go on inviting
  people who are away.

## Consequences

- The tables `cal_*` are made when a house wakes (`calendar-schema.ts`). There is no entry in `MIGRATIONS` and no new Durable
  Object. Old code does not read them, so a rollback works. An open page of an older version ignores the message `cal`, but it
  cannot book a room that an appointment has.
- The menu **นัด** opens the calendar first, then the meetings and the plans to play.
- Limits: 1,000 items of a house that are not over, 300 of one person, 200 single changes of one item, 200 guests, and a look of
  62 days. What has been over for two years is deleted when somebody adds something.
- When a member leaves, what they made stays with the house, except for items that nobody else can see. Erasing a person deletes
  their items too. The privacy page and `SECURITY.md` describe both.
- The addresses for other programs stop when `workers_dev` is switched off or the Worker is renamed.
- Not there yet: other time zones, changing the house from another program, files in an appointment, and more than one personal
  calendar.
