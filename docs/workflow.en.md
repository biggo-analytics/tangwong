# From idea to production: how to change TangWong

A one-page summary of how a fix or a feature travels from your head to https://tangwong.biggo-analytics.dev.
ภาษาไทย: [`workflow.th.md`](workflow.th.md) · Full guide (Thai): [`CONTRIBUTING.md`](../CONTRIBUTING.md) · For reviewers: [`MAINTAINING.md`](MAINTAINING.md)

```
 1 Set up ─► 2 Issue ─► 3 Branch ─► 4 Code + tests ─► 5 Check locally ─► 6 Pull request
                                                                              │
     9 Production ◄─ smoke test ◄─ deploy ◄─ 8 Squash merge ◄─ 7 CI + preview + review
```

**The two rules that shape everything**

1. `main` only changes through a pull request that a code owner approved and that passed `check`, `e2e` and `dependency-review`, through the merge queue. Nobody pushes to `main`, maintainers included.
2. **Every merge deploys to production by itself** within about 20 minutes. Anything merged must be safe to run in front of real players.

---

## 1. Set up (once)

Node.js 22+, pnpm 10 (`corepack enable`), Google Chrome for e2e. No Cloudflare account needed.

```bash
git clone https://github.com/biggo-analytics/tangwong.git   # outside the team: fork first and clone your fork
cd tangwong && pnpm install && pnpm art                        # pnpm art fetches the pixel art from the private repo tangwong-art (team read access; the repo holds no images, see CONTRIBUTING.md)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars          # put a random 32+ character SESSION_SECRET in it
pnpm dev                                                        # http://localhost:5173 with hot reload
```

Two people on one machine: `pnpm start`, then open `http://127.0.0.1:8787` and `http://localhost:8787` side by side.

**Nothing to install**: on the repository page, Code → Codespaces → Create codespace (fork first if you are outside the team). It comes with `pnpm install` done and a `.dev.vars`, so `pnpm dev` works straight away. It uses your own GitHub account's free quota; stop it when you are done.

## 2. Pick or propose the work

- Small fix: just do it. Larger change (a feature, a game, a new message type, a new Durable Object, a change to stored data): **open an issue first** and agree on the approach.
- Good starting points carry the `good first issue` or `help wanted` label. Comment on the issue so nobody else picks it up.
- Context: README, [`ROADMAP`](plan/ROADMAP.md), [`tech-stack.md`](design/tech-stack.md), the end of `DEVLOG.md`.

## 3. Branch

```bash
git switch -c feat/meeting-lock        # feat/ fix/ docs/ chore/ + a short name
```

Team members branch in the main repository (and get a live preview). Everyone else works in a fork.

## 4. Code and tests

| You are changing…            | Code goes in                                                                                   | Tests go in                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| A new game                   | `packages/game-<id>` + its screen (see `docs/games`)                                           | the package (`checkGameModule`) + worker + e2e    |
| A house feature or a message | schema in `packages/protocol`, logic in `apps/worker/src/space-do.ts`, UI in `apps/web/src/ui` | `packages/protocol/test`, `apps/worker/test`, e2e |
| The meeting room             | `packages/meeting` (pure), SpaceDO, `Meeting.tsx`                                              | `packages/meeting/test`, worker, e2e              |
| An HTTP endpoint             | `apps/worker/src/index.ts`                                                                     | `apps/worker/test`                                |
| Only the UI                  | `apps/web/src/ui`, `apps/web/src/styles`                                                       | `apps/web/test`, e2e                              |

Ground rules: TypeScript strict, no `any`. Every message has a Valibot schema and is size- and rate-limited. Durable Objects use alarms, never `setInterval`. Never trust an id inside a message. No real money and no gambling games.

## 5. Check locally

```bash
pnpm format                                 # Biome
pnpm lint && pnpm typecheck && pnpm test    # every time
pnpm e2e --project=chrome                   # when you touched the UI, WebRTC or messages (run it on its own)
```

Changed `apps/worker/wrangler.jsonc`? Run `pnpm --filter @tangwong/worker types` and commit `worker-configuration.d.ts`.

## 6. Commit, push, open a pull request

```bash
git commit -m "Add a lock to the meeting room"     # English, imperative mood
git push -u origin feat/meeting-lock
gh pr create                                       # or use the GitHub page
```

- Fill in the template: what and why, how you tested, the checklist. Add `Closes #123`.
- UI change: attach a desktop and a phone screenshot. Open it as a **Draft** if you want early feedback.
- **The PR title becomes the commit on `main`**, so write it like a commit message.

## 7. CI, preview and review

| Check               | What it does                                                                             | Required |
| ------------------- | ---------------------------------------------------------------------------------------- | -------- |
| `check`             | lint, worker types, typecheck, unit + integration tests, bundle budget                   | yes      |
| `e2e`               | two real users with WebRTC, in Chrome and WebKit                                         | yes      |
| `dependency-review` | new dependencies have no known vulnerability (moderate or worse) and no GPL/AGPL license | yes      |
| `preview`           | deploys your branch with its own empty data and comments the link                        | no       |
| CodeQL              | security scan                                                                            | no       |

- A failed e2e shard uploads `playwright-traces-<shard>` (e2e runs in 4 shards); open it with `pnpm --filter @tangwong/web exec playwright show-trace <zip>`.
- A code owner reviews. Answer every comment, push fixes as new commits, then re-request a review (a new push clears the old approval). `nit:` comments are optional.
- `main` moved on? Press **Update branch** on the PR.

## 8. Merge

A maintainer presses **Merge when ready**. The merge queue runs `check` + `e2e` again on top of the latest `main` and squash-merges one PR at a time once they pass. If your PR drops out of the queue because it clashes with another one, fix it and it can join again. The branch is deleted automatically.

Release notes are grouped by labels that come from the branch name (`feat/`, `fix/`, `docs/`), so name your branch that way.

## 9. Deploy (automatic)

```
merge queue ─► merge ─► CI on main (check ─► e2e) ─► wrangler deploy --tag <commit> ─► smoke test ─► live
```

- The smoke test waits until `https://tangwong.biggo-analytics.dev/api/health` reports your commit in `version.tag`, then checks the page, its assets and the security headers.
- Watch it under **Actions → CI** or **Environments → production** on GitHub. People with the app open get the new version on their next reload.
- **If something breaks**, a maintainer rolls back (`npx wrangler rollback`) and reverts the PR on GitHub so `main` matches production again. Then the fix goes through a new PR.

---

## Changes that need extra care

Say so in the PR when you:

- **add a secret or a binding**: a maintainer sets it on Cloudflare _before_ merging, or production breaks at merge time
- **add a Durable Object or a migration**: needs an ADR; a rollback cannot cross a migration
- **change how data is stored**: houses created before your change must still load
- **change a message between client and server**: clients still running the old app must not break
- **store more personal data**: update `/privacy`, the self-erase flow and `SECURITY.md`

Found a security problem? Do not open an issue; report it privately (see [`SECURITY.md`](../SECURITY.md)).
