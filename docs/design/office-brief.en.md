# From morning standup to handover

[ไทย](office-brief.md) · [Privacy notice](../../apps/web/src/ui/Privacy.tsx)

Choose **นั่งในห้อง** (map) or **ประชุมออนไลน์** (online), then **สแตนด์อัป**. Open **ติดตามงาน** for this room’s tasks or **เครื่องมือประชุม** for meeting transcripts, chat catch-up, diagrams and guides. Typing requires neither a mic nor a timed round.

**Before saving**, check names, dates and sensitive details. Everyone in the house can see written updates, tasks, incidents and handover notes, even when the meeting room is locked.

## Morning plan → evening review → help → tomorrow

1. **Morning.** Click **+ เพิ่มแผนเช้า** once per task. Enter the deliverable, any agreed deadline and initial blocker. You can reuse text from **วันนี้จะทำอะไร**. Choose **ยืนยันแผนเช้า** to take ownership. The limits are 140 characters for the title and 300 per detail field.
2. **Evening.** On the same card, click **อัปเดตรอบเย็น**. Select **กำลังทำ** (working) or **ติดปัญหา** (blocked). Record progress, remaining work and blockers, such as “Android passed. iOS needs renewed access.” Click **บันทึกผล**. Choosing **เสร็จแล้ว** requires an outcome and closes help and handover requests.
3. **Ask for help.** Choose **ขอคนช่วย**, select a member or **ใครก็ได้ในบ้าน** (anyone in the house), describe the need and click **ส่งคำขอช่วย**. A teammate can open **กิจกรรม → ออฟฟิศ → ขอความช่วยเหลือ** (activities, office, ask for help) and choose **รับช่วย**. The owner stays responsible. Helpers can withdraw and owners can close requests.
4. **Tomorrow.** **ทำต่อพรุ่งนี้** moves work to tomorrow in Bangkok time. It keeps the history and deadline. Reschedule separately in **อัปเดตรอบเย็น**. Compare with the original plan via **ดูประวัติ** or reopen a task with **เปิดงานอีกครั้ง**.

Outside the room, open **กิจกรรม → ออฟฟิศ → งานของฉัน** (my work) for work involving you across rooms. Filter by **ทั้งทีม** (team), **รอคนช่วย** (help requests), **เหตุขัดข้อง** (incidents) or **ปิดแล้ว** (closed). **คัดลอกสรุป** copies the filtered list, including rows beyond the first page. **ยังไม่อัปเดตวันนี้** means there is no progress report today. Check with the owner before drawing conclusions.

## Meeting transcripts

On deployments with transcription enabled, **an open meeting microphone starts transcription automatically**. There is no extra prompt and you do not need to start a timed standup. The status indicator shows the current mode. Only the mic you share in the meeting room is processed. Mute to stop new input. A final segment captured before muting may appear a little later. One-to-one, group and house-wide calls are excluded.

Under **สแตนด์อัป → เครื่องมือประชุม → ตามให้ทัน → ถอดเสียงไมค์ของฉัน**, choose how speech is recognized.

- **คลาวด์ของตั้งวง** (default) sends short microphone clips through Cloudflare to the configured speech service. This can be a private GPU server or Paxa in a Cloudflare Container.
- **Paxa บนเครื่องนี้** processes your mic locally and sends the recognized text to the room. Other participants still hear your meeting audio.

Neither mode keeps an audio or video recording. **Anyone in this room, including a later arrival, can read transcript text from the previous 90 days** with each mic owner’s name and time. The transcript can miss words or misidentify speech picked up by a nearby mic. Verify decisions with the people involved.

Choose **เปิดคำบรรยายสด** to display recent speech as it reaches the room. Your own voice gets a private, on-device Paxa preview while you speak. The room receives the regular transcript when each clip is processed. Starting captions never unmutes the microphone.

### Review, copy and follow up

1. In **ตามให้ทัน**, open **บทถอดเสียงตามเวลา**. Use **ดูคำพูดก่อนหน้า** to load more history. **คัดลอกส่วนที่โหลดแล้ว** copies just the loaded transcript. Copying meeting minutes also includes those lines. Check for confidential information before pasting elsewhere.
2. Click **ใช้เป็นร่าง** by a spoken line, edit the text and choose **นำร่างไปใช้กับ**. This step is private. The original transcript remains visible in the room.
3. For an action item, choose **งานที่ต้องทำ**, check **ใครทำ** and click **เพิ่มงาน**. For an agenda item, choose **วาระประชุม → เพิ่มวาระ**. Both have a 140-character limit and become visible to the whole house.
4. For a standup, choose a field and click **ใส่ในร่างอัปเดต**. Review the combined text (300 characters per field) and click **บันทึกอัปเดต** to share it. Saving again replaces today’s update in this room. To track work across days, create a separate plan in **ติดตามงาน** and click **ยืนยันแผนเช้า**.

### Download the transcript

Select **ดาวน์โหลดทุกช่วงที่เก็บไว้ (.txt)** under **บทถอดเสียงตามเวลา** to retrieve all retained clips for this room, including earlier pages. For a single Daily, use its card’s **บทถอดเสียงรอบนี้ → ดาวน์โหลดทั้งรอบ (.txt)**. The file identifies each clip by Bangkok time, number and microphone owner. Stay in the room until the download completes. If a page fails, the app does not save a partial file. A new download may include speech still being processed during the previous attempt. Delete local copies separately.

### Optional dictation for a form

In supported forms in **ติดตามงาน** and **เครื่องมือประชุม**, click **เตรียมถอดเสียง**, unmute and click **เริ่มถอดเสียง**. Speak, then click **หยุดถอดเสียง**. Edit and insert the selection or the whole draft. Uninserted text disappears when you close the panel or reload. **The draft stays local, but your open meeting mic remains audible and automatic transcription continues where enabled.**

If the site does not offer automatic transcription, **อัปเดตของฉันวันนี้** also allows private dictation during your turn. Muting or changing turns stops it. Choose the field, then **เพิ่มในอัปเดต → บันทึกอัปเดต**.

## Seven more ways to use the tools

1. **Incident response.** Open **ติดตามงาน → เปิดห้องเหตุขัดข้อง**. Enter the name, symptoms and impact. **เปิดเหตุ** adds an incident card to the room’s work list. Choose **บันทึกความคืบหน้า** to record attempts, findings and next steps. Select **แก้ไขแล้ว ปิดเหตุ** when resolved. Use **ดูประวัติ → สร้างร่างรายงาน** and add confirmed causes and prevention steps before copying. Draft edits stay on this page.
2. **Leave handover.** On a task or incident, click **ส่งต่องานก่อนลา**, choose a successor, enter next steps and document links, then click **ส่งให้รับช่วง**. Ownership stays with you until the recipient clicks **รับช่วงต่อ**. Acceptance closes existing help requests. Until then the recipient can decline and the sender can withdraw.
3. **Office memory.** Open **ค้นความจำออฟฟิศ**. Try “เดือนก่อนเคยเจอปัญหา iOS ไหม ใครแก้” or enter 1–8 keywords and an optional month. Search returns the 40 most recently updated tasks matching all terms in retained history. Use **ดูที่มาและวิธีที่ลอง** to verify the source. The month filters events. Cards show the latest outcome and who closed the task. Search excludes audio, meeting transcripts and DMs.
4. **Desk notes.** Tap a colleague’s reserved desk on the map → **ฝากข้อความที่โต๊ะ**. Type your note, or mute the house mic to use private dictation. Optionally choose **แนบงานจากสแตนด์อัป**, click **ส่งข้อความส่วนตัว** and confirm the recipient. On return, the **ฝากที่โต๊ะ** badge opens the DM. **ดูสถานะงาน** shows current task details.
5. **เครื่องมือประชุม → ตามให้ทัน** groups up to 40 of the latest loaded chat messages and spoken lines combined from the last 15 or 30 minutes. Keyword matches include the author, time and original text. Verify possible conclusions with the speaker. Open agenda and action items appear separately from the chat time window.
6. **เครื่องมือประชุม → แผนผัง** turns “ขอสิทธิ์ จากนั้นทดสอบ แล้วค่อยเปิดใช้” into a flow. Choose **เพิ่มขั้นตอนจากเสียง** after dictating, or type and click **แยกคำเชื่อม**. Edit at least two steps, one per line. Review the arrows and copy or share in room chat. The whiteboard displays the latest diagram in loaded chat. Folding it leaves drawing strokes intact.
7. **เครื่องมือประชุม → คู่มือ** creates numbered instructions. While sharing your screen, click **ปักเวลาขณะสาธิต**, then describe each step by voice or text. Check the sequence before copying or sharing. Guides contain text and time markers only, with no screenshots or video. Room chat accepts up to 30 steps and 500 characters including labels and separators for diagrams and guides. Copy longer drafts instead.

## Data and resource use

- **On-device recognition.** The first use downloads about 57 MB of Paxa PoopeyASR weights. Cache Storage reuses them until eviction. The download host may see your IP address. The model runs on WebGPU or WebAssembly on the CPU. Paxa Labs receives neither meeting audio nor drafts.
- **While active.** Local tools on one page share a model. Only one form can dictate at a time. Audio queues are bounded. A slow network or device can leave gaps in the transcript. Check the status indicator and type any corrections into your draft. Desk dictation uses a separate unpublished mic stream and stops it on completion or panel close.
- **Transcript deletion.** Personal erasure removes your speech entries. Deleting a room permanently removes its transcript. Copied excerpts and text already saved elsewhere follow their destination’s retention rules.
- **Tasks and history.** Each house uses its own SpaceDO SQLite database. A house can have 100 open tasks. Lists load open tasks and 100 recent closures, showing ten at a time. Each task retains its initial plan plus up to 30 recent changes. Tasks expire 90 days after closure. History and searches load on demand. If you switch tabs, the task list refreshes when you return.
- **Deletion.** Task owners and board moderators can choose **ลบงาน → ยืนยันลบพร้อมประวัติ**. Permanent room removal also deletes its tasks. Personal erasure removes tasks the person ever owned, including transferred tasks, and clears member references in other tasks. Review any copies kept separately.
- **Written updates.** Each room keeps one update per member per day. New saves prune updates outside a 14-day window. The view shows each member’s latest entry from the last three days. The room keeps ten recent standup summaries.
- **Chat.** Later room participants can read shared diagrams and guides. Only sender and recipient see desk notes. Attaching a task preserves its visibility. The title can remain in a DM after task expiry. Neither room chats nor DMs expire automatically.

The [separate interactive pilot](../../apps/web/office-brief-pilot.html) uses fictional data. Open the file directly or visit `/office-brief-pilot.html` in Vite. Its controls do not change house data. Time-based help recommendations and automatic project grouping across whole conversations remain proposals.

## Put the result of a meeting on a task board

Link the meeting room to a board once, and everybody's cards are brought up to date after each meeting. This needs automatic transcription and a board in **งาน** that you are a member of. The design is [ADR 0051](../adr/0051-meeting-to-boards.en.md).

1. In the room, open the tab **สแตนด์อัป** or **งาน** and choose **เชื่อมบอร์ด**. Pick the board and what happens after a meeting:
   - **ลงบอร์ดให้เลย** puts what is clear on the board at once and leaves the rest for you to check. Only an admin of the board can choose it.
   - **ให้ฉันตรวจก่อน** changes nothing until somebody presses **ลงบอร์ด**.
2. Talk as usual. Say who does what and by when, what is finished and what is stuck, and call the work what its card is called. During a Daily the open cards of whoever is speaking stand under the clock.
3. The assistant reads the meeting 45 seconds after a Daily ends, two minutes after the room becomes empty, or when you press **อัปเดตบอร์ดจากประชุมนี้**. A strip in the room says how far it is. Whoever linked the room and the board's admins are notified, if they were in the meeting.
4. Open the list. Every line stands under the person it belongs to and shows the change, such as “กำลังทำ → เสร็จแล้ว”. A line marked **ควรตรวจ** says why. **ดูคำพูด** shows what was said, **แก้ไข** changes the title, person, date, column or card, and the switch leaves a line out. Then press **ลงบอร์ด**.
5. **เลิกทำ** takes one line back and **เลิกทำทั้งหมด** all of them. What somebody changed on a card afterwards stays.

| Said in the meeting                   | On the board                                       |
| ------------------------------------- | -------------------------------------------------- |
| “แพรวทำป้ายจุดให้น้ำนะ ภายในวันศุกร์” “ได้ค่ะ” | A new card for แพรว, due on Friday                 |
| “หน้าเข้าสู่ระบบแก้เสร็จแล้วครับ”             | The card moves to the done column                  |
| “สไลด์ทำไปครึ่งนึงแล้ว”                    | The card moves to the doing column, with a comment |
| “ส่งอีเมลไม่ได้ โดเมนโดนบล็อก”             | The label ติดปัญหา, with a comment                   |
| “เดี๋ยวบอยช่วยดูให้”                       | บอย is added to the card                           |
| “ขอเลื่อนโปสเตอร์เป็นวันที่ 12”              | A new due date                                     |

- Questions, ideas and small talk change nothing. Work that nobody took waits under **ยังไม่มีคนทำ**, and **ฉันรับเอง** takes it.
- The assistant can misunderstand, above all with a shared microphone or when a name is short. The [measured results](../../apps/asr/benchmarks/README.md) come from made-up meetings. Start with **ให้ฉันตรวจก่อน** if a wrong card would do harm.
- The list and its quotes open only for members of the board who were in that meeting or are in the room. Everybody on the board sees the cards, where **ผู้ช่วยประชุม** writes what was meant, the room, the time and who said it. Choose the board with that in mind.
- The passages, display names and the titles of this board's cards go to the inference service, which keeps none of them. Lists are deleted after 30 days.
- When the assistant is not ready, the strip says so and the board stays as it was. It tries again by itself for about 45 minutes, and **ลองใหม่** asks at once.

## Closing a round and posting to Slack

After a Daily ends, return to the same room, open **สแตนด์อัป** and scroll to the latest card. Use **ดูย้อนหลัง** for earlier rounds. The card shows Bangkok time and the number of timed turns. Skipping every turn gives a count of zero even when people spoke.

Open **บทถอดเสียงรอบนี้** to read clips that started during that round. Use **ดูคำพูดก่อนหน้า** to load earlier entries and **คัดลอกส่วนที่โหลดแล้ว** to copy the loaded lines for that round. The separate **คัดลอกสรุป** button copies times, turns and recorded blockers.

After setting a due date, optionally set **เวลาส่ง (เวลาไทย)**, for example 16:30. Actual closure uses the time the server accepted the completed result. **รอผลรอบเย็น** filters open work without a progress report since noon today. Help acceptance and carry-over do not count as progress reports.

### Review the room summary before sending

In a Slack-linked room, only the person who selected **เริ่ม Daily standup** can review and send that round’s summary. When anyone ends the round or skips the final turn, the summary waits for review. Nothing goes to Slack yet. Rounds starting before noon in Bangkok are labeled morning, and those starting at noon or later are labeled evening.

1. In the same room, open a round awaiting review and select **ตรวจสรุปก่อนส่ง Slack**. Only you can see this draft.
2. Check names and wording against **บทถอดเสียงรอบนี้**. The first draft uses keywords to select up to three excerpts per speaker. For a bulleted recap by person, choose **ให้ AI ช่วยร่าง**. Check whether a microphone picked up another speaker. If a transcript arrives late or the source changes, choose **โหลดร่างใหม่** and review again.
3. Correct the text, remove private details or write a summary if the draft is empty. People outside the house may see the Slack channel. You can close without sending. Edits are not saved for later. If you add lines yourself, leave an empty line before a person’s name, start each point with `• ` and put `—` with a space on each side after the task to make it bold. A line that starts with two spaces is a detail of the point above it.
4. Choose **ส่งไป Slack** to see the message as the channel will show it, then **ยืนยันส่งไป Slack**. The configured channel receives the round header with its date and times and the text you confirmed. Check delivery on the round card.

The draft groups available information by person. It includes saved updates for the day the round began, even from absent authors, and this room’s outstanding work and work closed that day. Items edited after the round ended may be missing from the draft. Check deadlines, results, closure times, blockers, next steps, helpers and handover notes before confirming.

The app does not attach audio, the full transcript, chat, desk messages, private drafts, meeting agenda or action lists. Previously sent messages stay unchanged.

### Summarize a general meeting

While in the room, open **เครื่องมือประชุม → ตามให้ทัน → สรุปประชุมตามช่วงเวลา**. Select up to four hours within the last 90 days in Bangkok time. Leave the end blank to use the instant you select **เปิดร่างสรุปประชุม**. The draft includes excerpts and action items created at or after the start and before the end. Action items show their current checkbox state. The author may differ from the assignee.

Review and edit before selecting **คัดลอกสรุป**. Pasted into Slack or a document, names stay bold and points stay lists. Only the house owner present in the configured room can approve a Slack post for a window containing evidence. If it overlaps a current or retained Daily round, ask the starter to use the Daily card. The house retains the last 128 opaque evidence fingerprints to prevent repeat submissions. They contain no draft text. If delivery is uncertain, check Slack before sharing another copy.

### Request AI assistance

Both reviews start with saved information and keyword selection. Selecting **ให้ AI ช่วยร่าง** sends substantive transcript clips in batches from that room and time window to the TangWong inference service. The request uses temporary speaker numbers and omits account details and Slack destinations. Spoken words may themselves contain private information.

Pathumma runs on the private GPU server that also transcribes. It groups Thai bullet points by microphone owner and task, retaining causes, impact, dependencies and deadlines when stated. The recap covers progress, reported results, open issues, next steps, requests for help and other important points. For example, if someone fixed the search page but still needs a file to test it, check that the recap distinguishes the completed fix from the pending test. In these drafts a spoken claim never closes a task. Only a room [linked to a task board](#put-the-result-of-a-meeting-on-a-task-board) changes cards.

Keyword selection covers the first 3,000 clips. AI can read up to 12,000 clips, skip acknowledgments and adjacent echoes, combine consecutive fragments from the same microphone and process batches of up to 48 passages or 8,000 UTF-16 code units. Check the processed count and partial warning if limits are reached, a batch fails or the 105-second deadline expires. When the answer is far too short for what was said, the Worker asks once more and keeps the fuller one. Full input coverage does not guarantee that every task is represented.

Open **ตรวจคำพูดต้นฉบับ** and expand a point to see Thai capture times, original words and dictionary edits. For a short answer it also shows what somebody else asked just before. Evidence refers to the original generated draft and stays out of clipboard copies and Slack. Each person’s points are grouped by status, such as ✅ ทำแล้ว (done) or ⚠️ งานค้างหรือปัญหา (open or stuck). With at least three speakers summarized, the top names who has something open or asks for help.

Daily compares retained forms and work events from the same room against the previous Bangkok day end and the last completed morning round, falling back to just before noon. It checks up to 100 tasks with open work first, skipping gaps and owner changes. A missing form or task report does not establish that a task is unfinished.

Names of speakers with substantive clips but no usable AI points appear outside the editor for review. The list is excluded from Slack. If AI is unavailable or finds no usable points, only saved information such as updates and tasks remains. You can write your own summary or choose **โหลดร่างใหม่** to return to the keyword draft. Copy any edits you want to keep before reloading.

### Operator setup

1. Install a Slack bot with `chat:write` and invite it to the intended channel. See [Slack posting permissions](https://docs.slack.dev/reference/methods/chat.postMessage/). Copy the channel ID. Use a dedicated test channel first.
2. A member who can schedule the daily can find the house and room IDs in **สแตนด์อัป → ตั้งเวลา**. Choose one approved house and room.
3. Run `pnpm --filter @tangwong/worker exec wrangler secret put SLACK_STANDUP` for the intended environment. Enter a single JSON line at the prompt, replacing all placeholders below. Keep tokens out of commands, chat and tracked files. For local testing, use the same variable in `apps/worker/.dev.vars` with test credentials only.

```json
{ "house": "abcdefgh12", "room": "rm2", "channel": "C0000000000", "token": "<bot-token>" }
```

An absent or malformed secret disables delivery. Look for the export notice in the configured room and check the delivery status on the round summary. Long reports continue in a thread. The Worker retries once for an explicit rate limit of up to five seconds. If Slack refuses the layout of a message, the Worker sends that part once more as plain text. If delivery is unconfirmed, inspect the channel before copying a report manually. Removing the secret disables future exports. Deleting data in TangWong does not remove Slack copies.
