# Changelog

Notable changes to TangWong (ตั้งวง), newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

TangWong is a web app that deploys continuously from `main`, so it has no version numbers and no "Unreleased" part: each section is the day (in Thailand) on which the changes reached `main`. What people can see of a change is also told in the app under [What's new](https://tangwong.biggo-analytics.dev/updates), in Thai and English.

The repository was re-created on 2026-12-10 with rewritten history; pull request and issue numbers from before that date refer to a private archive and are left out here. For the reasoning behind larger changes, see the [architecture decision records](docs/adr/README.md). The day-by-day working notes are in [`DEVLOG.md`](DEVLOG.md) (Thai).

## 2027-01-02

### Added

- The calendar has the work of the team rooms too ([ADR 0058](docs/adr/0058-calendar-leave-teams.en.md)): the cards of a room's Trello board on the day they are due, its appointments and content plan, its tasks with a day, and its leave. Only people who may open the room see them. The boards are read again when somebody opens the calendar or comes back to it.
- Leave can be asked for from a day or a stretch of time in the calendar with **ขอลา**. A request that waits is in the calendar of whoever asked and of whoever has to answer it, and opens from there.
- The form of an appointment says when the day is a holiday, and who of the people in it is on leave then. The details of an appointment say the same.
- Annual leave can be taken by the hour, for example from 10:00 to 12:00. A working day has 8 hours, and lunch from 12:00 to 13:00 does not count. Houses that exist have this switched on once; people with **จัดการฟอร์ม** can switch it off.
- The house says when it is a holiday and who is on leave today, and until when: over the list of rooms, at the meeting rooms on the map, and beside the person's name, desk and private room. The signs go away when the leave is over. The calendar of a task board shows the holidays and the leave of its members.

### Changed

- Approved leave of a team room is seen by the people of that room in the calendar of the house, where the house shows leave. Only the person and the room's admins saw it before.
- The search for a time when everybody is free counts the appointments and the leave of team rooms.
- Of a Trello board that a room connected, the cards that are still due come first when there are more than 100.
- The rules of a team room work on a Trello board that the room connected by itself: they look when somebody opens the calendar.

## 2027-01-01

### Added

- Notices by e-mail. They are on at [tangwong.biggo-analytics.dev](https://tangwong.biggo-analytics.dev); a copy of your own sets its domain up for sending first. People give an address under **บัญชีของฉัน** or in the settings of the bell, confirm it with a code and choose what they want mail about: leave, appointments, their houses and rights, and answers to their reports. News about the safety of an account always goes out. Every mail has a link that stops its kind of mail without signing in. A house never learns who takes mail ([ADR 0055](docs/adr/0055-notices-by-email.en.md), [how to turn it on](docs/DEPLOY.en.md#notices-by-e-mail-cloudflare-email-service)).
- The operator's page shows how many mails went out today, how many wait or failed, and whether sending is paused.
- Leave requests go their whole way in the open ([ADR 0056](docs/adr/0056-leave-flow.en.md), [guide](docs/guide/house-owner.en.md#leave-requests)). A request has a number, shows every step with the people who answer, and keeps its history. It can hold documents such as a medical certificate, be changed and sent again, be brought up once a day, and be cancelled, also after it was approved.
- Approvers can send a request back with a word, approve up to 30 at once, see who else is away on the same days, and name a stand-in. The house reminds whoever it waits for on working mornings, and asks the owner too when it is set to.
- A colleague who is ill can be filed for, and a person can say who looks after the work meanwhile.
- A type of leave can say whether it is paid, from how many days on a document is asked for, the longest leave at once, how far back it may start, and whether weekends count. Common types can be added from a list.
- The house chooses the weekdays it works. The 18 public holidays of 2027 (B.E. 2570) that the Bank of Thailand announced are filled in for houses that have none for that year.
- News about leave can come by e-mail, under the topic **ลางาน**, without the reason. People with **ดูการลาทั้งหมด** see how many days everybody has left.
- One calendar for the whole house, at **นัด → ปฏิทิน** ([ADR 0057](docs/adr/0057-house-calendar.en.md), [guide](docs/guide/calendar.en.md)). It shows appointments, important dates, meeting rooms, plans to meet, due tasks, sprints, approved leave and holidays by month, week, day or as a list. Everybody sees what they may see where it comes from.
- Every member can make appointments and important dates, for people by name or the whole house, with a place or a meeting room, notes and a reminder. They can repeat, and leave out or move the times that fall on a holiday. One time, that and the following, or all of them can be moved, changed or deleted. Guests answer yes, maybe or no, and hear of changes in the bell, by push and by e-mail.
- **หาเวลาที่ว่างตรงกัน** finds the times in which everybody, and the room, is free.
- Google Calendar, Apple and Outlook can show a person's part of the calendar from a secret address, and a list of the day can come at 07:30 on working days.
- [What's new](https://tangwong.biggo-analytics.dev/updates) opens with a summary of every day: how much was added, improved and fixed, and the headlines that matter most. A headline opens to show how to use it, and **อ่านครบ** opens the whole day. Every entry in full is on the tab **ทุกเรื่อง**. Earlier days load while people scroll, so the page no longer downloads the whole history to open ([how it works](docs/updates.en.md)).

### Changed

- Leave that needs no approval, such as sick leave, can be read with its reason and documents by the heads of the team, or by the owner when there is no other head. Nobody could check it before. The form names them before the request is sent.
- An approver whose right was taken away no longer opens requests that were decided before.
- The calendar shows the whole house who is on leave: the name, the days and the word ลา, never the reason. People with **จัดการฟอร์ม** can let it show the type too, or nothing. The leave form says what the house will see.
- A meeting room that has an appointment cannot be booked for the same time.
- The menu **นัด** opens the calendar first, then the meetings and the plans to meet.
- The window of plans to meet (**นัดวง**) loads when it opens, and proposes a time three hours from that moment. It used to propose a time from when the house was opened.

### Fixed

- A deleted room can be brought back for the whole 24 hours that the question before deleting promises. The tool **ลบ** lists the deleted rooms with **กู้คืน**, how long that is still possible, and what stands in the way when a room cannot come back yet. The button **เลิกลบ** was gone after 30 seconds, and there was no other way.
- On a phone, what the tool **ลบ** says and asks scrolls into sight. The question and its button **ยืนยันลบ** used to open below the edge of the panel.
- A private room that comes back after its owner has taken another one is vacant, so nobody holds two. The names on the desks of a restored room show again for people who came in while it was gone.
- The privacy notice names everything that the sign-in cookie holds, and says that only the owner unlinks a LINE group.
- The reminder of the daily standup stays quiet on the holidays of the house, on which the calendar has no standup either. A page that was left open over a weekend reminds again on Monday.
- The window with the notes, the whiteboard, draw & guess and the files is called **บอร์ดของบ้าน** (the house board) in every house. It was named after the space under the house, which houses made since 29 December do not have.
- Opening the clip recorder in the chat, or a clip to play, no longer makes the messages behind the window jump. The button **เล่นคลิป** stays in its message.

## 2026-12-31

### Added

- [User guides](docs/guide/README.en.md) in Thai and English: the house, talk and chat, games, task boards, meetings, looking after a house, and the apps.

### Changed

- Open and archive large task boards faster. In the local runtime the first view of a board with 2,000 cards takes 40 ms instead of 167, and a house with 20,000 dated cards plans its next reminder in 0.3 ms instead of 53.
- The README, the documents and this changelog were brought in line with the code of today.
- The tests about dates pass at any time of the day, over midnight and in the new year ([#282](https://github.com/biggo-analytics/tangwong/pull/282)).

### Fixed

- The owner of a house that never chose a festival can end the New Year countdown for everybody with **ปิดเทศกาลทั้งบ้าน** at once ([#284](https://github.com/biggo-analytics/tangwong/pull/284)).
- Files from the chat and the board can be saved in the Android and Windows apps that people already have ([#284](https://github.com/biggo-analytics/tangwong/pull/284)).
- The settings about forgotten devices say what the microphone button does, and have **ปิดทั้งหมด** to let go of a muted microphone ([#284](https://github.com/biggo-analytics/tangwong/pull/284)).
- Somebody who approves leave sees the right number of days left: a year from 1 October, days added to one person and days carried over now count ([#284](https://github.com/biggo-analytics/tangwong/pull/284)).
- The window for the areas of a house keeps its back button and heading at the left. On a slow line a picture shows its ground first and its pieces as they arrive ([#281](https://github.com/biggo-analytics/tangwong/pull/281)).
- The nine-browser test of large calls no longer fails now and then: its pretend voice service answers before it does anything else ([#280](https://github.com/biggo-analytics/tangwong/pull/280)).
- Slack hears about an outage while the warning about stored files is on. The two were one hourly job, and only its first failure is announced ([#285](https://github.com/biggo-analytics/tangwong/pull/285)).
- Searches in chat, files, links and task boards accept phrases longer than 16 Thai letters.
- Erasing one's data also clears the drafts and house settings that the browser kept.
- A name with a semicolon or a tab stays in one cell of the leave export, also in spreadsheets that split a CSV file at them.

### Removed

- 75 farmer sheets that the site served although no page loaded them. They were LimeZu files as bought, which may not be handed out ([asset licences](docs/ASSET_LICENSES.md), Thai).

### Security

The result of a [review of the whole repository](docs/security-review.md#review-of-2026-12-31). What the site guarantees is in [SECURITY.md](SECURITY.md).

- Signing out, on one device or everywhere, closes the house and table pages opened with that sign-in. Removing a member also closes their tables and ends every invite link made before.
- What the whole site shares has a share per person and per network for each day: new houses, uploads, reports, playlists and registrations of AI apps. Music that houses fetch by themselves leaves searches for people. A member's work inside a house has a budget, so one member cannot hold up the others ([ADR 0054](docs/adr/0054-shares-and-budgets.en.md)).
- The house itself keeps the lock of whispering and meeting rooms. Projects of task boards are changed by the people they belong to. What somebody without write access says in a meeting waits for a member of the board.
- Chips are paid out again after a failed call to the bank, once and only once. A dealt round of Pok Deng is played to its end, a makruk game without captures or pawn moves is drawn after 150 moves each, and a spy player accuses at most five times a round.
- Sign-in with a provider starts from the site itself, the native apps ask before the provider's page opens, and the page that connects an AI app shows the address that receives the access.
- Scripts of Google Tag Manager are allowed from the path of the GA4 tag only.
- Base images are pinned by digest and Python packages by hash. The home page links to the installers in `apps/downloads.json`, whose checksums a build verifies. Cloudflare tokens belong in the `production`, `staging` and `preview` environments, and `scripts/github-setup.sh` reports one left at the repository level.

## 2026-12-30

### Added

- **Areas beside a house.** The owner adds a garden, a driving ground or a play yard from a ready-made start, and everybody walks there through a door, in the 2D map and in the 3D view. A deleted area can be restored for seven days ([#261](https://github.com/biggo-analytics/tangwong/pull/261), [ADR 0053](docs/adr/0053-house-areas.en.md)).
- **Agile task boards.** A new board starts with sprints, goals and points, or as one of seven other kinds. Projects, rules and card buttons, a calendar, a timeline and a summary with a burndown came with it. Boards can be imported from Trello and saved as JSON, CSV or paper, and cards can be carried with a finger ([#263](https://github.com/biggo-analytics/tangwong/pull/263), [ADR 0050](docs/adr/0050-agile-boards.en.md)).
- **From a meeting to the board.** A meeting room linked to a task board gets cards for whoever took the work. Unclear points wait for a person, and every change can be taken back ([#260](https://github.com/biggo-analytics/tangwong/pull/260), [ADR 0051](docs/adr/0051-meeting-to-boards.en.md)).
- **Mirror cards**: one card shown on several boards, with a lock for people who may not see its own board ([#268](https://github.com/biggo-analytics/tangwong/pull/268), [ADR 0052](docs/adr/0052-mirror-cards.en.md)).
- **A countdown to the New Year** over the map, with fireworks that everybody in the house sees and the last ten seconds on the whole screen at midnight in Thailand ([#275](https://github.com/biggo-analytics/tangwong/pull/275)).
- Undo on the task boards with Z, and redo with Shift + Z ([#266](https://github.com/biggo-analytics/tangwong/pull/266)).
- The team can add up to two pictures to the answer of a report ([#273](https://github.com/biggo-analytics/tangwong/pull/273)).
- The bell has switches for notices about people coming in ([#271](https://github.com/biggo-analytics/tangwong/pull/271)) and for the task boards ([#260](https://github.com/biggo-analytics/tangwong/pull/260)).

### Changed

- Task boards have a new look, each with a pixel view of its own ([#267](https://github.com/biggo-analytics/tangwong/pull/267)).
- Redraw the 3D office with per-pixel light: a warm sun with soft shadows, light from the sky that fades in corners, lamps and lit screens at night, and floors, walls and fabrics whose texture is computed in the shader. Furniture takes its shape and colours from the pixel pictures, and people have natural proportions. Slower graphics cards get a lighter picture automatically, and nothing is drawn while nothing moves ([#262](https://github.com/biggo-analytics/tangwong/pull/262)).
- The home page, the invitation, games, activities, members, leave forms and chat share one theme and fit small and large screens ([#257](https://github.com/biggo-analytics/tangwong/pull/257)).
- Meeting summaries keep far more of what was said ([#272](https://github.com/biggo-analytics/tangwong/pull/272)), are laid out for quick reading in Slack with a preview before they are sent ([#274](https://github.com/biggo-analytics/tangwong/pull/274)), and leave out lines that only repeat a question ([#276](https://github.com/biggo-analytics/tangwong/pull/276)).
- Repaint an idle map only for what is in view. With everybody standing still a new house now paints about 3 times a second instead of 27, and walking or a camera outside the view no longer costs a repaint ([#258](https://github.com/biggo-analytics/tangwong/pull/258)).
- Fetch the house's files side by side when a returning visitor opens a house link. On a simulated 80 ms, 20 Mbps line the map shows after 788 ms instead of 924 ([#258](https://github.com/biggo-analytics/tangwong/pull/258)).
- Write fewer rows and wake Durable Objects less often. Usage counts wait on the connection and are written every five minutes as one row a person and day, unchanged values are not written again, and the house alarm runs when something is due or within 30 seconds after a task board changes, not every 30 seconds ([#258](https://github.com/biggo-analytics/tangwong/pull/258)).
- Ask for the chip balance when it changes instead of every 30 seconds. The bank tells the house, and the house tells the open pages of the people whose chips moved. A visible page still checks every five minutes. In a model of an evening with eight people, this and the change above cut rows written by 70%, Durable Object requests by 83% and Worker requests by 86% ([measurements](docs/performance.md), Thai) ([#258](https://github.com/biggo-analytics/tangwong/pull/258)).
- The card about waiting reports on `/admin` leads to where reports are read ([#270](https://github.com/biggo-analytics/tangwong/pull/270)).
- Fight mode: close weapons swing about twice as often, and the guard shows its rest time ([#259](https://github.com/biggo-analytics/tangwong/pull/259)).

### Fixed

- Shared screens are sharper: text and pixel art are much less blurry ([#269](https://github.com/biggo-analytics/tangwong/pull/269)).
- Open task boards follow every change at once, and the link of a card opens every time ([#264](https://github.com/biggo-analytics/tangwong/pull/264)).
- A date or a person named in a meeting by somebody who is not on the board waits for a person instead of going on the board ([#265](https://github.com/biggo-analytics/tangwong/pull/265)).
- The search of the task boards finds cards by column and by label on every board ([#268](https://github.com/biggo-analytics/tangwong/pull/268)).
- A Trello board with more than 50 columns comes over whole, and a page opened at the very moment of an update tries again by itself ([#266](https://github.com/biggo-analytics/tangwong/pull/266)).
- Moving or archiving a whole column keeps every card, and dozens of checklist lines can be pasted at once ([#257](https://github.com/biggo-analytics/tangwong/pull/257)).
- Repeating cards land on the right day at the end of a month ([#260](https://github.com/biggo-analytics/tangwong/pull/260)).
- About 100 farm pieces show the right picture again ([#278](https://github.com/biggo-analytics/tangwong/pull/278)), the ring around a speaker in the pop-out window is round ([#279](https://github.com/biggo-analytics/tangwong/pull/279)), and the countdown stays readable under a firework ([#277](https://github.com/biggo-analytics/tangwong/pull/277)).
- Listening quietly in a meeting no longer counts as a voice that is too quiet ([#272](https://github.com/biggo-analytics/tangwong/pull/272)).
- The house no longer sends members internal fields of the other people inside, such as their device id. The web client never read them ([#258](https://github.com/biggo-analytics/tangwong/pull/258)).

## 2026-12-29

### Added

- **Calls to people who are not in the house** ([#227](https://github.com/biggo-analytics/tangwong/pull/227), [ADR 0045](docs/adr/0045-calls-to-people-away.en.md)). Calls also reach devices that are still connected in the background ([#226](https://github.com/biggo-analytics/tangwong/pull/226)), the Mac app ([#223](https://github.com/biggo-analytics/tangwong/pull/223)) and the Windows app ([#224](https://github.com/biggo-analytics/tangwong/pull/224)), and stop on the other devices once one has answered ([#228](https://github.com/biggo-analytics/tangwong/pull/228)).
- **Cars** with up to four seats. Whoever sits at the wheel drives, and only the people inside hear each other ([#240](https://github.com/biggo-analytics/tangwong/pull/240)).
- **Fight mode** with fists, power and falls ([#241](https://github.com/biggo-analytics/tangwong/pull/241)), and a shop with things to hold and a guard ([#255](https://github.com/biggo-analytics/tangwong/pull/255)).
- **A new house from a plan.** Choose one of six ready-made plans, built on bare land without an under-house ([#255](https://github.com/biggo-analytics/tangwong/pull/255), [ADR 0047](docs/adr/0047-new-house-plan.en.md), [ADR 0048](docs/adr/0048-houses-without-base.en.md)), and paint more land with a brush ([ADR 0049](docs/adr/0049-land-brush.en.md)).
- Press E to use the nearest thing: a chair, bed, lamp, fridge, television, coffee machine, seesaw or spring horse ([#255](https://github.com/biggo-analytics/tangwong/pull/255)).
- Farm poses with matching clothes and tools ([#239](https://github.com/biggo-analytics/tangwong/pull/239)), used while planting, watering, picking, chopping and fishing ([#255](https://github.com/biggo-analytics/tangwong/pull/255)).
- New decor: farm buildings, stalls and crops that grow ([#230](https://github.com/biggo-analytics/tangwong/pull/230)), trees that grow a stage a day ([#229](https://github.com/biggo-analytics/tangwong/pull/229)), animals, two thousand outdoor pieces and still versions of things that once moved ([#255](https://github.com/biggo-analytics/tangwong/pull/255)).
- The farmhouse theme ([#231](https://github.com/biggo-analytics/tangwong/pull/231)) and the space theme ([#234](https://github.com/biggo-analytics/tangwong/pull/234)), each with six ready-made rooms and a whole house. Thirteen ground floors ([#233](https://github.com/biggo-analytics/tangwong/pull/233)), and 17 outfits and hats ([#235](https://github.com/biggo-analytics/tangwong/pull/235)).
- Thai transcripts from an optional GPU host, with quotes by speaker ([#207](https://github.com/biggo-analytics/tangwong/pull/207), [ADR 0044](docs/adr/0044-gpu-speech.en.md)), and recaps by speaker that a person reviews before they go to Slack ([#253](https://github.com/biggo-analytics/tangwong/pull/253), [ADR 0046](docs/adr/0046-speaker-recaps.en.md)).
- Counts of errors in the web and native apps, without texts or links ([#250](https://github.com/biggo-analytics/tangwong/pull/250), [`docs/client-errors.md`](docs/client-errors.md)).

### Changed

- The decor catalogue has a list of categories and filters in place of the category bar ([#238](https://github.com/biggo-analytics/tangwong/pull/238)).
- Drawing on a shared screen has lines that fade, lines that stay and an eraser, and the locate-me button zooms in on you ([#255](https://github.com/biggo-analytics/tangwong/pull/255)).
- The classic lawn is LimeZu grass with small tufts ([#249](https://github.com/biggo-analytics/tangwong/pull/249)).
- Mac releases check their credentials and packages before they build ([#252](https://github.com/biggo-analytics/tangwong/pull/252)). The size budget of a house is 720 KiB gzip ([#243](https://github.com/biggo-analytics/tangwong/pull/243)).

### Fixed

- The Mac app can look for updates again from 0.4.1 on ([#246](https://github.com/biggo-analytics/tangwong/pull/246)).
- The wall along the bottom of a room is one wall ([#232](https://github.com/biggo-analytics/tangwong/pull/232)), and the counter-top sink shows its whole basin ([#244](https://github.com/biggo-analytics/tangwong/pull/244)).
- The activities button stays clear of the top bar on narrow phones ([#236](https://github.com/biggo-analytics/tangwong/pull/236)).
- The next chat message stays in the box when a file upload finishes ([#256](https://github.com/biggo-analytics/tangwong/pull/256)).

## 2026-12-28

### Added

- **Leave requests** with types, approval steps and teams ([#201](https://github.com/biggo-analytics/tangwong/pull/201), [ADR 0043](docs/adr/0043-leave-requests.en.md)), then holidays, the start of the year, adjustments, a CSV and a page of who is away ([#206](https://github.com/biggo-analytics/tangwong/pull/206)).
- **Notifications in the Android app** through Firebase Cloud Messaging ([#199](https://github.com/biggo-analytics/tangwong/pull/199), [#205](https://github.com/biggo-analytics/tangwong/pull/205)).
- System notifications for calls, pokes, knocks and invitations ([#225](https://github.com/biggo-analytics/tangwong/pull/225)) and for messages ([#209](https://github.com/biggo-analytics/tangwong/pull/209)) while the house is open behind another tab.
- Action items of a meeting go to a task board ([#221](https://github.com/biggo-analytics/tangwong/pull/221)).
- An account window and a menu on your picture and name ([#222](https://github.com/biggo-analytics/tangwong/pull/222)).

### Changed

- The queue, the timer and the next button of a standup stay visible when the meeting panel is folded ([#217](https://github.com/biggo-analytics/tangwong/pull/217)).
- The status menu is compact ([#216](https://github.com/biggo-analytics/tangwong/pull/216)), and the More menu fits the screen without scrolling ([#210](https://github.com/biggo-analytics/tangwong/pull/210)).
- Night mode uses white text on a deeper purple ([#212](https://github.com/biggo-analytics/tangwong/pull/212)). The size budget of a house is 640 KiB gzip ([#218](https://github.com/biggo-analytics/tangwong/pull/218)).

### Fixed

- A cached page no longer leaves a blank screen after an update ([#200](https://github.com/biggo-analytics/tangwong/pull/200)).
- A shared screen stays visible beside the meeting panel ([#202](https://github.com/biggo-analytics/tangwong/pull/202)), and its pen button is readable by day ([#203](https://github.com/biggo-analytics/tangwong/pull/203)).
- Pictures fit the image viewer ([#208](https://github.com/biggo-analytics/tangwong/pull/208)), and the phone menu leads back to the list of houses ([#213](https://github.com/biggo-analytics/tangwong/pull/213)).
- The notification settings show every group and explain what Brave needs ([#220](https://github.com/biggo-analytics/tangwong/pull/220)). Pictures and files in a chat room notify in words, and each new message alerts again ([#219](https://github.com/biggo-analytics/tangwong/pull/219)).
- The leave window matches its design and confirms each save ([#204](https://github.com/biggo-analytics/tangwong/pull/204)).

## 2026-12-27

### Added

- **An app for Windows** with WebView2 and an installer for one user ([#186](https://github.com/biggo-analytics/tangwong/pull/186)).
- Downloads for every device on the home page. Web updates wait until a call is over ([#187](https://github.com/biggo-analytics/tangwong/pull/187)).
- The task board opens full screen ([#192](https://github.com/biggo-analytics/tangwong/pull/192)), and the card window has rows of fields, a rich editor and copy options ([#190](https://github.com/biggo-analytics/tangwong/pull/190)).

### Changed

- The house menu has five buttons, each with a full-screen panel ([#191](https://github.com/biggo-analytics/tangwong/pull/191)).
- The install button moved below the downloads ([#193](https://github.com/biggo-analytics/tangwong/pull/193)).
- Both Apple apps are tested in GitHub Actions, which also verifies iPhone archives ([#184](https://github.com/biggo-analytics/tangwong/pull/184)). Android 0.1.1 was prepared for existing installs ([#196](https://github.com/biggo-analytics/tangwong/pull/196)).

### Fixed

- The Android app fills its page ([#194](https://github.com/biggo-analytics/tangwong/pull/194), [#195](https://github.com/biggo-analytics/tangwong/pull/195)) and no longer flashes blue on a tap ([#198](https://github.com/biggo-analytics/tangwong/pull/198)).
- Form fields on iPhone and menu labels on Mac stay visible ([#197](https://github.com/biggo-analytics/tangwong/pull/197)).
- A moved card keeps its files, typing in a card keeps the cursor ([#188](https://github.com/biggo-analytics/tangwong/pull/188)), and the room types in the chat form sit on one line ([#189](https://github.com/biggo-analytics/tangwong/pull/189)).

## 2026-12-26

### Added

- **An app for Mac**, and the same project for iPhone, with house links and web updates ([#183](https://github.com/biggo-analytics/tangwong/pull/183)).
- Tests of the Rust code on Windows, Linux ARM64 and macOS ([#170](https://github.com/biggo-analytics/tangwong/pull/170)), and a kit that measures battery and audio on Android devices ([#178](https://github.com/biggo-analytics/tangwong/pull/178)).

### Changed

- Prompts, instructions and error messages in clearer Thai ([#182](https://github.com/biggo-analytics/tangwong/pull/182)).
- Faster meeting audio, room placement and team workflows ([#181](https://github.com/biggo-analytics/tangwong/pull/181)), faster furniture checks, and speech clips that need less memory ([#171](https://github.com/biggo-analytics/tangwong/pull/171)).
- Dependencies: Hono 5 ([#176](https://github.com/biggo-analytics/tangwong/pull/176)), fast-check 5 ([#175](https://github.com/biggo-analytics/tangwong/pull/175)), @preact/signals 2.12 ([#174](https://github.com/biggo-analytics/tangwong/pull/174)), the tooling group ([#173](https://github.com/biggo-analytics/tangwong/pull/173)) and a GitHub action ([#172](https://github.com/biggo-analytics/tangwong/pull/172)).

## 2026-12-25

### Added

- **Task boards** in the style of Trello: the server ([#156](https://github.com/biggo-analytics/tangwong/pull/156)), the screens ([#157](https://github.com/biggo-analytics/tangwong/pull/157)) and attachments ([#158](https://github.com/biggo-analytics/tangwong/pull/158)) ([ADR 0038](docs/adr/0038-task-boards.en.md), [ADR 0041](docs/adr/0041-task-attachments.en.md)).
- **Read-only access for AI assistants** over MCP, once the owner allows it ([ADR 0036](docs/adr/0036-mcp-read-only.en.md)). The same change brought open chat rooms, group chats, mentions of a group, edits, scheduled messages, reminders, do not disturb, a shared screen that fits the page, and buttons that connect GitHub and Trello ([ADR 0037](docs/adr/0037-team-connections.en.md)) ([#160](https://github.com/biggo-analytics/tangwong/pull/160)).
- GitHub cards in several chat rooms, from several repositories ([#169](https://github.com/biggo-analytics/tangwong/pull/169), [ADR 0040](docs/adr/0040-github-chat-rooms.en.md)).
- Drag the map to look around, a welcome tour, a summary of what you missed, full-page chat, photo notes, and phone notifications for comments on your notes ([#148](https://github.com/biggo-analytics/tangwong/pull/148)).
- Board notes as cards with pictures, sketches and pins ([#122](https://github.com/biggo-analytics/tangwong/pull/122)), and hearts and comments on them ([#128](https://github.com/biggo-analytics/tangwong/pull/128)).
- Phone notifications for new messages in chat rooms ([#129](https://github.com/biggo-analytics/tangwong/pull/129)). Votes that let others add options ([#165](https://github.com/biggo-analytics/tangwong/pull/165)). A category for feature requests in the report form ([#166](https://github.com/biggo-analytics/tangwong/pull/166)). A mic button on an enlarged shared screen ([#159](https://github.com/biggo-analytics/tangwong/pull/159)).

### Changed

- Nearby chat is a view of its own, shows whom it reaches, and is no longer stored ([#155](https://github.com/biggo-analytics/tangwong/pull/155)).
- One account is in a house in one tab at a time ([#154](https://github.com/biggo-analytics/tangwong/pull/154)).
- The settings for voice and camera ([#151](https://github.com/biggo-analytics/tangwong/pull/151)) and for notifications ([#150](https://github.com/biggo-analytics/tangwong/pull/150)) are sorted into clear groups.
- Room geometry and speech filters run in Rust in the browser ([#168](https://github.com/biggo-analytics/tangwong/pull/168), [ADR 0039](docs/adr/0039-browser-wasm.en.md)).
- Batch SFU track matching, standup cutoffs, meeting lock checks, media accounting, land reclamation, scheduling polls and deep chat pages with Rust. Recheck the exact speaker connection after transcription ([#125](https://github.com/biggo-analytics/tangwong/pull/125)).
- Run all Chrome and WebKit tests alongside the other CI jobs. Balance six Chrome and ten WebKit runners using recorded file durations from two full runs, build once per browser runner and verify the complete test inventory before release ([#126](https://github.com/biggo-analytics/tangwong/pull/126), [#127](https://github.com/biggo-analytics/tangwong/pull/127)).

### Fixed

- Nearby messages of a person who erased their data or was removed disappear at once ([#161](https://github.com/biggo-analytics/tangwong/pull/161)).
- The GitHub feed of a meeting room is hidden from people outside its project ([#164](https://github.com/biggo-analytics/tangwong/pull/164)).
- The meeting room follows the day theme ([#167](https://github.com/biggo-analytics/tangwong/pull/167)), the map can be moved out from under the buttons ([#163](https://github.com/biggo-analytics/tangwong/pull/163)), and an enlarged shared screen stays above the dock ([#149](https://github.com/biggo-analytics/tangwong/pull/149)).
- The filters of the bell stay readable, and opening the bell marks notices as read ([#152](https://github.com/biggo-analytics/tangwong/pull/152)). The tour shows its full focus ring ([#153](https://github.com/biggo-analytics/tangwong/pull/153)).

## 2026-12-24

### Added

- See who is in each room, and confirm before leaving the house ([#117](https://github.com/biggo-analytics/tangwong/pull/117)).
- Set how loud each friend is, and invite several people to a game at once ([#118](https://github.com/biggo-analytics/tangwong/pull/118)).
- Show a vote on the map so that everybody can vote from a card ([#121](https://github.com/biggo-analytics/tangwong/pull/121)).
- A strong level of noise suppression against fans and keyboards ([#124](https://github.com/biggo-analytics/tangwong/pull/124)).
- Call-style game invitations, and a start-over button in every game ([#100](https://github.com/biggo-analytics/tangwong/pull/100)).
- Operators read and close reports in `/admin`, and the reporter sees the result ([#96](https://github.com/biggo-analytics/tangwong/pull/96)). Pictures can be pasted into a report ([#105](https://github.com/biggo-analytics/tangwong/pull/105)).
- Louder alert sounds, each chosen from a list ([#106](https://github.com/biggo-analytics/tangwong/pull/106)).
- Messages in the team's Slack about deploys and failures ([#109](https://github.com/biggo-analytics/tangwong/pull/109)), and a merge of a maintainer's own pull request only after verified CI ([#111](https://github.com/biggo-analytics/tangwong/pull/111)).

### Changed

- Run movement and binary message handling, bot strategies for eight games, scheduling, speech limits, quota checks and ledger calculations in Rust WebAssembly in the existing TypeScript Worker ([PR #102](https://github.com/biggo-analytics/tangwong/pull/102), [backend guide](docs/rust-wasm.en.md)). Existing house data, table snapshots, Cloudflare bindings and protocol v1 remain compatible.
- Build the pinned module from source in GitHub Actions. Check native Rust, Clippy and parity in workerd, compare two hot paths, exercise legacy and batched movement, and run browser checks for large calls, monitoring and new house layouts.
- Process shared-screen strokes, meeting summaries, room contents, game decisions, active connections, monitor history and project updates in batches with Rust. Keep legacy message formats and per-viewer privacy ([#110](https://github.com/biggo-analytics/tangwong/pull/110)).
- Extend the Worker’s Rust calculations to standups, office bookings, layout edits, furniture, game rules and monitor totals. Share poll counts within a broadcast and keep selections private. Convert microphone samples in the isolated speech container with a separate Rust module ([#107](https://github.com/biggo-analytics/tangwong/pull/107)).
- Batch house audience checks, room geometry, board rules, standup ranking and anonymous vote counts in the existing [Rust module](docs/rust-wasm.en.md). Keep v1 clients, stored houses and games compatible. CI compares adapters and exercises 10 to 50 participants ([#104](https://github.com/biggo-analytics/tangwong/pull/104)).
- Everybody is drawn as a layered character, in the 3D office too ([#123](https://github.com/biggo-analytics/tangwong/pull/123)).
- House activities are cards in categories ([#115](https://github.com/biggo-analytics/tangwong/pull/115)), the More menu is grouped ([#114](https://github.com/biggo-analytics/tangwong/pull/114)), the bell has a list by day with filters ([#119](https://github.com/biggo-analytics/tangwong/pull/119)), and drawn icons replace emoji ([#99](https://github.com/biggo-analytics/tangwong/pull/99)).
- The map and game tables do less work when nothing moves ([#101](https://github.com/biggo-analytics/tangwong/pull/101), [#103](https://github.com/biggo-analytics/tangwong/pull/103)).

### Fixed

- Dummy bots wait until their first meld to lay off cards. Restored tables with no legal bot action stop polling and still honor a pending turn deadline.
- Save a connected member’s visit before immediate navigation so the most recently visited house stays first.
- Keep the same message in view when older chat history arrives during a resize, including on WebKit ([#107](https://github.com/biggo-analytics/tangwong/pull/107)).
- Long notes and notes with several lines are kept ([#116](https://github.com/biggo-analytics/tangwong/pull/116)).
- A camera or shared screen that paused comes back with the tab ([#113](https://github.com/biggo-analytics/tangwong/pull/113)), and the picture viewer answers the first key ([#112](https://github.com/biggo-analytics/tangwong/pull/112)).
- Outlines and top walls of rooms line up with shared walls ([#120](https://github.com/biggo-analytics/tangwong/pull/120)), and the volume mixer has room for its buttons ([#108](https://github.com/biggo-analytics/tangwong/pull/108)).

## 2026-12-23

### Added

- A volume mixer for friends, music, games and alerts ([#74](https://github.com/biggo-analytics/tangwong/pull/74)), with chat and calls apart ([#86](https://github.com/biggo-analytics/tangwong/pull/86)).
- Notification settings for each chat room, kept on the server ([#75](https://github.com/biggo-analytics/tangwong/pull/75)), `@everyone` ([#72](https://github.com/biggo-analytics/tangwong/pull/72)), and a line for each day in the chat ([#85](https://github.com/biggo-analytics/tangwong/pull/85)).
- Game tables in an illustrated gallery ([#83](https://github.com/biggo-analytics/tangwong/pull/83)), and a guide to forest stumps ([#82](https://github.com/biggo-analytics/tangwong/pull/82)).

### Changed

- Calling somebody over only calls, and no longer opens a private talk ([#76](https://github.com/biggo-analytics/tangwong/pull/76)).
- Whoever started the Daily reviews its summary before it goes to Slack ([#98](https://github.com/biggo-analytics/tangwong/pull/98)).
- The house you visited last comes first, and menus follow the theme ([#81](https://github.com/biggo-analytics/tangwong/pull/81)).

### Fixed

- A new version no longer reloads the page by itself, and the ring of a call is always heard ([#84](https://github.com/biggo-analytics/tangwong/pull/84)). Private and group invitations ring ([#93](https://github.com/biggo-analytics/tangwong/pull/93)).
- Tables block their whole top, built rooms are as bright at night as the rest, and name plates follow a new name ([#70](https://github.com/biggo-analytics/tangwong/pull/70)). A person in front of a desk is drawn over the things on it ([#95](https://github.com/biggo-analytics/tangwong/pull/95)).
- A player in Find the spy can be accused again ([#79](https://github.com/biggo-analytics/tangwong/pull/79)).
- The pop-out window opens while music plays ([#90](https://github.com/biggo-analytics/tangwong/pull/90)), and its mic button is readable ([#78](https://github.com/biggo-analytics/tangwong/pull/78)). The music queue scrolls while a song is dragged ([#91](https://github.com/biggo-analytics/tangwong/pull/91), [#97](https://github.com/biggo-analytics/tangwong/pull/97)).
- The date pill and the desk note button are readable at night ([#92](https://github.com/biggo-analytics/tangwong/pull/92), [#94](https://github.com/biggo-analytics/tangwong/pull/94)).

## 2026-12-22

### Added

- Browse What’s new by month, with the full history still available. Both feature and fix pull requests now require a new Thai and English update ([#69](https://github.com/biggo-analytics/tangwong/pull/69)).
- Local mic, camera and screen sharing reminders with elapsed times, a stop-all button, three protection levels and optional system notifications ([#67](https://github.com/biggo-analytics/tangwong/pull/67)).
- An account is in a house from one device at a time, and moves with one press ([#73](https://github.com/biggo-analytics/tangwong/pull/73)).
- Votes with a choice, a sign-up list or anonymous questions ([#66](https://github.com/biggo-analytics/tangwong/pull/66)).
- Pictures and files in private chats ([#65](https://github.com/biggo-analytics/tangwong/pull/65)), and up to three pictures in a report, sent from inside a house ([#77](https://github.com/biggo-analytics/tangwong/pull/77)).

### Changed

- General is now the default for mic, camera and screen sharing reminders in browsers without a saved preference. It reminds after 15 minutes of inactivity and leaves the devices on. Continuing a screen share outside a meeting requires confirmation. Saved choices are preserved ([#69](https://github.com/biggo-analytics/tangwong/pull/69)).
- House dialogs now follow the day and night themes. Search members by name or role, filter by who is online, and open Manage beside a member to review actions and their consequences ([#69](https://github.com/biggo-analytics/tangwong/pull/69)).
- Buttons that play a song next or send it to the end of the queue ([#68](https://github.com/biggo-analytics/tangwong/pull/68)).

### Fixed

- The report category and send button keep a touch target of at least 44 pixels after rotating a phone ([#69](https://github.com/biggo-analytics/tangwong/pull/69)).
- Layered character portraits show the face instead of cropping it at the eyes. Member lists stay usable on small screens when the keyboard opens, and keyboard users can move between dialog tabs with the arrow keys ([#69](https://github.com/biggo-analytics/tangwong/pull/69)).
- Voices stay connected in meetings and crowded rooms ([#80](https://github.com/biggo-analytics/tangwong/pull/80), [ADR 0033](docs/adr/0033-voice-continuity.md)).
- The bar of active devices mutes the mic instead of letting go of it ([#71](https://github.com/biggo-analytics/tangwong/pull/71)).

## 2026-12-21

### Fixed

- Voice no longer drops after a reconnect, and the voice check shows more of what happens ([#58](https://github.com/biggo-analytics/tangwong/pull/58)).

## 2026-12-20

### Added

- **Co-owners**, whom the owner appoints and dismisses without handing the house over ([#62](https://github.com/biggo-analytics/tangwong/pull/62), [ADR 0032](docs/adr/0032-house-co-owners.en.md)).

### Changed

- Misty blue by day and indigo at night around the compact office ([#63](https://github.com/biggo-analytics/tangwong/pull/63)).

## 2026-12-19

### Added

- **Team workspaces** with tools that a room admin switches on, the page What's new, and plans that leave existing houses with full access ([#59](https://github.com/biggo-analytics/tangwong/pull/59), [ADR 0031](docs/adr/0031-team-hub.md)).
- **Sixteen festivals** with a shared calendar, decorations and souvenirs ([#61](https://github.com/biggo-analytics/tangwong/pull/61), [`docs/festivals.en.md`](docs/festivals.en.md)).

### Changed

- The signed build records cover every file that is deployed ([#60](https://github.com/biggo-analytics/tangwong/pull/60)).

## 2026-12-18

### Added

- **Transcripts of meetings** from open microphones, with Paxa on Cloudflare Containers ([#53](https://github.com/biggo-analytics/tangwong/pull/53), [ADR 0030](docs/adr/0030-meeting-speech.md)), kept for 90 days ([#56](https://github.com/biggo-analytics/tangwong/pull/56)) and shown by round ([#57](https://github.com/biggo-analytics/tangwong/pull/57)).
- Thai dictation on the device, daily work tracking and standup reports in Slack ([#51](https://github.com/biggo-analytics/tangwong/pull/51)).
- **Forest stumps** (ตอไม้กลางป่า), a game where everybody chooses at once ([#50](https://github.com/biggo-analytics/tangwong/pull/50)).
- A home page with a pixel house ([#52](https://github.com/biggo-analytics/tangwong/pull/52)), and an example of how speech becomes a draft task ([#54](https://github.com/biggo-analytics/tangwong/pull/54)).
- A small bar when a newer build is out ([#48](https://github.com/biggo-analytics/tangwong/pull/48)). The side panel folds down to icons ([#44](https://github.com/biggo-analytics/tangwong/pull/44)), and every whiteboard opens the board of the house ([#47](https://github.com/biggo-analytics/tangwong/pull/47)).

### Changed

- The house picker after sign-in was redesigned ([#55](https://github.com/biggo-analytics/tangwong/pull/55)), and one box shows only the cameras that are on ([#49](https://github.com/biggo-analytics/tangwong/pull/49)).

### Fixed

- Daily summaries reach Slack again ([#57](https://github.com/biggo-analytics/tangwong/pull/57)), and a meeting stays muted after a call ([#55](https://github.com/biggo-analytics/tangwong/pull/55)).

## 2026-12-17

### Added

- Optional Google Analytics 4 through gtag.js ([ADR 0029](docs/adr/0029-google-analytics.md)): set the Worker secret `GA_MEASUREMENT_ID` to turn it on. Page views carry cleaned addresses (no house id or invite token), the user id is a keyed hash of the member id, Google signals and ad personalisation are off, and the house, games, media and feature use send a few rate-limited events. The CSP allows only Google's GA4 hosts without ads features, and erasing your data removes the GA cookies ([#32](https://github.com/biggo-analytics/tangwong/pull/32), [#34](https://github.com/biggo-analytics/tangwong/pull/34)).
- Shared activities, focus sessions, and floors to explore ([#45](https://github.com/biggo-analytics/tangwong/pull/45)).
- A 3D view of the office and a meeting view for phones ([#40](https://github.com/biggo-analytics/tangwong/pull/40)).
- Notes on desks ([#41](https://github.com/biggo-analytics/tangwong/pull/41)) and wooden name plates ([#43](https://github.com/biggo-analytics/tangwong/pull/43)).
- Playlists in the house music ([#38](https://github.com/biggo-analytics/tangwong/pull/38)), your own camera on the call card ([#37](https://github.com/biggo-analytics/tangwong/pull/37)), and people who watch a game table ([#39](https://github.com/biggo-analytics/tangwong/pull/39)).

### Changed

- WebRTC signalling has a larger rate limit of its own ([#27](https://github.com/biggo-analytics/tangwong/pull/27)). Presses outside a menu close it ([#36](https://github.com/biggo-analytics/tangwong/pull/36)). The size budget of the web client is 500 KiB gzip ([#35](https://github.com/biggo-analytics/tangwong/pull/35)).
- One house moved to the compact plan, and what its old rooms left behind was cleaned up ([#42](https://github.com/biggo-analytics/tangwong/pull/42), [#46](https://github.com/biggo-analytics/tangwong/pull/46)).

### Fixed

- The production deploy check and the hourly production monitor no longer fail on Cloudflare's Bot Fight Mode, which answers GitHub's runners with a challenge (HTTP 403). They check the same Worker at its workers.dev address and only ask `tangwong.biggo-analytics.dev` to answer, so the automatic rollback works again. Files that a new build adds are asked again for up to a minute while the deploy reaches every location ([#33](https://github.com/biggo-analytics/tangwong/pull/33)).
- The playing label goes away as soon as a seated player closes the table ([#28](https://github.com/biggo-analytics/tangwong/pull/28)).

## 2026-12-16

### Changed

- The admin monitor shows what each person did, by name, over 7, 30 or 90 days ([ADR 0028](docs/adr/0028-usage-by-person.md)): time in the house and in each kind of area, visits and the hours they start, phone or computer, time with the mic, camera or screen share on and in calls, how often each feature is used, game rounds and play time, and the audio, video and screen traffic browsers report by path (direct, TURN, SFU). A searchable, sortable list opens each person's breakdown. Houses keep these as daily totals for 90 days; erasing your data removes them. The system section can also show Cloudflare's own TURN and SFU traffic for the month when the Worker has an analytics token, and the trend chart gains mic, camera and screen-share time and traffic by path ([#31](https://github.com/biggo-analytics/tangwong/pull/31)).
- Every value the admin monitor keeps a history for can be looked at back in time. Any quality value, activity or game opens in the trend chart, which marks the watch threshold and the range total; quality rows carry a sparkline for the chosen range; a chart under the release table shows each release's share of API samples per slot during a rollout. Incidents switch between the last 24 hours and seven days with a stacked chart by state, and the action history lists all seven days. The system section adds daily and cumulative charts of new houses and new accounts (by sign-in provider) over 30 or 90 days and open reports by day and category, and an opened house shows members by join day. Values with no stored history (online totals, the music quota of earlier days, database sizes) say so. All history is counts only, read from data that was already kept ([ADR 0027](docs/adr/0027-admin-monitor.md)) ([#30](https://github.com/biggo-analytics/tangwong/pull/30)).

## 2026-12-15

### Added

- **A monitor for operators** at `/admin`: usage, reliability and incidents ([#26](https://github.com/biggo-analytics/tangwong/pull/26), [ADR 0027](docs/adr/0027-admin-monitor.md)).
- Two stronger bots for Thai checkers, ใจถึง and เซียน ([#25](https://github.com/biggo-analytics/tangwong/pull/25)).

### Changed

- The admin monitor (`/admin`) is laid out as six sections with a sticky navigation bar: an overall status (ok, watch, problem) with a list of what needs a look, linked to its section; service quality coloured by reading guides; incidents with state filters next to the feature switches and the action history; usage trends with an axis, per-metric tiles and hatched gaps for slots with no records; houses with filters, a capacity bar and a status per house; and system data. Nothing is collapsed any more, the automatic update choice is remembered, and the monitor chunk has its own size budget instead of counting against the player client ([#29](https://github.com/biggo-analytics/tangwong/pull/29)).

## 2026-12-14

### Added

- Open **สมาชิก → สมุดประจำบ้านของฉัน** to see a private timeline, five participation levels and eight badges for each house. Members can choose one earned badge to display beside their name ([#23](https://github.com/biggo-analytics/tangwong/pull/23), [ADR 0026](docs/adr/0026-house-journal.md)).
- Thank one friend per house each day. Participation counts once per Bangkok calendar day, starting with this update. Days away never lower a level. The 100-day badge uses the original date you joined the house.
- Added a contributor guide covering development commands, the architecture and the release process ([#18](https://github.com/biggo-analytics/tangwong/pull/18)).
- A linked account now lists its houses across devices after checking current membership. Members can review linked accounts, sign out on all devices and erase account data across devices ([#20](https://github.com/biggo-analytics/tangwong/pull/20)).
- Added [Safari installation instructions and an Xcode prototype for macOS and iPhone](apps/apple/README.md). The prototype is available as source code.
- Operators can review activity and reports, resume membership indexing and verify a release against the deployed Worker version. CI rehearses local recovery and checks the previous deployment before an automatic rollback.

### Changed

- Game tables and draw & guess now update the countdown once per second. Turn rings update 20 times per second, and the หาสายลับ speaking indicator fades between two static glows to reduce repaints ([#24](https://github.com/biggo-analytics/tangwong/pull/24)).
- The browser releases each idle character's 2.3 MB pose sheet after three minutes and rebuilds it on demand.
- Game tables, screen sharing, the room builder, decoration panels and music use separate downloads. The game list no longer bundles server-only game engines and bots ([#17](https://github.com/biggo-analytics/tangwong/pull/17), [#20](https://github.com/biggo-analytics/tangwong/pull/20)).
- Navigation, chat, calls and game tables adapt to smaller screens. The map and shared board do less rendering work when idle.

### Fixed

- The turn ring used to empty halfway through a turn because each redraw reset its duration. It now tracks the full turn and reaches zero with the countdown.
- Pressing Escape as soon as a chat message menu opens now closes it reliably.
- Drawing on a shared screen no longer blocks the call controls. WebKit uses the visible viewport when the browser resizes.

## 2026-12-13

### Added

- Enabled Google, GitHub, Microsoft and LINE sign-in on the live site. Guest access remains available. The sign-in screen shows configured providers only. Facebook and Discord support exists in the code and remains disabled in production ([ADR 0021](docs/adr/0021-more-sign-in-providers.md)).
- Four house themes with owner previews, live updates and a separate day/night preference for each visitor ([#21](https://github.com/biggo-analytics/tangwong/pull/21)).
- Optional Cloudflare Realtime SFU for large house calls and meetings, with direct audio fallback ([ADR 0024](docs/adr/0024-realtime-sfu.md)) ([#21](https://github.com/biggo-analytics/tangwong/pull/21)).
- Local nine-browser WebRTC, mobile reconnect and [load tests](docs/load-test.en.md), plus a [physical phone test plan](docs/mobile-qa.en.md) ([#21](https://github.com/biggo-analytics/tangwong/pull/21)).

### Changed

- Busy houses batch nearby movement updates for compatible browsers. Existing clients still receive single position updates ([#21](https://github.com/biggo-analytics/tangwong/pull/21)).
- Repository admins may merge through a pull request only, and the settings script keeps that exception ([#22](https://github.com/biggo-analytics/tangwong/pull/22), [ADR 0025](docs/adr/0025-pr-merge-permission.md)).

## 2026-12-12

### Changed

- The house takes less of the browser's CPU. An idle map looks at its picture about half as often as the screen refreshes instead of on every frame, and paints only when something on it changed; a map hidden under a game table, the online meeting or the house call's big view is painted at most once a second; and the work done for every piece of furniture on every frame is now done once per change of the furniture. The "talking" bars in the people list and two progress bars are moved by the compositor, where they used to make the browser lay the page out on every frame. The screens that show who is talking are drawn again only when someone starts or stops, not with every reading of the mic, and a friend whose mic is off is listened for once a second instead of ten times ([#19](https://github.com/biggo-analytics/tangwong/pull/19)).

## 2026-12-11

### Added

- The compact house plan with shared walls and automatic side doors, over a smaller under-house ([#16](https://github.com/biggo-analytics/tangwong/pull/16)).
- A voice check readout for finding out why someone cannot hear someone. Open a house with `?voicecheck=1` (remembered in that browser; `?voicecheck=0` turns it off) to see, for each voice link, its state, the bytes and sound received, whether the speaker is playing, and what your own mic is doing. Nobody else sees it ([#7](https://github.com/biggo-analytics/tangwong/pull/7)).

### Changed

- House roles replace the moderator role. The owner makes roles, each with a name, a colour and any of nine permissions (decorate, build rooms, manage tables, look after desks, chat and the board, see every private chat room, ask people to leave, give roles to others), and a member may hold several roles and gets all of their permissions. Existing houses get two roles, ผู้ช่วยดูแล (every permission but giving roles) and ช่างตกแต่ง (decorate): moderators move to the first and members allowed to decorate to the second. Only the owner links a LINE group now ([ADR 0023](docs/adr/0023-house-roles-and-permissions.md)). The members dialog has tabs for members, roles and house settings, and permission changes reach everyone at once ([#10](https://github.com/biggo-analytics/tangwong/pull/10)).
- A poke rings like a call (a repeating two-tone ring for up to 12 seconds) until it is answered or you touch the page, instead of a single chime that was easy to miss ([#11](https://github.com/biggo-analytics/tangwong/pull/11)).
- Throwing an item no longer plays a whoosh and a splat. A quiet bell plays once when the item lands.
- When more people are in voice range than the link limit, links that already work are kept ahead of someone a step nearer, so who you hear does not flip back and forth as people move.
- Pen strokes and throws travel as binary frames, and the standing fans were removed ([#13](https://github.com/biggo-analytics/tangwong/pull/13)).
- The documentation was brought in line with the current code, and missing guides were added. It also describes house roles in place of moderators ([#14](https://github.com/biggo-analytics/tangwong/pull/14)).

### Fixed

- Voice comes back by itself, without reloading the page: ([#7](https://github.com/biggo-analytics/tangwong/pull/7))
  - A mic taken away by another app, a headset or an unplugged device is opened again, and the new track goes to everyone you are linked to. If the chosen mic is gone, the computer's default mic is used. An audio context the system suspended (the mic's level meter and effect run in it) is resumed.
  - A friend's voice that the system paused (a phone call, another app taking the speakers, a locked phone) plays again.
  - The relay (TURN) passwords are fetched again every two hours and when you come back to the page, so a long session can still rebuild a dropped link.
- The red hang-up button had red text on a red background. It is readable now ([#11](https://github.com/biggo-analytics/tangwong/pull/11)).
- A browser tab that was duplicated gets its own tab id, so the house no longer drops each copy as the other's ghost ([#11](https://github.com/biggo-analytics/tangwong/pull/11)).
- The person card stays inside the map and above the dock, and scrolls when it is too tall ([#11](https://github.com/biggo-analytics/tangwong/pull/11)).

## 2026-12-10

### Added

- The house owner can rename the house (`PATCH /api/houses/:id`).
- Sign-in with Facebook, Discord, Microsoft and GitHub, next to LINE and Google ([#8](https://github.com/biggo-analytics/tangwong/pull/8), [ADR 0021](docs/adr/0021-more-sign-in-providers.md)).
- `NOTICE.md`, which states what the MIT licence covers and what it does not (the LimeZu pixel art and the icons built from it, among others).
- A CI step that fails when an image file is committed, with an allowlist in `.github/allowed-images.txt`.
- Code coverage with minimum thresholds for the worker (istanbul), `packages/protocol` and the web app (V8), in addition to the game packages.
- Unit tests for the web app's logic modules (`lib`, `world`, board and art helpers), with a pixel canvas helper for drawing code.
- Tests for TURN credentials (`apps/worker/src/ice.ts`) and the LINE API calls.
- A documentation index (`docs/README.md`), an ADR index with a template (`docs/adr/README.md`) and this changelog.
- Placeholder art for people without access to the private art: `art.manifest` lists every image with its size, and `pnpm art --placeholders` draws a plain stand-in for each, so the web client builds and every test runs (ADR 0022). CI for a pull request from a fork uses them instead of failing, and the dev container falls back to them.

### Changed

- The repository was re-created as `biggo-analytics/tangwong` with rewritten history.
- Dependency updates for the runtime and tooling groups and for `actions/setup-node`.
- BigGo Analytics is named as the copyright holder, and `info@biggo-analytics.com` is given as a contact for conduct and security reports.
- `.gitignore` ignores every image type in every folder.
- `SECURITY.md` states that only the latest `main` receives fixes.
- `scripts/github-setup.sh` sets the default branch to `main` and checks that `ART_DEPLOY_KEY` is set for Actions and Dependabot.
- The preview smoke test waits until the preview serves the new build.

### Removed

- Pilot images are no longer deployed: the build drops `_pilot/`, `apps/web/public/.assetsignore` excludes it, and the smoke test checks that production does not serve it.
- Images are stripped from Playwright traces before CI uploads them (`scripts/strip-traces.mjs`).

### Fixed

- The `label` workflow runs again. It used `pull_request_target`, which GitHub blocks by default in public repositories since 2026-12-02, so every run ended in `startup_failure`. It now runs on `pull_request` and labels pull requests from branches in this repository; maintainers label pull requests from forks by hand.
- The preview workflow retries GitHub's API when it posts the preview link, and warns instead of failing when the API does not answer. The preview itself is already deployed and tested by then.
- Internal infrastructure details and a private prototype link were removed from `DEVLOG.md`.

## 2026-12-05

### Added

- New houses start with the whole office wing (rooms, corridors and a ready-made meeting room) already placed.

### Changed

- The talking ring also lights for short sounds.

### Removed

- Every image was removed from the repository. The pixel art now comes from the private art repository through `pnpm art` (see `docs/art.md`).

## 2026-12-04

### Added

- Voice changer, with a badge so others know the voice is changed.
- Play a table game from anywhere in the house, and talk with the people at the same table.
- Viewers can watch a shared screen or a camera full screen.
- An image viewer on the page instead of a new tab.
- Each built room chooses how voices carry inside it: the whole room, or only people nearby.
- A ready-made meeting room works like the house's meeting room, with its own state.
- New houses get a smaller under-house map (map v2) with an entrance in the back wall and no built-in meeting room.
- Rooms and game tables in two side-panel tabs, and a ring that shows who is talking.
- `kitty301` became a code owner alongside `chaiyaphum`.

### Changed

- Night lighting lights rooms evenly.
- The pixel art is fetched from the private art repository instead of being kept in this one.

### Fixed

- A person no longer appears twice on the map.
- Voice keeps working across tab switches.

## 2026-12-03

### Added

- Thai chess (makruk) with the counting rules.
- Members can lend and repay chips (ADR 0020).
- Web Push notifications for members who are away (ADR 0019).
- People inside the meeting room can lock it so others knock first.
- House staff can turn off adding bots per table.
- A pop-out call window, a room tools menu and help split into tabs.
- English versions of the game-module guides.

### Changed

- The `ws` package is pinned through an override, and the e2e port can be set with `E2E_PORT`.

## 2026-12-02

### Added

- Room building: land, rooms, corridors, automatic doors, interior walls, ready-made rooms and office plans, room owners with lock and knock (see `docs/ROOM_BUILDER_PLAN.md`).
- Desks, a large catalogue of decor, game table sets that can be placed in the house, and character poses.
- New games: checkers (หมากฮอส), chess and spy.
- Slack-style chat with rooms, threads, private messages, reactions, search, and files tied to chat rooms.
- Shared house music from YouTube, with optional search through `YOUTUBE_API_KEY`.

### Changed

- House chat keeps its full history instead of the latest messages only.
- Google sign-in also asks for the email address, shown only to the account owner.
- The house file quota was raised to 10 GB, and files never expire (decided on 2026-11-28, ADR 0009).
- Dependency updates (Hono, Vitest, Wrangler, Vite, Biome).

### Removed

- The 8-bit radio, replaced by house music.
- Houses are no longer erased for being idle (decided on 2026-11-28, ADR 0013).

### Fixed

- Spy players who sit at the same moment get the next free seat.
- Pilot page images are no longer copied into the production build.

## 2026-11-23

### Added

- An open-source contribution flow: pull requests with required review, automatic deploys with a smoke test, and a preview per pull request (ADR 0017).
- A merge queue, dependency review, build provenance attestations, OpenSSF Scorecard, release notes by label, Discussions and a dev container for Codespaces (ADR 0018).

### Changed

- Preact 11, TypeScript 7 and Vitest 5.

## 2026-11-22

### Added

- The meeting room has two modes: an online meeting view and sitting in the room on the map, with a shared room chat.

### Fixed

- A call whose offer was lost on the way into a private room restarts.

## 2026-11-21

### Added

- First public version: the pixel house with proximity voice, video and screen sharing over a WebRTC mesh, whisper rooms, chat, notes, whiteboard and invitations.
- Pok Deng with bots, a commit–reveal deck and a player cut, following the researched rules.
- Dummy (Thai rummy) with bots, played for points.
- File sharing, draw and guess, and a league with badges.
- Optional Google and LINE sign-in, LINE group reminders and a call size cap.
- House handover and deletion, and a layout that works on phones.
- A PDPA privacy notice, and members can erase their own data (ADR 0012).
- Operator tools (`pnpm admin`) (ADR 0013).
- House owners set up the card tables (ADR 0014).
- Games became modules on one shared table host, with tic-tac-toe as the example game (ADR 0015).
- A meeting room with a daily standup runner (ADR 0016).
- End-to-end tests in WebKit as well as Chrome.
- The MIT licence.
- Production served at `https://tangwong.biggo-analytics.dev`, with Cloudflare Web Analytics.
