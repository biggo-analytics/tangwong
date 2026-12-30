# Workload, timesheets and project costs

[ภาษาไทย](team-resources.md) · [Team Hub](team-hub.en.md) · [Leave, overtime and check-in](team-modules.en.md)

Open **กิจกรรม → ออฟฟิศ → พื้นที่ทีม** (activities, office, team space), select the room and open **ตั้งค่าห้อง → วางแผนและวิเคราะห์** (room settings, planning and analysis). Enable **ภาระงาน** (workload) and **เวลาและต้นทุน** (time and cost) independently, then choose **บันทึกการตั้งค่า**. Both use the **งานของฉัน** board. Settings also enables the board when either feature is selected. Turning off a feature or its board hides the affected data and stops writes. Re-enabling restores retained records.

| Role                      | Workload                                                   | Time and cost                                                          |
| ------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| Project member            | View team plans, set own capacity and estimate owned tasks | Submit own time and update unapproved entries                          |
| Room admin or house owner | Plan for any member and confirm suggested reassignments    | View project time, set rates and budget, review other people's entries |
| Outside the project       | No access                                                  | No access                                                              |

## Plan the week

1. In **ภาระงาน**, select any day in a Monday–Sunday week in Bangkok time. Plan for the current week or up to 12 weeks ahead.
2. Expand **จัดสรรเวลาทำงาน** under a name. Enter available minutes for this project, such as 1,800 for 30 hours. Enter zero for no availability. Unset capacity appears as missing data. Account for leave, meetings and other commitments yourself.
3. On a task, expand **ประมาณเวลาและเลือกสัปดาห์**. Enter estimated remaining minutes and select one week. Enter zero to clear the estimate. Without an explicit estimate, the board's plan date or due date determines the week. Open work from earlier weeks rolls into the current week. Completed work drops out of the plan.
4. Check **ขาดข้อมูล** for missing inputs and **เกินเวลาที่มี** for overload. Totals include only estimated work. Admins see suggested recipients with declared spare capacity and all their work estimated. Suggestions consider larger tasks first and reserve the proposed minutes to avoid recommending the same capacity twice.
5. Review skills, deadlines and constraints before choosing **ย้ายงานให้… → ยืนยันย้ายงาน**. This updates the project owner of the task and clears its existing help request. Trello and GitHub assignments remain unchanged.

For example, one 90-minute task against 60 minutes of capacity shows a 30-minute overload. A suggested recipient needs room for the entire 90 minutes.

## Record time and review cost

1. In **เวลาและต้นทุน**, select this week or an earlier week. Choose a task you own or actively assist on when help is enabled. Enter the Bangkok work date and total minutes. Add an optional note of up to 100 characters and choose **ส่งเวลาให้ตรวจ**. Keep personal and confidential information out of notes.
2. Each person has one total per task per day. Submitting again replaces that total. Pending and returned entries can be withdrawn and resubmitted while eligible. Future entries are blocked. Pending and approved minutes together cannot exceed 24 hours per person per day in this room.
3. As an admin, expand **ตั้งงบและอัตราต้นทุน**. Save the project labor budget in baht. Select a member and set the hourly cost with up to two decimal places. Approval requires an explicit rate, including zero for work without a cost.
4. Choose **รอฉันตรวจทั้งหมด** to review across weeks. Check the task, date and proposed cost. Choose **อนุมัติ** (approve) or **ส่งกลับ** (return), then confirm. An admin cannot approve their own time. A sole admin who needs to submit time should have the house owner appoint another trusted reviewer with access to the entire project.
5. Compare the selected week with cumulative approved costs. Each approved row uses the hourly rate at approval multiplied by minutes divided by 60, rounded to satang before summing. For example, 90 minutes at 200 baht per hour costs 300 baht. Future rate changes leave booked costs intact. The budget warns of overruns and still allows approval.

## Privacy and corrections

- Planning is shared. The server sends detailed time records only to their author and admins. Budget, rates and costs go only to admins. Timesheets are separate from check-in, leave and overtime. No payments or external transfers occur.
- Approved totals are locked. To correct one, a different admin can choose **จัดการประวัติ → ลบประวัติ → ยืนยันลบถาวร** to remove the row permanently before the author resubmits. Removal also subtracts the approved amount from totals. Deleting a task clears its estimate and keeps its time history. Further approval requires the referenced task to exist.
- Removing a member or erasing their personal data clears their capacities, rates and time entries, including approved amounts in project totals. Their reviewer identity is removed from others' entries while preserving approved costs. Check retention requirements and keep necessary records in an access-controlled system before removing people or history.
- A room holds up to 800 time entries. The two features share a 480 KiB limit, also subject to the project size limit. Past capacity rows are cleared on the next capacity update.

## Acceptance checks

Use a test room with an admin and two members. Try the 90-minute example and verify reassignment requires confirmation. Submit and approve a member's time, then verify the other member cannot see details or amounts. Demote a reviewer and reload to check cost visibility. Disable the two tools individually and verify reads and writes.

For a focused run, [install rustup](../README.md) and build the Worker module before invoking Vitest directly.

```bash
pnpm --filter @tangwong/protocol exec vitest run test/team-resources.test.ts
pnpm --filter @tangwong/web exec vitest run test/team-resources.test.tsx
pnpm run wasm:build
mkdir -p apps/web/dist
pnpm --filter @tangwong/worker exec vitest run test/team-resources.test.ts
```
