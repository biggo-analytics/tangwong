# 0046: New houses start with the compact plan

- Status: Proposed
- Date: 2026-12-29

[ภาษาไทย](0046-new-house-plan.md)

## Context

A new map v2 house started with the whole office wing (`office-wing`): wide, and apart from the under-house, with the
yard and lawn between them. New houses should start with the compact plan (`compact-c`), whose rooms share walls and
form one building with the under-house.

## Decision

- `SpaceDO.create` places `compact-c` in every new map v2 house, the same way as when an owner places a plan
  (`insertPlan`, which also sets `fuse` and moves the furniture of the yard into the under-house).
- It happens only at creation. There is no migration, and existing houses are not touched.
- The `office-wing` plan stays. An owner can take the starting plan back and place another.
- Tests written for `office-wing` can ask for it on the test server only (`E2E_OLD_MAP`), by the `plan` field or the
  `x-e2e-plan` header. It has no effect in production.

## Consequences

- A new house has no yard, lawn, fence or stairs of the v2 map. Land can still be bought as before.
- The code can be rolled back: houses made meanwhile stay readable, since they hold the same kind of layout data.
