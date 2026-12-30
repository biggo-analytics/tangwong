# ADR 0032 Appointing house co-owners

[ภาษาไทย](0032-house-co-owners.md)

- Status: Accepted · 2026-12-20 · Changed 2026-12-31

## Context

The owner wants help setting themes, running festivals and managing members while retaining control of plans, transfers and deletion. [Ordinary roles](0023-house-roles-and-permissions.md) have editable names and permissions. A separate appointment lets the owner approve each person explicitly and keeps role edits or duplicate names from conferring that authority.

## Decision

- Each house has one owner. A co-owner remains a `member` with the reserved ID `co-owner` in `members.roles`. The hyphen excludes it from ordinary role IDs in [roles.ts](../../packages/protocol/src/roles.ts). A matching name or all nine ordinary permissions cannot confer the appointment.
- Only the current owner can appoint or revoke a co-owner through `POST /api/houses/:id/members/:uid/co-owner` with `{on: true}` or `{on: false}`. The [Worker](../../apps/worker/src/index.ts) identifies the actor from the session. [SpaceDO](../../apps/worker/src/space-do.ts) rechecks the owner and target membership at the write and records the change and audit entry in one transaction. Repeating the current state has no additional effect.
- Co-owners may change the theme and festival mode. They also receive `decor`, `build`, `tables`, `desk`, `kick` and `assign`. The existing `build` permission includes configuring Daily and unlocking a meeting room from outside. Everyone must still enter the meeting room to see its chat and transcript.
- Co-owners can grant or revoke only roles whose permissions are a subset of `decor`, `build`, `tables` and `desk`, even if they hold additional roles. Other holders of `assign` keep the existing delegation rules. For both removal and role changes, anyone other than the owner can act only on members who hold neither `kick` nor `assign` and whose permissions are all within the actor's own.

## Consequences

Appointment grants no additional access to private chat rooms, other people's direct messages, team projects or plan management. Review the member's existing roles as permissions combine. For example, a member who already has `seeall` gains `build` on appointment. Together these allow management of other members' private rooms under existing rules.

Revocation takes effect immediately and preserves independent roles. A house transfer ends all appointments in the same transaction. The recipient becomes the owner and the other former co-owners keep their ordinary roles. The new owner may appoint them again.

The server sends the marker in `welcome.memberRoles` and live `mroles` updates to connected tabs. It reads current permissions when handling commands. Older clients can ignore the unknown ID, and clearing ordinary roles through the legacy API preserves it. The design uses protocol v1 and the existing tables without a data migration.

## Changed 2026-12-31

- A house now has 13 permissions instead of nine. Co-owners still get the same six (`CO_OWNER_PERMS` in `packages/protocol/src/roles.ts`).
- Besides the theme and the festivals, co-owners change the settings of fight mode, allow AI connections to read the house ([ADR 0036](0036-mcp-read-only.en.md)) and look after task boards that the whole house can see ([ADR 0038](0038-task-boards.en.md)). For a members-only board they still have to be a member of it.
