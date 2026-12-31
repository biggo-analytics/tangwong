# From idea to production: how to change TangWong

> [ภาษาไทย](workflow.th.md) · English

This page summarises how a fix or a new feature travels from your machine to https://tangwong.biggo-analytics.dev.
The full guide is [`CONTRIBUTING.en.md`](../CONTRIBUTING.en.md), and the guide for reviewers is
[`MAINTAINING.en.md`](MAINTAINING.en.md).

```
 1 Set up ─► 2 Issue ─► 3 Branch ─► 4 Code and tests ─► 5 Check locally ─► 6 Pull request
                                                                                │
     9 Production ◄─ smoke test ◄─ deploy ◄─ 8 Squash merge ◄─ 7 CI, preview and review
```

**Two rules shape every step**

1. All changes to `main` require a pull request (PR). Nobody can push directly. The normal process requires code owner
   approval, passing `check`, `e2e` and `dependency-review`, and the merge queue. See step 8 for exceptions.
2. **Every merge deploys to production automatically.** Anything you merge must be ready for real users.

---

## 1. Set up (once)

You need Node.js 22.12 or later, pnpm (`corepack enable`), [rustup](https://rustup.rs/) and Google Chrome for e2e. No
Cloudflare account is needed.

```bash
git clone https://github.com/biggo-analytics/tangwong.git   # without write access: fork first, then clone your fork
cd tangwong && pnpm install
pnpm art                                                     # copies the images from the private repository tangwong-art (read access needed)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars          # set a random SESSION_SECRET of at least 32 characters
pnpm dev                                                     # http://localhost:5173 (hot reload)
```

- Without access to the private art, use `pnpm art --placeholders` for development and tests.
  [Release builds](DEPLOY.en.md) require the real images.
- `pnpm dev` compiles the Wasm modules of the Worker and of the web client with
  [the pinned Rust toolchain](../apps/worker/rust/rust-toolchain.toml).
  Run `pnpm run wasm:build` again after changing Rust while the server is running.
- To try two users on one machine, run `pnpm start`, then open `http://127.0.0.1:8787` and `http://localhost:8787`
  side by side.
- **To avoid installing anything locally**: on the repository page choose Code → Codespaces → Create codespace (fork
  first if you have no write access). The Codespace installs dependencies, builds Wasm and creates `.dev.vars` for you, so `pnpm dev`
  works straight away. Codespaces use the free quota of the GitHub account that creates them; stop it when you are
  done.

## 2. Choose or propose the work

- A small fix can start straight away. Larger work (a feature, a game, a new message between client and server, a new
  Durable Object, or a change to stored data) **needs an issue first** to agree on the approach.
- Good starting points carry the `good first issue` or `help wanted` label. When you start, comment on the issue so
  that nobody duplicates the work.
- Background: the [README](../README.md), [`ROADMAP.md`](plan/ROADMAP.md), [`tech-stack.md`](design/tech-stack.md)
  and the end of [`DEVLOG.md`](../DEVLOG.md).

## 3. Create a branch

```bash
git switch -c feat/meeting-lock        # feat/ fix/ docs/ chore/ followed by a short name
```

Team members create branches in this repository (and get a live preview). Other contributors work in a fork.

## 4. Code and tests

| If you change                    | The code goes in                                                                                                                                                                                             | The tests go in                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| A new game                       | `packages/game-<id>`, registered in `packages/games`, with its screen in `apps/web/src/games/<id>` (see [`docs/games`](games/README.en.md))                                                                  | the package (`checkGameModule`), the Worker and e2e                                   |
| A house feature or a message     | schema in `packages/protocol`, logic in `apps/worker/src/space-do.ts` or in a file that it calls (such as `leave.ts`), UI in `apps/web/src/ui`                                                               | `packages/protocol/test`, `apps/worker/test`, e2e                                     |
| The task boards                  | `tasks.ts` and `task-logic.ts` in `packages/protocol/src`, `tasks.ts` and `task-*.ts` in `apps/worker/src`, screens in `apps/web/src/ui/tasks`                                                               | `packages/protocol/test`, `apps/worker/test` and e2e, in files that start with `task` |
| The team workspace               | `team*.ts` in `packages/protocol/src`, `team-*.ts` in `apps/worker/src`, screens in `apps/web/src/ui/team`                                                                                                   | `packages/protocol/test`, `apps/worker/test` and e2e, in files that start with `team` |
| The meeting room                 | `packages/meeting` (pure), SpaceDO and `apps/web/src/ui/Meeting.tsx`                                                                                                                                         | `packages/meeting/test`, the Worker and e2e                                           |
| Speech and the meeting assistant | `apps/speech` (the [private Worker](../apps/speech/README.md)), `apps/asr` (the optional [GPU service](../apps/asr/README.md)), `meeting-speech.ts`, `standup-*.ts` and `meet-plan*.ts` in `apps/worker/src` | beside the code in `apps/speech` and `apps/asr`, and `apps/worker/test`               |
| An HTTP endpoint                 | `apps/worker/src/index.ts`, or the `*-routes.ts` file of its area                                                                                                                                            | `apps/worker/test`                                                                    |
| Worker computations              | `apps/worker/rust/src` and adapters in `apps/worker/src` ([ADR 0034](adr/0034-rust-wasm.en.md))                                                                                                              | Rust unit tests and comparisons in `apps/worker/test`                                 |
| A new panel on the web           | `pnpm run module <name>` creates it in `apps/web/src/modules` ([guide](modules.md), Thai)                                                                                                                    | `apps/web/test/<name>-panel.test.tsx`, created with it                                |
| Only the UI                      | `apps/web/src/ui` and `apps/web/src/styles`                                                                                                                                                                  | `apps/web/test` and e2e                                                               |
| Pictures or furniture            | tangwong-art, then `art.lock`, `art.manifest` and the lists in `apps/web/src/art` ([`art.en.md`](art.en.md#changing-or-adding-images))                                                                       | `apps/web/test` (`pack-items.test.ts` compares the lists with the pictures)           |
| An app for a device              | [`apps/apple`](../apps/apple/README.md), [`apps/android`](../apps/android/README.md) or [`apps/windows`](../apps/windows/README.md) (guides in Thai)                                                         | with the app, as its guide says                                                       |

Ground rules: TypeScript in strict mode, no `any` · every message has a Valibot schema and is size- and rate-limited ·
Durable Objects use alarms, never `setInterval` · never trust an id inside a message · no real money and no gambling
games · never commit image files.

Every `feat/` or `fix/` branch must add an entry in Thai and English to the [public update history](updates.en.md) that
says in plain words what changed. CI compares the file with `main` and fails without a new entry. Leave its `day` at
`null`: the deploy fills in the date. A `docs/` or `chore/` branch needs no entry.

## 5. Check locally

```bash
pnpm format                                 # format with Biome
pnpm run wasm:test                          # when changing Rust, check formatting, native tests and Clippy
pnpm lint && pnpm architecture              # every time: code style, and which folder may import what
pnpm typecheck && pnpm test                 # every time (tests measure coverage and must meet the thresholds)
node scripts/updates.mjs check              # when you add an entry to the update history
pnpm e2e --project=chrome                   # when you change the UI, WebRTC or messages (run it on its own)
```

If you change `apps/worker/wrangler.jsonc`, run `pnpm --filter @tangwong/worker types` and commit
`worker-configuration.d.ts` as well.

The long suites can also run on GitHub: open the PR as a draft and read the result there. All of them are described in
[`testing.en.md`](testing.en.md).

## 6. Commit, push and open a pull request

```bash
git commit -m "Add a lock to the meeting room"     # English, imperative mood
git push -u origin feat/meeting-lock
gh pr create                                       # or open it on the GitHub website
```

- Fill in the PR template: what and why, how you tested, and the checklist. Add `Closes #<issue number>` if there is
  one.
- If you change the UI, attach desktop and phone screenshots in the PR description. Open it as a **Draft** first if
  you want early feedback.
- **The PR title becomes the commit on `main`**, so write it like a commit message.

## 7. CI, preview and review

| Check                   | What it checks                                                                                                                                                                                                                   | Required  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `check`                 | Secrets and images in git, the update history, known vulnerabilities, imports, lint, Worker types, typecheck, Wasm, speech, unit and integration tests with coverage, size budgets, a dry run of the deploy and a recovery drill | yes       |
| `kernels`               | Rust, Wasm and real-time parity in workerd, Node timings and movement load tests                                                                                                                                                 | via `e2e` |
| `e2e`                   | Verifies `check`, `kernels`, any `dependency-review` and 16 browser shards including voice and meetings                                                                                                                          | yes       |
| `dependency-review`     | added dependencies have no vulnerability of moderate severity or higher, and no GPL or AGPL licence                                                                                                                              | yes       |
| `preview`               | deploys the branch with its own empty data and posts the link on the PR                                                                                                                                                          | no        |
| CodeQL                  | Security scan of the code, one analysis for each language. The Swift analysis can still run when everything required has passed                                                                                                  | no        |
| Apple, Android, Windows | Builds and checks one of the apps, only when its files change                                                                                                                                                                    | no        |

- A check that is not required does not stop the merge, so look at a red one yourself, above all when you changed an app.
- PRs from forks receive no CI secrets, so `check` and `e2e` build and test with placeholder art and there is no
  preview. Reviewers check how the change looks with the real art locally.
- For a browser test failure, download the artifact `playwright-traces-<shard number>` and open it with
  `pnpm --filter @tangwong/web exec playwright show-trace <zip file>`.
- A code owner reviews. Answer every comment, push fixes as new commits, then request a review again (a new push
  dismisses earlier approvals). Comments that start with `nit:` are optional.
- If `main` has moved on, press **Update branch** on the PR.

### All workflows

| Workflow                                                                | Runs                                                                                        | What it does                                                                                                                        |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [CI](../.github/workflows/ci.yml)                                       | PRs, the merge queue, merges into `main`, by hand                                           | The checks above. On `main` it deploys as well                                                                                      |
| [Preview](../.github/workflows/preview.yml)                             | PRs from branches of this repository, except Dependabot's                                   | Deploys the PR with data of its own, tests it and posts the link. Deletes it when the PR closes                                     |
| [Label](../.github/workflows/label.yml)                                 | PRs from branches of this repository, except Dependabot's                                   | Labels the PR from its branch name and files                                                                                        |
| [Apple](../.github/workflows/apple.yml)                                 | PRs and merges that change the Apple app, by hand                                           | Tests the Mac app, its installer and its updater, and the iPhone app in the Simulator                                               |
| [Android](../.github/workflows/android.yml)                             | PRs and merges that change the Android app, by hand                                         | Tests the app, builds the APK and starts it in an emulator                                                                          |
| [Windows](../.github/workflows/windows.yml)                             | PRs and merges that change the Windows app, by hand                                         | Builds the installer, installs the app, checks it and removes it                                                                    |
| [Rust portability](../.github/workflows/rust-platforms.yml)             | PRs and merges that change Rust or its build script, Sundays at 04:17 Bangkok time, by hand | Runs the native Rust tests and builds every Wasm module on Windows, Linux ARM64 and macOS. Linux x64 is part of CI                  |
| [Android audio measurement kit](../.github/workflows/android-audio.yml) | PRs and merges that change microphone processing or its measuring scripts, by hand          | Checks the scripts that compare the two microphone filters on a phone, and packs them on `main` ([how to measure](rust-wasm.en.md)) |
| [Release Mac app](../.github/workflows/mac-release.yml)                 | By hand on `main`                                                                           | Signs, notarizes and publishes the Mac app                                                                                          |
| [Production monitoring](../.github/workflows/monitor.yml)               | Every hour at minute 17, by hand                                                            | Reads production: the smoke test, the space for stored files and, once a day, known vulnerabilities                                 |
| [Slack CI alerts](../.github/workflows/ci-slack.yml)                    | After CI, Production monitoring and Apple, by hand                                          | Sends results to Slack ([which ones](MAINTAINING.en.md#slack-ci-alerts))                                                            |
| [Scorecard](../.github/workflows/scorecard.yml)                         | Merges into `main`, Mondays at 09:00 Bangkok time, by hand                                  | Grades how the repository protects its supply chain                                                                                 |

PRs that change the parts of the web client or the sign-in that an app relies on start that app's workflow too. CodeQL
has no file here: it is GitHub's own setup, switched on by [`scripts/github-setup.sh`](../scripts/github-setup.sh).

## 8. Merge

A maintainer presses **Merge when ready**. The PR joins the merge queue, which runs `check`, `kernels` and `e2e` again on
the latest `main` and squash-merges one PR at a time once they pass. If the PR drops out of the queue because it conflicts
with another PR, fix it and add it to the queue again. The PR branch is deleted automatically.

On an explicit merge instruction, `chaiyaphum` may skip review and the queue only for their own PR in
`github.com/biggo-analytics/tangwong`. Use the [guarded squash command](MAINTAINING.en.md#merging-a-pr-with-bypass)
after all required checks succeed on the exact head SHA. For other authors, review, approve when appropriate and
use the normal queue. Never self-approve. The command only reads until it gets `--merge`:

```bash
node scripts/merge-own-pr.mjs <PR number> <full SHA of the tested commit>            # checks everything, changes nothing
node scripts/merge-own-pr.mjs <PR number> <full SHA of the tested commit> --merge    # checks again, then squash-merges
```

Release notes are grouped by the labels that come from the branch name (`feat/`, `fix/`, `docs/`), so name your branch
that way. On a pull request from a fork, a maintainer adds the label.

## 9. Deploy (automatic)

```
main ─► check + kernels + 16 shards ─► e2e ─► staging (if enabled) ─► deploy ─► smoke and update checks
```

- CI rebuilds the Worker’s Wasm and web assets, deploys and probes the private speech service, then deploys the app.
  Smoke checks the Worker version ID and commit tag at `/api/health` on workers.dev, the web assets and security headers.
  It checks that the public domain responds separately. CI also verifies the live [update history](updates.en.md).
- The time from merge to production depends on the length of the queue and on how long e2e takes. Follow it under
  **Actions → CI** or **Environments → production** on GitHub.
- People who have TangWong open hear about the new version by themselves. The page reads `/build.json` when it opens, when
  the person comes back, and every minute in a browser or an installed PWA. The Mac, iPhone, Android and Windows apps
  read it every ten seconds while they are visible. A bar then says **มีเวอร์ชันใหม่** (a new version is out) with the
  button **โหลดใหม่** (reload).
  - During a call, a browser suggests waiting until the call has ended and offers **โหลดเลย** (load now). The apps show no
    button until the call and the device capture have ended.
  - Only the apps reload by themselves, once per version, and only on a home screen that nobody has touched. In a house,
    save your drafts and reload yourself.
  - Changes to the code of an app need a [release of that app](MAINTAINING.en.md#releases-of-the-apps).
- **If something breaks**, check the live version and the CI summary first. Only verified web regressions qualify
  for automatic rollback. Follow the [manual rollback procedure](MAINTAINING.en.md#rollback) for Worker changes.

---

## Changes that need extra care

Say so in the PR when you:

- **add a secret or a binding**: a maintainer must set it on Cloudflare _before_ the merge, or production breaks as
  soon as it merges;
- **add a Durable Object or a migration**: it needs an ADR, and a rollback cannot cross a migration;
- **change how data is stored**: houses created earlier must still open, and the list `MIGRATIONS` in
  `apps/worker/src/space-schema.ts` only grows at its end;
- **change a message between client and server**: people still running the old version of the app must not break. Add a
  new message type or an optional field, and never change or remove a field
  ([the rules](../packages/protocol/README.md#adding-a-message-without-breaking-old-clients));
- **change something that an installed app relies on**, such as the sign-in or the update bar: people keep an old version of
  the app until they install a new one;
- **store more personal data**: update the `/privacy` page, the self-erasure flow and `SECURITY.md`;
- **change images**: the images live in tangwong-art; commit only `art.lock`, `art.manifest` and other non-image files
  here.

If you find a security problem, do not open a public issue. Report it privately as described in
[`SECURITY.md`](../SECURITY.md).
