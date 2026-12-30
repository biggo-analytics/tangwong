# What’s new in TangWong

[ภาษาไทย](updates.md) · [Release workflow](workflow.en.md)

## Browse changes

Choose **What’s new** from the landing page or house picker, or visit `/updates` without signing in. In a house, **อื่น ๆ → มีอะไรใหม่** opens another tab so the call can continue.

Updates are grouped by day in Bangkok time, newest first, and the newest day carries the badge **Latest**. Choose a month to browse the archive, or keep **All months** to see the full history. Filter by **New**, **Improved** or **Fixed** and search titles and descriptions in the selected language. **Clear filters** restores the full list. Language and theme controls are at the top. Queries stay in memory and are excluded from URLs and requests.

## Include a note with each feature and fix

Add a new Thai and English entry to [updates.json](../apps/web/public/updates.json) for every feature, improvement or fix. CI requires a new ID for each `feat/` and `fix/` PR. Editing a previous entry alone does not meet this check. A `docs/` or `chore/` PR needs no entry. Describe the benefit, the first action and any required permissions. Leave out secrets, personal information, real room IDs and internal links.

```json
{
  "id": "room-bookmarks",
  "day": null,
  "kind": "new",
  "th": ["เก็บห้องโปรดไว้ด้านบน", "กดรูปดาวข้างชื่อห้องเพื่อให้กลับเข้าห้องนั้นได้ง่ายขึ้น"],
  "en": ["Keep favorite rooms at the top", "Select the star beside a room to find it quickly next time."]
}
```

This example is fictional. An entry has exactly these five fields:

| Field         | Rule                                                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | Unique, in kebab-case, at most 80 characters. It never changes afterwards                                                                                                              |
| `day`         | `null` in a new entry. The deploy decides the day                                                                                                                                      |
| `kind`        | `new`, `improved` or `fixed`                                                                                                                                                           |
| `th` and `en` | A title of at most 80 characters and a description of at most 300. Plain text without links, line breaks, `<` or `>`. The Thai text needs Thai letters and the English text Latin ones |

- **Place it near the top.** The page sorts the days itself, and entries of one day keep the order of the file. Two PRs that add an entry at the same place conflict with each other, so put yours below the newest entry when another PR is open.
- **When you correct an older entry,** keep its ID and its `day` as they are in the source.

## How publication works

- The seed lists selected public changes from 2026-12-14 to 2026-12-19. Dates come from successful post-deploy smoke checks in Bangkok time. Every later entry keeps `day: null` in the source for good. Its date exists only in the file that production serves.
- CI verifies the exact PR revision and compares the checkout with the first parent of the tested merge commit, even if the base changed while waiting for a runner. Duplicate IDs, missing history, rewritten days and feature or fix PRs without a new entry fail. Review both languages with the feature. Raw commit messages never appear in the feed.
- Preview preserves previously published days and marks upcoming entries **In preview**. Local Vite renders all null source dates in the preview group.
- Production preparation reads the previous build marker and verifies the digest of its public feed. Only dates for matching IDs carry forward. New entries receive the Bangkok day at release preparation. Only the output in `dist` changes before attestation. Retries preserve existing dates. Missing or inconsistent history stops upload after retries. A pre-feed build with a valid build number bootstraps from the seed.
- After Production smoke tests, CI compares the served updates with the deployed file. It looks again for about a minute, because a new version needs time to spread. If they still differ, the job turns red and the new version stays live. Rolling back the website restores the matching feed. Check the Deploy, Smoke test and Verify the published update history steps.

## Test

The first command checks the format of the whole file. With the two variables it also checks, as CI does, that a `feat/` or `fix/` branch adds an entry and that the earlier ones are unchanged.

```bash
node scripts/updates.mjs check
UPDATES_BASE=$(git merge-base origin/main HEAD) GITHUB_HEAD_REF=$(git branch --show-current) node scripts/updates.mjs check
node --test scripts/updates.test.mjs
pnpm --filter @tangwong/web exec vitest run test/updates.test.tsx
pnpm e2e e2e/updates.spec.ts
```
