# Team workspace tools

[ไทย](team-modules.md) · [Team workspace](team-hub.en.md) · [External services](team-integrations.en.md)

Open **กิจกรรม → ออฟฟิศ → พื้นที่ทีม** (activities, office, team space), or the button **พื้นที่ทีม** inside a meeting, and choose the project room. In **ตั้งค่าห้อง → งานในองค์กร**, an administrator selects each tool for that room and chooses **บันทึกการตั้งค่า**. Turning a tool off preserves its records, hides them from all roles and prevents new changes. Re-enable it to resume work.

| Tool                                                              | Who can read records                                                                                                         | How to start                                                                                          |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Release checks, knowledge, support, calendar and content planning | Project members                                                                                                              | Choose a tool, then **+ เพิ่มรายการ**                                                                   |
| Leave                                                             | The author and project administrators. Once approved, project members see the name and the time in the calendar of the house | Submit your own record. Administrators can see all submissions in the project.                        |
| Overtime and check-in                                             | The author and project administrators                                                                                        | Submit your own record. Administrators can see all submissions in the project.                        |
| Deals and quotes, recruitment                                     | Project administrators                                                                                                       | Use reference codes. Keep contact information and personal documents in the restricted source system. |

In a house with a [plan](subscriptions.en.md), release checks, knowledge, support, calendar and content planning come with **Work** or with **Team** and **Business**. Leave, overtime, check-in, deals and recruitment are part of no plan, so their switches show **นอกแพ็กเกจ** (outside the plan). Houses with the original access can use all of them.

Review access before appointing an administrator. New members can see earlier records within the permissions above. Assign a second administrator if the author also holds approval rights. All displayed times use Bangkok time.

## Check a release

1. Enter the system name and release identifier. Optionally provide a full 40-character commit SHA to find matching GitHub evidence. Any project member can press **ดึงข้อมูลจาก GitHub** on the GitHub page to refresh it before the review.
2. Open **ดูรายการตรวจและหลักฐาน**. Check the PR approval, unit and integration tests, build, DEV deployment, QA, UAT, database changes, backups and rollback plan in order. For each step, the author or an administrator adds an HTTPS evidence link and chooses **ยืนยันขั้นนี้**. If there were no database changes, link the review establishing that fact.
3. With a SHA, the first four steps suggest PRs with the same head commit. DEV and Production steps show deployments matching both SHA and environment. A squash merge can produce a different SHA. Check the actual build and supply evidence manually if necessary. Aggregate checks alone cannot confirm each individual test suite.
4. At **อนุมัติขึ้น Production**, a different administrator from the creator must supply evidence and approve. Release using the existing deployment system, then record deployment and smoke test evidence separately. **ตรวจครบแล้ว** appears after all 13 steps. People must verify the evidence themselves. Recording a step never triggers deployment.

## Knowledge and support

- **คลังความรู้** supports guides, decisions, handovers, minutes, incident reports and FAQs. Add a title, up to 1,800 characters of reviewed content and an optional reference. Search by title, category or body. Save only information suitable for the whole project.
- With **งานของฉัน** enabled and at least one task, select **สร้างร่างจากงานในโครงการ**. Choose a task, select a decision, handover or incident report, then choose **ตรวจร่าง**. A local draft uses available status, due date, results, blockers and remaining work. Add verified details and review the text before saving. The saved note is an independent copy. Later source changes will not update it.
- In **รับเรื่อง**, choose issue or feedback, redact personal information and set a resolution target of 1–720 elapsed hours from creation, including weekends. Overdue cases show a warning. One member claims a case with **รับเรื่องนี้**. If the handler leaves the project before closure, another member can claim it. The handler drafts a response and closes the case. The reply stays inside the project.
- With **งานของฉัน** enabled, choose **ติดตามงานนี้** on an open case to create or attach a project task. Verify the suggested title and date derived from the resolution target. Administrators can change the assignee. This leaves the case status alone and creates no house-wide daily task.
- To escalate an open case, an administrator with GitHub writes enabled can select **ส่งต่อเป็น GitHub Issue**. Review the destination repository, title and details, then use the two-step confirmation. Only the title and body go to GitHub. Check the destination for duplicates before retrying an uncertain delivery.

## Calendar and content

1. Enter event start and end times. If sharing is enabled and at least two people participate, choose a future 30-minute common slot to prefill the draft. See [team workspace](team-hub.en.md) for sharing rules. If another project event conflicts, choose **ใช้ช่วงว่าง** to move to the next available period of equal length. Review the suggested date and time. This check only uses the shared project calendar. Leave, overtime and personal calendars are excluded.
2. In **แผนเนื้อหา**, enter the page, publishing window and optional draft link. Request review, have a different administrator approve and mark as published after the actual post. TangWong does not publish to the page.
3. The calendar includes content plans when enabled and open task deadlines when **งานของฉัน** is enabled. Download an [.ics](https://www.rfc-editor.org/rfc/rfc5545) file or send the title and dates to a Google Calendar form for a single event. Update external copies separately after a change.
4. Appointments, content plans and tasks with a due date are also in the [calendar of the house](guide/calendar.en.md) for the members of the project. They are still changed in the team space only.

## Hours and requests

- **การลา** and **ล่วงเวลา** accept start and end times only. Overtime is limited to 24 hours. An overlapping pending or approved request from the same person blocks a new one. Another administrator confirms approval or rejection. Keep the official HR and payroll records in the organization's designated system. The house also has its own [leave forms](guide/house-owner.en.md#leave-requests), with leave types, days left and several steps of approval. The two do not count days together, so choose one of them. Approved leave of both is in the [calendar of the house](guide/calendar.en.md#who-sees-what); that of a project only for its members, as far as the house shows leave.
- In **เช็กอิน**, select home or office, save once per member per project per Bangkok day, and choose **เลิกงาน** the same day. Server timestamps determine the day.
- An administrator can configure the office reference point in **ตั้งค่าจุดอ้างอิงออฟฟิศ** with coordinates to four decimal places and a radius of 10–5,000 metres. Use a workplace location safe to share. Project members can see this stored reference when check-in is enabled. Choose **นำจุดอ้างอิงออก** before disabling the feature to delete it.
- **อนุญาตและตรวจตำแหน่ง** requests one location reading and checks the distance on the device. The accuracy circle must fit inside the selected radius for a positive result. TangWong never sends or stores the member's coordinates or distance check result on the server. Check-in is a voluntary self-report and also works without location permission.

## Administration

- **ดีลและใบเสนอราคา** tracks deal references, scope, total price in baht and expiry. Download a plain-text draft for review in the official quoting workflow. Advance to quoted and agreed or close the deal. Once the quote has expired, the deal can only be closed. Its author can still move the date while the deal is at the first step. The workspace does not deliver quotes or collect payments.
- **การรับสมัคร** tracks a position and candidate code through intake, screening, interview, offer and closure. Administrators record each status manually. There is no automated scoring or candidate evaluation.

## Retention and access checks

- Each project holds 20 release checklists, 500 check-ins and 80 records per other tool on this page, subject to 800 KiB across all ten tools. When full, the author or an administrator reviews what can be removed. Choose **ลบ → ยืนยันลบถาวร** only for records no longer needed. This cannot revoke copies already exported.
- Removing project access deletes that member's check-in, leave and overtime records. Personal erasure removes authored entries, clears affected reviewer or handler references and returns those items for review. A release rolls back to the first erased item of evidence and drops all subsequent confirmations.
- Test with sample data and separate accounts. Enable a tool for one project. Confirm that outsiders have no access, members can view only their own requests, and authors cannot approve their own submissions. Disable the tool in one tab and confirm that another tab can no longer read or write those records.
