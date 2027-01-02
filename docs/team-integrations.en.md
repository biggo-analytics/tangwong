# Team integrations

[ภาษาไทย](team-integrations.md) · [Team workspace](team-hub.en.md) · [Daily standup](design/office-brief.en.md)

Start in a test house with one meeting room, sample tasks and test destinations. The house owner can open **กิจกรรม → ออฟฟิศ → พื้นที่ทีม → ตั้งค่าห้อง** (activities, office, team space, room settings), choose features and add team members. Each room has its own team. Review membership before enabling imports. Every team member can view the imported data, including members who have no account at the source.

There are two ways to connect a room:

- **The operator** adds the room to `TEAM_INTEGRATIONS`, as described next. Slack and LINE work only this way, and so does every change that TangWong makes at Trello or GitHub.
- **A room admin** connects a GitHub repository or a Trello board in the app, for reading only. The operator first sets up one GitHub App and one Trello key for the whole site. See [Room admins connect by themselves](#room-admins-connect-by-themselves).

## Configure the Worker

Provider credentials, webhook verification and outbound requests stay in [the TypeScript integration](../apps/worker/src/team-integrations.ts). [Automation](team-automation.en.md) passes only event codes and comparison flags to Rust. The Wasm module requires no provider keys or separate callback URL.

Review pending Slack links before changing a room’s credentials. Changing its configuration invalidates the room’s cached snapshots and pending links. Other rooms with unchanged settings keep their own data.

The optional Worker secret `TEAM_INTEGRATIONS` is a JSON array. Each entry selects a house and a meeting room. Use the 10-character house ID and the room ID (`meet` or `rm` followed by a positive number). Each pair must be unique. Omit unused providers entirely. Replace every placeholder below in a secure environment. A malformed entry disables parsing of the configuration.

```json
[
  {
    "house": "abcdefgh12",
    "zone": "rm2",
    "trello": {
      "board": "<24 lowercase hex characters>",
      "key": "<API key>",
      "token": "<user token>",
      "webhookSecret": "<Power-Up application secret>",
      "write": false
    },
    "github": {
      "repo": "example-org/example-repo",
      "clientId": "<GitHub App client ID>",
      "installation": "<numeric installation ID as a string>",
      "privateKey": "<base64 of PKCS8 DER>",
      "webhookSecret": "<GitHub App webhook secret>",
      "write": false
    },
    "slack": {
      "channel": "<channel ID>",
      "token": "<bot token>",
      "teamId": "<workspace ID for shortcuts>",
      "signingSecret": "<Slack app signing secret for shortcuts>"
    },
    "line": { "to": "<group or room ID>", "token": "<channel access token>" }
  }
]
```

For local tests put the compact JSON in the ignored `apps/worker/.dev.vars` file under this name. For a managed environment verify the target Worker and enter the one-line JSON at the hidden prompt of `pnpm --filter @tangwong/worker exec wrangler secret put TEAM_INTEGRATIONS`. Replacing this secret replaces **all** routes. Keep the previous value in a secret manager for rollback. Never put credentials in command arguments, the browser, logs or a tracked file.

### Provider setup

- **Trello.** Use a dedicated account with access only to the intended board. Obtain a [Trello API key and user token](https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/) with read access. Set `board` to the full board ID. The Worker requests [lists, visible cards, member usernames and checklists](https://developer.atlassian.com/cloud/trello/guides/rest-api/nested-resources/). To allow team admins to [create, change, move and archive cards and to toggle checklist items](https://developer.atlassian.com/cloud/trello/rest/api-group-cards/), also grant write access at Trello and set `write` to `true`. A due date uses 17:00 Bangkok time.
- **GitHub.** Install a dedicated [GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) on the selected repository. Grant read access to Contents, Issues, Pull requests, Checks, Commit statuses and Deployments, and to Actions if the meeting chat should show CI runs (see [Optional webhooks](#optional-webhooks)). The Worker requests a fresh installation token for that repository and operation. Use the app client ID and installation ID. Convert the [app private key](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps) to unencrypted PKCS#8 DER inside your protected secret workflow. Standard-base64 encode the binary bytes on one line without PEM headers. Protect this value exactly like the original key. GitHub sign-in credentials are separate. To [create issues](https://docs.github.com/en/rest/issues/issues#create-an-issue), grant Issues write access and set `write` to `true`.
- **Slack.** Invite a bot with [chat:write](https://docs.slack.dev/reference/methods/chat.postMessage/) to the target channel. Use its bot token and channel ID. Team summaries use a reviewed plain-text message. Standup summaries use a separate `SLACK_STANDUP` configuration. The person who started the round [checks the summary](guide/meetings.en.md#check-the-summary-and-send-it) before it is sent. Check whether both features use the same channel.
- **LINE.** Add a LINE Official Account bot to the selected group or room. Use its channel access token and the group or room ID for [push messages](https://developers.line.biz/en/reference/messaging-api/#send-push-message). The preview shows the first seven and last five ID characters. Verify them against the intended recipient. LINE accepting the request does not confirm that everyone saw the message.

### Optional Slack message shortcut

For outbound summaries only, omit `teamId` and `signingSecret`. To propose tasks from Slack, enable **งานของฉัน** and **ส่งสรุปไป Slack** in the project. Associate a single workspace and channel with a single project for shortcuts.

1. In the Slack app, enable [message shortcuts](https://docs.slack.dev/interactivity/implementing-shortcuts/), add the `commands` scope and reinstall the app if permissions changed. Set the interactivity request URL to `https://example.invalid/api/team/slack/shortcut` using your actual domain. Set the message shortcut callback ID to `tangwong_team_task`.
2. In the route set `teamId` to the Slack workspace ID and `signingSecret` to the app's [signing secret](https://docs.slack.dev/authentication/verifying-requests-from-slack/). The Worker checks the raw form signature, a five-minute timestamp window and the exact workspace and channel. Direct messages are excluded.
3. Trigger the shortcut on a test message. Slack sends the [message payload](https://docs.slack.dev/reference/interaction-payloads/shortcuts-interaction-payload/) for verification. The Worker keeps the message link for admin review and discards the text, files, user details and response URL. The queue holds up to 30 links per project for up to 24 hours. An admin can dismiss a link or inspect it in Slack, enter a task title and confirm creation. The resulting project task and link remain visible to team members until removed.

### Optional webhooks

Without webhooks, refresh manually. For each service you enable, set its corresponding `webhookSecret` (at least 16 characters) and register the exact HTTPS callback. Replace the example domain, house and room. Use JSON payloads.

- [Trello](https://developer.atlassian.com/cloud/trello/guides/rest-api/webhooks/) uses `https://example.invalid/api/team/hooks/trello/abcdefgh12/rm2`. Set `idModel` to the configured board. The callback must answer HEAD. The signature covers the request body and exact callback URL. Avoid URL rewrites or redirects.
- [GitHub App](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) uses `https://example.invalid/api/team/hooks/github/abcdefgh12/rm2`. The app callback targets one room. Subscribe to the needed events from `issues`, `pull_request`, `pull_request_review`, `workflow_run`, `check_run`, `check_suite`, `status`, `deployment`, `deployment_status` and `push`. Only `workflow_run` says that CI is running or has passed. GitHub offers that event to apps with [read access to Actions](https://docs.github.com/en/webhooks/webhook-events-and-payloads#workflow_run). The Worker verifies the signature, installation ID and repository. Test with a supported repository event. App-level ping payloads do not trigger a refresh.

The Worker rejects payloads over 64 KiB. A verified event schedules a new read. An event from GitHub can also become a [card in the chat of the meeting room](#cards-in-the-chat-of-a-meeting-room). Repeated events are deduplicated and bursts share a refresh. The project stores a limited view for up to 24 hours. Switching off Trello or GitHub clears its imported view. Locally created tasks and links remain until removed.

## Verify before rollout

1. Enable one provider in **ตั้งค่าห้อง** and save. Open its page and press **ดึงข้อมูลจาก Trello** or **ดึงข้อมูลจาก GitHub** to import. Compare titles, owners and dates with the source. For GitHub inspect [review requests](https://docs.github.com/en/graphql/reference/pulls), [checks](https://docs.github.com/en/graphql/reference/commits) and [deployment statuses](https://docs.github.com/en/graphql/reference/deployments) separately. Merging a PR does not close a team task.
2. Confirm another team member can read the view and cannot publish. Verify an unrelated house member cannot read it. Usernames assist filtering only. Opening links requires source access.
3. Change one sample card or issue at the source. Verify the next refresh with a supported webhook or a manual read. A partial view can show up to 50 lists, 100 cards, 10 members and 20 checklist items per card, 25 open issues, 25 recently updated PRs, 10 user reviewers or assignees per item, 10 deployments and the latest 15 commits of the default branch. A commit opened with **ดูไฟล์ที่แก้** lists up to 30 files. A provider JSON response over 128 KiB, or a Trello board over 1 MiB, fails the read. A saved view is capped at 100 KiB per provider.
4. Only when approved, test a write as a team admin in an isolated destination. Check the destination and preview before confirming. Slack and LINE drafts are limited to 2,500 characters. Check the original service after any uncertain response before resending. Removing data in TangWong does not recall external messages, cards or issues.
5. To change destinations or roll back, first disable the affected room features, revoke obsolete credentials and remove unused webhooks. Restore or replace the full secret, reload the page and verify the new targets before re-enabling. Omit a provider to disconnect it.

## Room admins connect by themselves

An admin of a room, or the house owner, can connect a GitHub repository or a Trello board without the operator once the [secrets below](#new-secrets) are set. TangWong only reads through these connections. If the room has an entry for the same service in `TEAM_INTEGRATIONS`, that entry wins: the app shows “ตั้งค่าโดยผู้ดูแลระบบ” (set up by the operator), and it cannot be changed there. [ADR 0037](adr/0037-team-connections.en.md) gives the reasons.

1. In **ตั้งค่าห้อง**, switch on **GitHub และการรีวิว** or **บอร์ด Trello** and press **บันทึกการตั้งค่า**.
2. Under **การเชื่อมเครื่องมือภายนอก** (connections to external tools), press **เชื่อม GitHub** or **เชื่อม Trello**.
3. Press **เปิด GitHub เพื่ออนุญาต ↗** or **เปิด Trello เพื่ออนุญาต ↗** and give permission in the new tab. If the GitHub App is not on the repository yet, use **ติดตั้งแอปให้ repository ↗** first.
4. Go back to the tab of the house within 10 minutes. Press **เลือก repository** or **เลือกบอร์ด**, choose one from the list and press **ใช้รายการนี้**.

The list offers repositories that have the app and that you can push to (about 100 at most), or the open boards of your Trello account (100 at most). The whole team sees what is imported.

| Badge          | Meaning                                                           |
| -------------- | ----------------------------------------------------------------- |
| **ยังไม่ได้เชื่อม** | Not connected                                                     |
| **เชื่อมแล้ว**    | Connected. The app names the person who did it and the time       |
| **การเชื่อมหลุด** | GitHub or Trello no longer lets TangWong read this. Connect again |

- GitHub data refreshes by itself if the webhook of the app is set up. A Trello board that a room admin connected has no webhook. TangWong reads it again when somebody opens the [calendar of the house](guide/calendar.en.md#work-from-trello) or comes back to it. In the team space, press **ดึงข้อมูลจาก Trello** for new data.
- **ตัดการเชื่อม GitHub** or **ตัดการเชื่อม Trello**, then **ยืนยันตัดการเชื่อมและลบข้อมูลที่นำเข้า**, ends the connection and deletes the imported data. It does not take back the permission at GitHub or Trello. Do that in your account there.
- A connection belongs to the person who made it. It ends when that person leaves the house or is no longer an admin of the room. The team space then shows a notice until somebody connects again or an admin presses **รับทราบ** (understood).

### New secrets

All are optional. Set each with `pnpm --filter @tangwong/worker exec wrangler secret put <NAME>`.

| Name                         | Value                                                                   |
| ---------------------------- | ----------------------------------------------------------------------- |
| `TEAM_GITHUB_APP_ID`         | The GitHub App ID                                                       |
| `TEAM_GITHUB_PRIVATE_KEY`    | The app private key as one line of Base64 PKCS#8 DER                    |
| `TEAM_GITHUB_CLIENT_SECRET`  | The app client secret                                                   |
| `TEAM_GITHUB_WEBHOOK_SECRET` | The app webhook secret, at least 16 characters                          |
| `TEAM_TRELLO_KEY`            | The Trello API key                                                      |
| `TEAM_TOKEN_KEY`             | 32 random bytes in Base64 (`openssl rand -base64 32`) to encrypt tokens |

The GitHub button needs the first three. The Trello button needs the last two. After a change of `TEAM_TOKEN_KEY`, room admins have to connect their Trello boards again.

### Create the GitHub App

1. Create a GitHub App that any account can install, with read access to Contents, Issues, Pull requests, Checks, Commit statuses, Deployments and Actions.
2. Set both the **Callback URL** and the **Setup URL** to `https://<domain>/api/team/connect/github/callback`.
3. Set the **Webhook URL** to `https://<domain>/api/team/hooks/github-app`, add the webhook secret and subscribe to Issues, Pull request, Pull request review, Workflow run, Check run, Check suite, Status, Deployment, Deployment status and Push. Without Workflow run, no card says that CI is running or has passed. GitHub shows that event only when the app may read Actions.
4. Generate a client secret and a private key, then convert the key with `openssl pkcs8 -topk8 -nocrypt -in app.pem -outform DER | base64 | tr -d '\n'`.

### Trello

Create a Power-Up at <https://trello.com/power-ups/admin>, copy its API key and add the site's address to **Allowed origins**.

## GitHub in chat rooms ([ADR 0040](adr/0040-github-chat-rooms.en.md))

This uses the GitHub App, the secrets and the webhook `/api/team/hooks/github-app` from above. The operator has nothing more to set up.

1. The owner of the house opens **สมาชิก → ตั้งค่าบ้าน → GitHub** (members, house settings) and presses **เพิ่ม repo** (add a repository). GitHub opens in a new tab and asks for permission. If the app is not on a repository yet, press **เลือก repo เพิ่มในหน้า GitHub** (choose more repositories on GitHub) under the list of repositories in the house.
2. Back in the house, the owner ticks repositories and presses **เพิ่มที่เลือก** (add the chosen ones). The list loads by itself when the tab of the house is in front again, or with **โหลดรายการใหม่** (reload the list).
3. In a chat room, open **ตั้งค่าห้องนี้** (settings of this room). Under **ห้องนี้รับจาก GitHub** (this room receives from GitHub), press **เพิ่ม repo** and choose a repository of the house. This takes the right **ดูแลแชท** (look after the chat).
4. Open the repository in that list and choose what makes a card, and from which branches.

| Switch                                      | At first |
| ------------------------------------------- | -------- |
| **PR เปิด / merge** (opened, closed, merged) | On       |
| **รีวิว** (approved, changes asked for)       | Off      |
| **CI ล้ม** (failed)                          | On       |
| **CI ผ่าน** (passed)                         | Off      |
| **deploy** (worked, failed)                 | On       |
| **push ตรงเข้า branch** (a push to a branch) | Off      |

For the branches, **main + PR** is chosen at first. The others are **เฉพาะ main** (only main) and **กำหนดเอง** (your own names, such as `release/*`).

- One pull request or one run makes one card, and later events change that card. A house holds up to 30 repositories, and a chat room listens to up to 10. Cards stay in the room as chat history (scroll up for older ones), and a room takes up to 12 new ones in a minute.
- Everybody chooses under **แจ้งเตือนฉัน** (notify me) between **ปิด** (off, the first setting), **เฉพาะที่ไม่ผ่าน** (failures only) and **ทุกอย่าง** (everything).
- If the app loses access to a repository, its row in the house settings shows **ขาดการเชื่อม** (disconnected) until the owner gives the access back or removes the row.

### Cards in the chat of a meeting room

The cards come from two places:

- **The repository of the room.** The tool **GitHub และการรีวิว** has to be on, and the webhook needs its secret. Only the team of the room sees these cards. Below the messages, **ข้อความจาก GitHub** holds **แจ้งเตือนฉัน** for everybody in the team, with the same three choices, and for admins the switches under “ห้องนี้แสดง (ผู้ดูแลตั้งได้)”. If a run or a deploy fails, the person who started it gets a notice in the app, provided that this person filled in **ชื่อผู้ใช้ GitHub** (GitHub name) in the team space.
- **Chat rooms.** The owner of the house or an admin of the room chooses them under **แสดงการ์ดจาก** (show cards from). The meeting chat then holds the newest 20 cards of each, for everybody in the meeting who can read that chat room.

When there are cards from chat rooms, the filter **GitHub** above the messages shows **ทั้งหมด** (all), one chat room, or no cards with **ซ่อนการ์ด GitHub** (hide).
