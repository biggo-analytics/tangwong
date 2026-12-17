# From morning standup to handover

[ไทย](office-brief.md) · [Privacy notice](../../apps/web/src/ui/Privacy.tsx)

Choose **นั่งในห้อง** (map) or **ประชุมออนไลน์** (online), then **สแตนด์อัป**. Open **ติดตามงาน** for this room’s tasks or **เครื่องมือประชุม** for chat catch-up, diagrams and guides. Typing requires neither a mic nor a timed round.

**Before saving**, check names, dates and sensitive details. Everyone in the house can see written updates, tasks, incidents and handover notes, even when the meeting room is locked.

## Morning plan → evening review → help → tomorrow

1. **Morning.** Click **+ เพิ่มแผนเช้า** once per task. Enter the deliverable, any agreed deadline and initial blocker. You can reuse text from **วันนี้จะทำอะไร**. Choose **ยืนยันแผนเช้า** to take ownership. The limits are 140 characters for the title and 300 per detail field.
2. **Evening.** On the same card, click **อัปเดตรอบเย็น**. Select **กำลังทำ** (working) or **ติดปัญหา** (blocked). Record progress, remaining work and blockers, such as “Android passed. iOS needs renewed access.” Click **บันทึกผล**. Choosing **เสร็จแล้ว** requires an outcome and closes help and handover requests.
3. **Ask for help.** Choose **ขอคนช่วย**, select a member or **ใครก็ได้ในบ้าน** (anyone in the house), describe the need and click **ส่งคำขอช่วย**. A teammate can open **กิจกรรมในบ้าน → ขอความช่วยเหลือ** and choose **รับช่วย**. The owner stays responsible. Helpers can withdraw and owners can close requests.
4. **Tomorrow.** **ทำต่อพรุ่งนี้** moves work to tomorrow in Bangkok time. It keeps the history and deadline. Reschedule separately in **อัปเดตรอบเย็น**. Compare with the original plan via **ดูประวัติ** or reopen a task with **เปิดงานอีกครั้ง**.

Outside the room, open **กิจกรรมในบ้าน → งานของฉัน** for work involving you across rooms. Filter by **ทั้งทีม** (team), **รอคนช่วย** (help requests), **เหตุขัดข้อง** (incidents) or **ปิดแล้ว** (closed). **คัดลอกสรุป** copies the filtered list, including rows beyond the first page. **ยังไม่อัปเดตวันนี้** means there is no progress report today. Check with the owner before drawing conclusions.

## Optional voice input

Choose **เตรียมถอดเสียง**, unmute and click **เริ่มถอดเสียง**. Speak, then click **หยุดถอดเสียง**. Correct your private draft. Insert a selection or the whole draft if nothing is selected. Review the form before saving.

- **อัปเดตของฉันวันนี้** permits dictation on your turn. Select a field, then choose **เพิ่มในอัปเดต → บันทึกอัปเดต**. Saving again replaces your daily update in this room. Use **ยืนยันแผนเช้า** separately for each task that needs follow-up.
- Voice controls in **ติดตามงาน** and **เครื่องมือประชุม** use your meeting mic. Others still hear you. Recognition uses one local input without speaker identification or automatic assignment.
- Muting or changing turns stops standup update dictation. Leaving the panel or reloading discards uninserted speech drafts. If recognition stalls, review the partial text and type the rest or try again.

## Seven more ways to use the tools

1. **Incident response.** Open **ติดตามงาน → เปิดห้องเหตุขัดข้อง**. Enter the name, symptoms and impact. **เปิดเหตุ** adds an incident card to the room’s work list. Choose **บันทึกความคืบหน้า** to record attempts, findings and next steps. Select **แก้ไขแล้ว ปิดเหตุ** when resolved. Use **ดูประวัติ → สร้างร่างรายงาน** and add confirmed causes and prevention steps before copying. Draft edits stay on this page.
2. **Leave handover.** On a task or incident, click **ส่งต่องานก่อนลา**, choose a successor, enter next steps and document links, then click **ส่งให้รับช่วง**. Ownership stays with you until the recipient clicks **รับช่วงต่อ**. Acceptance closes existing help requests. Until then the recipient can decline and the sender can withdraw.
3. **Office memory.** Open **ค้นความจำออฟฟิศ**. Try “เดือนก่อนเคยเจอปัญหา iOS ไหม ใครแก้” or enter 1–8 keywords and an optional month. Search returns the 40 most recently updated tasks matching all terms in retained history. Use **ดูที่มาและวิธีที่ลอง** to verify the source. The month filters events. Cards show the latest outcome and who closed the task. Search excludes audio and DMs.
4. **Desk notes.** Tap a colleague’s reserved desk on the map → **ฝากข้อความที่โต๊ะ**. Type your note, or mute the house mic to use private dictation. Optionally choose **แนบงานจากสแตนด์อัป**, click **ส่งข้อความส่วนตัว** and confirm the recipient. On return, the **ฝากที่โต๊ะ** badge opens the DM. **ดูสถานะงาน** shows current task details.
5. **เครื่องมือประชุม → ตามให้ทัน** groups the latest 40 loaded messages in this room within the last 15 or 30 minutes. Keyword matches include the author, time and original text. Verify possible conclusions with the speaker. Open agenda and action items appear separately from the chat time window.
6. **เครื่องมือประชุม → แผนผัง** turns “ขอสิทธิ์ จากนั้นทดสอบ แล้วค่อยเปิดใช้” into a flow. Choose **เพิ่มขั้นตอนจากเสียง** after dictating, or type and click **แยกคำเชื่อม**. Edit at least two steps, one per line. Review the arrows and copy or share in room chat. The whiteboard displays the latest diagram in loaded chat. Folding it leaves drawing strokes intact.
7. **เครื่องมือประชุม → คู่มือ** creates numbered instructions. While sharing your screen, click **ปักเวลาขณะสาธิต**, then describe each step by voice or text. Check the sequence before copying or sharing. Guides contain text and time markers only, with no screenshots or video. Room chat accepts up to 30 steps and 500 characters including labels and separators for diagrams and guides. Copy longer drafts instead.

## Data and resource use

- **In the browser.** Clicking **เตรียมถอดเสียง** for the first time downloads about 57 MB of Paxa PoopeyASR weights, reused from Cache Storage until eviction. The download host may see your IP address. Recognition of Thai mixed with English runs locally on WebGPU or WebAssembly on the CPU. Paxa Labs receives neither audio nor drafts. Recognition has no API fee.
- **While active.** Panels on one page share one model and allow one dictation session at a time. The audio queue is bounded and recognition stops if processing falls behind. Closing the last prepared panel releases the model from memory. Dictation saves no audio file. Desk dictation uses a separate unpublished mic stream and stops it on completion or panel close.
- **Tasks and history.** Each house uses its own SpaceDO SQLite database. A house can have 100 open tasks. Lists load open tasks and 100 recent closures, showing ten at a time. Each task retains its initial plan plus up to 30 recent changes. Tasks expire 90 days after closure. History and searches load on demand. If you switch tabs, the task list refreshes when you return.
- **Deletion.** Task owners and board moderators can choose **ลบงาน → ยืนยันลบพร้อมประวัติ**. Permanent room removal also deletes its tasks. Personal erasure removes tasks the person ever owned, including transferred tasks, and clears member references in other tasks. Review any copies kept separately.
- **Written updates.** Each room keeps one update per member per day. New saves prune updates outside a 14-day window. The view shows each member’s latest entry from the last three days. The room keeps ten recent standup summaries.
- **Chat.** Later room participants can read shared diagrams and guides. Only sender and recipient see desk notes. Attaching a task preserves its visibility. The title can remain in a DM after task expiry. Neither room chats nor DMs expire automatically.

The [separate interactive pilot](../../apps/web/office-brief-pilot.html) uses fictional data. Open the file directly or visit `/office-brief-pilot.html` in Vite. Its controls do not change house data. Time-based help recommendations and automatic project grouping across whole conversations remain proposals.

## Closing a round and posting to Slack

After setting a due date, optionally set **เวลาส่ง (ไทย)**, for example 16:30. Actual closure uses the time the server accepted the completed result. **รอผลรอบเย็น** filters open work without a progress report since noon today. Help acceptance and carry-over do not count as progress reports.

Start **เริ่ม Daily standup** and wait for everyone to save their updates. Ending the round explicitly or advancing past the final speaker triggers one report. The start time in Bangkok determines the label, morning before noon and evening from noon. Reminders, edits outside a round and replacing an abandoned round do not trigger a post.

The report groups participants, saved updates from that day (including absent authors), all outstanding work and work closed that day in the configured room by owner. It includes plans, deadlines, results, actual closure times, blockers, next steps, helpers and handover notes. The Slack audience may extend beyond house members. Review before saving. Audio, drafts, chats and desk messages are excluded.

### Operator setup

1. Install a Slack bot with `chat:write` and invite it to the intended channel. See [Slack posting permissions](https://docs.slack.dev/reference/methods/chat.postMessage/). Copy the channel ID. Use a dedicated test channel first.
2. A member who can schedule the daily can find the house and room IDs in **สแตนด์อัป → ตั้งเวลา**. Choose one approved house and room.
3. Run `pnpm --filter @tangwong/worker exec wrangler secret put SLACK_STANDUP` for the intended environment. Enter a single JSON line at the prompt, replacing all placeholders below. Keep tokens out of commands, chat and tracked files. For local testing, use the same variable in `apps/worker/.dev.vars` with test credentials only.

```json
{ "house": "abcdefgh12", "room": "rm2", "channel": "C0000000000", "token": "<bot-token>" }
```

An absent or malformed secret disables delivery. Look for the export notice in the configured room and check the delivery status on the round summary. Long reports continue in a thread. The Worker retries once for an explicit rate limit of up to five seconds. If delivery is unconfirmed, inspect the channel before copying a report manually. Removing the secret disables future exports. Deleting data in TangWong does not remove Slack copies.
