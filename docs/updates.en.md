# What’s new in TangWong

[ภาษาไทย](updates.md) · [Release workflow](workflow.en.md)

## Browse changes

Choose **What’s new** from the landing page or house picker, or visit `/updates` without signing in. In a house, **อื่น ๆ → มีอะไรใหม่** opens another tab so the call can continue.

Updates are grouped by day in Bangkok time, newest first. Choose a month to browse the archive, or keep **All months** to see the full history. Filter by **New**, **Improved** or **Fixed** and search titles and descriptions in the selected language. **Clear filters** restores the full list. Language and theme controls are at the top. Queries stay in memory and are excluded from URLs and requests.

## Include a note with each feature and fix

Add a new Thai and English entry to [updates.json](../apps/web/public/updates.json) for every feature, improvement or fix. CI requires a new ID for each `feat/` and `fix/` PR. Editing a previous entry alone does not meet this check. Describe the benefit, the first action and any required permissions. Leave out secrets, personal information, real room IDs and internal links.

```json
{
  "id": "room-bookmarks",
  "day": null,
  "kind": "new",
  "th": ["เก็บห้องโปรดไว้ด้านบน", "กดรูปดาวข้างชื่อห้องเพื่อให้กลับเข้าห้องนั้นได้ง่ายขึ้น"],
  "en": ["Keep favorite rooms at the top", "Select the star beside a room to find it quickly next time."]
}
```

This example is fictional. Choose `new`, `improved` or `fixed`. Use a stable unique kebab-case ID, a title of at most 80 characters and a description of at most 300 characters per language. Set `day` to `null` for new items. Keep both the ID and the original source day when correcting copy.

## How publication works

- The seed lists selected public changes from 14–19 December 2026. Dates come from successful post-deploy smoke checks in Bangkok time.
- CI verifies the exact PR revision and compares the checkout with the first parent of the tested merge commit, even if the base changed while waiting for a runner. Duplicate IDs, missing history, rewritten days and feature or fix PRs without a new entry fail. Review both languages with the feature. Raw commit messages never appear in the feed.
- Preview preserves previously published days and marks upcoming entries **In preview**. Local Vite renders all null source dates in the preview group.
- Production preparation reads the previous build marker and verifies the digest of its public feed. Only dates for matching IDs carry forward. New entries receive the Bangkok day at release preparation. Only the output in `dist` changes before attestation. Retries preserve existing dates. Missing or inconsistent history stops upload after retries. A pre-feed build with a valid build number bootstraps from the seed.
- After Production smoke tests, CI compares the served updates with the deployed file. Rolling back the website restores the matching feed. Check the Deploy, Smoke test and Verify the published update history steps.

## Test

```bash
node scripts/updates.mjs check
node --test scripts/updates.test.mjs
pnpm --filter @tangwong/web exec vitest run test/updates.test.tsx
pnpm e2e e2e/updates.spec.ts
```
