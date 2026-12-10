# Deploying TangWong to Cloudflare

> [ภาษาไทย](DEPLOY.md) · English

This document explains how to deploy TangWong to your own Cloudflare account for the first time, how to turn on the
optional features, how continuous deployment from GitHub works, what to check after a deploy, and how to roll back.
Every setting (secrets, bindings and variables) is described in [`configuration.en.md`](configuration.en.md).

## Overview

- TangWong runs as a single Cloudflare Worker, named by `name` in
  [`apps/worker/wrangler.jsonc`](../apps/worker/wrangler.jsonc) (currently `tangwong`).
- The Worker answers the API under `/api/*` and serves the web client from `apps/web/dist` as static assets.
- All data is stored in SQLite-backed Durable Objects. No other database or storage service is needed.
- The project is designed to fit Cloudflare's free Workers plan. Check Cloudflare's pricing documentation for the
  current limits before you open the site to many people.

## Before you start

- A Cloudflare account.
- Node.js 22 or later, and pnpm at the version in `packageManager` of [`package.json`](../package.json) (turn it on with
  `corepack enable`).
- The game's pixel art.

> **Important:** the web client needs the images from the private repository `biggo-analytics/tangwong-art` at build
> time. Without read access to that repository you need your own images at the same paths; otherwise you cannot build
> the web client, and you cannot deploy. Details and options are in [`art.en.md`](art.en.md).

## First deploy

1. Install the dependencies and fetch the art.

   ```bash
   pnpm install
   pnpm art
   ```

2. Edit `apps/worker/wrangler.jsonc`.
   - `routes` points at `tangwong.biggo-analytics.dev`, this project's domain. Remove `routes`, or change it to your own
     domain (see "Your own domain").
   - To use another Worker name, change `name`.

3. Sign in to your Cloudflare account. The command opens a browser.

   ```bash
   cd apps/worker
   npx wrangler login
   ```

4. Build and deploy (run this at the repository root).

   ```bash
   pnpm run deploy
   ```

   This builds the web client, then runs `wrangler deploy`. Type `run`: `pnpm deploy` is a different, built-in pnpm
   command. The result is a URL of the form `https://tangwong.<subdomain>.workers.dev`.

5. Set `SESSION_SECRET`, the only required secret.

   ```bash
   cd apps/worker
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put SESSION_SECRET
   ```

   - The value must be at least 32 characters long. Until it is set, every request under `/api/` answers HTTP 500 with
     `server_misconfigured`.
   - Do not change it once people use the site. It signs sessions and invite links, and the key that matches a Google
     or LINE sign-in to an existing account is derived from it. If it changes, everyone is signed out, old invite links
     stop working, and linked accounts can no longer be found.

6. Check the deploy (run this at the repository root).

   ```bash
   pnpm smoke https://tangwong.<subdomain>.workers.dev
   ```

   When every check passes, open the site in Chrome and choose "Install app".

## Optional features

The features in this section are optional. A feature that is not configured stays off. What happens without each
setting is described in its subsection and in [`configuration.en.md`](configuration.en.md). Run every `npx wrangler` command in this section in `apps/worker`. `wrangler secret put` asks for the value
without showing it.

### Your own domain

- Set `routes` in `apps/worker/wrangler.jsonc` to `[{ "pattern": "<host>", "custom_domain": true }]` and deploy again.
  Cloudflare creates the DNS record and the certificate. The domain's zone must be in the same Cloudflare account.
- The `workers.dev` address keeps working, because `workers_dev` is `true`. Cookies are separate per address, so a
  person who visits one address is not recognised on the other.
- If the zone has a WAF rate limiting rule, exempt this hostname. One page load sends many requests, and the rule may
  answer HTTP 429. The Worker already limits write requests per person with the `LIMITER` binding.
- `ALLOWED_ORIGINS` is only for a front end served from another origin. The Worker's own origin is always allowed.

### Voice and video on strict networks (TURN)

Without it, connections use Cloudflare's STUN server only. Some people behind strict NATs or company networks may then
be unable to connect.

1. Create a TURN key in the Cloudflare dashboard under Realtime → TURN.
2. Set both secrets.

   ```bash
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   ```

### Music search in the house (YouTube)

Without it, people can still paste YouTube links, but cannot search by words.

1. In Google Cloud Console, enable the YouTube Data API v3, create an API key under Credentials, and restrict the key to
   the YouTube Data API v3.
2. Set the secret.

   ```bash
   npx wrangler secret put YOUTUBE_API_KEY
   ```

Google's default quota is 10,000 units a day, and one search costs 101 units. The site counts its own use per UTC day in
`DirectoryDO` and stops at 9,000 units for the whole site, about 89 searches a day. Each person may search 20 times a
day, and each IP address 40 times. Beyond that, the API answers HTTP 429 with `music_quota`. Pasting a link does not
use the key, so it does not count. All of these numbers are in
[`apps/worker/src/directory-do.ts`](../apps/worker/src/directory-do.ts).

### Sign in with Google

1. In Google Cloud Console, under APIs & Services → Credentials, create an OAuth client ID of type Web application.
2. Set the authorized redirect URI to `https://<host>/api/auth/google/callback`.
3. Set the secrets.

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

### Sign in with LINE

1. In the LINE Developers Console, create a Provider, then a channel of type LINE Login (choose Web app).
2. Set the callback URL to `https://<host>/api/auth/line/callback` and turn on OpenID Connect.
3. Set the secrets.

   ```bash
   npx wrangler secret put LINE_LOGIN_CHANNEL_ID
   npx wrangler secret put LINE_LOGIN_CHANNEL_SECRET
   ```

For LINE, the Worker asks only for the `openid profile` scope, not for the email address. For Google it asks for `openid profile email` (see [`apps/worker/src/oauth.ts`](../apps/worker/src/oauth.ts)); the Google email is shown only to the account owner.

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
```

Houses are never erased automatically for being idle. Only the house owner or the operator erases a house
([ADR 0013](adr/0013-operator-tools-and-idle-houses.md)).

## Continuous deployment from GitHub

The design is in [ADR 0017](adr/0017-contribution-flow-and-continuous-deployment.md). The maintainer's procedures are in
[`MAINTAINING.en.md`](MAINTAINING.en.md).

### What the workflows do

| Event                                           | Jobs                                                                               | File                                              |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------- |
| A pull request is opened or pushed to           | `check` → `e2e`, and `dependency-review`                                           | [`ci.yml`](../.github/workflows/ci.yml)           |
| A pull request enters the merge queue           | `check` → `e2e` on the latest `main`                                               | [`ci.yml`](../.github/workflows/ci.yml)           |
| A push to `main`                                | `check` → `e2e` → `deploy` → smoke test                                            | [`ci.yml`](../.github/workflows/ci.yml)           |
| A pull request from a branch of this repository | build → `wrangler preview --name pr-<number>` → smoke test → comment with the link | [`preview.yml`](../.github/workflows/preview.yml) |
| A pull request is closed                        | Delete the preview and its data                                                    | [`preview.yml`](../.github/workflows/preview.yml) |

The `deploy` job:

1. Runs only for `main`, in the `production` environment, which accepts deploys from `main` only.
2. Fetches the art, builds the web client, and attests the build provenance of the files in `apps/web/dist`.
3. Runs `wrangler deploy --tag <commit> --message <commit subject>`.
4. Runs `scripts/smoke.mjs <url> --expect-tag <commit> --dist apps/web/dist`, which waits until `/api/health` reports
   that commit as its tag, and checks that the page uses the same assets as the build.
5. Skips the deploy and the smoke test with a warning when the secret `CLOUDFLARE_API_TOKEN` is not set. The rest of
   CI still runs.

Each pull request preview has its own Durable Objects, which start empty, so production data is never touched. Pull
requests from forks and from Dependabot receive no Cloudflare secrets, so they get no preview.

To deploy `main` again, use Actions → CI → Run workflow.

### Settings for this repository

| Setting                  | Where                                                                                            | Purpose                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`   | GitHub Actions secret                                                                            | Lets wrangler deploy and create previews                                                                                 |
| `CLOUDFLARE_ACCOUNT_ID`  | GitHub Actions secret                                                                            | The Cloudflare account to deploy to (shown by `npx wrangler whoami`)                                                     |
| `ART_DEPLOY_KEY`         | GitHub Actions secret and Dependabot secret                                                      | Reads the images from `tangwong-art`. Every job that builds fails without it                                             |
| Preview `SESSION_SECRET` | Preview base config on Cloudflare (`npx wrangler preview base-config secret put SESSION_SECRET`) | Previews do not inherit production secrets. Set it before the first pull request, with a value different from production |

[`scripts/github-setup.sh`](../scripts/github-setup.sh) applies the repository settings, the `main` ruleset and the
`production` and `preview` environments, and lists the secrets that are still missing. It never touches secrets. How to
create the Cloudflare API token, and every other step, is in [`MAINTAINING.en.md`](MAINTAINING.en.md).

### Using a fork or your own repository

The workflows are tied to this project's production site and art repository. To deploy automatically from your own
repository, change the following:

- `routes` in `apps/worker/wrangler.jsonc` (see "First deploy").
- `environment.url` and `PRODUCTION_URL` of the `deploy` job in `.github/workflows/ci.yml`, which point at
  `https://tangwong.biggo-analytics.dev`.
- `.github/actions/art/action.yml`, which checks out `biggo-analytics/tangwong-art`. Point it at your own private art
  repository, put a commit of that repository in `art.lock`, and set `ART_DEPLOY_KEY` to a deploy key of that
  repository (see [`art.en.md`](art.en.md)).
- `scripts/github-setup.sh` takes the repository as an argument (`scripts/github-setup.sh <owner>/<repo>`), but it also
  sets TangWong's description, website and topics. Read the script before you run it.

Without the art, every job that builds fails at the "Fetch the art" step.

## After a deploy

1. Run `pnpm smoke https://<host>`. Every check must pass. The script sends GET requests only and creates nothing. The
   list of checks is in [`testing.en.md`](testing.en.md).
2. Open `https://<host>/api/health`: `version.tag` is the deployed commit when CI deployed it. Open
   `https://<host>/api/auth/providers` to see which sign-in methods are on.
3. Open the site, choose a name, create a house, send an invite link to another device, and try a voice call.
4. Check Workers Logs in the Cloudflare dashboard for errors (`observability` is on in `wrangler.jsonc`).

## Rolling back

```bash
cd apps/worker
npx wrangler versions list                                 # find a good version (its tag is the commit)
npx wrangler rollback <version-id> --message "<reason>"    # without an id: the previous version
```

- Data in Durable Objects is neither deleted nor rolled back.
- A rollback cannot go back across a Durable Object migration. If the faulty version added a migration, fix forward
  instead.
- After a rollback, revert the faulty pull request on GitHub so that `main` matches production. Details are in
  [`MAINTAINING.en.md`](MAINTAINING.en.md#rollback).
