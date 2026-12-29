# 0047: New houses start with the plan their creator picks

- Status: Proposed
- Date: 2026-12-29

[ภาษาไทย](0047-new-house-plan.md)

## Context

A new map v2 house always started with the whole office wing (`office-wing`): wide, and apart from the under-house, with
the yard and lawn between them. There are now several ready-made plans (`compact-c`, `farmhouse`, `office-wing`,
`compact-a`, `compact-b`, `space`), so people can choose the one they like when they create the house.

## Decision

- Creating a house has a step to pick a plan: name the house, pick one of the equal cards (no "recommended" badge), create.
- The plan picked for you is `compact-c` (the compact office: rooms share walls and form one building).
- `POST /api/houses` takes an optional `starter`, which must be one of the ids in `STARTERS`
  (`packages/protocol/src/starter.ts`). The picker sends its selection even for the default. An older client that omits it still gets the v2 office wing with its original furniture. `PROTOCOL_VERSION` stays unchanged.
- `SpaceDO.create` places the chosen plan the same way as when an owner places a plan (`insertPlan`). A new house has no
  under-house and none of the old map's things: see [ADR 0048](0048-houses-without-base.en.md).
- Every plan must fit a bare map without any other plan, and has its own entrance and spawn (`Plan.spawn`). Someone who
  enters a new house for the first time stands at the entrance of that plan. Plans that share the office's place
  (`office-wing`, `compact-a`, `compact-b`) are told apart by how many of their rooms stand. The tests in
  `packages/protocol/test/starter.test.ts` check, for each plan, that `checkPlan` passes on a bare map and that every room can
  be walked to from the entrance.
- A new plan joins the choice by adding its id to `STARTERS` and its words to `apps/web/src/ui/starter-words.ts` (TypeScript
  insists on both).
- It happens only at creation. There is no migration, existing houses are not touched, and a house never changes its plan
  as a whole: the owner can place other plans in the usual way.
- Tests written for `office-wing` and the under-house can ask for a map v2 house with that plan on the test server only
  (`E2E_OLD_MAP`), by the `x-e2e-plan` header. It has no effect in production.

## Consequences

- A new house is only the plan that was picked, on bare land (map v3, ADR 0048). Land can still be bought as before.
- The code can be rolled back: houses made meanwhile stay readable, since they hold the same kind of layout data.
