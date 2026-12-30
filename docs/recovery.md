# State recovery

## Rehearse without live data

Install the workspace dependencies and [rustup](https://rustup.rs/), then run `pnpm run recovery:drill` from the repository root. This command builds the Worker’s Wasm with the [pinned Rust toolchain](../apps/worker/rust/rust-toolchain.toml). CI runs the same command in `check` against two disposable local Workers.

The drill uses fresh keys and separate directories under the system temporary directory. It creates an owner, a house, a support ticket and a disabled feature, stops the first Worker and encrypts its closed state. A second Worker reads the restored copy, verifies the membership, flag and ticket, then closes the ticket and checks the write. The drill removes the temporary directory when it finishes. It never accepts a production URL, snapshot path or existing key.

## Local Wrangler snapshots

`scripts/backup.mjs` handles the local persistence directory only. It makes no Cloudflare calls. Keep archives and the passphrase separately in access-controlled storage. An archive contains private application data. Losing the passphrase makes it unrecoverable.

1. Stop Wrangler and all other writers. Use a trusted local filesystem and a private directory outside the checkout. Keep the Wrangler version and application commit alongside the snapshot.
2. From the repository root use Bash and a unique high-entropy passphrase of at least 16 characters from a password manager. The following example uses a new destination and prompts without echoing the password.

```bash
umask 077
mkdir -p "$HOME/tangwong-backups"
archive="$HOME/tangwong-backups/$(date -u +%Y%m%dT%H%M%SZ).twbackup"
read -rs -p 'Backup passphrase: ' pass
printf '\n'
TANGWONG_BACKUP_PASSWORD="$pass" node scripts/backup.mjs create "$archive"
TANGWONG_BACKUP_PASSWORD="$pass" node scripts/backup.mjs restore "$archive" "${archive}.restored"
unset pass
```

3. Check both exit codes. The default input is `apps/worker/.wrangler/state`. Pass a different state directory as the last argument to `create` for custom persistence locations. Exclude secrets, source trees and unrelated data. No symlinks, hard-linked files or special files are accepted. The source scan detects common concurrent changes but cannot guarantee a consistent snapshot of a running service.
4. Keep the original directory intact. At the matching application commit, run `pnpm run wasm:build` before starting Wrangler directly if that commit uses Wasm. Test the restored copy in isolation with the matching Wrangler version and its `--persist-to` option. Disable live integrations and outbound notifications. Check SQLite integrity, memberships, account isolation, file access and balances. Remove the plaintext copy when the drill ends. Apply the same retention and erasure controls to backups as to live records.

The v1 format uses scrypt (N 65,536, r 8, p 2, 16-byte random salt) and AES-256-GCM (12-byte random IV, 16-byte tag). Filenames and data are encrypted together. Restore verifies the entire archive before creating the destination and checks it again during extraction. The output archive and restored files are created exclusively with mode 0600. The destination directory must be new. A failed or interrupted run may leave an incomplete output. Discard it before retrying with a new path.

Allow space for a full uncompressed copy. The limits are 50,000 entries, an 8 MiB manifest, depth 64 and less than 64 GiB including the manifest. Local secrets, file permissions, timestamps and Cloudflare configuration require separate management. The script runs on any Node version that the repository supports. Its test, `node --test scripts/backup.test.mjs`, needs Node 22.13 or newer because it uses `node:sqlite`. The test creates disposable SQLite and binary fixtures and checks round trips, integrity, wrong credentials, corruption, traversal, links and existing destinations.

## Cloudflare production recovery

TangWong uses SQLite-backed Durable Objects. Cloudflare supplies per-object point-in-time recovery (PITR) within a rolling **30-day** window. Confirm current retention and availability for the affected object using the [Cloudflare storage API documentation](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). Recovery is scoped to a single object's storage. A [Worker version rollback](MAINTAINING.en.md#rollback) restores the code and its bundled Wasm together while preserving current data. Use it for a code regression without restoring storage.

These are the names of the objects, for `idFromName()`, and what a restore of each would take back:

| Binding          | Object name                | Holds                                                                                                                                                     |
| ---------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SPACE`          | The house id               | One house: members, chat, rooms, task boards, meetings, leave and the schedule                                                                            |
| `BANK`           | The house id               | The chip ledger of one house                                                                                                                              |
| `FILES`          | The house id               | Files shared in one house and files attached to its task cards                                                                                            |
| `TABLE`, `DUMMY` | `<house id>:<table id>`    | One game table                                                                                                                                            |
| `ACCOUNTS`       | `accounts`                 | Whole site: linked sign-ins, their profiles, LINE link codes and connected assistants                                                                     |
| `ACCOUNTS`       | `sessions:` + 2 characters | Signed-out sessions. The two characters start a keyed hash of the person, so one object serves many people                                                |
| `ACCOUNTS`       | `homes:` + 2 characters    | The lists of houses, divided over objects in the same way                                                                                                 |
| `DIRECTORY`      | `directory`                | Whole site: the list of houses, feature switches, user reports, monitor counters, stored file sizes, GitHub webhook routes and the YouTube use of the day |

The keyed hashes use `SESSION_SECRET`. A restored store needs the same value, or its sign-ins and shards no longer match.

1. Record the incident time in UTC, affected bindings and object IDs, last known good state, expected data loss and recovery owner. Isolate affected writes, sockets, alarm effects and outbound integrations before changing data. House state can span SPACE, BANK, FILES, TABLE, DUMMY and DIRECTORY. The objects of ACCOUNTS and DIRECTORY are shared by many houses. Avoid broad restores of these shared stores.
2. Use a reviewed, temporary operator procedure inside each affected object. No network restore endpoint is provided. Record `ctx.storage.getCurrentBookmark()` and resolve the UTC target with `ctx.storage.getBookmarkForTime(date)`. Await both and keep the bookmarks outside the object. Verify object identity and time before proceeding. Cross-object restoration has no shared transaction.
3. After incident approval, `await ctx.storage.onNextSessionRestoreBookmark(target)` schedules restoration at the next object session. Preserve its returned undo bookmark outside the object. Arrange a controlled restart with `ctx.abort()` after recording the result. The invoking request may disconnect. Verify the resulting state before retrying any action.
4. Before resuming traffic, reconcile memberships, room access, file references, tables, ledger totals, alarms, pending notifications and directory entries. Reapply erasures, bans and session revocations that occurred after the chosen time. External notifications and third-party actions cannot be rolled back. Record actual data loss, downtime and follow-up work. Remove temporary recovery code.

Rehearse against disposable staging objects first. Local snapshot tests provide no evidence of a successful production PITR. Historical coverage outside the provider window requires a separate, reviewed export and retention strategy.
