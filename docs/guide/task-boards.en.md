# Task boards

[ไทย](task-boards.md) · [All guides](README.en.md)

Task boards keep the work of a team inside the house: columns, cards that you carry between them, sprints, a calendar, a
timeline and a summary. Every house has them, on every plan and with nothing for an operator to set up. They work with a
mouse, with a finger and with the keyboard.

The app is in Thai, so this guide gives each label as you see it, with a short explanation.

## Open the boards

- **Open from:** **งาน → งาน** (work, tasks) in the main menu
- **What it does:** See boards, your cards and checklist items, and search cards
- **Who can use it:** Everyone, only boards they may see · every plan

Press **งาน** (tasks) in the main menu of the house. The panel has two tabs: **งาน** holds the task boards of this
guide, and **บอร์ด** holds the sticky notes of the house, which are described in [Talk and chat](talk-and-chat.en.md).

The first page, **บอร์ดงาน**, shows:

- **ติดดาว** (starred), then your projects, then all other boards. A star is yours alone: it puts a board first on your
  own page. Closed boards wait under **ปิดแล้ว** (closed) at the bottom.
- A search box that looks through the cards of every board you can see.
- **การ์ดของฉัน** (my cards), all open cards with your name on them, the nearest due day first.
- **รายการเช็กลิสต์ของฉัน** (my checklist items), single lines of checklists that somebody gave to you. Tick them here.
- **สร้างบอร์ดใหม่** (new board), **สร้างโปรเจกต์** (new project) and **นำเข้า** (import).

## Make the first board

- **Open from:** **งาน → งาน** → **สร้างบอร์ดใหม่** (new board)
- **What it does:** Start from Agile Sprint, Kanban, another template or an import
- **Who can use it:** Every member; the creator administers it · every plan
- **Limits:** 30 open boards per house, 10 per person

A house without boards shows **เริ่มบอร์ดแรกของบ้าน** (start the first board). **สร้างบอร์ด Agile Sprint** makes one in
one press: it is called “งานของทีม” and the whole house sees it. **เลือกแบบอื่น** opens the window with every kind, and
**นำเข้าจาก Trello** goes to the import.

In the window **สร้างบอร์ดใหม่**, give the board a name and choose what it starts from. Agile Sprint is chosen at first.

| Kind                        | Columns                                     | Comes with                                                                                                                                                      |
| --------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Agile Sprint**            | Backlog, Sprint นี้, กำลังทำ, รอตรวจ, เสร็จแล้ว  | A planned sprint, points, a priority field, card buttons, four card templates, a starter card with five steps, a limit of 5 on the columns for doing and review |
| **Kanban**                  | รอทำ, กำลังทำ, รอตรวจ, เสร็จแล้ว               | A limit of 5 on the column for doing                                                                                                                            |
| **ติดตามบั๊ก** (bugs)          | แจ้งเข้ามา, ยืนยันแล้ว, กำลังแก้, รอทดสอบ, ปิดแล้ว   | Severity labels, a field for the version, a bug report template                                                                                                 |
| **ทบทวนงาน (Retro)**        | ไปได้ดี, ควรปรับ, อยากลอง, ตกลงจะทำ            | Labels for the topic; vote on cards to choose what to talk about                                                                                                |
| **แผนงานระยะยาว** (roadmap) | ไอเดีย, ไตรมาสถัดไป, ไตรมาสนี้, กำลังทำ, เสร็จแล้ว | Labels for the kind of work; best seen on the timeline                                                                                                          |
| **จัดงาน / อีเวนต์** (event)   | ต้องเตรียม, กำลังจัดการ, รอยืนยัน, พร้อมแล้ว        | A budget field and a template for finding a supplier                                                                                                            |
| **แผนประจำสัปดาห์** (week)    | สัปดาห์นี้, จันทร์ to ศุกร์, เสร็จแล้ว                | A board button that puts the finished cards away for a new week                                                                                                 |
| **บอร์ดว่าง** (blank)         | None                                        | Nothing                                                                                                                                                         |

Everything a kind brings can be changed or removed later. Below the kinds you can also pick a template board of your
house, or take the frame of any board you can see: **หรือใช้โครงของบอร์ดที่มีอยู่** copies its columns, labels, fields,
rules and template cards, without its other cards.

Before you press **สร้าง** (create), decide who sees the board:

- With **ให้ทุกคนในบ้านเห็นบอร์ดนี้ (แก้ได้เฉพาะคนในบอร์ด)** off, only the people on the board know that it exists. This
  is how the window starts.
- With it on, everybody in the house can read the board, and joins with **เข้าร่วมบอร์ด** to change it.
- **ชวนคนเข้าบอร์ด** puts people on the board at once.

## Who sees a board and who may do what

- **Open from:** The people button and **⋯ → ตั้งค่าบอร์ด** (board settings) on a board
- **What it does:** Decide who is on the board and who sees it
- **Who can use it:** Board admins · house roles do not open boards · every plan

A board has its own people. The roles of the house do not open it: a board for its members only is closed to everybody
else, the owner of the house included.

| What                                                                       | Reader of a house board | Member (**สมาชิก**)  | Board admin (**ผู้ดูแลบอร์ด**) |
| -------------------------------------------------------------------------- | ----------------------- | ------------------- | -------------------------- |
| Read cards, search, star, export                                           | Yes                     | Yes                 | Yes                        |
| Add, change, move and archive cards and columns; labels; sprints; comments | No                      | Yes                 | Yes                        |
| Vote, watch, press card and board buttons                                  | No                      | Yes                 | Yes                        |
| Bring things back from the archive                                         | No                      | Yes                 | Yes                        |
| Move a card to another board, delete an archived card for good             | No                      | Only cards you made | Yes                        |
| People, fields, rules, settings; delete an archived column for good        | No                      | No                  | Yes                        |
| Close, reopen or delete the board                                          | No                      | No                  | Yes                        |

Whoever makes a board is its first admin. A board always has at least one: when the last admin leaves, the member who
has been there longest takes over, and a board without people is deleted. The owner and the co-owners of the house can
also close or delete a board that the whole house sees, so that a stray board can be cleaned up.

Open **⋯ → คนในบอร์ดและเชิญคน** (people and invitations) to add somebody from the house or to change what they may do.
Only members of the house can be on a board.

## Columns and what they are for

- **Open from:** **+ เพิ่มคอลัมน์** (add column) and the **⋯** menu of a column
- **What it does:** Add, move, colour, limit and archive columns
- **Who can use it:** Board members · every plan
- **Limits:** The limit only warns

**+ เพิ่มคอลัมน์** at the right end adds a column. Drag a column by its head to move it. Its **⋯** menu renames, folds,
colours, sorts, copies and moves it, watches it, moves all of its cards, or puts it in the archive. After you archive a
column the message offers **เลิกทำ** (undo).

Two entries of that menu change how the board behaves:

- **ใช้เป็นขั้นตอน** (use as a step) says what the column is for: Backlog, to do, doing, review or done. A card that
  enters a column for done work is ticked as finished, and opens again when it leaves. On a board with sprints, a card
  that goes back to the backlog leaves its sprint, and one that enters a working column joins the current one. Renaming
  a column changes nothing of this.
- **จำนวนสูงสุด** (limit) colours the head of the column when it holds more cards than you agreed. It never refuses a
  card.

## Cards

- **Open from:** Press a card on a board
- **What it does:** Holds the details of a piece of work
- **Who can use it:** Board members edit; others view as allowed · every plan
- **Limits:** 2,000 cards per board

### Add cards

- **Open from:** **+ เพิ่มการ์ด** (add card) under a column
- **What it does:** Add one, several lines, or a mirror from a link
- **Who can use it:** Board members · every plan
- **Limits:** 50 cards at once

Press **+ เพิ่มการ์ด** under a column, type a name and press Enter. The box stays open for the next one.

- Paste several lines to get one card for each line, up to 50 at a time. Tick **รวม … บรรทัดเป็นการ์ดเดียว** to keep
  them in one card.
- Paste the link of another card of this house to show that card here as a [mirror card](#one-card-on-several-boards).
- A card called `---`, with or without words after it, is drawn as a dividing line.
- The button beside **+ เพิ่มการ์ด** makes a card from a template (**สร้างจากเทมเพลต**). Any card becomes a template
  with **⋯ → ทำเป็นเทมเพลต** in its window.

### Inside a card

- **Open from:** Open a card
- **What it does:** Assignees, labels, dates, checklists, files and comments
- **Who can use it:** Board members · every plan
- **Limits:** 2 GB of board files per house

Press a card to open it. Whatever you choose or tick is saved at once.

| Part                                    | What it does                                                                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The circle before the title             | Marks the card as finished or open                                                                                                                                                     |
| **คนรับผิดชอบ** (people)                  | One or more members of the board. **ใส่ชื่อฉัน** adds you                                                                                                                                  |
| **ป้าย** (labels)                        | Make, rename and recolour labels right here. They belong to the board                                                                                                                  |
| **วันที่** (dates)                         | A start day, a due day, a time, a reminder and a repeat                                                                                                                                |
| **แต้ม** and **Sprint**                  | On boards that work in sprints: how big the work is compared with other work, and the round it belongs to                                                                              |
| Fields of the board                     | Text, number, date, tick or a choice from a list. Board admins add them under **⋯ → ฟิลด์ของการ์ด** and choose which show on the front of a card. The kind of a field cannot change later |
| **รายละเอียด** (description)             | A text with headings, lists, links, pictures, code and `@name`. A pasted picture is attached by itself. **บันทึก** saves the text, and so does closing the card; **ยกเลิก** drops it      |
| Checklists                              | Paste lines to get one item each. An item can have its own person and day, and **แยกเป็นการ์ด** turns it into a card. The front of the card shows the next open item                     |
| **แนบลิงก์** (links)                      | Web addresses that start with `http` or `https`. A link to a card of this house opens here                                                                                             |
| **ไฟล์แนบ** (files)                      | Pictures, documents, zip files, MP4 and WebM video. Big photos are made smaller before they are sent. A picture can be the cover                                                       |
| **ปก** (cover)                          | A picture or a colour, over half of the card or all of it                                                                                                                              |
| **โหวต** (vote)                         | One vote for each member. The front shows the count                                                                                                                                    |
| **ความคิดเห็นและความเคลื่อนไหว** (activity) | Comments with `@name`, one picture and emoji reactions, together with the history of the card. You can change your own comments; you or a board admin can delete them                  |

The menu **⋯** of the card watches it (**ติดตามการ์ดนี้**), copies its link (**แชร์ลิงก์**), copies, moves or archives
it, and makes a mirror or a template of it. The link opens for people who are in the house and may see the board. There
are no public links.

**คัดลอก** (copy) asks what goes along. Ticks in checklists are cleared, labels go along only on the same board, and
people and dates stay behind unless you switch them on. **ย้าย** (move) can also send the card to another board. A label
or a field value goes along only when the other board has one of the same name, and people who are not on that board
come off the card.

### Carry cards

- **Open from:** Drag with the mouse, or hold and drag with a finger
- **What it does:** Move cards between columns and positions
- **Who can use it:** Board members · every plan

With a mouse, just drag. With a finger, hold the card for a moment and then drag; a quick swipe still scrolls. At the
edge the board scrolls along. Esc drops the card where it was. When somebody else has the board open, they see the move
at once.

On a phone the board shows one column at a time, with a bar of column names to jump between them.

## Keyboard

- **Open from:** Press **?** on a board for the list
- **What it does:** Work with cards from the keyboard
- **Who can use it:** Anyone with a keyboard · every plan

Point at a card with the mouse, or choose one with the arrow keys, and press a key. The keys work by their place, so a
Thai keyboard layout works too. Press **?** to see this list in the app.

| Key     | Does                            | Key       | Does                                             |
| ------- | ------------------------------- | --------- | ------------------------------------------------ |
| ← → ↑ ↓ | Choose a card                   | X         | Finished, or open again                          |
| Enter   | Open the card                   | S         | Watch the card                                   |
| N       | Add a card in this column       | , and .   | Move to the column on the left or right          |
| E       | Quick edit (**แก้ไขด่วน**)        | C         | Archive the card, or take a mirror off the board |
| T       | Change the name                 | Z         | Undo what you just did to a card                 |
| L       | Labels                          | Shift + Z | Do it again                                      |
| M       | People                          | Q         | Only my work                                     |
| D       | Dates                           | F         | Filter                                           |
| P       | Points                          | Shift + X | Clear the filter                                 |
| Space   | Put yourself on or off the card | /         | Search all boards                                |

The quick edit also opens with a right click, or with the pencil on the card.

## Several boards

- **Open from:** The front page **บอร์ดงาน** (boards)
- **What it does:** Group boards into projects, mirror cards, copy and template
- **Who can use it:** By each board’s rights · every plan

### Projects

- **Open from:** **สร้างโปรเจกต์** (new project) on the boards front page
- **What it does:** Group boards and see progress
- **Who can use it:** Members create; the creator, owner, co-owners and matching board admins edit · every plan
- **Limits:** Grants no extra board access

A project keeps boards together under a name, a colour and two dates, and shows how much of their work is finished. Make
one with **สร้างโปรเจกต์** and add boards with **บอร์ดในโปรเจกต์นี้** or in the settings of a board. A project opens
nothing: each person sees it with only the boards that they may see. Whoever made it can change it, and so can the
owner and co-owners of the house and the admins of a board in it that the same person made. When that person has left the
house, the admins of every board in it can. Deleting a project leaves its boards.

### One card on several boards

- **Open from:** Card **⋯ → ทำการ์ดเงาในอีกที่** (mirror elsewhere)
- **What it does:** Show one card on several boards
- **Who can use it:** Members of the source board edit · every plan

When two teams wait for the same work, do not copy the card. Choose **⋯ → ทำการ์ดเงาในอีกที่** (show it in another
place), then the board, the column and the position. This makes a mirror card:

- It is the same card. A change or a tick on any board shows on all of them.
- It can be changed by members of the board where the card lives. Somebody who only sees that board can show the card
  elsewhere, and cannot change it.
- People who may not see the card's own board see a lock and nothing else, not even the name.
- Moving, archiving or removing a mirror only changes that place. The card itself stays.
- Points, sprints, the summary, search and exports count the card once, on its own board.

A card can be shown in 20 more places. The design is in [ADR 0052](../adr/0052-mirror-cards.en.md).

### Copy, template and close a board

- **Open from:** **⋯ → ตั้งค่าบอร์ด**
- **What it does:** **ทำสำเนา** (copy), **ใช้เป็นเทมเพลต** (use as template), **ปิดบอร์ด** (close) or **ลบถาวร** (delete for good)
- **Who can use it:** Board admins · every plan
- **Limits:** Only closed boards can be deleted

Under **⋯ → ตั้งค่าบอร์ด** (settings), **ทำสำเนา** copies the board as **โครงอย่างเดียว** (the frame only) or
**พร้อมการ์ด** (with its cards, but without people, dates, comments and files). The switch **ใช้เป็นเทมเพลต** offers it
when somebody makes a new board. **ปิดบอร์ด** closes a board: it leaves the list, nobody can change it, and its rules
and reminders stop. Nothing is lost, and **เปิดอีกครั้ง** opens it again. **ลบถาวร** (delete for good) appears only on a
closed board and cannot be undone.

## Sprints

- **Open from:** The switch **ทำงานเป็น Sprint** (work in sprints) in board settings and **วางแผน Sprint** (plan sprint)
- **What it does:** Plan a round, follow points and finish
- **Who can use it:** Board members; admins switch it on · every plan
- **Limits:** One active sprint at a time

A sprint is a short round of work with an aim and an end date. The Agile Sprint board has one ready. Any other board
gets sprints with the switch **ทำงานเป็น Sprint** in its settings. One sprint runs at a time on a board, and the next
ones can be planned beside it.

1. Fill the backlog, the most important work on top. Give cards points if you use them.
2. Press **วางแผน Sprint** on the bar above the board. Write the name and the aim, choose the days (1 to 4 weeks, or
   your own), and tick the cards that go in. The window adds up the points and, once you have finished a sprint,
   compares them with what the team gets done in a round.
3. Press **เริ่ม Sprint**. The chosen cards leave the backlog for the first working column. **บันทึกแผน** saves the plan
   without starting.
4. Work as usual. The bar shows the days that are left, the aim and the progress in points (in cards when nobody uses
   points), with a mark for the time that has gone by. **ทั้งหมด / ใน Sprint / นอก Sprint** chooses which cards you see.
5. Press **จบ Sprint** when the round is over. Choose whether unfinished work goes to the next sprint, which is made for
   you if there is none, or back to the backlog, and whether finished cards go to the archive.

The figures of a finished sprint are kept, so later changes to its cards do not alter them. “How much the team gets
done” is the average of the last three finished sprints.

## Other ways to look at the work

- **Open from:** The view buttons at the top of a board
- **What it does:** Board, table, calendar, timeline or summary
- **Who can use it:** Anyone who sees the board · every plan

Change the view at the top of the board. Your choice is kept for each board on this device, and the filter applies to
every view.

- **บอร์ด** (board): the columns.
- **ตาราง** (table): a line for each card with all fields. Change values in place and press a heading to sort.
- **ปฏิทิน** (calendar): a month or a week. Drag a card to another day, or drag one from **ยังไม่มีวันที่** (no date yet) onto a day.
  Press a day to see its cards or add one. Holidays of the house have their name, and a cup with a number shows how many
  people of the board are on leave, so you see it before you set a date.
- **ไทม์ไลน์** (timeline): bars from the start day to the due day, grouped by column, person or label, at the scale of a
  week, a month or a quarter. Drag a bar to move it, or its end to make it longer or shorter.
- **สรุป** (summary): what is open, finished, late and due within 7 days; open work by column, person and label; the
  late cards by name. On a board with sprints it also shows how much is left against the plan, and how much the team
  finished in each round. Other boards show what was finished in each of the last 8 weeks. **ดูเป็นตาราง** gives the
  numbers of a chart.

In the calendar and the timeline, the arrow keys move the chosen card by a day, and Shift with an arrow key moves only
its end.

## Find work

- **Open from:** **งานของฉัน** (my work), **ตัวกรอง** (filter) and the search box
- **What it does:** Filter and search cards
- **Who can use it:** Anyone who sees the board · every plan
- **Limits:** Closed boards are not searched

**งานของฉัน** (Q) shows only your cards on this board. **ตัวกรอง** (F) narrows the board by words, people, labels, due
day, status and how recently a card moved.

The search box looks through all boards that you can see, closed ones left out. Type words, or use these:

| Type                                                                  | Finds                                                                                   |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `@name`, `@ฉัน`                                                        | Cards of that person, or yours                                                          |
| `#label` or `label:label`                                             | Cards with that label                                                                   |
| `board:name`, `list:name`                                             | Cards on that board, or in a column of that name                                        |
| `due:today`, `tomorrow`, `week`, `month`, `late`, `none`              | By due day: `week` is the next 7 days and `month` the next 31                           |
| `due:2027-01-08`, `due:<2027-01-08`, `due:>=2027-01-08`               | On, before or from a day                                                                |
| `has:desc`, `due`, `who`, `label`, `check`, `comment`, `cover`, `att` | Cards that have a description, a due day, people, files (`att`) and so on               |
| `is:open`, `done`, `archived`, `template`, `watching`, `overdue`      | By state. Archived cards and templates appear only when you ask for them                |
| `sort:due`, `title`, `created`, `active`                              | Puts the results in order. A `-` before the word turns the order round                  |
| A `-` in front, such as `-@name` or `-is:done`                        | Leaves those cards out. It works before the words of this table, not before plain words |

Put quotes around a name with spaces: `list:"Sprint นี้"`. Thai words work as well, such as `due:วันนี้`, `is:ค้าง` or
`has:เช็กลิสต์`. Four ready-made searches stand above the results.

## Rules and buttons that do the repeated work

- **Open from:** **⋯ → คำสั่งอัตโนมัติ** (automation)
- **What it does:** Rules and buttons that act on cards
- **Who can use it:** Board admins create; members press the buttons · every plan
- **Limits:** Up to 8 actions per rule

Open **⋯ → คำสั่งอัตโนมัติ** (rules). Board admins press **สร้างคำสั่ง**, or add one of the suggestions under
**แนะนำสำหรับบอร์ดนี้**. Everybody on the board can read the rules and press the buttons.

A rule has one start and up to 8 steps, in order.

- **It starts** when something happens to a card (moved into a column, new, finished, reopened, all checklists ticked,
  given a label, given a person, near or past its due day), at a time (every day, some weekdays, or a day of the month,
  Bangkok time), or when somebody presses a button, on every card or on the board.
- **It can** move the card, tick or untick it, add or remove a person or a label, set or clear the due day, add a
  checklist, write a comment, or archive the card. Rules by the clock and board buttons work on the board instead: add a
  card, sort a column, or move or archive all cards of a column.

What a rule did appears in the history as **ระบบอัตโนมัติ**. A rule never starts another rule, so two rules cannot chase
each other. When so many cards change at once that the rules cannot reach all of them, a message says how many are left.

## Reminders, repeats and notices

- **Open from:** The date panel of a card, and **ติดตามการ์ดนี้** (watch this card)
- **What it does:** Reminders before due, repeating cards and watching
- **Who can use it:** Members set them; assignees and watchers are told · every plan

<!-- -->

- **Reminder.** In the dates of a card, **เตือน** offers no reminder, at the due time, or 10 minutes to 1 week before.
  One day before is the default. It goes to the people on the card and to those who watch it. A due day without a time
  ends at midnight in Bangkok.
- **Repeat.** **ทำซ้ำ** offers every day, every working day, every week, every 2 weeks, every month or every year, and
  needs a due day. When you tick the card, the next one appears with new dates, the same people and an unticked
  checklist. The 31st stays at the end of a shorter month.
- **Notices.** The bell tells you when somebody gives you a card or a checklist item, names you with `@`, when the
  reminder of your work is due, and when something happens to what you watch. A checklist item with a day reminds its
  person one day before. You can watch a card, a column or a whole board. You never get a notice of what you did
  yourself.
- **Switches.** Open the bell and then **ตั้งค่าแจ้งเตือน** (notification settings). Under **งาน** each of the four
  kinds has its own switch. When notifications on this device are on, the switch **บอร์ดงาน** above them is for this
  device only: with it off, work no longer pops up here, and the bell still lists it.

## Undo and the archive

- **Open from:** Press **Z**, or **เลิกทำ** (undo) in the message
- **What it does:** Undo and bring things back from the archive
- **Who can use it:** Board members · every plan
- **Limits:** 50 steps

**Z** takes back what you just did to a card, up to 50 steps on the board that is open: moving, archiving, taking out a
mirror, the name, the description, finished, people, labels, dates, points, sprint and cover. Many messages also have an
**เลิกทำ** button. What a rule did because of your change stays, with one exception: a card whose tick had sent it to
the column for finished work goes back to where it was.

Archived cards and columns are under **⋯ → คลัง**. **นำกลับ** brings them back. **ความเคลื่อนไหว** (activity) shows who
did what, newest first; the board keeps its last 1,000 entries and each card its last 100.

## Bring a board in and take it out

- **Open from:** **⋯ → นำเข้า ส่งออก และพิมพ์** (import, export and print)
- **What it does:** Export CSV, JSON or PDF and import from Trello
- **Who can use it:** Anyone who sees the board exports · anyone who can create boards imports · every plan
- **Limits:** Import files up to 80 MB

Everybody who sees a board can export it under **⋯ → นำเข้า ส่งออก และพิมพ์**:

- **ตาราง (CSV)**: one row for each card, for a spreadsheet.
- **ไฟล์สำรอง (JSON)**: the whole board, to make a new one from later. Attached files are not in it.
- **พิมพ์หรือบันทึกเป็น PDF**: a list of the cards by column.

To bring a board over from Trello:

1. On a computer, open the board in Trello, open its menu and choose Print, export, and share, then Export as JSON.
2. In TangWong, press **นำเข้า** on the first page and choose the file. It is read on your own device. No Trello account
   is asked for.
3. Check **ดูก่อนนำเข้า** (look before importing): the columns, what comes along, who sees the board, and who is who in
   this house. Whatever does not fit is said here, before anything is made.
4. Press **สร้างบอร์ด**.

Comments arrive under your name, with the first author and the day in the text. Files stay in Trello and become links. A
file of Trello holds only the last 1,000 activities of a board, so older comments are missing. A CSV works too: its
headings can be in Thai or English, dates can be `2027-01-08` or `08/01/2570`, and a column that TangWong does not know
becomes a field.

## Compared with Trello

| In Trello                                           | In TangWong                                                                                                                  |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Boards, lists, cards, drag and drop, labels, covers | The same, by mouse, finger and keyboard                                                                                      |
| Checklists, due dates, custom fields, templates     | The same. A checklist item can have a person and a day                                                                       |
| Comments, `@name`, reactions, votes, watching       | The same. A comment holds one picture                                                                                        |
| Keyboard shortcuts                                  | Most of the same keys. **Z** takes back 12 kinds of change                                                                   |
| Mirror cards                                        | The same idea. People without access see a lock                                                                              |
| Calendar, timeline, table and dashboard views       | There, named ปฏิทิน, ไทม์ไลน์, ตาราง and สรุป                                                                                     |
| Automation                                          | Rules, card buttons, board buttons and times. A rule does not start another rule and does not reach other boards or services |
| Sprints and points                                  | Built in, with a plan, an end and charts                                                                                     |
| Workspaces                                          | A house. Projects keep boards together                                                                                       |
| Limits on a list                                    | A limit only colours the head of the column                                                                                  |
| Public boards and links for people outside          | Not there. You must be in the house                                                                                          |
| Sending an e-mail to a board                        | Not there                                                                                                                    |
| Map view, stickers, your own board pictures         | Not there. Each board has a pixel art view                                                                                   |
| Power-Ups and other apps on the board               | Not there                                                                                                                    |

The boards also belong to the house. A [meeting room](meetings.en.md) that is linked to a board puts the result of a
meeting on it, and shows the open cards of whoever is speaking during a daily.

## Limits

| What                           | Limit                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Open boards                    | 30 in a house, 10 made by one person. Open and closed together: 80, 20 made by one person              |
| Cards                          | 2,000 on a board, 20,000 in a house with the archive                                                   |
| Projects                       | 30 in a house, 20 made by one person                                                                   |
| On one board                   | 50 columns, 50 labels, 50 fields (50 choices each), 40 rules, 100 sprints                              |
| On one card                    | 20 checklists of 100 items, 500 comments, 20 files, 20 links, 20 mirrors, 0 to 100 points (halves too) |
| Text                           | Card name 200 characters, description and comment 4,000, aim of a sprint 300                           |
| One file                       | 10 MB, MP4 and WebM video 25 MB                                                                        |
| Files on all boards of a house | 2 GB. The owner and the co-owners get a notification when nine tenths are used                         |
| Search                         | The first 50 cards that match                                                                          |
| A file to import               | 80 MB on your device; what is sent from it, 6 MB                                                       |
| Copying a column or a board    | 50,000 checklist items at a time                                                                       |
| Changes to thousands of cards  | One always works. The next one may have to wait some seconds                                           |

## When something does not work

| What you see                                         | What to do                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| You can read a board but change nothing              | Press **เข้าร่วมบอร์ด**. If the board is closed, a board admin opens it again                                          |
| “คุณไม่มีสิทธิ์ทำรายการนี้” (you may not do this)            | Ask a board admin. The people button shows who they are                                                             |
| “ครบจำนวนที่กำหนดแล้ว” (the limit is reached)           | See the table above. Close or delete what you no longer use                                                         |
| “ส่งถี่เกินไป รอสักครู่” (too fast, wait a moment)          | Wait some seconds and do it again. This follows a change to thousands of cards                                      |
| A card is a lock without a name                      | It is a mirror of a card on a board you are not on. Ask to be added there                                           |
| Cards seem to be missing                             | Look for a filter (**ล้างตัวกรอง** clears it), for **ใน Sprint** on the bar, for a folded column, then in the archive |
| A card goes back to its old column                   | The server refused the move, or the connection was lost for a moment. Read the message and try again                |
| “การ์ดเยอะเกินไปสำหรับครั้งเดียว” (too many cards at once) | The cards did move. The rules did not reach the number given, so do those by hand                                   |

The decisions behind the boards are in [ADR 0038](../adr/0038-task-boards.en.md),
[0041](../adr/0041-task-attachments.en.md) (files), [0050](../adr/0050-agile-boards.en.md) (sprints and rules) and
[0052](../adr/0052-mirror-cards.en.md) (mirror cards).
