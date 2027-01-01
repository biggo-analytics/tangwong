# Maintainer guide

> [ภาษาไทย](MAINTAINING.md) · English

This guide is for the people who review and merge pull requests (PRs) and look after production.

- Contributors read [`CONTRIBUTING.en.md`](../CONTRIBUTING.en.md) (one-page summary: [English](workflow.en.md) ·
  [ภาษาไทย](workflow.th.md)).
- Roles, decisions and adding maintainers are described in [`GOVERNANCE.md`](../GOVERNANCE.md).
- The reasons behind the design are in [ADR 0017](adr/0017-contribution-flow-and-continuous-deployment.md) and
  [ADR 0018](adr/0018-github-features-for-open-source.md).
- Manual deploys and the Cloudflare setup are in [`DEPLOY.en.md`](DEPLOY.en.md). Every Worker setting is in
  [`configuration.en.md`](configuration.en.md).

This document contains no secret values and no Cloudflare account details. Do not add any.

## Roles

| Role        | GitHub permission                            | Responsibilities                                                                                                                   |
| ----------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Contributor | none (works in a fork)                       | Opens issues and PRs.                                                                                                              |
| Team        | write                                        | Works on branches of this repository and gets automatic previews (workflows on a branch can use the Cloudflare token of previews). |
| Maintainer  | write, and listed in `CODEOWNERS`            | Reviews, approves and merges PRs; triages issues.                                                                                  |
| Admin       | admin, with access to the Cloudflare account | Configures the repository and secrets, rolls back, merges past the rules when necessary.                                           |

Give write access only to people you trust as much as you trust them to deploy to production: anyone who can push a
branch can write a workflow that uses the secrets of the repository and of the `preview` environment.

## First-time setup

Do this once, when the repository is created or moved to a new account.

### 1. GitHub settings

```bash
scripts/github-setup.sh        # needs gh logged in as a repository admin · safe to run again, same result
```

When you set up a repository from scratch, merge a `ci.yml` that listens to the `merge_group` event into `main` before
you run the script. Otherwise PRs in the merge queue wait for checks that never start.

The script applies the settings in this table. To change one, edit the script and run it again rather than changing it
in the web UI, so that the change has a history in git.

| Topic                                                       | Setting                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ruleset `main`                                              | PR required · 1 approval, which must come from a code owner · a new push dismisses earlier approvals · all review threads resolved · checks `check`, `e2e` and `dependency-review` must pass · merges go through the merge queue (builds up to 5 entries, merges 1 PR at a time, waits up to 60 minutes for checks) · squash only · linear history · no force push and no deletion |
| Bypass                                                      | PRs only (`pull_request`). Repository admins (`RepositoryRole` 5) and, only on `github.com/biggo-analytics/tangwong`, `chaiyaphum` (`User` 2750978). Nobody can push directly to `main`.                                                                                                                                                                                           |
| Merging                                                     | Squash only. The PR title becomes the commit title and the individual commit messages become its body · branches are deleted after merge · auto-merge and the Update branch button are on.                                                                                                                                                                                         |
| Actions                                                     | Workflow tokens are read-only unless a workflow asks for more · workflows cannot approve PRs.                                                                                                                                                                                                                                                                                      |
| Environments `production`, `staging` and `mac-distribution` | Only runs of `main` get their secrets. Reviewers and other rules that somebody added by hand stay.                                                                                                                                                                                                                                                                                 |
| Environment `preview`                                       | For PR previews.                                                                                                                                                                                                                                                                                                                                                                   |
| Labels                                                      | Creates `needs triage` and `new game` (the others are GitHub's defaults) · PRs are labelled automatically from [`.github/labeler.yml`](../.github/labeler.yml).                                                                                                                                                                                                                    |
| Security                                                    | Private vulnerability reporting · Dependabot alerts and security updates · secret scanning and push protection · CodeQL (default setup).                                                                                                                                                                                                                                           |
| Repository page                                             | Description, website and topics · Discussions on · Wiki off (documentation lives in `docs/`).                                                                                                                                                                                                                                                                                      |
| Releases                                                    | Immutable: once published, the tag and attached files cannot change.                                                                                                                                                                                                                                                                                                               |

`staging` is for an [optional staging Worker](delivery.md) (Thai) and `mac-distribution` for
[releasing the Mac app](../apps/apple/README.md) (Thai). The script creates both, empty and limited to `main`. Add their
secrets, and a reviewer for `mac-distribution`, when you need them. When one of these environments also accepts another
branch or tag, the script names it.

Rerunning setup keeps the account exception only on the original repository. If the name matches but the repository
ID differs, setup stops before writing. Run `bash scripts/github-setup.test.sh` offline with `jq` to test this.
To inspect the live ruleset without changing it, sign in as `chaiyaphum` and check for `pull_requests_only` and
both actors above with `bypass_mode` set to `pull_request`.

```bash
repo=biggo-analytics/tangwong
id=$(gh api --hostname github.com "repos/$repo/rulesets?includes_parents=false" --jq '.[] | select(.name == "main") | .id')
gh api --hostname github.com "repos/$repo/rulesets/${id:?}" --jq '{current_user_can_bypass,bypass_actors}'
```

What the script cannot do (GitHub has no API for it): the **social preview** image, under Settings → General → Social
preview → Edit → Upload an image... The image file is not kept in this repository, because the repository holds no
image files.

### 2. CI secrets

| Secret                      | Stored as                                                                        | Used for                                                                    | If it is missing                                                                  |
| --------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`      | secret of the environments `production` and `preview`, a different token in each | deploying production, creating and deleting previews                        | CI still runs every check but skips deploy and preview, with a warning in the run |
| `CLOUDFLARE_ACCOUNT_ID`     | secret of the environments `production` and `preview`                            | telling wrangler which Cloudflare account to use                            | as above                                                                          |
| `ART_DEPLOY_KEY`            | Actions secret **and** Dependabot secret                                         | read-only deploy key of `biggo-analytics/tangwong-art`, to fetch the images | jobs requiring real images fail (see "Art pipeline")                              |
| `TANGWONG_CI_SLACK_WEBHOOK` | repository Actions secret                                                        | messages about deploys and failures in Slack (see "Slack CI alerts")        | no messages, and a warning in the alert run                                       |

At the end, `scripts/github-setup.sh` reports whether each of the first three is set (names only, never values), and warns
when a Cloudflare token is still stored at the repository level, where a workflow on any branch can read it. The secrets of
staging and of the Mac release live in their own environments. Every name is in the
[configuration reference](configuration.en.md#github-actions).

**Cloudflare token**

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → use the **Edit Cloudflare Workers** template.
2. Account Resources: the account that holds the `tangwong` Worker · Zone Resources: Specific zone →
   `biggo-analytics.dev` (for the custom domain).
3. Store it as a secret of the `production` environment, which only runs of `main` can read. The command prompts for the
   value without showing it.

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN --env production --repo biggo-analytics/tangwong     # paste the token
   gh secret set CLOUDFLARE_ACCOUNT_ID --env production --repo biggo-analytics/tangwong    # the Account ID from `npx wrangler whoami`
   ```

4. Create a second token for previews and store it the same way with `--env preview`. Never use the token of production
   there.
5. If the repository still has secrets of these names, delete them and revoke the old token in Cloudflare.

   ```bash
   gh secret delete CLOUDFLARE_API_TOKEN --repo biggo-analytics/tangwong
   gh secret delete CLOUDFLARE_ACCOUNT_ID --repo biggo-analytics/tangwong
   ```

- A token can change every Worker in its account, because Cloudflare cannot limit it to one Worker. A preview token of the
  account that holds production can therefore change production. A separate account for previews is the only full
  separation. It needs its own preview base config (see [Preview secret](#3-preview-secret)).
- If a deploy fails at the custom domain step with a permission error, add the Zone → DNS → Edit permission for the
  same zone.

**`ART_DEPLOY_KEY`** (create or rotate)

```bash
ssh-keygen -t ed25519 -N "" -C "tangwong CI read-only" -f art_deploy_key
gh repo deploy-key add art_deploy_key.pub --repo biggo-analytics/tangwong-art --title "tangwong CI (read-only)"
gh secret set ART_DEPLOY_KEY --repo biggo-analytics/tangwong < art_deploy_key
gh secret set ART_DEPLOY_KEY --app dependabot --repo biggo-analytics/tangwong < art_deploy_key
rm art_deploy_key art_deploy_key.pub
```

- `gh repo deploy-key add` creates a read-only deploy key. Never pass `--allow-write`.
- It must also be a Dependabot secret, because Dependabot PRs read Dependabot secrets, not Actions secrets.
- When you rotate the key, delete the old deploy key under tangwong-art → Settings → Deploy keys.

#### Slack CI alerts

[Slack CI alerts](../.github/workflows/ci-slack.yml) runs separately when `CI`, `Production monitoring` or `Apple` completes (`workflow_run`). It adds no required check and cannot block deployment.

1. Create a dedicated Slack Incoming Webhook for **#tangwong-ci-cd**. In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret**. Save its URL as `TANGWONG_CI_SLACK_WEBHOOK`. Keep it separate from standup credentials. Never paste the URL into code, commands, logs or chat. If exposed, revoke it and replace the secret.
2. Once the workflow is on `main`, open **Actions → Slack CI alerts → Run workflow**, select `main` and run it. Confirm the marked test message in **#tangwong-ci-cd**. This sends a message only. **CI → Run workflow** on `main` can deploy production.

Automatic alerts cover every finished CI run on `main` (deployed, skipped, failed, rolled back or cancelled), failed CI for same-repository PRs and the merge queue, failed Apple runs on `main`, and [production monitoring](#hourly-checks-of-production) (failures, recoveries, stored files that near their limit and a failed dependency audit). Repeated scheduled failures, successful PRs and cancelled PR runs stay quiet. A message holds the start of the commit SHA, the names of the failed jobs and a link to the run. It never contains logs, branch names or PR text.

The messages are in Thai. These are the ones about `main`:

| Message                                                   | Meaning                                                                                                                    | What to do                                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Deploy ขึ้น Production สำเร็จและผ่าน smoke test               | The new version is live and passed the smoke test.                                                                         | Nothing.                                                                                               |
| CI ผ่าน แต่ข้ามการ deploy หรือยังยืนยันผล Production ไม่ได้        | CI passed, but nothing proves a deploy, for example because the Cloudflare token is missing.                               | Open the `deploy` job of the run.                                                                      |
| ยกเลิกงาน Production บน main โปรดตรวจรุ่นที่ใช้งานอยู่            | A run on `main` was cancelled. This can also mean that a newer merge replaced a waiting run (see [Deploying](#deploying)). | Look for a newer run on `main`. It contains this commit too. If there is none, run CI on `main` again. |
| CI บน main ไม่ผ่าน ยังไม่ได้ยืนยันการ deploy ขึ้น Production       | A check or a test failed, so the `deploy` job did not run.                                                                 | See [When e2e or the smoke test fails](#when-e2e-or-the-smoke-test-fails).                             |
| ขั้นตอน Production ไม่ผ่าน โปรดตรวจรุ่นที่ใช้งานอยู่                 | The `deploy` job failed, and nothing was rolled back.                                                                      | Find the failed step and open `/api/health`.                                                           |
| Deploy ขึ้น Production ไม่ผ่าน ระบบย้อนรุ่น Worker และตรวจสอบแล้ว | The previous version is live again and passed the smoke test. With "แต่ยืนยันผลไม่ได้" at the end, that last check failed.      | Check the live version, then revert or fix the commit before the next merge.                           |

If a message is missing, check the source run against this policy, then inspect **Actions → Slack CI alerts**. A missing webhook produces a warning. Check the repository secret name and confirm the webhook is active and bound to the expected channel. Repeat the manual test after correcting it.

### 3. Preview secret

Previews receive no secrets from production. Set a separate preview `SESSION_SECRET` (a new value, never the
production one) **before** the first PR, because the base config only applies to previews created after it is set.

```bash
cd apps/worker
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npx wrangler preview base-config secret put SESSION_SECRET            # paste the value
```

Previews do not need TURN, sign-in providers, the LINE bot, Web Push or a YouTube API key. Features that are not
configured are hidden or switched off: for example, sign-in buttons do not appear and voice uses STUN only.

### 4. Test the whole path

1. Open a small PR from a branch of this repository.
2. You should see the checks `check`, `Rust, Wasm and real-time parity`, `e2e`, `dependency-review` and `preview`, and a comment with the preview link.
3. Merge it, then confirm that the `deploy` job in Actions passed and that
   `https://tangwong.biggo-analytics.dev/api/health` reports the merged commit as `version.tag` and the deployed Worker version as `version.id`.

### Rust and Wasm checks

The 16 browser shards run alongside `check` and `kernels`. The required `e2e` check verifies all of them and `dependency-review` when applicable. The kernel tests use no artwork. They compare the release module with TypeScript in workerd and exercise both batched and legacy movement. Node timings are diagnostic.

For a local review, install [rustup](https://rustup.rs/). [`apps/worker/rust/rust-toolchain.toml`](../apps/worker/rust/rust-toolchain.toml) pins the compiler and target. Run `pnpm run wasm:build` for the module and declarations, then `pnpm run wasm:test` for formatting, native tests and Clippy. For behavior changes, review the [workerd comparisons](testing.en.md) and [Worker interface](adr/0034-rust-wasm.en.md). Keep generated files out of the PR.

## Art pipeline

Most of the pixel art comes from LimeZu packs that may not be redistributed. This repository is public, so it holds no
image files. Full details are in [`art.en.md`](art.en.md) and [`ASSET_LICENSES.md`](ASSET_LICENSES.md).

| Part                                     | Role                                                                                                                                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `biggo-analytics/tangwong-art` (private) | Holds the images in its `app/` folder, at the same paths as in this repository.                                                                                                                 |
| `art.lock`                               | The tangwong-art commit that this commit builds with. Change it with `pnpm art --update` in a PR.                                                                                               |
| `scripts/art.mjs` (`pnpm art`)           | Copies only image files from `app/` to the same paths. Nothing else is copied, so people who can write to tangwong-art cannot change the code that CI builds.                                   |
| `.github/actions/art`                    | In CI: reads `art.lock`, checks out tangwong-art at that commit with `ART_DEPLOY_KEY` (only `app/`, credentials not kept), then runs `node scripts/art.mjs` and `node scripts/art.mjs --check`. |
| Jobs that use it                         | `check`, `e2e shard 1/16` to `16/16`, optional `staging` and `deploy` in `ci.yml`, and `preview` in `preview.yml`.                                                                              |

Safeguards that keep the images from becoming public:

- `.gitignore` excludes every image extension, and the "No images are committed" step of `check` and of every browser
  shard fails on any tracked image that is not listed in `.github/allowed-images.txt`.
- The "Remove the art from the traces" step of e2e removes the images from Playwright traces before the artifact is
  uploaded (`scripts/strip-traces.mjs`). If that fails, nothing is uploaded.
- The images of the pilot pages (`public/_pilot`), and the farmer sheets that an older checkout may still have
  (`public/chars/farm`), are removed from the build (`apps/web/vite.config.ts`) and listed in
  `apps/web/public/.assetsignore`. `scripts/pwa.test.mjs` and the smoke test check this again.

Consequences:

- PRs from forks never receive `ART_DEPLOY_KEY`, so their `check` and `e2e` jobs use placeholder art (see "PRs from
  forks").
- Dependabot PRs need the Dependabot secret `ART_DEPLOY_KEY`, or they fail.
- Reviewing the actual art requires read access to tangwong-art. Use `pnpm art --placeholders` for functional checks without it.

## Reviewing a PR

**Try it for real**: open the preview link on the PR, or run it locally with
`gh pr checkout <number> && pnpm install && pnpm art && pnpm start`.

**First PR from a fork**: read the diff before you press "Approve and run", especially `.github/`, `scripts/`,
`package.json` (scripts), the lockfile, and build and test configuration.

**Check on every PR**

- [ ] It does what the PR says, and it has tests that would fail if the code were wrong (not just tests that pass).
- [ ] **It deploys safely**, because a merge is a deploy:
  - A new Durable Object or a new `migrations` entry → it has an ADR, and a rollback cannot cross a migration. Merge
    it when you can watch the result.
  - A change to the format of data stored in a Durable Object → old houses with data in the old format still open
    (is there a test that loads old data?).
  - A change to client/server messages → old clients still open as a PWA do not break, and the server does not fail
    on old messages.
  - A new secret or binding → it is already set on Cloudflare (`npx wrangler secret put ...`) **before** the merge.
- [ ] **Security**: identity comes from the Worker, never from a message · new messages pass a schema and are size-
      and rate-limited · no other player's cards or secrets in a view · no inline scripts and no `innerHTML` with user data.
- [ ] **Personal data**: anything newly stored is listed on the `/privacy` page, erased by forget-me and described in
      `SECURITY.md`.
- [ ] **Project principles**: no real money, no gambling games or casino vocabulary · assets from elsewhere are
      recorded in `docs/ASSET_LICENSES.md`.
- [ ] **Images**: no image files in the PR · if `art.lock` changed, the related non-image files are in the same PR.
- [ ] The UI works on a phone, Thai text reads naturally, and icon-only buttons have an `aria-label`.
- [ ] Documentation and ADRs are in place, and both language versions of a bilingual document were updated.

**How to comment**: be clear and polite, and give reasons · prefix optional points with `nit:` · if a change is too
large, suggest splitting the PR · when you finish, choose "Approve" or "Request changes" clearly.

### Size budgets

The [PWA test](../apps/web/scripts/pwa.test.mjs) measures the JS and CSS of each part of the web app after gzip and fails
when a part is over its limit. It runs in `check`, and again with every release build, so a part that is too large stops
the preview and the deploy as well. The limits are listed in [`testing.en.md`](testing.en.md#size-budgets).

- **Measure with Node 22**, the version CI uses ([`.github/actions/setup`](../.github/actions/setup/action.yml)). The test
  compresses with the zlib built into Node, so another version can report a different size for the same files.
- Look first at what the PR adds to the part that grew. Code that a person needs only after opening something belongs in a
  chunk that loads at that moment.
- When a limit has to go up, change it in the same PR and write the reason and the day next to the number, as the test
  does for earlier changes.

### PRs from forks

CI for a PR from a fork receives no secrets, so `check` and `e2e` build and test with placeholder art
([`docs/art.en.md`](art.en.md#without-access-to-the-art)) and there is no preview. They test the code, not the look.

1. Read the diff, `.github/`, `scripts/`, `package.json` and the build config above all: once you approve, the merge
   queue runs the PR's code with this repository's secrets.
2. Look at the change with the real art: `gh pr checkout <number>`, then `pnpm art` and `pnpm dev`.
3. Approve and press **Merge when ready**. The queue reruns `kernels`, plus `check` and `e2e` with real art.

If you want a preview, move the commits to a branch of this repository instead:

```bash
gh pr checkout <number>                       # fetch the contributor's commits as a local branch
git push origin HEAD:<type>/<topic>           # for example feat/meeting-lock
gh pr create --fill --head <type>/<topic>     # write "Closes #<original PR number>" and credit the author in the description
```

- The commits still name the contributor as their author. Add a `Co-authored-by: <name> <email GitHub shows>` line
  to the body of the squash commit if you want GitHub to show the credit on the commit in `main`.
- Close the original PR with a link to the new one.

## Merging

```
approved + CI passes ─► Merge when ready ─► merge queue: check + kernels + 16 shards → e2e on the latest main ─► squash into main ─► deploy
```

- Press **Merge when ready** (or `gh pr merge <number> --squash`). The PR joins the queue. GitHub places it on the
  latest `main` (including the PRs ahead of it in the queue), runs `check`, `kernels` and `e2e` again, and merges it once they
  pass. You can press it before the PR's own CI has finished; the PR joins the queue when it is ready.
- The PR title becomes the commit title (squash). Make it English, imperative mood, **before** it joins the queue.
- The queue merges one PR at a time, and each merge starts its own run on `main`. PRs that land while a run is still in
  progress can reach production together (see [Deploying](#deploying)).
- If a check fails in the queue, the PR is removed from the queue and the reason appears in the PR timeline. After the
  fix, add it to the queue again. See the queue at https://github.com/biggo-analytics/tangwong/queue/main.
- A merge deploys straight away. The time from merge to production depends on the length of the queue and on how long
  e2e takes, so merge when you can stay until the `deploy` job has passed.

### Merging a PR with bypass

For `github.com/biggo-analytics/tangwong`, an explicit merge instruction from `chaiyaphum` permits a squash of
**their own PR only** without Code Owner approval or the queue. For any other author, review the changes, approve
when appropriate and use the normal merge queue. Never self-approve or schedule an automatic bypass.

Use a trusted checkout and GitHub CLI signed in as `chaiyaphum`. Set `PR` to the number and `TESTED_SHA` to the
full 40-character head SHA from the successful pull request CI run.

```bash
# Read-only
node scripts/merge-own-pr.mjs "${PR:?}" "${TESTED_SHA:?}"
```

Only on an explicit merge instruction, recheck and squash-merge to trigger production deployment.

```bash
node scripts/merge-own-pr.mjs "${PR:?}" "${TESTED_SHA:?}" --merge
```

The command verifies an open, ready, mergeable PR from this repository into `main`, with no scheduled merge,
outstanding change requests or unresolved threads. The PR run of `ci.yml` and every required check on that SHA
(including `check`, `e2e` and `dependency-review`) must succeed. A skipped required check, queue run, missing result or
incomplete response cannot qualify. GitHub rejects a changed head at merge time. If verification fails, resolve
the issue and recheck or use normal review and the queue. Follow the deployment and verify the live version below.

This command uses the existing PR-only bypass. GitHub's ruleset does not restrict that permission by author or CI
result. No permissions change. Other admins retain the existing exception for their own maintainer PR when nobody
else can review it. They must wait for CI unless repairing the pipeline itself and recording the reason in the PR.

## Deploying

```
push to main ─► check + kernels + 16 shards ─► e2e ─► optional staging ─► production ─► smoke and update checks
```

The `deploy` job works in this order:

1. It looks up the installers that the home page offers. [`apps/downloads.json`](../apps/downloads.json) names one version
   and one SHA-256 for each app, and [`scripts/app-downloads.mjs`](../scripts/app-downloads.mjs) asks GitHub for the
   checksum of the published file. If the two differ, the job stops. An app whose release is not published gets no button
   (see [Releases of the apps](#releases-of-the-apps)).
2. `pnpm run build:release` rebuilds Wasm and the web client and checks the [size budgets](#size-budgets).
3. CI gives new entries of the [public update history](updates.en.md) today's date in Bangkok and keeps the dates that
   production already shows. Then it attests `apps/web/dist`.
4. It deploys the [private speech Worker](configuration.en.md#the-private-speech-worker) with the same commit tag and sends
   it synthetic audio, trying up to 10 times while the new version spreads. This tests Paxa only, not the optional GPU. If
   it fails, the app is not deployed.
5. It runs `wrangler deploy --tag <commit> --message <commit title>` for the app, then the smoke test.
6. After smoke passes, it compares `/updates.json` and `/updates/latest.json` on production with this release. It looks up
   to six times over about a minute, because a release needs time to spread. If they still differ, the job turns red and
   the new version stays live.

What to know about it:

- `scripts/smoke.mjs` waits until `/api/health` reports both the commit tag and the version ID from Wrangler.
  It checks the page, matching assets, security headers and read-only API routes. The smoke test creates no data in
  production. It checks the Worker at `https://tangwong.biggo-analytics-tech.workers.dev`, because Bot Fight Mode on the zone challenges
  GitHub's runners (HTTP 403), and `tangwong.biggo-analytics.dev` only has to answer (`--edge`). Keep `workers_dev`
  on in `wrangler.jsonc`: the calendar links for other programs and the unsubscribe button of mails use that address too
  (`FEED_ORIGIN`).
- **Runs on `main` go one after another.** A run in progress is never cancelled, so a deploy never stops half way. GitHub
  keeps only one more run waiting: when another PR is merged, its run replaces the waiting one, which then shows as
  cancelled. Nothing is lost, because the newest run contains every earlier commit and deploys them together. The
  `deploy` job also has a lock of its own (`deploy-production`).
- History: Actions → CI, or Environments → production · the version that is live: `https://tangwong.biggo-analytics.dev/api/health`.
- **Deploy `main` again**: Actions → CI → Run workflow (choose `main`). Do not re-run an older run of `main` when a newer
  one exists. It builds its own commit, and nothing stops it from replacing the newer version.
- Use the production smoke command below to verify the live version.
- **Pause automatic deploys**: Settings → Environments → production → add Required reviewers. Every deploy then waits
  for someone to approve it (remove them when you are done).
- Emergency `pnpm run deploy` requires rustup and real art. It omits the commit tag, speech deployment and probe, so automatic transcription stays off. Prefer rerunning CI on `main`. See [deployment](DEPLOY.en.md).

## When e2e or the smoke test fails

Check the current version and the CI summary first. Automatic rollback is limited to [verified client regressions](delivery.md). A maintainer handles the other cases below.

| Where it failed                         | State of production                                                             | What to do                                                                                                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e` on a PR or in the queue           | unchanged                                                                       | Read the log and traces of the failed shard (below). Fix it in the PR, or re-run if the runner was at fault.                                                                                   |
| `e2e` on `main`                         | unchanged (the `deploy` job does not run)                                       | Check whether `main` is really broken. If it is, revert the PR or fix forward with a new PR. If a flaky test or the runner was at fault, see "When a flaky test stops a deploy" below.         |
| `deploy`, before "Deploy to Cloudflare" | the app is unchanged · the private speech Worker may already be the new version | Read the failed step and see "When the deploy job stops early" below.                                                                                                                          |
| Smoke test after a deploy               | **check the current live version**                                              | Find the failed check in the log and open `/api/health`. For a confirmed regression, check rollback compatibility below. If the new version only had not spread yet, run the smoke test again. |
| "Verify the published update history"   | the new version is live                                                         | Open `/updates.json` on production. If it shows the new entries, the release only spread slowly and there is nothing to fix. If not, run CI on `main` again.                                   |
| Smoke test of a preview                 | production is not affected                                                      | If `/api/health` reports `server_misconfigured`, set the preview `SESSION_SECRET` (see "First-time setup"), then close and reopen the PR. This check is not required.                          |

**Investigating a failed e2e run**

1. Open the run in Actions and identify the failed job. For a browser failure, read the log of `e2e shard <n>/16`.
2. Download the artifact `playwright-traces-<n>` and open it with
   `pnpm --filter @tangwong/web exec playwright show-trace <zip file>` (the images have been removed from the trace;
   if that failed, there is no artifact).
3. Run the affected file locally, for example `pnpm e2e e2e/xo.spec.ts --project=webkit`. To repeat the standard
   tests for a shard, run `pnpm run wasm:build` and then `node scripts/e2e-shards.mjs <n>` from the repository root.

- If a shard hangs until its time limit (45 minutes) with no failed test, for example while installing WebKit, re-run
  only the failed jobs: the "Re-run failed jobs" button or `gh run rerun <run-id> --failed`.
- For a test that passed only on the retry (flaky), open an issue to fix it. Do not rely on the retry.

**When a flaky test stops a deploy**

CI retries a failed browser test once. When it fails twice on `main` and the code is fine, production stays on the version
before.

1. Open Actions → CI and filter by the branch `main`. If a newer run is in progress or waiting, leave the failed one
   alone. The newer run contains the same commits and deploys them.
2. If the failed run is the newest, re-run only its failed jobs with the button or with
   `gh run rerun <run-id> --failed`. The jobs that passed are not repeated, and `deploy` starts when `e2e` passes.
3. Fix the test in a PR of its own, or open an issue with the name of the test, the browser and a link to the run. The next
   deploy can stop at the same place.

**When the `deploy` job stops early**

- **The installer step**: a published checksum file does not match its installer. Previews stop at the same step. The files
  of a published release cannot be changed, so publish a new version of that app.
- **The step that dates the updates**: `/build.json` and `/updates.json` on production could not be read, or came from two
  different builds. Open both, then re-run the failed job.
- **The speech step**: the last line of the log names the part that did not answer (`binding` or `Paxa`). If only the container was slow to
  start, re-run the failed job. Otherwise fix `apps/speech` in a PR.

**Running the production smoke test yourself**

Set `VERSION_ID` to Wrangler’s reported Worker version ID and `GITHUB_SHA` to the full commit SHA from that CI run.

```bash
pnpm smoke https://tangwong.biggo-analytics-tech.workers.dev \
  --edge https://tangwong.biggo-analytics.dev --expect-id "${VERSION_ID:?}" --expect-tag "${GITHUB_SHA:?}"
```

## Rollback

1. Check the CI summary, `/api/health` and Cloudflare deployment history. Stop if another deployment intervened or traffic is split. Fix forward across a Durable Object migration or incompatible secrets.
2. For Worker or Wasm changes follow [ADR 0034’s manual rollback commands](adr/0034-rust-wasm.en.md#manual-worker-rollback). Restore the previous healthy **Worker version ID** and verify both ID and tag with smoke. That version contains its own Wasm. Current Durable Object data and the separate speech service stay in place.
3. With test accounts, check house reconnection, meeting audio and a bot turn. Revert or fix through a PR before the next release.

## Hourly checks of production

[Production monitoring](../.github/workflows/monitor.yml) runs at minute 17 of every hour. To run it at any time, use
Actions → Production monitoring → Run workflow on `main`. It only reads, uses no secrets and deploys nothing.

| Check                                             | When                                                | What a failure means                                                                                                                                             |
| ------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smoke test, repeated after 30 seconds if it fails | every hour                                          | The site did not answer as expected twice. Look at `/api/health` and the Cloudflare dashboard, then follow "When e2e or the smoke test fails".                   |
| Space for stored files, from `/api/health/files`  | every hour                                          | Files of all houses together passed 2.8 GB (level 1) or 3.6 GB (level 2). At 4 GB, uploads stop on the whole site ([ADR 0041](adr/0041-task-attachments.en.md)). |
| `pnpm audit --prod --audit-level=high`            | every day at 03:17 UTC, and in runs started by hand | A package that reaches production has a known vulnerability of high severity or worse, or the registry did not answer.                                           |

- A failure sends one message to [Slack](#slack-ci-alerts), and one more when the check passes again. The hourly failures
  in between stay quiet.
- The space check is a job of its own, `file-space`, and Slack compares each job with its own last result. A real outage is
  announced even while the space warning has been on for days. The message about space is “พื้นที่เก็บไฟล์ของทั้งเว็บใกล้เต็ม”.
  When `/api/health/files` does not answer, this job decides nothing and the smoke test fails.
- **GitHub does not really run this every hour.** From 15 to 30 December 2026 the scheduled run started 3 to 6 times a day, so
  nobody may hear of an outage for several hours. If you need to know sooner, add an uptime check from another service.
- GitHub also sends its own notification about a failed scheduled run to the person who last edited the schedule, if their
  account has Actions notifications turned on.

## Releases

The deploy history is already under Environments. A release summarises changes for outside readers from time to time,
for example after a new game or a large feature. It is not needed for every deploy.

```bash
gh release create v2026.12.10 --target main --generate-notes --latest=false      # tag by date · a second release on the same day: v2026.12.10.2
```

**Keep `--latest=false`.** The release marked Latest must stay the newest Mac release. Installed Mac apps look for updates
there, and the next Mac release stops when Latest is something else.

- Release notes are grouped by PR label ([`.github/release.yml`](../.github/release.yml)): เกมใหม่ (`new game`),
  ฟีเจอร์ (`enhancement`), แก้ปัญหา (`bug`), เอกสาร (`documentation`), Dependencies (`dependencies`) and อื่น ๆ
  (everything else). A PR goes into the first section that matches one of its labels. PRs without a label go into
  "อื่น ๆ".
- If a branch name did not follow the pattern, or the PR comes from a fork, label the PR yourself before merging (the
  `label` workflow cannot label a fork's PR, because it gets a read-only token there). Add `new game` yourself for a new
  game.
- Releases are immutable: once published, the tag and attached files cannot change (the text can). Use `--draft`
  first if you are unsure.

### Releases of the apps

The native apps have their own version numbers and releases. The steps are in the guide of each app (in Thai).

| App                                  | How to release                                                                                                                                                                                                                                                                      | Tag and files                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [Mac](../apps/apple/README.md)       | Actions → **Release Mac app** on `main`: first with `publish` off to test the file, then with it on. It signs with the secrets of the `mac-distribution` environment, and after publishing it writes the version and checksum for `apps/downloads.json` into the summary of the run | `mac-v<version>`, marked Latest: `TangWong.dmg`, `TangWong.dmg.sha256`, `mac-appcast.xml`      |
| [Android](../apps/android/README.md) | By hand, on the machine of the person who holds the signing key                                                                                                                                                                                                                     | `android-v<version>`, with `--latest=false`: `TangWong.apk`, `TangWong.apk.sha256`             |
| [Windows](../apps/windows/README.md) | By hand, with the two files that the Windows workflow built on `main`                                                                                                                                                                                                               | `windows-v<version>`, with `--latest=false`: `TangWong-Setup.exe`, `TangWong-Setup.exe.sha256` |

The home page links to the versions in [`apps/downloads.json`](../apps/downloads.json). After a release, open a PR that sets
the version and the SHA-256 of the new file there. The page offers it once that PR is merged and deployed. If the published
file does not match the checksum, the `deploy` job stops before it changes anything. Release only what was built from `main`:
the artifacts of other branches and of PRs have names that end in `-not-for-release`. Mac apps that are already installed
update through Sparkle without waiting for the PR. There is no download for iPhone yet.

## Checking that production files came from CI

The `deploy` job signs the build provenance (GitHub artifact attestations) of every file in `apps/web/dist`. Anyone can
check a file that production serves:

```bash
curl -sO https://tangwong.biggo-analytics.dev/assets/<file>.js      # find the file name in the page source of the home page
gh attestation verify <file>.js --repo biggo-analytics/tangwong \
  --signer-workflow biggo-analytics/tangwong/.github/workflows/ci.yml --source-ref refs/heads/main
```

The last two options matter: they ask for the CI workflow of `main`, so a file signed by a run of another branch or by
another workflow fails the check. A file that fails did not come from the CI of `main`, for example because someone deployed
from their own machine. All attestations are listed under Actions → Attestations.

## Previews

- The `Preview` workflow creates a Cloudflare Worker Preview named `pr-<number>` on every push to a PR from a branch of
  this repository, runs the smoke test and posts the link in a PR comment.
- Each preview has its own Durable Objects, starts empty and never touches production data. Closing the PR deletes the
  preview and its data. The job that deletes runs the code of `main`, not the code of the PR.
- A preview has no private speech Worker, so automatic transcription of meetings is off there.
- PRs from forks and Dependabot PRs get no preview, because they receive no secrets.
- Cloudflare limits the number of previews per Worker (see the Cloudflare Worker Previews documentation). To delete a
  preview yourself: `cd apps/worker && npx wrangler preview delete --name pr-<number> --skip-confirmation`.

## Triaging issues

- New issues from the forms get the `needs triage` label, plus `bug`, `enhancement` or `new game` depending on the
  form.
- Review them once a week: add the relevant labels, close duplicates, ask for missing information, then remove
  `needs triage`.
- A small, well-described task → `good first issue` · help wanted → `help wanted` (issues with these two labels make
  the repository appear on GitHub's contribute page).
- A question or an unclear idea opened as an issue → "Convert to discussion" · an idea in Discussions that has been
  agreed → "Create issue from discussion".
- Questions in the Discussions Q&A category: press "Mark as answer" on the answer so that others can find it.
- Reports that people send from inside the app do not become issues. An operator reads and closes them at `/admin`
  ([`operations.md`](operations.md), in Thai).
- Vulnerability reports arrive under Security → Advisories (private) or by email to `info@biggo-analytics.com`.
  Acknowledge them within a few days, fix the issue in the advisory's private fork, and disclose it after the fix is
  deployed.
  - Before publishing the advisory, add the reporter under Credits (if they want it) and press **Request CVE** if the
    vulnerability affects real users (GitHub is a CNA and issues CVE numbers at no cost).
- Handle code of conduct reports as described in [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md).

## Public holidays of the next year

A house that uses leave gets the public holidays of the year from
[`packages/protocol/src/holidays.ts`](../packages/protocol/src/holidays.ts). The list has to grow once a year:

1. Open the [holidays of financial institutions](https://www.bot.or.th/th/financial-institutions-holiday.html) of the Bank of
   Thailand. The next year is usually announced in the second half of the year.
2. Add the year to `TH_HOLIDAYS`, one line for each day, in the order of the dates: `day` in the Gregorian calendar, `name` as the
   bank writes it, and a `short` name for a calendar cell. Leave out holidays of a single region or a single bank.
3. Ship it as a `feat/` pull request with a public note.

A house gets the list once, when somebody opens its leave pages and it has no holiday in that year yet. Houses that have entered
their own keep them. When the government adds a holiday during the year, change the list too. Houses that have the old list do not
get the new day by themselves: the page **วันหยุดบริษัท** (company holidays) then shows a button that adds what is missing, so say
so in the public note.

## Dependabot

The configuration is in [`.github/dependabot.yml`](../.github/dependabot.yml). It checks monthly (time zone
Asia/Bangkok) and groups the PRs:

| Group              | Covers                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `github-actions`   | All GitHub Actions in one PR.                                                                 |
| `vitest`           | `vitest` and `@vitest/*`, every update including majors (they must always match).             |
| `tooling`          | Development dependencies, minor and patch releases.                                           |
| `runtime`          | Production dependencies, minor and patch releases.                                            |
| no group (`cargo`) | The Rust crates of the Wasm kernels in `apps/worker/rust`, one PR for each.                   |
| `images`           | The base images of `apps/speech/Dockerfile` and `.devcontainer/Dockerfile`, pinned by digest. |

- A new version waits seven days before Dependabot proposes it, because a release that somebody tampered with is usually
  found within days. Security updates do not wait.
- Node in the base images stays on the version that CI runs (`node-version` in `.github/actions/setup/action.yml`), so
  Dependabot only proposes newer builds of the same tags, and does so without the seven days. To move to another
  version of Node, change CI and the images in one PR.
- Other major versions arrive as separate PRs and may need code changes · at most 5 npm PRs and 3 cargo PRs are open at a
  time.
- Security updates arrive as separate PRs as soon as an advisory is published.
- Dependabot labels its own PRs (`dependencies` plus an ecosystem label), so the `label` workflow skips them.
- CI runs in full, as for any PR (the Dependabot secret `ART_DEPLOY_KEY` is required), but there is no preview · a
  merge deploys straight away, so read the changelogs of dependencies that reach production first: `hono` and
  `valibot` (Worker), and `preact`, `@preact/signals`, `valibot`, `@paxalabs/poopeyasr` and
  `@sapphi-red/web-noise-suppressor` (web client).
- A failed `dependency-review` means an added dependency has a vulnerability of moderate severity or higher, or a GPL
  or AGPL licence. See the job summary. To make an exception for one package, add `allow-ghsas` or
  `allow-dependencies-licenses` in `ci.yml`, with the reason.
- `dependency-review` runs only on `pull_request` events, and only while the repository is public. In the merge queue
  and on `main` the job is skipped, which GitHub counts as passing for a required check.
- A Dependabot PR opened before a new required check was added: comment `@dependabot rebase`.

## Scorecard

- `scorecard.yml` grades supply-chain practices (OpenSSF Scorecard) every Monday at 09:00 Thailand time and on every
  push to `main`. The score is shown in the badge in the README.
- Low scores become alerts under Security → Code scanning (tool "Scorecard"). Close the ones that do not apply to this
  project (such as Fuzzing) as "Won't fix", with the reason.

## Adding a maintainer

The criteria and the decision process are in [`GOVERNANCE.md`](../GOVERNANCE.md). The technical steps are:

1. Settings → Collaborators and teams → grant **Write** (or Maintain).
2. Open a PR that adds the person to [`.github/CODEOWNERS`](../.github/CODEOWNERS) (with several maintainers, create a
   team in the organization and list the team instead).
3. Grant read access to `biggo-analytics/tangwong-art` so that they can run the web client.
4. Grant Cloudflare access only to people who need to roll back or manage secrets.
