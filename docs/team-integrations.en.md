# Team integrations

[ภาษาไทย](team-integrations.md) · [Daily standup](design/office-brief.en.md)

Start in a test house with one meeting room, sample tasks and test destinations. The house owner can open **กิจกรรมในบ้าน → พื้นที่ทีม → ตั้งค่าห้อง**, choose features and add team members. Each room has its own team. Review membership before enabling imports. Every team member can view the imported data, including members who have no account at the source.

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

- **Trello.** Use a dedicated account with access only to the intended board. Obtain a [Trello API key and user token](https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/) with read access. Set `board` to the full board ID. The Worker requests [lists, visible cards, member usernames and checklists](https://developer.atlassian.com/cloud/trello/guides/rest-api/nested-resources/). To allow team admins to [create cards, move them and toggle checklist items](https://developer.atlassian.com/cloud/trello/rest/api-group-cards/), also grant write access at Trello and set `write` to `true`. A date entered when creating a card uses 17:00 Bangkok time.
- **GitHub.** Install a dedicated [GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) on the selected repository. Grant read access to Contents, Issues, Pull requests, Checks, Commit statuses and Deployments. The Worker requests a fresh installation token for that repository and operation. Use the app client ID and installation ID. Convert the [app private key](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps) to unencrypted PKCS#8 DER inside your protected secret workflow. Standard-base64 encode the binary bytes on one line without PEM headers. Protect this value exactly like the original key. GitHub sign-in credentials are separate. To [create issues](https://docs.github.com/en/rest/issues/issues#create-an-issue), grant Issues write access and set `write` to `true`.
- **Slack.** Invite a bot with [chat:write](https://docs.slack.dev/reference/methods/chat.postMessage/) to the target channel. Use its bot token and channel ID. Team summaries use a reviewed plain-text message. Daily summaries use a separate `SLACK_STANDUP` configuration and require the starter’s approval. Check whether both features use the same channel.
- **LINE.** Add a LINE Official Account bot to the selected group or room. Use its channel access token and the group or room ID for [push messages](https://developers.line.biz/en/reference/messaging-api/#send-push-message). The preview shows the first seven and last five ID characters. Verify them against the intended recipient. LINE accepting the request does not confirm that everyone saw the message.

### Optional Slack message shortcut

For outbound summaries only, omit `teamId` and `signingSecret`. To propose tasks from Slack, enable **งานของฉัน** and **ส่งสรุปไป Slack** in the project. Associate a single workspace and channel with a single project for shortcuts.

1. In the Slack app, enable [message shortcuts](https://docs.slack.dev/interactivity/implementing-shortcuts/), add the `commands` scope and reinstall the app if permissions changed. Set the interactivity request URL to `https://example.invalid/api/team/slack/shortcut` using your actual domain. Set the message shortcut callback ID to `tangwong_team_task`.
2. In the route set `teamId` to the Slack workspace ID and `signingSecret` to the app's [signing secret](https://docs.slack.dev/authentication/verifying-requests-from-slack/). The Worker checks the raw form signature, a five-minute timestamp window and the exact workspace and channel. Direct messages are excluded.
3. Trigger the shortcut on a test message. Slack sends the [message payload](https://docs.slack.dev/reference/interaction-payloads/shortcuts-interaction-payload/) for verification. The Worker keeps the message link for admin review and discards the text, files, user details and response URL. The queue holds up to 30 links per project for up to 24 hours. An admin can dismiss a link or inspect it in Slack, enter a task title and confirm creation. The resulting project task and link remain visible to team members until removed.

### Optional webhooks

Without webhooks, refresh manually. For each service you enable, set its corresponding `webhookSecret` (at least 16 characters) and register the exact HTTPS callback. Replace the example domain, house and room. Use JSON payloads.

- [Trello](https://developer.atlassian.com/cloud/trello/guides/rest-api/webhooks/) uses `https://example.invalid/api/team/hooks/trello/abcdefgh12/rm2`. Set `idModel` to the configured board. The callback must answer HEAD. The signature covers the request body and exact callback URL. Avoid URL rewrites or redirects.
- [GitHub App](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) uses `https://example.invalid/api/team/hooks/github/abcdefgh12/rm2`. The app callback targets one room. Subscribe to the needed events from `issues`, `pull_request`, `pull_request_review`, `check_run`, `check_suite`, `status`, `deployment`, `deployment_status` and `push`. The Worker verifies the signature, installation ID and repository. Test with a supported repository event. App-level ping payloads do not trigger a refresh.

The Worker rejects payloads over 64 KiB. A verified event only schedules a new read. Repeated events are deduplicated and bursts share a refresh. The project stores a limited view for up to 24 hours. Switching off Trello or GitHub clears its imported view. Locally created tasks and links remain until removed.

## Verify before rollout

1. Enable one provider in **ตั้งค่าห้อง** and save. Open its tab and import. Compare titles, owners and dates with the source. For GitHub inspect [review requests](https://docs.github.com/en/graphql/reference/pulls), [checks](https://docs.github.com/en/graphql/reference/commits) and [deployment statuses](https://docs.github.com/en/graphql/reference/deployments) separately. Merging a PR does not close a team task.
2. Confirm another team member can read the view and cannot publish. Verify an unrelated house member cannot read it. Usernames assist filtering only. Opening links requires source access.
3. Change one sample card or issue at the source. Verify the next refresh with a supported webhook or a manual read. A partial view can show up to 50 lists, 100 cards, 10 members and 20 checklist items per card, 25 open issues, 25 recently updated PRs, 10 user reviewers or assignees per item and 10 deployments. A provider JSON response over 128 KiB fails the read. A saved view is capped at 100 KiB per provider.
4. Only when approved, test a write as a team admin in an isolated destination. Check the destination and preview before confirming. Slack and LINE drafts are limited to 2,500 characters. Check the original service after any uncertain response before resending. Removing data in TangWong does not recall external messages, cards or issues.
5. To change destinations or roll back, first disable the affected room features, revoke obsolete credentials and remove unused webhooks. Restore or replace the full secret, reload the page and verify the new targets before re-enabling. Omit a provider to disconnect it.

## Room admins connect by themselves

A room admin turns on the GitHub or Trello board tool in **Room settings**, saves, then presses **Connect GitHub** or **Connect Trello**. These connections are read-only. `TEAM_INTEGRATIONS` wins and cannot be changed from the app. See [ADR 0037](adr/0037-team-connections.en.md).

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

The GitHub button needs the first three. The Trello button needs the last two.

### Create the GitHub App

1. Create a GitHub App that any account can install, with read access to Contents, Issues, Pull requests, Checks, Commit statuses and Deployments.
2. Set both the **Callback URL** and the **Setup URL** to `https://<domain>/api/team/connect/github/callback`.
3. Set the **Webhook URL** to `https://<domain>/api/team/hooks/github-app`, add the webhook secret and subscribe to Issues, Pull request, Pull request review, Check run, Check suite, Status, Deployment, Deployment status and Push.
4. Generate a client secret and a private key, then convert the key with `openssl pkcs8 -topk8 -nocrypt -in app.pem -outform DER | base64 | tr -d '\n'`.

### Trello

Create a Power-Up at <https://trello.com/power-ups/admin>, copy its API key and add the site's address to **Allowed origins**.

## GitHub in chat rooms ([ADR 0040](adr/0040-github-chat-rooms.en.md))

This uses the same GitHub App, secrets and webhook URL as above; nothing new is configured. The house owner opens
**House settings → GitHub**, presses **Add repo**, signs in at GitHub and, back in the house, picks the repositories to
keep (the list loads by itself when the tab is focused again, or with **Reload the list**). A repository must already be
installed for the app. A chat room's settings then list the house's repositories under **GitHub in this room**, each with
its own switches and branch choice; people with the house `chat` permission who manage the room can add or change them.
Cards appear in the chat room, one per PR or run. A meeting room can show the cards of several chat rooms (**Show cards
from**) and filters them in its chat. The webhook is the `/api/team/hooks/github-app` endpoint that rooms already use. If the app loses access to a repository, its row shows as disconnected until the owner removes
it or restores access.
