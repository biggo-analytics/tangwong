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

You need Node.js 22 or later, pnpm (`corepack enable`) and Google Chrome for e2e. No Cloudflare account is needed.

```bash
git clone https://github.com/biggo-analytics/tangwong.git   # without write access: fork first, then clone your fork
cd tangwong && pnpm install
pnpm art                                                     # copies the images from the private repository tangwong-art (read access needed)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars          # set a random SESSION_SECRET of at least 32 characters
pnpm dev                                                     # http://localhost:5173 (hot reload)
```

- Most of the pixel art may not be redistributed, so it is not in this repository. Without read access to
  tangwong-art you cannot run the web client yet, but you can run lint, typecheck and the tests of the game packages
  and the Worker (see "Pixel art" in [`CONTRIBUTING.en.md`](../CONTRIBUTING.en.md)).
- To try two users on one machine, run `pnpm start`, then open `http://127.0.0.1:8787` and `http://localhost:8787`
  side by side.
- **To avoid installing anything locally**: on the repository page choose Code → Codespaces → Create codespace (fork
  first if you have no write access). The Codespace runs `pnpm install` and creates `.dev.vars` for you, so `pnpm dev`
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

| If you change                | The code goes in                                                                                                                            | The tests go in                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| A new game                   | `packages/game-<id>`, registered in `packages/games`, with its screen in `apps/web/src/games/<id>` (see [`docs/games`](games/README.en.md)) | the package (`checkGameModule`), the Worker and e2e |
| A house feature or a message | schema in `packages/protocol`, logic in `apps/worker/src/space-do.ts`, UI in `apps/web/src/ui`                                              | `packages/protocol/test`, `apps/worker/test`, e2e   |
| The meeting room             | `packages/meeting` (pure), SpaceDO and `apps/web/src/ui/Meeting.tsx`                                                                        | `packages/meeting/test`, the Worker and e2e         |
| An HTTP endpoint             | `apps/worker/src/index.ts`                                                                                                                  | `apps/worker/test`                                  |
| Only the UI                  | `apps/web/src/ui` and `apps/web/src/styles`                                                                                                 | `apps/web/test` and e2e                             |

Ground rules: TypeScript in strict mode, no `any` · every message has a Valibot schema and is size- and rate-limited ·
Durable Objects use alarms, never `setInterval` · never trust an id inside a message · no real money and no gambling
games · never commit image files.

Every `feat/` branch must include a plain-language Thai and English [public update](updates.en.md) with the feature. CI checks the new entry against the base and assigns its date during production preparation.

## 5. Check locally

```bash
pnpm format                                 # format with Biome
pnpm lint && pnpm typecheck && pnpm test    # every time (tests measure coverage and must meet the thresholds)
pnpm e2e --project=chrome                   # when you change the UI, WebRTC or messages (run it on its own)
```

If you change `apps/worker/wrangler.jsonc`, run `pnpm --filter @tangwong/worker types` and commit
`worker-configuration.d.ts` as well.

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

| Check               | What it checks                                                                                                                   | Required |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `check`             | no image files, fetching the images, lint, worker types, typecheck, unit and integration tests with coverage, bundle size budget | yes      |
| `e2e`               | two users with WebRTC in Chrome and WebKit, in 8 shards                                                                          | yes      |
| `dependency-review` | added dependencies have no vulnerability of moderate severity or higher, and no GPL or AGPL licence                              | yes      |
| `preview`           | deploys the branch with its own empty data and posts the link on the PR                                                          | no       |
| CodeQL              | security scan of the code                                                                                                        | no       |

- PRs from forks receive no CI secrets, so `check` and `e2e` build and test with placeholder art and there is no
  preview. Reviewers check how the change looks with the real art locally.
- When e2e fails, download the artifact `playwright-traces-<shard number>` and open it with
  `pnpm --filter @tangwong/web exec playwright show-trace <zip file>`.
- A code owner reviews. Answer every comment, push fixes as new commits, then request a review again (a new push
  dismisses earlier approvals). Comments that start with `nit:` are optional.
- If `main` has moved on, press **Update branch** on the PR.

## 8. Merge

A maintainer presses **Merge when ready**. The PR joins the merge queue, which runs `check` and `e2e` again on the
latest `main` and squash-merges one PR at a time once they pass. If the PR drops out of the queue because it conflicts
with another PR, fix it and add it to the queue again. The PR branch is deleted automatically.

On `github.com/biggo-analytics/tangwong`, `chaiyaphum` may manually merge any PR into `main`, including their own,
without a reviewer or the queue. This grants no self-approval and does not schedule an automatic merge. Wait for CI to pass.
See the [maintainer guide](MAINTAINING.en.md#merging-a-pr-with-bypass) for the CI repair exception and the existing rules for other admins.

Release notes are grouped by the labels that come from the branch name (`feat/`, `fix/`, `docs/`), so name your branch
that way. On a pull request from a fork, a maintainer adds the label.

## 9. Deploy (automatic)

```
merge queue ─► merge ─► CI on main (check ─► e2e) ─► wrangler deploy --tag <commit> ─► smoke test ─► live
```

- The smoke test waits until `https://tangwong.biggo-analytics.dev/api/health` reports your commit in `version.tag`,
  then checks the page, its assets and the security headers.
- The time from merge to production depends on the length of the queue and on how long e2e takes. Follow it under
  **Actions → CI** or **Environments → production** on GitHub.
- Open tabs and installed apps check `/build.json` every minute and on resume. A changed build starts a 15-second
  warning. After confirming the same build again, the app reloads automatically, including during calls. Save drafts
  first. Offline or suspended devices check again when they reconnect or wake up. Tabs predating the watcher can
  refresh when the browser activates the new service worker or on their next normal load.
- **If something breaks**, a maintainer rolls back (`npx wrangler rollback`) and reverts the PR on GitHub so that
  `main` matches production again. The fix then goes through a new PR.

---

## Changes that need extra care

Say so in the PR when you:

- **add a secret or a binding**: a maintainer must set it on Cloudflare _before_ the merge, or production breaks as
  soon as it merges;
- **add a Durable Object or a migration**: it needs an ADR, and a rollback cannot cross a migration;
- **change how data is stored**: houses created earlier must still open;
- **change a message between client and server**: people still running the old version of the app must not break;
- **store more personal data**: update the `/privacy` page, the self-erasure flow and `SECURITY.md`;
- **change images**: the images live in tangwong-art; commit only `art.lock` and non-image files here.

If you find a security problem, do not open a public issue. Report it privately as described in
[`SECURITY.md`](../SECURITY.md).
