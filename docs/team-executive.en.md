# Executive overview

[ภาษาไทย](team-executive.md) · [Team workspace guide](team-hub.en.md)

Use the overview to find projects that need support, check how long work has been blocked and compare delivery counts over 28 days within one house.

## Enable and use the overview

1. As house owner or room admin, open **กิจกรรม → ออฟฟิศ → พื้นที่ทีม** (activities, office, team space), select a meeting room and open **ตั้งค่าห้อง** (room settings).
2. Under **วางแผนและวิเคราะห์**, select **ภาพรวมผู้บริหาร**. The form also selects **งานของฉัน**. Click **บันทึกการตั้งค่า**. Repeat in each project to include.
3. Choose **ภาพรวมผู้บริหาร** from the sidebar. On a phone, use the menu below the project name. Check the project count before reading totals. Use **อัปเดตภาพรวม** for fresh counts and timings.
4. Choose **แสดงโครงการ → ติดปัญหา** to find blocked projects. Select **ดูโครงการ** to switch rooms and **งานของฉัน → ทั้งทีม** to investigate and agree on next steps. The filter affects only the project list below the totals.
5. When the team resolves a blocker, the task owner or admin uses **รายงานผล** to change the status, for example to **รอตรวจ** or **เสร็จแล้ว**. This ends the current blocked interval.

## Reading the numbers

| Metric                   | Definition                                                                                                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open work                | All unfinished tasks, including tasks in review and blocked tasks. A task past its due date in Bangkok also counts as late, so these counts overlap.                                                                                                       |
| Deliveries               | Four consecutive seven-day Bangkok calendar periods through the current time today. The latest period is compared with the preceding seven days.                                                                                                           |
| On-time percentage       | Deliveries on or before their due date divided by deliveries with a due date in the last 28 days. Eight of ten is 80% even if another three deliveries have no due date.                                                                                   |
| Average cycle time       | Elapsed time from the first working, review or blocked report to the latest completion, including waits and holidays. The average pools all timed deliveries across projects. A task closed directly without an intermediate report has no recorded start. |
| Longest current blockage | The longest ongoing blocked interval with a recorded start. Repeated blocked reports keep the original start.                                                                                                                                              |
| Cumulative blocked time  | The sum of all recorded blocked intervals on retained tasks, including completed tasks and ongoing intervals, across all dates. Two tasks blocked concurrently for two hours each contribute four hours.                                                   |

When a status changes, [the Worker](../apps/worker/src/team-project.ts) passes status flags and elapsed times to [Rust](../apps/worker/rust/src/team.rs) to calculate the tracked start, blocked duration and completion. [The overview](../apps/worker/src/team-overview.ts) uses Bangkok midnight for reporting periods. SQLite applies access filters and aggregates each room’s tasks.

## Scope and access

- The data comes from team tasks. Trello cards, GitHub items and meeting actions appear when converted into team tasks. One task with several linked sources counts once.
- Counts use current status and the latest completion. Reopening removes a task from its previous delivery period until it closes again. Editing a result while the task remains closed keeps the original completion date. Deleting a task removes it from the totals. Older records use the latest report time if completion time is absent. Only recorded blocked intervals contribute to durations.
- House owners see all active meeting rooms with both features enabled. Delegated admins see only rooms they administer. Regular members can use **ภาพรวมทีม** where enabled. That dashboard alone never enrolls a room in the executive overview.
- The server checks each room separately and returns project names, room identifiers, the reporting date and aggregates. Task descriptions, assignees, linked sources and blocker details stay in their respective project views. Review roles carefully, especially for single-person projects where totals may identify individual activity.
- If a project is missing, check its meeting status, both feature flags, admin access and the **ทั้งหมด** filter. In a house with a [plan](subscriptions.en.md), also check that the plan covers the tool and the room. Turning off **ภาพรวมผู้บริหาร** removes the room from the overview and keeps its tasks intact.
