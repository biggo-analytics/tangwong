# ADR 0041: Task board attachments, in FileDO or R2, without extra cost

- Status: Accepted · 2026-12-25 · option B (`FileDO`) ([ภาษาไทย](0041-task-attachments.md))
- Related: [ADR 0009](0009-files-in-durable-objects.md) (shared files stay in `FileDO`)

## Limits (approved)

| What       | Limit                                                                            |
| ---------- | -------------------------------------------------------------------------------- |
| Image, doc | 10 MiB each; images are shrunk in the browser first                              |
| Video      | 100 MiB each                                                                     |
| One house  | 2 GB, with a usage bar; the house admin is told at 90%                           |
| Whole site | site owner told at 7 GB and 9 GB; uploads refused at 9.5 GB; old files stay open |
| Money      | none, ever                                                                       |

## What exists

The repository has no R2 bucket. Shared files are 1 MB rows in `FileDO` (10 MiB per file, 9.5 GB per house), chosen in
ADR 0009 so that no payment method was needed. Reused from it: the upload checks (`isUpload`, name and type schemas),
the signature check for images, the download headers in `file-routes.ts`, and `shrink-image.ts`.

## Which plan the account is on

Production CI deploys `apps/speech`, a Cloudflare Container, and that step succeeds on `main`. Containers are part of
the Workers Paid plan ([Containers pricing][containers]), so the account very likely pays for that plan already and has
a payment method. Confirm it in the dashboard. ADR 0009 was written for the free plan.

## Option A: R2

R2 needs its own subscription, bought through a checkout ([get started][r2-start]); usage above the free tier is billed.
Cloudflare's blocking spending limits cover Workers and Durable Objects only; budget alerts only send email
([spending limits][spend], [budget alerts][budget]). For R2, "never costs money" is enforced by our code alone, for our
app alone. The sections from here to "Images in the browser" describe this option.

## Free tier and prices

| R2 Standard, per month | Free        | Beyond it ([pricing][r2-price])      |
| ---------------------- | ----------- | ------------------------------------ |
| Storage                | 10 GB-month | $0.0185 per GB-month from 2027-01-01 |
| Class A (writes, list) | 1 million   | $4.50 per million                    |
| Class B (reads)        | 10 million  | $0.36 per million                    |
| Delete, abort, egress  | free        | free                                 |

GB-month averages each day's peak over 30 days, so a peak that never passes 9.5 GB cannot pass the free 10 GB-month.

## Upload: through the Worker

Presigned URLs are rejected: they work only on the S3 domain ([presigned URLs][presign]), need S3 keys, bucket CORS
and a wider CSP, and can be used again until they expire, so writes would happen that our counter never saw.

- The bucket is private. Binding `ATTACH`, key `h/<house>/<id>`. No binding in previews: uploads are off there.
- Up to 10 MiB: one `POST` with the raw body, streamed to `put()`.
- Video: multipart through the binding in 10 MiB parts (at most 12 Class A operations). Each request stays far under
  the 100 MB request body limit of the Free and Pro zone plans ([Workers limits][w-limits]).
- A lifecycle rule aborts unfinished multipart uploads after 1 day (the default is 7, [R2 API][r2-api]).
- The type is checked from the first bytes. Only raster images, MP4 and WebM are shown inline.

## Counting

The ledger lives in `DirectoryDO` (one per site, so no new class or migration): one row per attachment (house, board,
card, uploader, size, state) and totals per house and site. One object means both limits are checked atomically.

1. **Reserve** the declared size before any byte is accepted; refuse if the house or site total would pass its limit.
2. **Commit** with the real size; a longer body than declared is cut off and the reservation released.
3. An alarm drops reservations older than 1 hour and aborts their multipart upload.

**Reconcile daily**: list our bucket (one Class A per 1,000 objects) and fix the totals, then read the account-wide
storage and operation counts from the GraphQL datasets `r2StorageAdaptiveGroups` and `r2OperationsAdaptiveGroups`
([metrics][r2-metrics]) with a read-only analytics token (new secret). The site total is the larger of ledger and
listing, plus every other bucket. If the figures are more than 48 hours old, uploads are refused (fail closed).

Operations: uploads stop at 800,000 Class A in a month. Class B is far from 10 million at this size; alert at 7 and 9
million. Refusing downloads at 9.5 million is the only way to keep the money rule there (**owner's choice**, since it
breaks "old files stay open").

## Access, playback, deletion

- `GET /api/houses/:id/attachments/:aid`: house membership, then the board's rule (`vis` = `members` or `house`),
  checked on every request, before R2 is touched. `Cache-Control: private, no-cache` with an `ETag`, so a removed
  member loses access at once and a 304 costs no R2 operation.
- Video: pass `Range` to `get()` and answer `206` with `Content-Range` and `Accept-Ranges`. No transcoding: a format
  the browser cannot play (for example HEVC `.mov` in some browsers) is offered as a download.
- Card deleted, board deleted, house erased, forget-me (all files that person uploaded, as `FileDO.removeBy` does):
  mark the rows, delete from R2 (up to 1,000 keys a call), retry from the alarm, and lower the totals only after the
  delete succeeded. Archived cards keep their files.
- Update `Privacy.tsx` / `privacy-rows.json` and `SECURITY.md`.

## Alerts

- House at 90%: one bell notice to the house's admins each time it is crossed.
- Site at 7 and 9 GB, operation thresholds, stale figures: shown on the operator monitor page, and sent through one
  `notifyOwner()` hook. First hook: a `send_email` binding to a verified address, free on both plans
  ([email pricing][email]); it needs Email Routing on the zone.
- Also set by hand: a Cloudflare budget alert at $1.

## Images in the browser

Longest side 2560 px, JPEG quality 0.85 then 0.75; a 480 px thumbnail uploaded beside it (both counted). Redrawing
drops camera metadata. PNG with transparency stays PNG when under 10 MiB; GIF is sent as it is.

## Option B: keep attachments in `FileDO`

| Durable Object SQLite ([pricing][do-price], [limits][do-limits]) | Workers Free    | Workers Paid                          |
| ---------------------------------------------------------------- | --------------- | ------------------------------------- |
| Stored data, whole account                                       | 5 GB            | 5 GB-month, then $0.20 per GB-month   |
| Rows written                                                     | 100,000 a day   | 50 million a month, then $1 a million |
| Past the limit                                                   | operations fail | billed                                |
| One object                                                       | 10 GB           | 10 GB                                 |
| One row or value                                                 | 8 MB            | 8 MB                                  |

- On Free nothing is billed, but a full account or a spent daily allowance breaks chat and house writes too, not only
  uploads. On Paid a Durable Objects spending limit can block overspending, again for every object on the site.
- The 5 GB is shared with all other house data and with the chat files. A **10 GB site cap is not possible here without
  cost**. Stop file uploads at **4 GB** for the whole site (chat files and attachments together), and tell the owner at
  2.8 and 3.6 GB (70% and 90%).
- The 2 GB per house stays as an upper bound, with its usage bar and 90% notice. Two full houses reach the site stop.
- The existing chat quota is 9.5 GB **per house**, which can already pass 5 GB today and be billed. The site stop has to
  count chat files too (each `FileDO` knows its total; backfill from the house list).
- 100 MiB video is possible in chunks: parts of 10 MiB up, 1 MB rows, and a new ranged, streamed read
  (`FileDO.get()` now builds the whole file in memory). One such video is 2.5% of the site stop, so **cap video at
  25 MiB**.
- No bucket, subscription or secret. Optional: compare the ledger with the account's real `storedBytes` from
  `durableObjectsStorageGroups` ([DO metrics][do-metrics]), which needs a read-only analytics token.
- Access rules, the ledger, deletion, images and alerts are as in option A, without the R2 operation limits.

## As built

- `POST /api/houses/:id/task-files?board=&name=&type=` (raw body) returns `{ file }`; `GET …/task-files/:fid` serves it
  with `Range`; `GET …/task-files/usage` gives `used`, `quota` and `warn`. `lib/task-files.ts` shrinks and uploads.
- `SpaceDO` holds who may see each file (`tk_files`) and a delete outbox; `FileDO` holds the bytes in 1 MB rows;
  `DirectoryDO` keeps the site total with holds for uploads on their way, and recounts every house once a day.
- One request carries up to 25 MiB; no multipart upload was needed. No thumbnails in this version.
- An upload nothing names within 24 hours is dropped. Leaving a house keeps the files on cards and comments; forget-me deletes all
  files the person uploaded.
- A card moved to another board takes its files with it: they follow that board's access rule, and deleting the old
  board removes only the uploads there that no card holds.
- Operator alert: `/api/health/files` gives a level and the hourly production monitor fails from 2.8 GB, which emails
  its subscribers; `/api/monitor/files` gives the figures. No new binding or secret. Since 2026-12-31 this is a job of its
  own, `file-space`, so that a warning that lasts cannot hide an outage.
- The owner and co-owners get a push when attachments pass 90% of the house's 2 GB.
- Not changed: the chat file quota stays 9.5 GB a house, inside the 4 GB site stop (undecided).

## Comparison and recommendation

|                      | A: R2                                   | B: `FileDO`                    |
| -------------------- | --------------------------------------- | ------------------------------ |
| Free storage         | 10 GB-month, R2 only                    | 5 GB, shared with all app data |
| Site stop for files  | 9.5 GB                                  | 4 GB                           |
| Video cap            | 100 MiB                                 | 25 MiB proposed                |
| Past the free amount | billed, no blocking limit               | Free: fails; Paid: billed      |
| Owner must set up    | subscription, bucket, token, alert mail | alert mail                     |
| Work                 | 3 PRs, about 2,000 lines                | 3 PRs, about 1,700 lines       |

**Recommendation: B now.** It needs nothing new on the account and reuses the upload path. Move to R2 when files near
3 GB or longer video is wanted: keep a `store` column in the ledger so both can be read during the move. Choose A
instead if the 10 GB and 100 MB limits must hold from the start and the owner accepts R2 billing with no hard cap.

## Size of the work (option A)

| PR  | Content                                                        | Rough size |
| --- | -------------------------------------------------------------- | ---------- |
| 1   | Bucket, ledger, limits, reconcile, alerts, tests               | 700 lines  |
| 2   | Upload, download, range, access, deletion and erasure, tests   | 700 lines  |
| 3   | Image shrink, progress, preview, video, usage bar (needs mock) | 600 lines  |

Before PR 1 is merged the owner must: add the R2 subscription, create the bucket, add the analytics token and verify
the alert address. PR 2 depends on the board storage of the main task board ADR.

[r2-price]: https://developers.cloudflare.com/r2/pricing/
[r2-start]: https://developers.cloudflare.com/r2/get-started/
[r2-api]: https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
[r2-metrics]: https://developers.cloudflare.com/r2/platform/metrics-analytics/
[presign]: https://developers.cloudflare.com/r2/api/s3/presigned-urls/
[w-limits]: https://developers.cloudflare.com/workers/platform/limits/
[do-price]: https://developers.cloudflare.com/durable-objects/platform/pricing/
[containers]: https://developers.cloudflare.com/containers/platform/pricing/
[do-limits]: https://developers.cloudflare.com/durable-objects/platform/limits/
[do-metrics]: https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/
[spend]: https://developers.cloudflare.com/billing/manage/spend-management/
[budget]: https://developers.cloudflare.com/billing/manage/budget-alerts/
[email]: https://developers.cloudflare.com/email-service/platform/pricing/

## Addendum: copying a card with its files

Copying a card can now take its files along. The copy window lets the person choose what comes with the card:
description, checklists, labels, people, dates, files and cover.

- **Rows first, bytes later.** The copy creates new `tk_files` rows at once and writes one `tk_filecopy(id, src)` row for
  each in an outbox. `SpaceDO` drains the outbox one copy at a time, and `FileDO.taskCopy` copies the chunks inside the
  Durable Object, so the bytes never pass through the Worker. Only files named in the source card's own attachment list
  are copied, capped at the attachment limit. Picture ids in the description are rewritten to the new files, and a
  picture cover is copied only together with the files.
- **Quota.** The new rows count against the house quota at once, so the copy is refused with `tk_limit` when the files
  would not fit. Before the bytes move, the site-wide ledger in `DirectoryDO` reserves the space as for an upload, and
  the usage is synced afterwards.
- **A missing source drops the file.** If the source bytes are gone or the site has no room, the new row is released
  and the file is removed from the copy's attachment list and cover. The card itself stays; the copy never waits on a
  file that cannot arrive.
- **Rename.** `tk.file.rename` changes the name of an attachment. The uploader or a board admin may do it, the
  extension is kept, and the change is logged as `file.rename`.
- **Migration.** `tk_filecopy` is a new table added at the end of `MIGRATIONS`. The messages are additive, so older
  clients keep working.
