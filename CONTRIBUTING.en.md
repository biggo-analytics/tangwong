# Contributing to TangWong

> [ภาษาไทย](CONTRIBUTING.md) · English

Thank you for your interest in TangWong (ตั้งวง). This guide explains how we work together, from choosing a task to
deploying it to production.

| You want                                | Read                                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| The whole flow on one page              | [`docs/workflow.en.md`](docs/workflow.en.md) · [ภาษาไทย](docs/workflow.th.md)                                                             |
| The guide for reviewers and maintainers | [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md)                                                                                        |
| Roles and how decisions are made        | [`GOVERNANCE.md`](GOVERNANCE.md)                                                                                                          |
| Where to ask questions and get help     | [`SUPPORT.md`](SUPPORT.md)                                                                                                                |
| The reasons behind this process         | [ADR 0017](docs/adr/0017-contribution-flow-and-continuous-deployment.md) and [ADR 0018](docs/adr/0018-github-features-for-open-source.md) |

Everyone who takes part must follow the project's [Code of Conduct](CODE_OF_CONDUCT.md).

## Three key rules

1. **Every change reaches `main` through a pull request (PR).** This includes the maintainers' own work. Nobody can
   push to `main` directly.
2. **Every merge deploys to production automatically**, at https://tangwong.biggo-analytics.dev. Anything you merge
   must be ready for real users.
3. **Never commit an image file to this repository.** Most of the pixel art is licensed on terms that forbid
   redistribution, so it lives in a private repository (see "Pixel art" below).

## The flow at a glance

```
 issue (discuss first if the change is large)
   │
   ▼
 branch or fork ──► commit ──► pull request
                                  │
                                  ├─ CI: check + kernels + 16 shards ─► e2e      required
                                  ├─ dependency-review                           required
                                  ├─ preview (branches of this repository only)  optional
                                  └─ review: a code owner approves, all threads resolved
                                  │
                                  ▼
          merge queue: check + kernels + 16 shards ─► e2e on the latest main ─► squash merge into main
                                  │
                                  ▼
          CI on main: check + kernels + 16 shards ─► e2e ─► deploy to production ─► smoke test
```

## 1. Choose a task

- Issues for newcomers carry the `good first issue` label. Issues where help is wanted carry `help wanted`.
- Open an issue to agree on the approach before you write code for a large change. This avoids duplicate work and
  rework. Large changes are:
  - a new feature or a new game;
  - a change to the messages sent between the client and the server;
  - a new Durable Object (an object on Cloudflare that holds the state of a house, a game table or other data);
  - a change to the format of stored data.
- When you start, comment on the issue so that others know. A maintainer will assign it to you.
- Before you start, read the [README](README.md), [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md),
  [`docs/design/tech-stack.md`](docs/design/tech-stack.md) and the end of [`DEVLOG.md`](DEVLOG.md).
- To write a new game, read [`docs/games`](docs/games/README.en.md). It explains the game module contract, gives
  examples and describes how to test.

## 2. Set up your machine

### Requirements

| Tool                                          | Version                                   | Notes                                          |
| --------------------------------------------- | ----------------------------------------- | ---------------------------------------------- |
| Node.js                                       | 22 or later (`engines` in `package.json`) |                                                |
| pnpm                                          | as in `packageManager` in `package.json`  | enable it with `corepack enable`               |
| [rustup](https://rustup.rs/)                  | Worker `rust-toolchain.toml`              | Selects the Worker’s Rust toolchain            |
| Google Chrome                                 | current                                   | only for the `chrome` e2e project              |
| Read access to `biggo-analytics/tangwong-art` | —                                         | needed to run the web client (see "Pixel art") |

You do not need a Cloudflare account: `pnpm dev` runs the Worker on your machine with `wrangler dev`.

### Install and run

```bash
git clone https://github.com/biggo-analytics/tangwong.git   # without write access: fork first, then clone your fork
cd tangwong
pnpm install
pnpm art                                                     # copies the images from tangwong-art (read access needed);
                                                             # without access: pnpm art --placeholders
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
# put the output in apps/worker/.dev.vars as SESSION_SECRET
pnpm dev                                                     # http://localhost:5173 (hot reload)
```

- `pnpm dev` builds Wasm on startup using the [pinned toolchain and target](apps/worker/rust/rust-toolchain.toml).
  After editing Rust while the server is running, use `pnpm run wasm:build`. See [ADR 0034](docs/adr/0034-rust-wasm.en.md).
- `pnpm dev` starts Vite on port 5173 and the Worker on port 8787. Vite forwards `/api` requests to the Worker.
- `apps/worker/.dev.vars` holds secrets for your machine only. Never commit it (`.gitignore` already excludes it).
  Optional values, such as TURN, sign-in providers (LINE, Google, Facebook, Discord, Microsoft, GitHub) and Web Push,
  are described in `.dev.vars.example` and [`docs/configuration.en.md`](docs/configuration.en.md).
- To try two users on one machine, run `pnpm start`, then open `http://127.0.0.1:8787` and `http://localhost:8787`
  side by side. The browser keeps separate cookies for the two addresses.

### Pixel art (private repository)

Most of the game's images, such as the house, rooms, floors, walls, decor and character parts, come from pixel-art
packs bought from LimeZu. The licence allows their use in the game but forbids redistributing the files. These images
are therefore kept in the private repository `biggo-analytics/tangwong-art`, not in this one. Some other parts, such
as the cards, the chips and the sounds, are generated by code in this repository.

`pnpm art` (`scripts/art.mjs`) works as follows:

1. It reads the tangwong-art commit pinned in the file `art.lock`.
2. It fetches only the `app/` folder of that commit into `.art-cache/tangwong-art`.
3. It copies only image files (`.png`, `.webp`, `.jpg`, `.jpeg`, `.gif`, `.ico`) to the same paths in this
   repository. Other files are never copied, and files that git tracks are never overwritten.

| Command                   | Result                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `pnpm art`                | Copies the images at the commit in `art.lock`. Run it after cloning and whenever `art.lock` changes. |
| `pnpm art --check`        | Checks that every image is present without copying. Lists missing files and exits with code 1.       |
| `pnpm art --update`       | Moves `art.lock` to the latest `main` of tangwong-art, then copies.                                  |
| `pnpm art --placeholders` | Needs no access: draws a plain image of the right size for each missing file (see below).            |

Authentication uses whatever credentials git already has, for example after `gh auth login` (if git still asks for a
password, run `gh auth setup-git`). If you already have a clone of tangwong-art, point to it with the
`TANGWONG_ART_DIR` variable.

**Without read access to tangwong-art**, which currently includes every outside contributor, `pnpm art` fails. Run
`pnpm art --placeholders` instead. It draws a see-through grey checkerboard of the right size for every image listed
in [`art.manifest`](art.manifest), so `pnpm dev`, `pnpm test` and `pnpm e2e` all work, but the house, the characters
and the furniture are grey squares. Details are in [`docs/art.en.md`](docs/art.en.md#without-access-to-the-art).

CI for a pull request from a fork does the same: GitHub gives no secrets to workflows of forks, so `check` and `e2e`
build and test with placeholders, and there is no preview. A reviewer checks how the change looks with the real art
before merging.

**Adding or changing images** (for people with write access to tangwong-art)

1. Put the new file at `app/<the same path as in this repository>` in tangwong-art, then commit and push there.
2. Run `pnpm art --update` in this repository.
3. Commit `art.lock` together with any related non-image files (for example `apps/web/src/art/chars.json` or
   `apps/web/src/art/rooms.json`) in the same PR.

The scripts in `apps/web/scripts/` that generate images write them to paths that git ignores. Add the results to
tangwong-art with the steps above.

`.gitignore` excludes every image extension, and the CI step "No images are committed" fails if it finds an image
that is not listed in `.github/allowed-images.txt`. More detail: [`docs/art.en.md`](docs/art.en.md),
[`NOTICE.md`](NOTICE.md) and [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md).

### GitHub Codespaces

You can work without installing anything locally.

1. On the repository page (or your fork), choose Code → Codespaces → Create codespace.
2. [`.devcontainer`](.devcontainer/devcontainer.json) provides Node 22, pnpm and rustup. It runs `pnpm install` and
   `pnpm run wasm:build`, then tries
   `pnpm art`. Without read access to tangwong-art it draws placeholders instead. It then creates `apps/worker/.dev.vars` with a new
   `SESSION_SECRET` and adds the Codespace addresses to `ALLOWED_ORIGINS`.
3. Run `pnpm dev` and open port 5173 from the Ports tab.

- To let others try it, right-click the port → Port Visibility → Public. Set it back when you finish.
- e2e needs browsers first: `pnpm --filter @tangwong/web exec playwright install --with-deps chrome webkit`.
- Codespaces use the monthly free quota of the GitHub account that creates them. Stop the codespace when you are done.

### Fork or branch?

| Contributor                               | Works on                    | CI and preview                                                                                                                    |
| ----------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Has write access to the repository (team) | a branch of this repository | Full CI and an automatic preview.                                                                                                 |
| Outside contributor                       | their own fork              | Forks get no CI secrets, so `check` and `e2e` run with placeholder art and there is no preview. Reviewers check the look locally. |

## 3. Branches and commits

- Name your branch `<type>/<topic>`, for example `feat/meeting-lock`, `fix/offer-race`, `docs/contributing` or
  `chore/bump-wrangler`.
- The `label` workflow labels the PR from the branch name ([`.github/labeler.yml`](.github/labeler.yml)), and the
  release notes use these labels to group changes ([`.github/release.yml`](.github/release.yml)):

| Branch name starts with                                                | Label           | Release notes section  |
| ---------------------------------------------------------------------- | --------------- | ---------------------- |
| `feat/`                                                                | `enhancement`   | ฟีเจอร์ (features)       |
| `fix/`                                                                 | `bug`           | แก้ปัญหา (fixes)         |
| `docs/`, or a PR that changes only Markdown files and files in `docs/` | `documentation` | เอกสาร (documentation) |
| anything else, such as `chore/`                                        | none            | อื่น ๆ (other)           |

- Write commit messages in English, in the imperative mood. Keep the first line under about 72 characters, for
  example `Add a lock to the meeting room`, not `Added ...` or `feat: ...`. If the reason for the change is not
  obvious, explain it in the next paragraph (see `git log` for examples).
- PRs are squashed when they merge. **The PR title becomes the commit title on `main`**, so follow the same rules for
  the title. The messages of the individual commits in the PR are kept in the body of that commit.
- If you change `apps/worker/wrangler.jsonc`, run `pnpm --filter @tangwong/worker types` and commit
  `apps/worker/worker-configuration.d.ts` as well. CI checks that this file matches the config, generating it from the
  key names in `.dev.vars.example`. If your `.dev.vars` has extra keys, generate the file while `.dev.vars` has the
  same keys as `.dev.vars.example`.

## 4. Check locally before you open a pull request

```bash
pnpm format                                   # format the code with Biome
pnpm run wasm:test                            # for Rust changes, check formatting, native tests and Clippy
pnpm lint && pnpm typecheck && pnpm test      # every time
pnpm e2e --project=chrome                     # when you change the UI, WebRTC or client/server messages
```

- `pnpm test` runs the unit and integration tests of every package and measures coverage. If coverage falls below the
  thresholds in a package's `vitest.config.ts`, the tests fail (see [`docs/testing.en.md`](docs/testing.en.md)).
- The tests of `apps/web` also build the web client, so run `pnpm art` (or `pnpm art --placeholders`) first.
- `pnpm e2e` builds the web client, starts the Worker with `wrangler dev` on port 8788 (change it with the `E2E_PORT`
  variable), and then tests with two browser contexts that act as two users.
- Run e2e separately from the unit tests. When both run at once, WebKit becomes so slow that tests time out.
- Before you run the WebKit project for the first time, install it with
  `pnpm --filter @tangwong/web exec playwright install webkit`.
- `pnpm check` runs `architecture`, `lint`, `typecheck`, `test`, `recovery:drill` and `e2e`. Run `wasm:test` separately.

## 5. Open a pull request

- You may open it as a Draft from the start if you want early feedback, and press "Ready for review" when it is
  ready.
- Add a [What’s new entry](docs/updates.en.md) in Thai and English for every feature and fix. CI checks `feat/` and `fix/` PRs for a new ID and keeps previous entries and dates intact.
- Fill in the PR template completely. Add `Closes #<issue number>` if there is a related issue.
- If you change the UI, attach screenshots or short clips for both desktop and mobile in the PR description (never in a
  commit).
- Small PRs are reviewed faster. If the diff, not counting tests, is larger than about 400 lines, consider splitting
  it into several PRs.
- For the first PR of a new contributor, GitHub waits for a maintainer to press "Approve and run" before any workflow
  starts.

### Checks in CI

| Check               | What it checks                                                                                                                                                                                               | Required to merge |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| `check`             | No image files in the repository, fetching the images from tangwong-art, Biome lint, worker types match `wrangler.jsonc`, typecheck, unit and integration tests with coverage thresholds, bundle size budget | yes               |
| `e2e`               | Verifies `check`, `kernels`, dependency review when applicable and all 16 parallel Chrome and WebKit shards. Playwright retries a failed test once.                                                          | yes               |
| `dependency-review` | Added or updated dependencies must have no known vulnerability of moderate severity or higher, and must not use a GPL or AGPL licence (the reason is in the job summary)                                     | yes               |
| `label`             | Labels the PR from its branch name and changed files                                                                                                                                                         | no                |
| `preview`           | Deploys the PR to Cloudflare with data separate from production, and posts the link on the PR                                                                                                                | no                |
| CodeQL              | Scans the code for vulnerabilities (GitHub code scanning)                                                                                                                                                    | no                |

The jobs are defined in [`.github/workflows/ci.yml`](.github/workflows/ci.yml),
[`preview.yml`](.github/workflows/preview.yml) and [`label.yml`](.github/workflows/label.yml).

**When e2e fails**

1. Open the failed run in the Actions tab and download the artifact `playwright-traces-<shard number>`.
2. Open the trace with `pnpm --filter @tangwong/web exec playwright show-trace <zip file>`.

- CI removes the images that the page loaded from each trace before uploading it (`scripts/strip-traces.mjs`). If
  that fails, CI uploads no artifact at all.
- A test that passes only on the retry is reported by Playwright as flaky. Treat it as a problem to fix: open an issue
  or fix it.

### Preview

- A PR from a branch of this repository gets a comment with a link to its preview. The link is updated on every push.
- Each preview has its own Durable Objects. All of its data (houses, chips, chat) starts empty and is separate from
  production.
- When the PR is closed, the preview and its data are deleted.
- PRs from forks and Dependabot PRs get no preview, because they receive no secrets.

## 6. Review

- By default a PR needs at least 1 approval from a code owner listed in [`.github/CODEOWNERS`](.github/CODEOWNERS), the required
  checks must pass, and every review thread must be resolved.
- Answer every comment, either by making the change or by explaining your reasoning. After you fix something, resolve
  the thread or let the reviewer resolve it.
- Make changes by pushing new commits. Once review has started, avoid force-pushing so that reviewers can see what
  changed. A new push dismisses earlier approvals, so request a review again.
- If `main` has moved on, press "Update branch" on the PR or run `git merge origin/main`. You do not need to rebase.
  You also do not need to update the branch just to merge, because the merge queue tests the PR on the latest `main`.
- A comment that starts with `nit:` is a minor suggestion. The PR can merge without it.
- Maintainers aim to respond within a few days. If there is no activity for more than a week, you may mention a
  maintainer on the PR.

## 7. After the merge

1. A maintainer presses "Merge when ready". The PR joins the merge queue, which places it on the latest `main` and runs
   `check` and `e2e` again. Once they pass, the PR is squashed into `main`, one PR at a time.
2. CI on `main` runs `check` and `e2e` once more, then deploys to production.
3. The smoke test (`scripts/smoke.mjs`) waits until `/api/health` reports the commit that was just deployed, then
   checks the page, its assets and the security headers.

- If the PR drops out of the queue, for example because it conflicts with a PR that just merged, GitHub shows the
  reason on the PR. After you fix it, a maintainer adds it to the queue again.
- The PR branch is deleted automatically after the merge.
- Follow progress in the Actions tab and under Environments → production. People who have the app open get the new
  version when they reload the page.
- If a deploy causes a problem, a maintainer rolls back and reverts the PR as described in
  [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md#rollback).

## Project standards

### Code

- TypeScript in `strict` mode, and Biome. Do not use `any` (rule `noExplicitAny`).
- Never use `innerHTML` with user data.
- Game rules are pure functions, one package per game (`packages/game-<id>`), and must pass the contract checks of
  `checkGameModule` from `@tangwong/game-sdk/testing`.
- House-level messages have a Valibot schema in `packages/protocol`, and every message carries a `v` field (the
  protocol version). Game messages live in the game module. Every message must pass its schema and is size-limited and
  rate-limited.
- Durable Objects never use `setInterval` or a tick loop. Use alarms only.
- Never trust an id inside a message. Use only the identity that the Worker passes in.

### Deploying safely (because a merge is a deploy)

- Data stored in a Durable Object must still be readable in its old format, because old houses keep old data.
- Old clients that are still open (PWA) must not break when the server sends a new message, and the server must accept
  messages from old clients or reject them gracefully.
- A new Durable Object or a new entry in `migrations` needs an ADR and must be called out in the PR, because a rollback
  cannot cross a migration.
- A new secret or binding must be set on Cloudflare before the merge. Tell the maintainers in the PR.

### Security and personal data

- If you store more personal data, update the `/privacy` page (`apps/web/src/ui/Privacy.tsx`), the self-erasure flow
  (forget-me) and [`SECURITY.md`](SECURITY.md).
- No secrets, email addresses or personal data in code, logs, tests or screenshots. This repository is public.
- If you find a vulnerability, report it privately as described in [`SECURITY.md`](SECURITY.md). Do not open a public
  issue.

### Project principles

- Chips have no money value. There is no top-up and no exchange of chips for money.
- No gambling games, and no casino or betting vocabulary in the UI.
- Never commit image files to this repository. All images live in the private repository
  `biggo-analytics/tangwong-art`.
- Graphics or sounds from other sources must be CC0 or otherwise licensed for use, and must be recorded in
  [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md).

### Documentation

- Thai documents keep English technical terms. Code, file names and commit messages are in English.
- Bilingual documents use a Thai file `name.md` with an English twin `name.en.md` (except `README.md`, which is in
  English, with the Thai twin `README.th.md`). When you change one, change the other so that they say the same thing.
- Record design decisions as a new ADR in [`docs/adr`](docs/adr/README.md), using the next number.
- `DEVLOG.md` is a log of major work written by the maintainers. Contributors describe their work in the PR instead,
  so that many PRs do not edit the end of the same file and conflict.

## License

- By submitting code or documentation, you agree that it is published under the [MIT License](LICENSE), like the rest
  of the project. The project uses no CLA (Contributor License Agreement).
- The images in tangwong-art are not under the MIT License (see [`NOTICE.md`](NOTICE.md)). Images added to
  tangwong-art must have their source and licence recorded in [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md).

## Getting help

- Ask questions in [Discussions](https://github.com/biggo-analytics/tangwong/discussions), category Q&A, or in a PR
  comment.
- Discuss ideas that are not yet clear in the Ideas category before opening an issue. Share what you built with
  TangWong in Show and tell.
- All channels are listed in [`SUPPORT.md`](SUPPORT.md).
