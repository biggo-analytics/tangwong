# Deploying TangWong to Cloudflare

> [ภาษาไทย](DEPLOY.md) · English

This document explains how to deploy TangWong to your own Cloudflare account for the first time, how to turn on the
optional features, how continuous deployment from GitHub works, what to check after a deploy, and how to roll back.
Every setting (secrets, bindings and variables) is described in [`configuration.en.md`](configuration.en.md).

## Overview

- The public [`tangwong` Worker](../apps/worker/wrangler.jsonc) answers `/api/*` and the routes that connect AI assistants (`/mcp`, `/oauth/*` and `/.well-known/*`), and serves static files from `apps/web/dist`. Wrangler ships its TypeScript entry point and Rust WebAssembly together in one Worker version.
- SQLite-backed Durable Objects hold application state. A private [`tangwong-speech` Worker](../apps/speech/wrangler.jsonc) uses a Paxa container and can route completed clips to a private GPU service. The `SPEECH` binding and a tagged app version enable it in production. Preview and staging omit this binding. See [ADR 0030](adr/0030-meeting-speech.md).

## Before you start

- A Cloudflare account with Containers enabled for the production speech service as configured.
- A running Docker engine to build and test the private speech image.
- [rustup](https://rustup.rs/). [`apps/worker/rust/rust-toolchain.toml`](../apps/worker/rust/rust-toolchain.toml) pins Rust and the `wasm32-unknown-unknown` target.
- Node.js 22.12 or later, and pnpm at the version in `packageManager` of [`package.json`](../package.json) (turn it on with
  `corepack enable`).
- The game's pixel art.

> **Important:** the web client needs the images from the private repository `biggo-analytics/tangwong-art` at build
> time for releases. Use `pnpm art --placeholders` for local development without access. For deployment, provide
> real art as described in [`art.en.md`](art.en.md).

## First deploy

1. Install the dependencies and fetch the art.

   ```bash
   pnpm install
   pnpm art
   ```

2. Edit `apps/worker/wrangler.jsonc`.
   - `routes` points at `tangwong.biggo-analytics.dev`, this project's domain. Remove `routes`, or change it to your own
     domain (see "Your own domain").
   - `FEED_ORIGIN` in `vars` is this project's `workers.dev` address. Change it to yours,
     `https://<name>.<subdomain>.workers.dev`, or remove it. Links to the calendar for other programs, and the
     unsubscribe button of mail programs, start with it.
   - To use another Worker name, change `name`.
   - Without Containers, remove `services`. The app then runs without transcription, like the previews, and you can skip
     the speech Worker in the next step.

3. Sign in to your Cloudflare account. The command opens a browser.

   ```bash
   cd apps/worker
   npx wrangler login
   ```

   Before deploying with `SPEECH`, provision `tangwong-speech` in the same account. For a manual first deployment, run the [private speech checks](testing.en.md#private-speech-container) from the repository root. Then run the following from `apps/worker` with the release commit checked out and no local edits.

   ```bash
   node ../speech/build-pcm.mjs
   pnpm exec wrangler deploy --config ../speech/wrangler.jsonc --tag "$(git rev-parse HEAD)"
   ```

   [The PCM build](../apps/speech/build-pcm.mjs) generates `apps/speech/dist/pcm.wasm` for Docker. Run it before each private speech build or deployment. The app’s `pnpm run wasm:build` and `pnpm run build:release` build the public Worker and browser modules separately from the private converter. Keep the speech service private, with no public routes or preview URLs.

4. Build and deploy (run this at the repository root).

   ```bash
   pnpm run build:release
   pnpm --filter @tangwong/worker exec wrangler deploy
   ```

   Use this bootstrap sequence for a new site without a live `/build.json`. For later releases, point [`scripts/updates.mjs`](../scripts/updates.mjs) at your own workers.dev address and use `pnpm run deploy`. This command prepares the public update history before deploying. It omits the commit tag and speech deployment. Use the tagged CI release below to enable transcription.

   The manual command, CI and previews use `pnpm run build:release`. It runs `pnpm run wasm:build`, verifies the local art checkout at
   `art.lock` and the installed images, builds the web client and runs the PWA checks against that exact output.
   Run it alone to check a release without publishing. A missing checkout, local edits under `app/`, mismatched
   files or placeholders stop the release. Run `pnpm art` with the correct checkout to reinstall the images.
   Public client builds omit source maps. Worker diagnostics keep private maps.

   `pnpm run deploy` then runs `wrangler deploy`. Include `run` to avoid invoking pnpm's built-in deploy command.
   The resulting URL has the form `https://tangwong.<subdomain>.workers.dev`.

5. Set `SESSION_SECRET`, the only required secret.

   ```bash
   cd apps/worker
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put SESSION_SECRET
   ```

   - The value must be at least 32 characters long. Until it is set, every request under `/api/` answers HTTP 500 with
     `server_misconfigured`.
   - Do not change it once people use the site. It signs sessions and invite links, and the key that matches a sign-in
     with a provider such as LINE or Google to an existing account is derived from it. If it changes, everyone is signed
     out, old invite links stop working, and linked accounts can no longer be found.

6. Check the deploy (run this at the repository root).

   ```bash
   pnpm smoke https://tangwong.<subdomain>.workers.dev
   ```

   When every check passes, open the site in Chrome and choose "Install app".

## Optional features

The features in this section are optional. A feature that is not configured stays off. What happens without each
setting is described in its subsection and in [`configuration.en.md`](configuration.en.md). Run every `npx wrangler` command in this section in `apps/worker`. `wrangler secret put` asks for the value
without showing it.

`wrangler secret put` makes a version without the tag of a commit, and automatic transcription stays off until CI deploys
again. On a site that uses transcription, set the value with these two commands instead. `<commit>` is `version.tag` from
`/api/health`, and `<version-id>` is the ID that the first command prints. The value counts after the second one.

```bash
npx wrangler versions secret put <NAME> --tag <commit>
npx wrangler versions deploy <version-id>@100%
```

### Thai speech on a GPU and Pathumma summaries

Update the VM gateway first, then the private speech Worker. Run the GPU probe below before deploying the application Worker. If rolling back, revert the application Worker first.

1. Follow the [GPU service guide](../apps/asr/README.md) to install Pruksa, connect to Pathumma 35B and configure the authenticated tunnel. Disable prompt and response logging. Check loopback readiness and confirm that gateway requests without credentials return 401.
2. Set both secrets on **`tangwong-speech`**. Use the HTTPS origin plus `/internal/tangwong/v1` without a trailing slash, then the dedicated gateway bearer. Enter values only at the hidden prompt or via protected standard input. Run from `apps/worker`.

   ```bash
   pnpm exec wrangler secret put ASR_GATEWAY_URL --config ../speech/wrangler.jsonc
   pnpm exec wrangler secret put ASR_GATEWAY_TOKEN --config ../speech/wrangler.jsonc
   ```

3. Run the guide’s contract tests and synthetic Thai audio benchmark. The [default CI probe](../apps/worker/probe-speech.mjs) checks Paxa. To check all three services after deploying the speech Worker, use an authorized Wrangler session at the repository root.

   ```bash
   SPEECH_PROBE_GPU=1 pnpm --filter @tangwong/worker exec node probe-speech.mjs
   ```

   This checks Paxa, verifies that GPU transcription returned directly and checks that Pathumma returns a `recap` for synthetic Thai text. A silent fallback fails this check. The probe sends nothing to Slack. Configure [Slack delivery](design/office-brief.en.md#operator-setup) separately on the application Worker.

Keep the Paxa container available. Removing the gateway secrets restores Paxa. The default keyword draft remains available. An AI request without a working gateway returns only saved information. Putting the result of a meeting on a task board ([ADR 0051](adr/0051-meeting-to-boards.en.md)) also needs the gateway: without it, the board stays as it is and the page says that the assistant is not ready. The probe does not test this part. See [ADR 0044](adr/0044-gpu-speech.en.md) and [ADR 0046](adr/0046-speaker-recaps.en.md).

### Your own domain

- Set `routes` in `apps/worker/wrangler.jsonc` to `[{ "pattern": "<host>", "custom_domain": true }]` and deploy again.
  Cloudflare creates the DNS record and the certificate. The domain's zone must be in the same Cloudflare account.
- The `workers.dev` address keeps working, because `workers_dev` is `true`. Cookies are separate per address, so a
  person who visits one address is not recognised on the other.
- If the zone has a WAF rate limiting rule, exempt this hostname. One page load sends many requests, and the rule may
  answer HTTP 429. The Worker already limits write requests per person with the `LIMITER` binding.
- `ALLOWED_ORIGINS` is only for a front end served from another origin. The Worker's own origin is always allowed.

### Forward TangWong's .com links to .dev

Cloudflare handles this redirect in the `biggo-analytics.com` zone, independently of Wrangler.
Keep the `.com` hostname out of the Worker's Custom Domains to avoid a DNS conflict.

- DNS has a **Proxied** A record for `tangwong` pointing to `192.0.2.1`.
- The Single Redirect **TangWong .com to .dev** matches `(http.host eq "tangwong.biggo-analytics.com")`.
  Its dynamic target is `concat("https://tangwong.biggo-analytics.dev", http.request.uri.path)` with
  HTTP 301 and **Preserve query string** enabled.

```bash
curl -sSI 'https://tangwong.biggo-analytics.com/h/abcdefghij?invite=check%2B1'
```

Expect HTTP 301 with `Location: https://tangwong.biggo-analytics.dev/h/abcdefghij?invite=check%2B1`.
To undo the alias, remove only this A record and disable this redirect rule. Leave `.dev` unchanged.

### Voice and video on strict networks (TURN)

Without it, connections use Cloudflare's STUN server only. Some people behind strict NATs or company networks may then
be unable to connect.

1. Create a TURN key in the Cloudflare dashboard under Realtime → TURN.
2. Set both secrets.

   ```bash
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   ```

### Large calls with Realtime SFU

Start with the [local tests](testing.en.md). To validate a deployment, create a separate
[Cloudflare Realtime SFU application](https://developers.cloudflare.com/realtime/sfu/api/) for the test environment.
Only use its app ID and secret on the Worker. Check the target account, Worker and expected egress costs first.
For a dedicated test Worker, run these commands in `apps/worker` with its own configuration.

```bash
npx wrangler secret put SFU_APP_ID
npx wrangler secret put SFU_APP_SECRET
```

Keep preview and production secrets separate. A fresh connection uses mesh if either setting is absent.
A house call or a room-wide meeting with at least nine participants can use the SFU. Media is encrypted separately
on each leg through Cloudflare. See [ADR 0024](adr/0024-realtime-sfu.md) and run the live checks before rollout.
To revert, remove both settings in that environment and reconnect participants. TURN credentials remain independent.

### Music search in the house (YouTube)

Without it, people can still paste links to single videos, but cannot search by words or add a whole playlist.

1. In Google Cloud Console, enable the YouTube Data API v3, create an API key under Credentials, and restrict the key to
   the YouTube Data API v3.
2. Set the secret.

   ```bash
   npx wrangler secret put YOUTUBE_API_KEY
   ```

Google's default quota is 10,000 units a day, and one search costs 101 units. The site counts its own use per UTC day in
`DirectoryDO` and stops at 9,000 units for the whole site, about 89 searches a day. Each person may search 20 times a
day, and each network 40 times. Reading a playlist counts as 5 units. Each person may read 60 a day, each network 240, and
all of them together use at most 2,000 units.

With **เล่นเพลงคล้ายกันต่อเมื่อหมดคิว** ("Play similar songs when the queue ends") on, a house also searches by itself,
at most 20 times a day. Each of these searches also counts for the person whose action ran the queue out. All houses together
use at most 6,000 units for this, so there is always something left for the people who search.

Beyond a limit, a search or a playlist answers HTTP 429 with `music_quota`. Pasting a link to one video does not use the
key, so it does not count. A network is an IPv4 address or the /64 of an IPv6 address. All of these numbers are in
[`directory-do.ts`](../apps/worker/src/directory-do.ts) and [`shares.ts`](../apps/worker/src/shares.ts).

### Signing in with a provider's account

Without any provider, people can still use everything as guests, but cannot use the same account on several devices.
The design is in [ADR 0011](adr/0011-optional-sign-in-and-line-bot.md) and
[ADR 0021](adr/0021-more-sign-in-providers.md). The subsections that follow describe each provider.

- Turn on as many providers as you like. Each is on when both of its secrets are set. The buttons appear in the order
  LINE, Google, Facebook, Discord, Microsoft, GitHub.
- The callback URL (some providers call it the redirect URI) is always `https://<host>/api/auth/<provider>/callback`,
  where `<provider>` is `line`, `google`, `facebook`, `discord`, `microsoft` or `github`. It must match the address
  people open exactly. If the site is reachable at more than one address, such as your own domain and `workers.dev`,
  register every address that should allow sign-in.
- Pull request previews take their secrets from the Preview base config, and each preview has its own address. Unless
  you set them up there, previews show no sign-in buttons.
- Providers rename the menus in their consoles from time to time. If a name below is not there, look for the menu that
  does the same job.

The Worker asks only for what it needs ([`apps/worker/src/oauth.ts`](../apps/worker/src/oauth.ts)).

| Provider  | Scope requested                          | What it gives                                                                                         |
| --------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| LINE      | `openid profile`                         | User id and display name                                                                              |
| Google    | `openid profile email`                   | User id, display name and email address, which only the account owner sees and can choose for notices |
| Facebook  | `public_profile`                         | User id and display name                                                                              |
| Discord   | `identify`                               | User id and display name                                                                              |
| Microsoft | `openid profile`                         | User id and display name                                                                              |
| GitHub    | No scope (public information, read-only) | User id and display name, or the username when no display name is set                                 |

Facebook, Discord and GitHub return an access token instead of an ID token. The Worker uses it once to read the user id
and name, then drops it. It is never stored.

### Sign in with Google

1. In Google Cloud Console, under APIs & Services → Credentials, create an OAuth client ID of type Web application.
2. Set the authorized redirect URI to `https://<host>/api/auth/google/callback`.
3. Set the secrets.

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

The same client also reaches Google Calendar, with the same redirect URI. Signing in never asks for these scopes. Each is
requested on its own, at the moment a person chooses the feature.

| Scope                   | What it does                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `calendar.events.owned` | **เพิ่มลง Google Calendar** ("Add to Google Calendar") adds one room booking to the person's main calendar                                       |
| `calendar.freebusy`     | Reads when the person is busy, once, to find a common time in a team workspace ([steps](team-hub.en.md#find-common-time-with-google-calendar)) |

For these two, turn on the Google Calendar API in the same project and add both scopes to the consent screen. The Worker
stores no token.

### Sign in with LINE

1. In the LINE Developers Console, create a Provider, then a channel of type LINE Login (choose Web app).
2. Set the callback URL to `https://<host>/api/auth/line/callback` and turn on OpenID Connect.
3. Set the secrets.

   ```bash
   npx wrangler secret put LINE_LOGIN_CHANNEL_ID
   npx wrangler secret put LINE_LOGIN_CHANNEL_SECRET
   ```

### Sign in with Facebook

1. In Meta for Developers (`developers.facebook.com`), create an app and choose the Facebook Login use case (at the
   time of writing it is called "Authenticate and request data from users with Facebook Login").
2. In the Facebook Login settings, add `https://<host>/api/auth/facebook/callback` to Valid OAuth Redirect URIs.
3. Add no permissions. The Worker asks only for `public_profile`, which needs no App Review.
4. In the app's basic settings (App settings → Basic), set the Privacy Policy URL to `https://<host>/privacy`, and set
   the user data deletion instructions URL (Data deletion instructions URL) to `https://<host>/privacy` as well, because
   that page explains how to erase data. Then copy the App ID and the App Secret.
5. Switch the app to Live mode. While it is in Development mode, only people with a role in the app can sign in.
6. Set the secrets.

   ```bash
   npx wrangler secret put FACEBOOK_APP_ID
   npx wrangler secret put FACEBOOK_APP_SECRET
   ```

The Worker sends `appsecret_proof` with every Graph API call. If the app's advanced settings offer an option to require
the app secret (Require App Secret), you can turn it on.

### Sign in with Discord

1. In the Discord Developer Portal (`discord.com/developers/applications`), create an application.
2. On the application's OAuth2 page, add the redirect `https://<host>/api/auth/discord/callback` and save.
3. Copy the Client ID, and create a new Client Secret on the same page (the secret is shown only once).
4. Set the secrets.

   ```bash
   npx wrangler secret put DISCORD_CLIENT_ID
   npx wrangler secret put DISCORD_CLIENT_SECRET
   ```

The Worker asks only for the `identify` scope. You do not need a bot, and the application does not need to join any
server.

### Sign in with Microsoft

1. In the Microsoft Entra admin center (`entra.microsoft.com`) or the Azure portal, open App registrations and create a
   new registration.
2. Under Supported account types, choose "Accounts in any organizational directory and personal Microsoft accounts".
   The Worker uses the `common` endpoint, which accepts both personal accounts and work or school accounts.
3. Under Redirect URI, choose the Web platform (not Single-page application) and enter
   `https://<host>/api/auth/microsoft/callback`.
4. Copy the Application (client) ID from the Overview page.
5. Under Certificates & secrets, create a new client secret and copy its Value (not the Secret ID) at once, because it
   is shown only once.
6. Set the secrets.

   ```bash
   npx wrangler secret put MICROSOFT_CLIENT_ID
   npx wrangler secret put MICROSOFT_CLIENT_SECRET
   ```

- Microsoft client secrets expire. The longest lifetime allowed is 24 months. When the secret expires, sign-in with
  Microsoft fails and Workers Logs show `sign-in failed` with `token_failed`. Set a reminder, then create a new secret
  and run `npx wrangler secret put MICROSOFT_CLIENT_SECRET` before the expiry date.
- The Worker asks only for `openid profile`, which people can usually consent to themselves. Some organizations require
  an administrator to approve outside apps first; people from such an organization must ask their administrator.

### Sign in with GitHub

1. On GitHub, open Settings → Developer settings → OAuth Apps and create a new OAuth app (for an app owned by an
   organization, use the organization's settings).
2. Set the Homepage URL to `https://<host>` and the Authorization callback URL to
   `https://<host>/api/auth/github/callback`.
3. Copy the Client ID and generate a new client secret (the secret is shown only once).
4. Set the secrets.

   ```bash
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   ```

- The Worker asks for no scope, so it gets read-only access to public profile information only.
- An OAuth app has one callback URL, so GitHub sign-in works only at the address registered there. For previews or
  another address, create a separate OAuth app for that address and set that Worker's or preview's secrets to its
  values.

### Reminders in a LINE group

1. In the LINE Developers Console, create a channel of type Messaging API. It comes with a LINE Official Account that
   acts as the bot.
2. Set the webhook URL to `https://<host>/api/line/webhook`, turn on "Use webhook", turn on "Allow bot to join group
   chats", and turn off auto-reply messages.
3. Issue a long-lived channel access token, then set the secrets.

   ```bash
   npx wrangler secret put LINE_BOT_CHANNEL_SECRET
   npx wrangler secret put LINE_BOT_ACCESS_TOKEN
   ```

How it is used: add the bot to the friends' LINE group. In the house, open "นัดวง" (game nights) and choose "ผูกกลุ่ม
LINE" (link a LINE group), then type `ตั้งวง <code>` in the group. The bot announces new game nights and reminds the
group 30 minutes before they start. LINE Official Account plans limit the number of messages per month; check LINE's
current terms.

### Notifications on devices (Web Push)

Without it, Web Push is off and the page does not show the switch to turn notifications on. The design is in
[ADR 0019](adr/0019-web-push.md).

```bash
pnpm vapid     # run at the repository root
```

- `pnpm vapid` ([`scripts/vapid.mjs`](../scripts/vapid.mjs)) makes a P-256 key pair and passes the private key to
  `wrangler secret put VAPID_PRIVATE_KEY` on stdin, without showing it or writing it to a file. It then prints only the
  public key.
- Sign in with `npx wrangler login` and deploy the Worker first: the script reads the Worker's list of secrets before
  it sets one.
- There is no public key to set anywhere. The Worker derives it from the secret (`GET /api/houses/<id>/push` answers
  the same key the script printed).
- If the Worker already has the secret, the script refuses to replace it. `pnpm vapid --rotate` replaces the key: every
  existing subscription stops working, and people have to turn notifications on again.
- Other options go to wrangler unchanged, for example `pnpm vapid --name <worker name>` for a Worker with another name.
  `pnpm vapid --local` writes the key to `apps/worker/.dev.vars` for a developer's machine instead.
- Pull request previews take their secrets from the Preview base config, which `pnpm vapid` does not set, so previews
  have no Web Push.
- Delivery goes through the browsers' own push services and needs no extra account. On iPhone and iPad, people must
  first add the site to the Home Screen (iOS 16.4 or later).

### Notifications in the Android app (FCM)

The [Android app](../apps/android/README.md) (guide in Thai) cannot use Web Push, so it gets notifications through Firebase
Cloud Messaging. Without the secret, the app hides its notification switch and Web Push keeps working.

1. In the Firebase console, create a project and add two Android apps, `dev.biggoanalytics.tangwong` and
   `dev.biggoanalytics.tangwong.testing`. Turn on the Firebase Cloud Messaging API (V1) and download
   `google-services.json`.
2. In the same project, create a service account with the role Firebase Cloud Messaging API Admin and download its key as a
   JSON file. Keep both files out of the repository.
3. Set the whole key file as the secret.

   ```bash
   npx wrangler secret put FCM_SERVICE_ACCOUNT < /path/to/service-account.json
   ```

4. Build the app with `google-services.json`, as the app's guide describes. Set the secret before you publish that build.
   The app that CI builds has no Firebase settings and receives no notifications.

Google sees a title such as the name of the house, a general sentence, a hashed tag and a path in the site. It never gets a
person's name or the text of a message ([ADR 0019](adr/0019-web-push.md)).

### Notices by e-mail (Cloudflare Email Service)

Without this, TangWong sends no mail and the page says nothing about it. The design is in
[ADR 0055](adr/0055-notices-by-email.en.md).

You need a site whose domain is in the same Cloudflare account and uses Cloudflare DNS, and the Workers Paid plan, which can
write to any address. The free plan writes only to addresses that were verified in the Cloudflare account. Check the current
[prices](https://developers.cloudflare.com/email-service/platform/pricing/) and
[limits](https://developers.cloudflare.com/email-service/platform/limits/) before you turn it on.

1. In `wrangler.jsonc`, set `allowed_sender_addresses` of the `EMAIL` binding to `noreply@<host>` and deploy. The value in the
   repository belongs to this project's own site.
2. Set the domain up for sending: in the Cloudflare dashboard, Compute → Email Service → Email Sending → Onboard Domain, and
   choose `<host>`. Or run:

   ```bash
   npx wrangler email sending enable <host>
   ```

   This adds the DNS records for sending: MX and SPF at `cf-bounce.<host>`, and DKIM at `cf-bounce._domainkey.<host>`. Where
   there is no DMARC record yet, it adds one at `_dmarc.<host>`. Mail providers judge every domain by itself, so use a
   subdomain as `<host>`, not the domain that your organization's own mail uses.

3. Set the secret to the domain name (`<host>`, without `https://`). It turns mail on at once, without a deploy.

   ```bash
   npx wrangler secret put MAIL_DOMAIN
   ```

4. Send one mail with `npx wrangler email sending send`: it says whether the mail was delivered or came back. Then sign in,
   open "บัญชีของฉัน" (My account), enter an address of your own, confirm the code and choose "ลองส่ง" (Send a test).
   If the mail is in the spam folder, look at the SPF, DKIM and DMARC results in its headers.
5. Use the mail program's own "unsubscribe" once and check that the topic is off. That button makes the mail provider's server
   call `/api/mail/off` at the address in `FEED_ORIGIN`. That is the `workers.dev` address, which Bot Fight Mode and the WAF
   rules of the zone do not reach. Without `FEED_ORIGIN` the button uses the domain of the site, and then no rule may stop
   this path.

- A new account starts with a low number of mails a day that grows with use. TangWong sends at most 300 a day; change it with
  the secret `MAIL_PER_DAY`.
- The [admin monitor](operations.md) (in Thai) shows how many were sent today, how many wait or failed, and the last error code
  of the service. It never shows an address.
- `npx wrangler secret delete MAIL_DOMAIN` turns mail off. Notices that wait are not sent. Confirmed addresses stay, and their
  owners can still remove them.
- Previews and staging have no such binding and send no mail.

### More features with a guide of their own

| Feature                                                                                 | Settings                                                                                                                                        | Guide                                                                                          |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Summaries of a meeting, sent to one Slack channel after a person approves them          | `SLACK_STANDUP`                                                                                                                                 | [Operator setup](design/office-brief.en.md#operator-setup)                                     |
| GitHub and Trello in team workspaces, and cards from GitHub in chat rooms               | `TEAM_GITHUB_APP_ID`, `TEAM_GITHUB_PRIVATE_KEY`, `TEAM_GITHUB_CLIENT_SECRET`, `TEAM_GITHUB_WEBHOOK_SECRET`, `TEAM_TRELLO_KEY`, `TEAM_TOKEN_KEY` | [Room admins connect by themselves](team-integrations.en.md#room-admins-connect-by-themselves) |
| Connections of a team workspace with credentials that the operator chooses              | `TEAM_INTEGRATIONS`                                                                                                                             | [Configure the Worker](team-integrations.en.md#configure-the-worker)                           |
| The admin monitor at `/admin`, with user reports and the traffic that Cloudflare counts | `MONITOR_ACCESS_TEAM`, `MONITOR_ACCESS_AUD`, `MONITOR_OPERATOR_SUBS`, `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN`                                     | [operations.md](operations.md) (in Thai)                                                       |
| Google Analytics                                                                        | `GA_MEASUREMENT_ID`                                                                                                                             | [operations.md](operations.md#google-analytics) (in Thai)                                      |
| House plans with limits, for newly created houses                                       | `PLAN_ENROLLMENT`                                                                                                                               | [House plans](subscriptions.en.md#operators)                                                   |
| Pausing the anonymous error reports of browsers and apps, which are on by default       | `CLIENT_ERRORS_DISABLED`                                                                                                                        | [Client error reports](client-errors.md#controls-and-triage)                                   |

### Contact for personal-data requests

Set this before you open the site to people outside your group.

```bash
npx wrangler secret put PRIVACY_CONTACT
```

- Enter an e-mail address or a link that starts with `https://`. It is shown on the `/privacy` page.
- It is a secret so that the address is not stored in the public repository.
- Without it, `/privacy` asks people to get in touch through the project's GitHub page instead.

### Operator tools (`pnpm admin`)

Make a random token and set it as the secret `ADMIN_TOKEN`. You do this once, and the token is never shown on screen.

```bash
openssl rand -base64 48 | tr -d '\n' > ~/.tangwong-admin-token && chmod 600 ~/.tangwong-admin-token
cd apps/worker
npx wrangler secret put ADMIN_TOKEN < ~/.tangwong-admin-token
```

- The token must be at least 32 characters long. If it is unset or shorter, every path under `/api/admin` answers 404.
- [`apps/worker/scripts/admin.mjs`](../apps/worker/scripts/admin.mjs) reads the token from `TANGWONG_ADMIN_TOKEN` or the
  file `~/.tangwong-admin-token`.
- The script's default site is this project's production. If you host your own copy, always set `TANGWONG_URL` to your
  own address.

Run these commands at the repository root:

```bash
TANGWONG_URL=https://<host> pnpm admin houses                       # every house, least recently active first
TANGWONG_URL=https://<host> pnpm admin house <id>                   # a summary of one house
TANGWONG_URL=https://<host> pnpm admin delete <id> --yes            # erase a house with its tables, chips and files
TANGWONG_URL=https://<host> pnpm admin forget <house> <uid> --yes   # erasure request for one person in one house
TANGWONG_URL=https://<host> pnpm admin forget-account <uid> --yes   # erase linked sign-ins and the saved profile
TANGWONG_URL=https://<host> pnpm admin dashboard                    # feature switches, waiting reports and a page of houses
```

`pnpm admin` also turns off new houses, music search or reports for a while (`feature`), closes a report (`close-report`)
and copies old memberships into the list of houses that every device shares (`index-houses`). [operations.md](operations.md)
(in Thai) explains them.

When you upgrade from a version that kept this list only on each device, follow the
[steps to move the old lists and to check account erasure requests](operations.md#ย้ายรายการบ้านเดิมให้ใช้ได้ข้ามอุปกรณ์)
(in Thai) on staging before production.

Houses are never erased automatically for being idle. Only the house owner or the operator erases a house
([ADR 0013](adr/0013-operator-tools-and-idle-houses.md)).

## Continuous deployment from GitHub

The design is in [ADR 0017](adr/0017-contribution-flow-and-continuous-deployment.md). The maintainer's procedures are in
[`MAINTAINING.en.md`](MAINTAINING.en.md).

### What the workflows do

| Event                                           | Jobs                                                                                                               | File                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| A pull request is opened or pushed to           | `check` + `kernels` + 16 shards + `dependency-review` → `e2e`                                                      | [`ci.yml`](../.github/workflows/ci.yml)                                                                                                             |
| A pull request enters the merge queue           | `check` + `kernels` + 16 shards → `e2e` on the latest `main`                                                       | [`ci.yml`](../.github/workflows/ci.yml)                                                                                                             |
| Push or manual CI run on `main`                 | `check` + `kernels` + 16 shards → `e2e` → optional staging → `deploy` and smoke                                    | [`ci.yml`](../.github/workflows/ci.yml)                                                                                                             |
| A pull request from a branch of this repository | build → `wrangler preview --name pr-<number>` → smoke test → comment with the link                                 | [`preview.yml`](../.github/workflows/preview.yml)                                                                                                   |
| A pull request is closed                        | Delete the preview and its data                                                                                    | [`preview.yml`](../.github/workflows/preview.yml)                                                                                                   |
| Every hour, at minute 17                        | Smoke test of production and a look at the space for stored files. Once a day, an audit of the production packages | [`monitor.yml`](../.github/workflows/monitor.yml)                                                                                                   |
| A run of CI, monitoring or the Apple build ends | A Slack message about a deploy, a failure or a recovery                                                            | [`ci-slack.yml`](../.github/workflows/ci-slack.yml)                                                                                                 |
| A pull request or a merge changes a native app  | Build and test that app                                                                                            | [`apple.yml`](../.github/workflows/apple.yml), [`android.yml`](../.github/workflows/android.yml), [`windows.yml`](../.github/workflows/windows.yml) |
| A maintainer starts it on `main`                | Build, sign and publish the Mac app                                                                                | [`mac-release.yml`](../.github/workflows/mac-release.yml)                                                                                           |

The `kernels` job runs `pnpm run wasm:test`, compares results in workerd, measures timings in Node and tests movement delivery. The 16 browser shards run alongside `check` and `kernels`. The required `e2e` check verifies all their results and `dependency-review` when applicable. See [testing](testing.en.md).

The production job runs on `main` after those checks and any enabled [staging deployment](delivery.md).

1. Look up the published installers named in [`apps/downloads.json`](../apps/downloads.json) for Mac, Android and Windows, so that the home page offers them. A checksum that does not match stops the job.
2. Run `pnpm run build:release`, prepare the public updates and attest the files in `apps/web/dist`. Without `CLOUDFLARE_API_TOKEN`, CI skips publishing, deployment and smoke with a warning.
3. Rebuild the private PCM module and deploy the speech service from `apps/worker`. A temporary remote binding sends synthetic PCM to the deployed service. The probe requires a successful response with a string `text` field. Failure stops the application rollout.

   ```bash
   node ../speech/build-pcm.mjs
   pnpm exec wrangler deploy --config ../speech/wrangler.jsonc --tag "$GITHUB_SHA"
   node probe-speech.mjs
   ```

4. Check the live baseline for eligible rollback, then run `wrangler deploy --tag <commit> --message <commit subject>`.
5. Match the deployed version ID and commit tag against `/api/health` and compare the assets with `apps/web/dist`. Smoke checks workers.dev directly and checks the public domain separately with `--edge` because the zone can challenge runners.
6. Compare the public update history on production with this release.

Runs on `main` go one after another, and only the newest waiting run is kept, so one deploy can carry several pull requests.
What each step does, and what to do when one fails, is in [Deploying](MAINTAINING.en.md#deploying) and
[When e2e or the smoke test fails](MAINTAINING.en.md#when-e2e-or-the-smoke-test-fails).

Each pull request preview has its own Durable Objects, which start empty, so production data is never touched. Pull
requests from forks and from Dependabot receive no Cloudflare secrets, so they get no preview.

To deploy `main` again, use Actions → CI → Run workflow. Do not re-run an old run when a newer one exists, because it builds
and deploys its own older commit.

### Settings for this repository

| Setting                     | Where                                                                                            | Purpose                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`      | Secret of the GitHub environments `production` and `preview`, a different token in each          | Lets wrangler deploy and create previews                                                                                 |
| `CLOUDFLARE_ACCOUNT_ID`     | Secret of the GitHub environments `production` and `preview`                                     | The Cloudflare account to deploy to (shown by `npx wrangler whoami`)                                                     |
| `ART_DEPLOY_KEY`            | GitHub Actions secret and Dependabot secret                                                      | Reads the images from `tangwong-art`. Required for builds using real images                                              |
| `TANGWONG_CI_SLACK_WEBHOOK` | GitHub Actions secret, optional                                                                  | Sends the messages of `ci-slack.yml` to a Slack channel ([setup](MAINTAINING.en.md#slack-ci-alerts))                     |
| Preview `SESSION_SECRET`    | Preview base config on Cloudflare (`npx wrangler preview base-config secret put SESSION_SECRET`) | Previews do not inherit production secrets. Set it before the first pull request, with a value different from production |

Staging and the release of the Mac app have settings of their own, listed in
[`configuration.en.md`](configuration.en.md#github-actions).

[`scripts/github-setup.sh`](../scripts/github-setup.sh) applies the repository settings, the `main` ruleset and the
environments (`production`, `staging` and `mac-distribution` for `main` only, and `preview`), and lists the required secrets
that are still missing. It never touches secrets.
How to create the Cloudflare API token, and every other step, is in [`MAINTAINING.en.md`](MAINTAINING.en.md).

### Using a fork or your own repository

The workflows are tied to this project's production site and art repository. To deploy automatically from your own
repository, change the following:

- `routes` in `apps/worker/wrangler.jsonc` (see "First deploy").
- `environment.url`, `PRODUCTION_URL` and `WORKER_URL` of the `deploy` job in `.github/workflows/ci.yml`. Review matching targets in [monitoring](../.github/workflows/monitor.yml), `scripts/updates.mjs` and `scripts/delivery.mjs` before enabling automation.
- `.github/actions/art/action.yml`, which checks out `biggo-analytics/tangwong-art`. Point it at your own private art
  repository, put a commit of that repository in `art.lock`, and set `ART_DEPLOY_KEY` to a deploy key of that
  repository (see [`art.en.md`](art.en.md)).
- `scripts/app-downloads.mjs`, which always reads the releases of `biggo-analytics/tangwong`. The published apps open this
  project's site, so empty `apps/downloads.json` (`{}`), or your home page offers apps that open another site.
- `monitor.yml`, `ci-slack.yml` and `mac-release.yml` run only in `biggo-analytics/tangwong`. Change the repository name in
  their `if:` if you want to use them.
- `scripts/github-setup.sh` takes the repository as an argument (`scripts/github-setup.sh <owner>/<repo>`), but it also
  sets TangWong's description, website and topics. Read the script before you run it.

Fork PRs can test with placeholders. Releases and previews require real images.

## After a deploy

1. Run `pnpm smoke https://<host>`. Every check must pass. The script sends GET requests only and creates nothing. The
   list of checks is in [`testing.en.md`](testing.en.md).
2. Open `https://<host>/api/health`: `version.tag` is the deployed commit when CI deployed it. Open
   `https://<host>/api/auth/providers` to see which sign-in methods are on.
3. Open the site, choose a name, create a house, send an invite link to another device, then test reconnection, two-way meeting audio and a bot turn with test accounts.
4. Check Workers Logs and Issues in the Cloudflare dashboard for errors (`observability` is on in `wrangler.jsonc`).

## Rolling back

Check `/api/health` and deployment history first. Worker and Wasm changes need [manual rollback](MAINTAINING.en.md#rollback).
Use the previous healthy **version ID** for your account, then run `pnpm smoke https://<host> --expect-id <version-id>`.
For tagged releases also verify `--expect-tag <commit>`. Rolling back the app restores its bundled Wasm together with the code.
The private speech service has a separate release history.

- Data in Durable Objects is neither deleted nor rolled back.
- If you roll back to a version that does not know some sign-in provider, people who signed in with that provider look
  signed out and must sign in again, because the older Worker rejects a session cookie that names that provider. Their
  linked sign-ins and data are kept ([ADR 0021](adr/0021-more-sign-in-providers.md)).
- A rollback cannot go back across a Durable Object migration. If the faulty version added a migration, fix forward
  instead.
- After a rollback, revert the faulty pull request on GitHub so that `main` matches production. Details are in
  [`MAINTAINING.en.md`](MAINTAINING.en.md#rollback).
