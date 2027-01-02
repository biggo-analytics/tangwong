# Team room automation

[ภาษาไทย](team-automation.md) · [Integration and webhook setup](team-integrations.en.md)

A QA lead can watch cards entering Ready for QA, review local drafts and choose **ติดตามงานนี้** to create or link a team task. Only project administrators see rules and history. Confirmed tasks follow the existing team permissions.

## Start with drafts

1. Configure a Trello board or GitHub repository and its signed webhook using the [integration guide](team-integrations.en.md). Read access is sufficient. A GitHub repository that a room admin connected in the app works too, once the operator has set up the webhook of the app. A Trello board connected that way has no webhook: its rules look when somebody opens the [calendar of the house](guide/calendar.en.md#work-from-trello) or comes back to it. Start with a test room and sample records.
2. Under **กิจกรรม → ออฟฟิศ → พื้นที่ทีม → ตั้งค่าห้อง** (activities, office, team space, room settings), enable **กฎอัตโนมัติ** and the source. Enable **งานของฉัน** to track tasks.
3. Import the source once. Open **กฎอัตโนมัติ**, select **Trello · การ์ดย้ายคอลัมน์**, choose the destination list and click **เพิ่มกฎแบบเก็บร่าง**. New rules save local drafts only.
4. Move an existing sample card into that list in Trello. Wait for the webhook and refresh, or open the calendar of the house when the board was connected in the app. Then inspect **ผลล่าสุด** and open the card. Manual imports pause while a webhook refresh is queued or running.
5. To send automatic notifications, review the Slack channel membership, connect the bot and enable **ส่งสรุปไป Slack**. On the specific rule, open **ตั้งค่าการส่งเข้า Slack**, check the message example and channel ID, click **เปิดส่งอัตโนมัติ** and confirm. Approval only covers future matches for that rule. Existing drafts stay local.

## Trigger semantics

| Event                                                                       | Condition                                                                                          |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Card added, **Trello · พบการ์ดเพิ่มบนบอร์ด**                                    | A card becomes visible on the board. This includes restored cards and transfers from other boards. |
| Card moved, **Trello · การ์ดย้ายคอลัมน์**                                       | An existing card changes lists. Both Trello rules support a destination list filter.               |
| Issue added, **GitHub · พบ Issue เพิ่มในรายการเปิด**                           | An issue number enters the open set. This includes reopened issues.                                |
| PR approved, **GitHub · PR ผ่านการอนุมัติ**, or merged, **GitHub · รวม PR แล้ว** | A tracked PR changes to approved or gains a merge timestamp. These are separate rules.             |
| PR checks failed, **GitHub · CI ของ PR ไม่ผ่าน**                              | The combined checks enter failure or error, or fail on a different head commit on a tracked PR.    |

The Worker compares two snapshots read directly from the provider. Verified webhooks and writes from the room schedule a refresh, and the calendar of the house reads a Trello board again when somebody opens it. Bursts can collapse into one refresh and intermediate states can be missed. A manual import and the first read after the 24-hour cache expires establish a new baseline. Addition rules require a complete card list or open issue list in both snapshots. Partial checklists, member lists, PRs and deployments do not block these rules. Older snapshots with only a general partial flag skip additions conservatively. List moves and PR transitions can still match records present in both snapshots.

[TypeScript](../apps/worker/src/team-automation.ts) pairs records from the same source and handles incomplete snapshots. It passes the event code and comparison flags to [Rust](../apps/worker/rust/src/team.rs). The Worker checks permissions, saves drafts and handles Slack delivery. Source titles, links and credentials stay outside the matcher.

## Limits and rollback

- Each room supports 12 rules and retains the latest 30 results. Each result records the time, count, delivery status and up to five references. Titles and links are resolved against the current snapshot. Use **นำออกจากประวัติ** to dismiss a result.
- Slack receives only event labels, counts and reference IDs. All channel members can see them. Approved matches in one refresh share one message. Each room permits one automatic attempt per 60 seconds. Further results remain local drafts. If delivery is uncertain, check the channel. The Worker never retries an ambiguous post.
- A project edit during the source read suppresses automatic dispatch for that refresh. The author and approver must still have administrator access at dispatch. Removing or demoting the author removes their rules and related history. Removing or demoting an approver revokes their approvals.
- Use **ปิดการส่งอัตโนมัติ** to return to drafts, or **ลบกฎ** to remove the rule and its history. Disabling Slack or automation revokes all automatic approvals. Disabling a source removes its rules and history. Revoke approvals before rerouting a room. Existing Slack messages remain in Slack.
- When the room is connected to another board or repository, its old rules show **หยุดชั่วคราว** (paused). Add new rules for the new source and delete the old ones.
