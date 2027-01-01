# Meetings

[ไทย](meetings.md) · [All guides](README.en.md)

A meeting room is a place in the house where everybody inside hears each other and nobody outside does. It has a stage
for cameras and shared screens, a whiteboard, a chat, an agenda, action items and a daily standup with a clock. Where
the site offers it, the room also writes down what is said, drafts the summary and brings the task board up to date.

The app is in Thai, so this guide gives each label as you see it, with a short explanation.

Some parts need something from the operator of the site:

| Part                                                     | Needs                                                |
| -------------------------------------------------------- | ---------------------------------------------------- |
| Rooms, stage, whiteboard, chat, agenda, standup, updates | Nothing                                              |
| The transcript of what is said                           | A speech service, set up by the operator             |
| **ให้ AI ช่วยร่าง** and cards from a meeting                | The speech service with its assistant                |
| Sending the summary to Slack                             | A Slack bot, for one house, one room and one channel |

## Go into a room

- **Open from:** **นัด → ประชุม** (plan, meet), or walk into a meeting room
- **What it does:** Join **ประชุมออนไลน์** (online) or **นั่งในห้อง** (sit in the room)
- **Who can use it:** Everyone · a locked room needs somebody to let you in · every plan

Open **นัด → ประชุม** in the main menu of the house. Every meeting room has a card with the people inside, the next
daily time and the next booking. You can go in two ways, and change between them at any time:

|                     | **ประชุมออนไลน์** (online)              | **นั่งในห้อง** (in the room)                               |
| ------------------- | ------------------------------------- | ------------------------------------------------------- |
| What you see        | The meeting fills the screen          | The map, with everybody around the table                |
| Beside it           | A panel with the tools of the meeting | The same panel, floating. Fold it with the button on it |
| Good for            | Talking, showing a screen, drawing    | Working next to each other, a short standup             |
| Change to the other | **ในห้อง** at the top                  | **ออนไลน์** at the top                                   |

The button of the way you used last stands out. Walking through the door on the map always starts in the room. The
simple view of the house has only the room way. The table has eight chairs, and people who come later stand.

On a site with automatic transcription, going in does not open your microphone. On other sites **ประชุมออนไลน์** opens
it, unless you used it before in this visit, you are in focus mode, or you join as the audience of a talk.

To go, press **ออกจากห้อง** (or **ออก** in the floating panel). If your microphone, camera or screen is still on, the
app asks first: **ปิดทั้งหมดแล้วออก** switches everything off, **ใช้งานต่อ** keeps it on for the people outside. If you
walk out through the door, everything is switched off.

Every new house starts with one meeting room. Whoever may build adds more from the ready-made rooms, and each has its
own chat, whiteboard, agenda, standup and lock. See [The house](house.en.md).

## The stage

- **Open from:** Inside a meeting room
- **What it does:** Watch video and shared screens and draw on the room whiteboard
- **Who can use it:** People in the room · every plan

<!-- -->

- **วิดีโอ** shows the cameras. Press a picture to make it large and **กลับไปดูทุกคน** to go back. A shared screen takes
  the stage by itself. When several people share, choose one with **จอของ …** (the screen of …).
- **ไวท์บอร์ด** is the whiteboard of this room. Only people in the room see it and draw on it, and it stays for the next
  meeting. **ล้างกระดาน** clears it for everybody. In the room way, press the board on the wall or **ไวท์บอร์ด** in the
  panel.
- The bar at the bottom has **ไมค์**, **กล้อง**, **แชร์จอ**, **ยกมือ**, **ความรู้สึก** (a short reaction over your
  picture) and **แชท**.
- From nine people on, sound and pictures go through a service for large calls, if the operator has set one up. The
  header then says **คอลกลุ่มใหญ่ (SFU)**. Without it, a device connects to eight others at most.

Microphones, cameras and shared screens work as in the rest of the house. See [Talk and chat](talk-and-chat.en.md).

## Chat, hands, agenda and action items

- **Open from:** The tabs **แชท**, **วาระ** (agenda) and **งาน** (actions) on the meeting panel
- **What it does:** Chat, raise a hand, keep agenda and action items and send them to a board
- **Who can use it:** People in the room · every plan

The panel has the tabs **สแตนด์อัป** (standup), **แชท** (chat), **วาระ** (agenda), **งาน** (action items) and **เวที**
(stage for a talk). The room way adds **จอ** in a narrow window, for the shared screen and the cameras.

- **Chat.** Only people in the room write and read. Whoever comes later reads the earlier messages too, with
  **ดูข้อความก่อนหน้า**.
- **Cards from GitHub.** If the meeting room or a chat room chosen for it is connected to GitHub, pull requests, CI
  runs and deploys stand between the messages. When cards come from chat rooms, the filter **GitHub** above the
  messages shows one chat room or hides the cards. See
  [Team integrations](../team-integrations.en.md#cards-in-the-chat-of-a-meeting-room).
- **Hands.** **ยกมือ** puts you in a queue, and the number on the hand says whose turn it is. **เอามือลง** takes it
  down. Leaving the room takes it down as well.
- **Agenda.** Write a point and press **เพิ่ม**. Anybody ticks it.
- **Action items.** Write what was agreed, who does it (**ใครทำ**) and the day. **เพิ่ม** adds it. The list is grouped
  by day, and open items with your name are also in **เล่น → กิจกรรม → ออฟฟิศ → งานของฉัน**.

**Put action items on a task board.** The arrow beside an item, or **ส่งทั้งหมดของวันนี้** for all items of that day,
opens **ส่งไปบอร์ด**. Choose a board that you are a member of and a column, switch off what should stay, and press
**สร้าง … การ์ด**. A card gets the text, the day and the person, if that person is on the board. Otherwise the name
stands in the description. Afterwards the item says where its card is. Deleting the item keeps the card.

## Who sees what

| What                                                      | Who                                                      |
| --------------------------------------------------------- | -------------------------------------------------------- |
| Voice, cameras, shared screens                            | People in the room. The server records none of it        |
| Chat, whiteboard, transcript                              | People in the room, also those who come in later         |
| Agenda, action items, written updates, hands, round times | Everybody in the house, **also when the room is locked** |
| A draft summary before it is sent                         | Only the person who opened it                            |
| Cards made from the meeting                               | Whoever sees that board                                  |

## Lock the door

- **Open from:** The key button in the meeting room
- **What it does:** Lock, unlock and let people knock
- **Who can use it:** People inside · unlocking from outside needs **สร้างและปรับห้อง** · every plan

The padlock closes the room. Anybody inside can lock it, and anybody inside can open it again. Whoever holds
**สร้างและปรับห้อง** (build and adjust rooms) can open it from outside with **ปลดล็อก** in the **⋯** menu of the card,
but cannot walk in unseen.

From outside, press **เคาะประตู** (knock). Everybody inside who is not in focus mode gets a card with your name, and the
first answer counts:

- **ให้เข้า** (let in): the door is open for you for 5 minutes. Press **เข้าห้อง**. After you leave, knock again.
- **ไว้ก่อน** (not now): you can knock again after one minute.
- Nobody answers within a minute: knock again. The people inside get your new knock only when 90 seconds have passed
  since the last one.
- Everybody inside is in focus mode: you hear at once that it is not a good time.

If your connection drops while you are inside, you get back in without a knock. The lock opens by itself when the last
person has left.

## Book a room or give a talk

- **Open from:** **เล่น → กิจกรรม → ออฟฟิศ → จองห้อง** (book a room) or **เวทีสัมมนา** (seminar stage)
- **What it does:** Book time in a room, or turn it into a stage for one speaker
- **Who can use it:** Every member books · the booker or **สร้างและปรับห้อง** cancels · every plan
- **Limits:** 15 minutes to 4 hours, 180 days ahead

**จองห้อง** and **เวทีสัมมนา** are in **กิจกรรม**, under **ออฟฟิศ** (office).

- **จองห้อง** books a room for 15 minutes to 4 hours, up to 180 days ahead, in Thai time. Two bookings of a room cannot
  overlap. Others press **ลงชื่อเข้าร่วม** to join. The booker, or a holder of **สร้างและปรับห้อง**, can cancel it. A
  booking shows on the card of the room and in the [calendar of the house](calendar.en.md). It does not lock the door. A
  room that has an appointment in the calendar cannot be booked for that time. **เพิ่มลง Google Calendar** (add to Google Calendar)
  under a booking copies it to your own calendar, either through a form that you save yourself or with your Google
  account. It is copied once: when the booking is cancelled, delete the copy yourself.
- **An appointment in the calendar** is better when you want to invite people by name, meet every week, or change the time
  later. It can have a meeting room too. See
  [the calendar of the house](calendar.en.md#make-an-appointment-or-an-important-date).
- **เวทีสัมมนา** turns the room into a stage with one speaker. Write a title in the tab **เวที** and press **เปิดเวที**.
  The audience sees the speaker, and their own microphones, cameras and screens stay off. They ask in the tab **เวที**,
  and the speaker answers there. Holders of **สร้างและปรับห้อง** can open a stage at any time, for up to 3 hours.
  Whoever booked the room can do it during the booking.

## The daily standup

- **Open from:** The tab **สแตนด์อัป** (standup) in the meeting room
- **What it does:** A timed round of updates, one person at a time
- **Who can use it:** People in the room · every plan

### Set the time

- **Open from:** **สแตนด์อัป** → **ตั้งเวลา** (set time)
- **What it does:** Set the time, days and time per person, with reminders
- **Who can use it:** The right **สร้างและปรับห้อง** · every plan

In **สแตนด์อัป**, press **ตั้งเวลา** (needs **สร้างและปรับห้อง**). Choose the time, the days and the seconds for each
person, then **บันทึก**. When the time comes, people in the house see a notice, and members who are away get a push
notification if they allow **Daily standup** on that device. On the
[holidays of the house](house-owner.en.md#working-days-the-year-holidays-and-adjustments) nobody is reminded.
**ยกเลิกเวลา Daily** takes the time away.

### Run a round

- **Open from:** **สแตนด์อัป** → **เริ่ม Daily standup**
- **What it does:** Order the queue, time, skip and finish
- **Who can use it:** People in the room · every plan

1. Everybody comes into the room. Only people in the room can start a round and move it on.
2. Choose **เวลาต่อคน** (60 or 90 seconds, 2 or 3 minutes) and whether the order is mixed (**สุ่มลำดับ**, on at first).
   To set the order yourself, tap the names in turn. Drag a numbered name to move it, or press Alt with an arrow key.
   People without a number follow.
3. Press **เริ่ม Daily standup**. The screen shows who speaks, a clock, what that person wrote today and, with a linked
   board, up to eight of their open cards.
4. **คนถัดไป** moves on, **ข้าม** skips somebody, and **จบเลย** (press twice) ends early. When the time is up, the clock
   changes colour and one soft sound plays. Nobody is cut off.
5. If you come late or were skipped, press **ต่อคิวพูด** to join the end of the queue.

When the floating panel is folded, a strip shows the speaker, the place in the queue and the clock. The arrow goes to
the next person. **⋯** holds “ข้าม…ไปก่อน” and **จบสแตนด์อัปเลย**. Tap the rest of the strip to open the panel.

### Write instead of talking

- **Open from:** **เขียนอัปเดตของฉัน** (write my update)
- **What it does:** Write your update from anywhere in the house and follow work
- **Who can use it:** Every member · every plan
- **Limits:** One update a day per room

**เขียนอัปเดตของฉัน** works from anywhere in the house, also before the round. There are three fields: what you did (it
starts with your last plan), what you do today and what blocks you. **บันทึกอัปเดต** shares it with the whole house.
There is one update for each person, day and room, and saving again replaces it. During your turn it stands under the
clock.

Beside it, **ติดตามงาน** (follow work) holds plans for the day that you report on in the evening, requests for help and
handovers. [From morning standup to handover](../design/office-brief.en.md) explains them step by step.

### After the round

- **Open from:** The round card in **สแตนด์อัป**
- **What it does:** See times, copy the summary and look back
- **Who can use it:** People of the house · every plan
- **Limits:** The last 10 rounds

A card shows the times, who spoke for how long and what is stuck. **คัดลอกสรุป** copies it. The room keeps the last ten
rounds under **ดูย้อนหลัง**. The button **คัดลอกบันทึกประชุม** at the top of the online way copies the agenda, the
action items and today's round together, and the part of the transcript that is loaded on your screen.

## The transcript

- **Open from:** The top line of the meeting room and its panel
- **What it does:** Read, download and choose transcription on your device
- **Who can use it:** People in the room · on-device transcription on every plan · cloud minutes come with Team (300 a month), Business (1,200), Lite with the Voice add-on (300), or the earlier full rights
- **Limits:** Kept 90 days; the site must offer transcription

Where the site offers it, an open microphone in a meeting room is written down as text, without a question first. The
line at the top of the meeting says so. Nothing is recorded as sound.

| Question                 | Answer                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| What is written down?    | Your own microphone, while it is open in the room. Not other people's sound that reaches you, nor a shared screen            |
| When does it pause?      | When you mute, leave the room, or are in a one-to-one call, a group call or the house call                                   |
| How do I stay out of it? | Mute. There is no separate switch: whoever speaks into an open microphone in the room is written down                        |
| Who reads it?            | People who are in that room, also those who come in later                                                                    |
| How long is it kept?     | 90 days from the moment it was said. Erasing your data removes your lines                                                    |
| Where is the sound sent? | To the speech service of the site, in short clips. With **Paxa บนเครื่องนี้** the sound stays on your device, only the text goes |

A small status line tells you how it goes, for example **ปิดไมค์อยู่** (muted), **พักระหว่างคอล** (paused during a call)
or **เสียงเบา ลองเข้าใกล้ไมค์** (too quiet, move closer).

To read it, open **สแตนด์อัป → เครื่องมือประชุม → ตามให้ทัน**:

- **บทถอดเสียงตามเวลา** lists the lines with time and name. **ดูคำพูดก่อนหน้า** loads more, **คัดลอกส่วนที่โหลดแล้ว**
  copies what is loaded, and **ดาวน์โหลดทุกช่วงที่เก็บไว้ (.txt)** saves everything that is still kept. Stay in the room
  until the file is ready.
- For one standup, open **บทถอดเสียงรอบนี้** on its card.
- **ใช้เป็นร่าง** takes one line into a private draft, which you can turn into an action item, a point of the agenda or
  your update.
- **เปิดคำบรรยายสด** shows live captions. The first time it loads about 57 MB.
- **ถอดเสียงไมค์ของฉัน** chooses between the service of the site and your own device. Use the device when you do not
  want your voice sent to the service, or when the monthly minutes of the house are used up. On a slow device, words may
  go missing.

The text has mistakes. It misses words, writes names wrongly, and gives the words to the owner of the microphone, even
when somebody else spoke into it. Check a decision with the people before you act on it.

## Check the summary and send it

- **Open from:** The round card, or **เครื่องมือประชุม** (meeting tools)
- **What it does:** Check a draft summary before sending it to Slack or LINE
- **Who can use it:** As in the parts below · every plan
- **Limits:** The destination must be set up first

### After a standup

- **Open from:** The round card → **ตรวจสรุปก่อนส่ง Slack**
- **What it does:** Check the draft, let AI help and send
- **Who can use it:** Whoever started the round · every plan
- **Limits:** The system operator must connect the room to Slack

In the room that is connected to Slack, nothing is sent by itself. The person who pressed **เริ่ม Daily standup** checks
the summary first. Others see whose turn it is to check.

1. Open the card of the round and press **ตรวจสรุปก่อนส่ง Slack**. Only you see the draft.
2. The first draft holds the saved updates, the work of the room and sentences picked by keywords. **ให้ AI ช่วยร่าง**
   writes points for each speaker instead: done, in progress, open or stuck, next, and help wanted.
3. Compare it with **ตรวจคำพูดต้นฉบับ**, which shows the words behind each point. This part is never sent.
4. Correct the text and take out what the channel should not read. If words came in late, **โหลดร่างใหม่** makes the
   draft again. Copy your changes first, since it replaces them.
5. Press **ส่งไป Slack** to see the message as the channel will show it, then **ยืนยันส่งไป Slack**. A round is sent
   once. **ปิดโดยไม่ส่ง** closes the window without sending, and your changes are lost.

The message starts with the day and the times. Under that, each person has a bold name and points in groups with a mark
in front, such as ✅ ทำแล้ว and ⚠️ งานค้างหรือปัญหา. The name of a task is bold. When three or more people were
summarized, the top says who has something open and who asks for help. A long summary continues in a thread. To put the
text somewhere else, press **คัดลอกสรุป** in the same window: names stay bold and points stay lists.

### Share with the linked LINE group

- **Open from:** The round card → **ตรวจสรุปก่อนส่ง LINE**, or **ตรวจสรุปก่อนส่งกลุ่ม LINE**
- **What it does:** Send the summary to the house LINE group
- **Who can use it:** The standup starter, or the owner while in the room · every plan
- **Limits:** A linked LINE group; up to 4,900 characters

If the house linked its LINE group before a Daily ended, the starter can open **ตรวจสรุปก่อนส่ง LINE** on the
round card while in the room. For other meetings, the owner in the room selects a time range outside Daily and
presses **ตรวจสรุปก่อนส่งกลุ่ม LINE** in the meeting tools.

Edit the draft, press **ส่งไป LINE**, check the full preview and the linked group, then press **ยืนยันส่งไป LINE**.
The message including the header has a 4,900 character limit. Anyone in the LINE group may read it, including people
outside the house. Check the group before sending manually if delivery is uncertain. There is no automatic retry.
Summaries share the daily notification quota. Slack and LINE each need their own confirmation.

### Any other meeting

- **Open from:** **เครื่องมือประชุม → ตามให้ทัน → สรุปประชุมตามช่วงเวลา** (meeting tools, catch up, summary of a period)
- **What it does:** Summarise a chosen period
- **Who can use it:** Everyone in the room may copy · only the owner in the room may send · every plan
- **Limits:** 4 hours at a time, 90 days back

Open **เครื่องมือประชุม → ตามให้ทัน → สรุปประชุมตามช่วงเวลา**, choose a start and an end, and press
**เปิดร่างสรุปประชุม**. The time may cover up to 4 hours of the last 90 days. Anybody in the room can copy the result.
Only the owner of the house can send it to Slack, from the connected room.

How well it works was measured on 2026-12-30 with made-up meetings, spoken by one clear synthetic voice. In four of
them, the summary kept 73 of 90 facts. Expect less from a real room. The details are in
[the measurements](../../apps/asr/benchmarks/README.md).

## From a meeting to the cards of a board

- **Open from:** The tabs **งาน** or **สแตนด์อัป** in the meeting room
- **What it does:** An assistant reads the meeting and proposes or applies card changes
- **Who can use it:** People in the room who are board members · every plan
- **Limits:** Needs a transcript

The assistant can read a meeting and change the cards of a [task board](task-boards.en.md): new work, finished work,
progress, problems, new dates and new people.

### Link the room once

- **Open from:** **เชื่อมบอร์ด** (link a board) on the tab **งาน** or **สแตนด์อัป**
- **What it does:** Choose the board and how changes land
- **Who can use it:** Board members in the room · only board admins choose automatic · every plan

1. Be in the room and be a member of the board. At the top of the tab **งาน** or **สแตนด์อัป**, press **เชื่อมบอร์ด**.
2. Choose the board and what happens after a meeting:
   - **ลงบอร์ดให้เลย** puts the clear points on the board at once and leaves the others for a person. Only a board admin
     can choose this.
   - **ให้ฉันตรวจก่อน** changes nothing until somebody presses **ลงบอร์ด**. Start with this one.

The cog on the same strip changes the mode or ends the link (**เลิกเชื่อม**). Only members of that board can do so.
Think about who reads the board: its people will see what was said about the work, also if they were not in the meeting.

### After each meeting

- **Open from:** **อัปเดตบอร์ดจากประชุมนี้** (update the board from this meeting), or wait, then **ตรวจ … รายการ** (check the items)
- **What it does:** Review and choose what lands
- **Who can use it:** Board members · every plan
- **Limits:** 80 items a batch

The assistant reads 45 seconds after a standup ends, 2 minutes after the room is empty, or when you press
**อัปเดตบอร์ดจากประชุมนี้**. A long meeting is read in parts, with a break of half a minute after ten of them. The strip
says how far it is. The person who linked the room and the admins of the board
get a notice, if they were in the meeting.

Press **ตรวจ … รายการ** to open **งานจากประชุม**. The lines stand under the person they belong to, yours first.

- Clear lines are switched on. The others are off and marked **ควรตรวจ**, with the reason: for example the assistant is
  not sure who does it, a similar card exists, or the day was not clear.
- **ดูคำพูด** shows the words behind a line, **แก้ไข** changes the title, person, day, column or card, and **ฉันรับเอง**
  takes work that nobody took.
- **ลงบอร์ด … รายการ** does what is switched on. **ไม่ลงบอร์ด** puts a line aside.
- **เลิกทำ** takes back one line and **เลิกทำทั้งหมด** all of them. What somebody changed on a card since then stays.

These always wait for a person: putting a card away, giving work to somebody who is not on the board, and everything that
only people outside the board said. If a member of the board says so too, it counts as said by the member. Adding a person to the board needs a board admin.

On the board, changes carry the name **ผู้ช่วยประชุม** and a comment with the room, the time, the speaker and what was
meant. The words, the display names and the titles of that board's cards go to the assistant service of the site, which
keeps none of them.

### How sure it is

Measured on 2026-12-30 with two made-up meetings of six to ten minutes that the assistant had never read: it found 37 of
45 changes and put 30 of them on the board by itself. Of the 34 lines it called clear, 31 were right. The meetings were
written text, so a real room with a shared microphone will do worse. It helps to say who does what and by when, and to
call the work what its card is called.

## Who may do what

| What                                             | Who                                                             |
| ------------------------------------------------ | --------------------------------------------------------------- |
| Go in, write in the chat, draw, add to the lists | Everybody in the house. A locked room needs an answer first     |
| Start a round, move it on, end it                | People in the room                                              |
| Lock the room                                    | People in the room                                              |
| Unlock from outside, set the daily time          | Holders of **สร้างและปรับห้อง**                                    |
| Delete a point or an action item                 | Its writer, and holders of **ดูแลบอร์ด โน้ต ไฟล์**                  |
| Check and send the summary of a standup          | Whoever started that round                                      |
| Send the summary of any other meeting            | The owner of the house, in the connected room                   |
| Link a room to a board                           | Members of the board who are in the room                        |
| Open **งานจากประชุม**                             | Members of the board who were in the meeting or are in the room |

The owner of the house makes the roles that hold these permissions. See [For the owner of a house](house-owner.en.md).

## Limits

| What                            | Limit                                                 |
| ------------------------------- | ----------------------------------------------------- |
| Chairs at the table             | 8, others stand                                       |
| Agenda, action items            | 40 each, 140 characters each                          |
| A chat message                  | 500 characters                                        |
| A field of a written update     | 300 characters, kept for 14 days                      |
| Rounds kept in a room           | 10                                                    |
| Turns of one person in a round  | 10                                                    |
| Transcript                      | 90 days                                               |
| Summary of a general meeting    | 4 hours, from the last 90 days                        |
| One list of changes for a board | 80 lines from up to 4 hours of talk, kept for 30 days |
| Bookings                        | 12 for each person, 60 for the house                  |

## When something goes wrong

| What you see                                      | What to do                                                                                                              |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| There is no tab **ประชุม** in the menu             | The house has no meeting room. Somebody who may build adds one from the ready-made rooms                                |
| “ห้องนี้ไม่มีการถอดเสียงอัตโนมัติ”                         | The site has no speech service. Everything else works. Write updates by hand                                            |
| “ไม่มีนาทีคงเหลือ เปลี่ยนไปถอดเสียงในเครื่องได้”            | The minutes of the house for this month are used up. Choose **Paxa บนเครื่องนี้** or wait for the next month                |
| “ถอดเสียงสะดุด กำลังลองใหม่”                          | Wait a moment. If words are missing later, write the point in the agenda                                                |
| Nothing is written down although you speak        | Check that the microphone is open and that you are not in a call at the same time                                       |
| “เชื่อมต่อเสียงกับอีก … คนไม่ได้”                         | Your device cannot reach everybody. Fewer people in one room helps, or ask the operator for the service for large calls |
| “AI ไม่พร้อม แสดงเฉพาะงานและอัปเดตที่บันทึกไว้”           | Write the summary yourself, or press **โหลดร่างใหม่** for the draft by keywords                                           |
| “ยืนยันการส่งไม่ได้ เช็กใน Slack ก่อนส่งเอง”              | Look in the channel before you paste the summary there, so that it is not posted twice                                  |
| “ผู้ช่วยยังไม่ว่าง”                                     | Nothing to do. It tries again for about 45 minutes                                                                      |
| “ผู้ช่วยยังไม่พร้อม”                                    | Press **ลองใหม่**. It reads the failed meetings of the last 4 hours again                                                |
| “งานจากห้องนี้เข้าบอร์ดที่คุณไม่ได้อยู่”                      | Ask a member of that board to put you on it                                                                             |
| You start a round and an old one is still running | People in the room can end it. A round older than 3 hours is closed when a new one starts                               |

## Read more

- [From morning standup to handover](../design/office-brief.en.md): plans, evening reports, help, handovers, dictation
  and the set-up of Slack.
- [Task boards](task-boards.en.md): what happens to the cards afterwards.
- [ADR 0051](../adr/0051-meeting-to-boards.en.md), [ADR 0046](../adr/0046-speaker-recaps.en.md) and
  [ADR 0044](../adr/0044-gpu-speech.en.md): how the assistant, the summary and the transcript work.
