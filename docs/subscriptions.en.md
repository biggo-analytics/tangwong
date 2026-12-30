# House plans and usage

[ไทย](subscriptions.md) · [Guide for house owners](guide/house-owner.en.md) · [Team workspace](team-hub.en.md) · [Integrations](team-integrations.en.md)

## Choose a plan

Open **Pricing** on the home page or visit `/pricing`. Choose monthly or annual billing, enter members, project rooms and cloud minutes, and select required tools. The calculator shows the lowest price that covers the selection and one alternative. Prices are in baht per house before tax, shared across all rooms.

| Plan     | Members | Project rooms | Storage | Cloud minutes per month | Monthly | Annual |
| -------- | ------: | ------------: | ------: | ----------------------: | ------: | -----: |
| Free     |       8 |             1 |  100 MB |                       0 |       0 |      0 |
| Lite     |      25 |             1 |  500 MB |                       0 |     249 |  2,739 |
| Team     |      50 |             5 |    1 GB |                     300 |     790 |  7,900 |
| Business |     100 |            10 |    3 GB |                   1,200 |   1,690 | 16,900 |

Each active membership counts once, including the owner. Banned accounts do not count. Pricing is independent of concurrent usage. The existing technical capacity remains 50 simultaneous connections per house.

For 101 or more people, or needs beyond the standard packages, choose **Prepare a quote request** at `/pricing#enterprise`. Copy the text and send it through your existing TangWong contact. The calculator never contacts sales automatically.

- **Free** includes the task board, meeting and room tools. **Lite** adds morning planning, evening summaries, help requests and team progress.
- **Lite** allows one of each add-on per house. **People** costs 99 and adds 25 seats for a total of 50. **Work** costs 149 and adds two project rooms and work management tools. **Connect** costs 149 and covers Trello, GitHub, Slack and LINE once configured. **Voice** costs 149 and adds 300 cloud minutes. **Insights** costs 299 and adds project assistance, knowledge search, workload, executive reporting, time and budgets. Automation also requires Connect.
- **Team** already covers People, Work, Connect and Voice, and accepts Insights. **Business** covers Insights as well. Annual add-ons are charged for 12 months.
- The team space tools for leave, overtime, check-in, deals and recruitment are in no plan. Only houses with the original access can switch them on. The [leave forms](guide/house-owner.en.md#leave-requests) of the house are separate and do not depend on a plan.
- A 40-person team using one board can choose Lite + People for 348 a month. Five projects and GitHub call for Team at 790 a month.
- The first 25 automatically enrolled new houses qualify for Lite at 199 for their first three consecutive monthly terms. Add-ons stay at full price. The discount does not apply to annual orders. Check the actual amount on the order after a trial or plan change.

## House owners

1. Open **อื่น ๆ → เพิ่มเติม → แพ็กเกจและการใช้งาน** (more, plan and usage). Existing unmanaged houses retain their access and show “สิทธิ์เดิม · Full Option”.
2. A participating house that has never paid or tried Lite may press **เริ่มทดลอง Lite** (start the trial) and confirm with **ยืนยันเริ่มทดลอง** once. The trial lasts 14 days and falls back to Free unless a paid order has been approved.
3. Check usage, select a plan, billing period and add-ons, review the total, press **ส่งคำขอ** (send) and confirm with **ยืนยันส่งคำขอ**. Pending orders can be cancelled with **ยกเลิกคำขอ**. Each measure warns **ใกล้เต็ม** (almost full) from 80 %, then **เต็มแล้ว** (at the limit) and **เกินสิทธิ์** (over the limit). The app never takes card details, accepts receipts or charges automatically.
4. Press **อัปเดตข้อมูล** (refresh) after operator approval. A Free or trial house starts immediately. A paid change starts at the end of the current paid term. Only one pending request or one approved future term is supported. Renew manually.
5. The owner or room administrator chooses switches in **กิจกรรม → ออฟฟิศ → พื้นที่ทีม → ตั้งค่าห้อง** (activities, office, team space, room settings). All start disabled. A purchase leaves switches and external accounts untouched. Transferring ownership cancels pending orders.

## Operators

1. Automatic enrollment is off by default. Set the optional Worker variable `PLAN_ENROLLMENT=new` in the intended pilot environment for newly created houses. Removing it stops new enrollment. Previously enrolled houses remain managed.
2. Sign in to Cloudflare Access as a subject on `MONITOR_OPERATOR_SUBS`. Expand the house in `/admin` and select **ตรวจแพ็กเกจและคำขอ**. Read-only viewers and room admins cannot manage requests.
3. Existing houses retain **Full Option** access in all rooms, including rooms created later in those houses. Operators cannot convert them to Free through the panel or API. Membership permissions, room switches and existing technical limits still apply.
4. Check the house and order against offline payment records. Enter the verified amount. **อนุมัติ** (approve) becomes active only when the amount equals the order. Confirm with **ยืนยันรายการ**, or press **ปฏิเสธ** (decline). Press **โหลดใหม่** (reload) and check recent events after any conflict or uncertain result.
5. Before launch, use a separate test environment to check the ninth member, declines, duplicate approvals, expiry and a regular member's lack of access to the owner panel.

## Expiry and overages

- Monthly and yearly terms use Bangkok time, clamping to the last day of shorter months. Cloud minutes reset on the first day of each calendar month at Bangkok midnight. Successfully transcribed cloud audio counts for each microphone, so two microphones with 5 minutes each use 10 minutes. Local transcription and voice chat are unmetered.
- Storage uses decimal MB. Existing members and files remain, while new joins and uploads over the limit are blocked.
- Project rooms count when at least one tool is configured. On downgrade, the rooms with the lowest numbers keep their tools first. Paused tools retain their data and switches. Turn off all switches in an unused room to free its slot.
- The last 36 events belong to the house and are erased with it. The ledger contains no payment card, receipt or payer name.

## API and verification

GET reads the house snapshot and POST submits an action at the current revision. The owner uses `/api/houses/:id/subscription` with a signed session. Operator routes are `/api/monitor/houses/:id/subscription` with Access and same-origin writes, or `/api/admin/houses/:id/subscription` with the separate server-side administrator bearer token. Never place a bearer token in a browser.

| Actor    | Action        | Fields in addition to action and revision                        |
| -------- | ------------- | ---------------------------------------------------------------- |
| Owner    | trial, cancel | None                                                             |
| Owner    | request       | offer containing plan, cycle (month or year) and unique addons   |
| Operator | decline       | pending order id                                                 |
| Operator | approve       | pending order id, exact integer amount in baht and promo boolean |

The server rechecks membership, order, plan compatibility and usage. A stale revision, missing order or overage returns HTTP 409. Reload before deciding again. Price and quota source is `packages/protocol/src/plans.ts`. Never update a live order by editing storage.

```sh
pnpm --filter @tangwong/protocol exec vitest run test/plans.test.ts
pnpm --filter @tangwong/web exec vitest run test/pricing.test.tsx test/subscription.test.tsx test/monitor-plan.test.tsx
pnpm run wasm:build
mkdir -p apps/web/dist
pnpm --filter @tangwong/worker exec vitest run test/subscriptions.test.ts test/subscription-api.test.ts test/monitor.test.ts
pnpm e2e e2e/pricing.spec.ts e2e/subscription.spec.ts --project=chrome
```
