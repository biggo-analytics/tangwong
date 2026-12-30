# Project assistant and knowledge search

[ภาษาไทย](team-intelligence.md) · [Team workspace](team-hub.en.md) · [Executive dashboard](team-executive.en.md)

In **กิจกรรม → ออฟฟิศ → พื้นที่ทีม** (activities, office, team space), select a meeting room. A room admin can enable either tool under **ตั้งค่าห้อง → วางแผนและวิเคราะห์** (room settings, planning and analysis) and save with **บันทึกการตั้งค่า**. Both start off. Team members run the analysis in their browser on data the server lets them see. No external AI service, cross-project training or API key is involved.

The assistant that summarizes a meeting and proposes changes to cards is something else. See [Meetings](guide/meetings.en.md#from-a-meeting-to-the-cards-of-a-board).

## Run a morning review

1. Enable **ผู้ช่วยโครงการ AI**. This also selects **งานของฉัน**. Enter due dates and ask owners to report remaining work and blockers.
2. Review completion progress, deliveries in the last seven days including today and tasks due today or in the next two days. Dates use Bangkok time. One task can be both blocked and overdue.
3. Read **ลำดับที่ควรติดตาม**. Overdue tasks come first, followed by blocked work, departed assignees and linked open PRs with failed checks. Then come tasks like earlier ones that were often late, and last the tasks that are due soon or have no due date. Disabled or stale GitHub snapshots do not trigger a warning. Blocked hours describe the current episode and are omitted when its start is unknown.
4. Press **เปิดรายการงาน** (open the task list) to follow up with owners. **ดูงานที่ต้องช่วย** and **ดูกำลังทีม** appear when relevant and enabled. The assistant never changes an owner, status or deadline.

Once six completed tasks have a due date and recorded completion time, a local k-nearest-neighbours model compares title words, original lead time and source type. It uses three to nine sufficiently similar completed tasks. A group with at least half late raises a warning showing the actual count, for example three late out of five. With insufficient evidence the review relies on current signals. The sample is small and sensitive to changes in workload or deletion of historical tasks. Treat it as context for discussion, not a calibrated probability.

## Find knowledge

1. Enable **ค้นหาความรู้ AI** and the relevant sources, such as **คลังความรู้** or **รับเรื่อง**. Documents work without enabling the board.
2. Type a short query such as “ใบรับรอง” or “PDF” in **ค้นหาในโครงการ**. Choose a source type to narrow the search. Phrase hits and BM25 matches rank first. Repeated word co-occurrence in the top matches can suggest related results, labelled with the connecting terms.
3. Read the excerpt and expand the title for original text and any link. Sources include task titles and reports, problems, room documents, support tickets and responses, and link titles. Enabling both meeting intake and work adds visible agendas, actions, updates and blockers from meeting summaries in the same room. Search does not follow links, read file contents or include chat, transcripts, personnel records or costs.
4. When a task leaves blocked status while search is enabled and the report contains a result, the project retains up to three recent problem and result pairs per task. Describe the actual fix and omit secrets. Disabling search hides these pairs and stops collecting new ones. The current result remains on the board. Deleting the task deletes its history.

Queries and the in-memory index are never persisted. Disabling a source or revoking access removes matching results when the view updates. Turning off a tool preserves its underlying records and cannot recall previous copies.

## Acceptance check

In a test room use two accounts and confirm an outsider cannot open the project. Have a member unblock a task with a result and search for both the problem and its resolution. Disable work. Task results and the assistant must disappear while enabled documents remain searchable. Disable search and revoke membership with the panel open to confirm the previous results disappear.
