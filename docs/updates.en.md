# What’s new in TangWong

[ภาษาไทย](updates.md) · [Release workflow](workflow.en.md)

## Browse changes

Choose **What’s new** from the landing page or house picker, or visit `/updates` without signing in. In a house, **อื่น ๆ → มีอะไรใหม่** opens another tab so the call can continue.

Updates are grouped by day in Bangkok time, newest first, and the newest day carries the badge **Latest**. The page has two tabs:

- **Daily summary** comes first, with one card for each day. A row of small squares shows how many updates the day brought and of which kind. Below it are the main headlines under **New**, **Improved** and **Fixed**. Select a headline to read how to use it. **Read all** opens the whole day in its card, and **Back to the summary** closes it.
- **Every update** shows everything in full. `/updates#all` opens this tab.

Earlier days load by themselves while you scroll, back to the first one. The date of the card you are reading stays in view, and **Back to top** takes you up again.

Choose a month to browse the archive, or keep **All months** to see the full history. Filter by **New**, **Improved** or **Fixed** and search titles and descriptions in the selected language. **Clear filters** restores the full list. Language and theme controls are at the top. Queries stay in memory and are excluded from URLs and requests.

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

This example is fictional. An entry has these five fields and may have `top` and `guide`. No other field is allowed:

| Field         | Rule                                                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | Unique, in kebab-case, at most 80 characters. It never changes afterwards                                                                                                                    |
| `day`         | `null` in a new entry. The deploy decides the day                                                                                                                                            |
| `kind`        | `new`, `improved` or `fixed`                                                                                                                                                                 |
| `th` and `en` | A title of at most 80 characters and a description of at most 300. Plain text without links, line breaks, `<` or `>`. The Thai text needs Thai letters and the English text Latin ones       |
| `guide`       | `<guide file>#<English heading>`, e.g. `house-owner#roles` (`README.md` is `start`): the card of the manual in the app that explains the entry. Required for a new `new` or `improved` entry |
| `top`         | Optional. `true` for what people should hear of before the other updates of that day                                                                                                         |

The daily summary shows up to four headlines of what is new, three of what is improved and three of what is fixed. Entries with `top` come first and the others follow in the order of the file. Use it for a few entries a day, such as a large feature or a problem that many people had.

- **Place it near the top.** The page sorts the days itself, and entries of one day keep the order of the file. Two PRs that add an entry at the same place conflict with each other, so put yours below the newest entry when another PR is open.
- **When you correct an older entry,** keep its ID and its `day` as they are in the source.

## The files that the page reads

The history grows every day, so the page does not download all of it at first. [`updates-pages.mjs`](../apps/web/scripts/updates-pages.mjs) splits the entries into files during the build, and once more after the release has given them their dates.

| File                   | Holds                                                                                                                    | Read                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `/updates/latest.json` | How many updates of each kind every day has, which file holds that day, and the entries of the newest days (at least 40) | When the page opens                                                                                          |
| `/updates/<n>.json`    | The entries of neighbouring days, at least 40 in all (the newest file may have fewer). Number 1 is the oldest            | When somebody scrolls to one of its days                                                                     |
| `/updates/guide.json`  | The entries with `guide`, titles only                                                                                    | The manual in the app is opened                                                                              |
| `/updates.json`        | Every entry                                                                                                              | When somebody searches, and where `latest.json` is missing, as with `pnpm dev`. The release reads it as well |

- A day is always in one file. Files are filled from the oldest day on, so a full one stays the same when new days come.
- The number of files follows the number of entries and not of days, because the step that attests a release takes at most 1,024 files at once.
- Keep the address and the format of `/updates.json`. Pages of earlier versions that are still open read it, and so does the release. Only optional fields may be added.

## How publication works

- The seed lists selected public changes from 2026-12-14 to 2026-12-19. Dates come from successful post-deploy smoke checks in Bangkok time. Every later entry keeps `day: null` in the source for good. Its date exists only in the file that production serves.
- CI verifies the exact PR revision and compares the checkout with the first parent of the tested merge commit, even if the base changed while waiting for a runner. Duplicate IDs, missing history, rewritten days and feature or fix PRs without a new entry fail. Review both languages with the feature. Raw commit messages never appear in the feed.
- Preview preserves previously published days and marks upcoming entries **In preview**. Local Vite renders all null source dates in the preview group.
- Production preparation reads the previous build marker and verifies the digest of its public feed. Only dates for matching IDs carry forward. New entries receive the Bangkok day at release preparation. Only the output in `dist` changes before attestation. Retries preserve existing dates. Missing or inconsistent history stops upload after retries. A pre-feed build with a valid build number bootstraps from the seed.
- After Production smoke tests, CI compares `/updates.json` and `/updates/latest.json` as they are served with the deployed files. It looks again for about a minute, because a new version needs time to spread. If they still differ, the job turns red and the new version stays live. Rolling back the website restores the matching feed. Check the Deploy, Smoke test and Verify the published update history steps.

## Test

The first command checks the format of the whole file. With the two variables it also checks, as CI does, that a `feat/` or `fix/` branch adds an entry and that the earlier ones are unchanged.

```bash
node scripts/updates.mjs check
UPDATES_BASE=$(git merge-base origin/main HEAD) GITHUB_HEAD_REF=$(git branch --show-current) node scripts/updates.mjs check
node --test scripts/updates.test.mjs
pnpm --filter @tangwong/web exec vitest run test/updates.test.tsx
pnpm e2e e2e/updates.spec.ts
```
