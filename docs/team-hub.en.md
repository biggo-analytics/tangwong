# TangWong team workspace

[ภาษาไทย](team-hub.md) · [Organization tools](team-modules.en.md) · [Provider setup](team-integrations.en.md) · [House Daily](design/office-brief.en.md)

Each meeting room has its own project. Project tasks are separate from house-wide daily work and from the [task boards](guide/task-boards.en.md). Being able to enter a meeting does not grant project access. Project members can open their work from outside the meeting.

## Open a first project

1. As house owner, open **กิจกรรม → ออฟฟิศ → พื้นที่ทีม** (activities, office, team space) and choose a meeting room at the top. Inside a meeting, use the button **พื้นที่ทีม** directly. If the app asks for a meeting room (“เพิ่มห้องประชุมในบ้านก่อนเปิดพื้นที่ทีม”), add a room with meetings enabled first.
2. In **ตั้งค่าห้อง**, name the project. All features start off. Select **เลือกชุดงานประจำวัน** for the first seven tools, or select individual features. Choose **บันทึกการตั้งค่า**. On a phone, a menu below the project name takes the place of the sidebar.
3. Return to **ตั้งค่าห้อง → สิทธิ์ในห้องนี้**, select a house member and choose **เพิ่มสมาชิกเข้าทีม**. The owner can promote members from this list with **แต่งตั้งผู้ดูแล** and a confirmation. Choose admins trusted to view staff records and publish externally.
4. Ask a member to open **งานของฉัน → + เพิ่มงาน**, enter a title and due date, and choose **บันทึกงาน**. As admin, choose **ทั้งทีม** to see the new task. Open **ภาพรวมทีม** for open, blocked and completed work.
5. Check that a house member outside the team cannot read the project. Switch rooms to verify that settings are independent. Review membership with the project lead before importing any live data.

| Role               | Access                                                                                                                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| House owner        | Manages all rooms. Only the owner can grant, demote or remove admins. Transferring the house gives the new owner access to every project. The former owner loses access to all of them, and their attendance, requests and time records there are deleted. |
| Room admin         | Names the project, switches tools, manages regular members, assigns work, manages links, reads history and restricted records, and confirms exports to configured destinations.                                                                            |
| Team member        | Reads shared work, creates personal tasks, reports, hands work over, asks for or accepts help, reads enabled sources, sees own attendance and requests.                                                                                                    |
| Other house member | Meeting access, building permissions and locks grant no project role. The same holds for co-owners and for the other roles of the house. The owner or an admin of the room adds these people like any other member.                                        |

## Select among 28 features

| Heading in **ตั้งค่าห้อง**                                           | Menus                                                                       | Suggested use                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **งานประจำวัน** (daily work, 7)                                   | งานของฉัน · ภาพรวมทีม · งานจากที่ประชุม · แผนเช้า · สรุปเย็น · ขอคนช่วย · ห้องโครงการ | Start with one team. Enabling meeting intake, morning, evening or help in settings also enables their shared task board.                                                                                                                                            |
| **วางแผนและวิเคราะห์** (planning and analysis, 5)                  | ผู้ช่วยโครงการ AI · ค้นหาความรู้ AI · ภาระงาน · เวลาและต้นทุน · ภาพรวมผู้บริหาร        | See [local AI](team-intelligence.en.md), [workload and costs](team-resources.en.md) and the [executive view](team-executive.en.md). All except knowledge search also enable the task board.                                                                         |
| **เครื่องมือภายนอก** (external tools, 5)                            | บอร์ด Trello · GitHub และการรีวิว · ส่งสรุปไป Slack · แจ้งเหตุผ่าน LINE · กฎอัตโนมัติ  | The operator sets the destinations, or a room admin connects GitHub or Trello for reading. Start with reads. Review every destination and message using the [integration guide](team-integrations.en.md) and the guide to [automatic rules](team-automation.en.md). |
| **งานในองค์กร** (organization, 11 in all): projects and customers | ตรวจรุ่น · คลังความรู้ · รับเรื่อง                                                  | Record release evidence, draft knowledge from tasks, triage feedback, set response targets and link work.                                                                                                                                                           |
| **งานในองค์กร**: scheduling and publishing                        | ปฏิทิน · หาเวลาว่าง · แผนเนื้อหา                                                 | Choose common slots, check for conflicts, plan each page and request review.                                                                                                                                                                                        |
| **งานในองค์กร**: people and business                              | เช็กอิน · การลา · ล่วงเวลา · ดีลและใบเสนอราคา · การรับสมัคร                       | Enable only as needed. See [organization tools](team-modules.en.md) for approvals, on-device distance checks and access rules.                                                                                                                                      |

Only admins see **กฎอัตโนมัติ**, **ภาพรวมผู้บริหาร**, **ดีลและใบเสนอราคา** and **การรับสมัคร**.

A house with a plan can only use the tools and the number of rooms in that plan. A switch outside the plan is marked **นอกแพ็กเกจ**. In a room over the limit, the switches are marked **ห้องเต็ม**. A tool that was on before the plan changed is marked **พักไว้** (paused): its data stays, and it works again with the old settings once the plan covers it. Houses with the original access have none of these limits. See [Plans](subscriptions.en.md).

## A working day

- **Morning.** Pick a Trello card, issue, PR or open action item from the same meeting room. Check its title and assignee before creating or linking a task. Link up to six sources to one task, for example the meeting item, a Trello card and its PR. Each source can be linked once per project. Respect any existing meeting assignment. Select carried work in **แผนเช้า**. New tasks are planned for today.
- **During the day.** Switch between personal and team work, search, filter or open the board. Drag to start a report or choose **รายงานผล** without dragging. Select **รอตรวจ** while awaiting review. When the imported URLs match, the task shows the Trello column or GitHub review and CI status. Verify the source before closing work. Record remaining work, a blocker for **ติดปัญหา**, or a result for **เสร็จแล้ว**. Select **บันทึกผล**. A local status change does not move the Trello card or close an issue.
- **Help.** Add a help request to a task. A helper can accept without changing ownership. Open **ขอคนช่วย** through activities to find available team members, invite one to a call or enter the meeting. Hand off the task to transfer responsibility. Self-entered GitHub and Trello usernames assist matching and cannot verify identity.
- **Evening.** In **สรุปเย็น**, review open work, today's completions and missing reports. Drafts come from entered data. Edit or copy them. An authorized admin can confirm sending to Slack. LINE prepares a draft from blockers. The workspace never publishes on a timer.
- **Review.** Admins can pin HTTPS links in **ห้องโครงการ**. Expand **ภาพรวมทีม → ภาพรวมข้ามโครงการ** to see accessible projects with both work and dashboard enabled. Use counts to locate bottlenecks. Consider task complexity and help given before evaluating individuals.

## Find your work and open room documents

- Open **กิจกรรม → ออฟฟิศ → งานของฉัน** to see open assignments by due day in Bangkok. Search for a title or a project, or narrow the list by source, overdue items, work due today or blockers. Select a row to open its card, project task, daily report or meeting action. An action already sent to a board appears through that board. Daily work and meeting details stay below the list. Up to 250 board assignments (including checklists) and 250 project tasks appear, earliest deadlines first. Choose **โหลดงานใหม่** to check recent changes.
- On the 2D map and in the 3D office, a project indicator next to the meeting room name shows blocked work first, then overdue work, otherwise the number of open tasks. Select it to open **ภาพรวมทีม**. Only projects you can access with both work and dashboard enabled have indicators. They show team totals.
- An admin can pin a Google Docs, Sheets, Slides or Miro link in **ห้องโครงการ**. Choose **เปิดในห้อง** to load the viewer from the provider. Closing the preview leaves the shared link pinned. Viewing rights still depend on the provider. If a file requires sign-in or blocks embedding, use **เปิดที่ต้นทาง**. Everyone on the team can see the original URL, so avoid sensitive share tokens.

## Find common time with Google Calendar

The operator of the site enables the Calendar API for the Google project configured by `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, registers `https://<host>/api/auth/google/callback` and configures consent for `https://www.googleapis.com/auth/calendar.freebusy`. Then an admin enables **หาเวลาว่าง** for the room.

1. Each participant selects **เตรียมแชร์เวลาว่าง → เปิด Google เพื่อยืนยันการแชร์ครั้งเดียว**, chooses an account and consents. Return to the original tab and refresh. If access or the project revision changed during consent, review the new data and start again.
2. The service computes 30-minute primary calendar slots for seven days including today, weekdays 09:00–17:00 Bangkok time. It keeps free slots for up to 24 hours, without retaining event details or tokens. Members see a count and up to 12 common slots when at least two people share. Small groups can infer individual availability.
3. Prefill a project calendar draft from a common time. Recheck attendance and availability before saving. Each share is a snapshot. No automatic Google booking is made. Choose **หยุดแชร์** and confirm to remove your own slots.

The [Worker](../apps/worker/src/team-availability.ts) checks Google’s response and passes relative busy intervals to [Rust](../apps/worker/rust/src/team.rs) in batches of up to 512. The common-time calculation uses anonymous availability flags across all unexpired calendars before applying the 12-slot display limit. Account IDs and access tokens stay in TypeScript.

## Disable tools and recover

- In **ตั้งค่าห้อง**, clear a checkbox or choose **ปิดทุกเครื่องมือ**. Review the warnings and save. Durable records are hidden until re-enabled. Turning off work also disables its eight dependent menus in the UI. Disabling availability clears shared slots. Disabling Slack or work clears pending links. Confirm these removals before saving. Disabling Trello or GitHub clears the corresponding snapshot. Refresh it after re-enabling.
- Disabling a source removes its rules and history. Turning off Slack or automation revokes permission for automatic delivery. See [automation](team-automation.en.md).
- Imported task text, manually added links and external copies survive disconnects. An authorized write in flight can finish after revocation. Check the destination before retrying. Removing a member clears access, username mappings, free slots, attendance, leave, overtime and time records, including approved costs. Hand off tasks first.
- A stale write is rejected. Reload, review and resubmit. The last 100 activity records include operation attempts. Check actual outcomes at the destination.
- Each room allows 100 people including the owner, 300 tasks including closed work, 30 links and 1,500 KiB of project data. Project work has no age-based cleanup. Verify needed copies before deleting. Permanent room deletion cascades to its project.
- Minimize staff and client data. Keep passwords, secret-bearing links, medical details and résumés out of the workspace. Use reference codes for restricted documents.

## Acceptance checks

Use sample data and separate owner, admin, member and outsider accounts. Create, transfer and offer help on tasks from two tabs. Verify stale edits cannot overwrite newer changes. Disable tools and revoke access with another tab open. Verify reads and writes. Check phone and desktop layouts, cancelling Google authorization and each sandbox destination before using live services.

```bash
pnpm lint
pnpm architecture
pnpm typecheck
pnpm --filter @tangwong/protocol test
pnpm --filter @tangwong/web test
pnpm run wasm:build
mkdir -p apps/web/dist
pnpm --filter @tangwong/worker exec vitest run test/team-
pnpm e2e e2e/team-
```

The Worker suite includes [parity checks](../apps/worker/test/team-rust.test.ts) for calendars, automation and task timing. Install rustup and prepare art and local settings using the [README](../README.md). Workerd and Playwright require permission to bind local ports. Run E2E separately after other suites finish. Automated tests mock providers. Verify access with actual test accounts and isolated destinations before production.
