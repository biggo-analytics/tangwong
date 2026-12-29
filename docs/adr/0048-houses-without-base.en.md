# 0048: New houses have no under-house or old map furniture (map v3)

- Status: Proposed
- Date: 2026-12-29

[ภาษาไทย](0048-houses-without-base.md)

## Context

Every map v2 house came with a "first house": the under-house with its walls and entrance, the whisper room, the notice
board, the TV corner, the kitchen, the stairs, the lawn, the front yard, and 26 pieces of furniture including the seven
game table sets. Creators now pick a plan when they create a house (ADR 0047), and the decision is that a new house is
only the plan that was picked, with none of the under-house or its things. Plans that leaned on the under-house
(`compact-c` rested on its back wall, `office-wing` surrounded it) have to stand on their own.

## Decision

- Add map **v3** (`MapVersion`). A house made through the plan picker is v3, stored in kv `map` at creation
  (`SpaceDO.create`). Existing v1 and v2 houses are not touched and read as before. There is no new migration and
  `MIGRATIONS` is unchanged.
- v3 has no first house: `HOUSE_RECT.v3` is an empty rectangle, so all land is land of the plan, and the bounds of the map
  (`derive().bounds`) come from the land alone. The first plot touches nothing; every later plot must touch land that is
  there (`landRows`), and deleting land must still leave the rest hanging together.
- At creation the house is briefly v2, because the migrations put the under-house furniture in before `create` runs. So
  `create` calls `makeBare`: it deletes every piece with `by = LEGACY_BY` and kv `tables`, and sets `map = 'v3'`, in one
  transaction before the plan is placed. `legacySet('v3')` is empty, so a migration added later cannot bring the
  furniture back.
- v3 has its own list of the ready-made plans (`plansOf('v3')`), the same five as v2. `farmhouse`, `compact-a` and
  `compact-b` already had land of their own. `compact-c` is no longer joined to the under-house (no `fuse`) and gets a walkway, 21
  wide and 3 deep, under the block in front of the office's south door, where people arrive. It reaches the foot of both corridors, so every corridor can be reached without crossing the office (its desks leave only thin lanes); `compact-b` arrives in the middle of its hall. `farmhouse` keeps only its building and a doorstep
  (no front yard). `office-wing` cuts the side corridors, which used to run down to the old yard, at the pantry and the bath. The tests in
  `starter.test.ts` and `map-version.test.ts` check, for every plan, that every room can be walked to from the entrance.
- No grass: the land of a v3 house that no room or corridor covers is drawn as plain walkway floor (`paintPlot`), and the
  backdrop is the one of a house joined to the under-house (`fusedOutside`), not green.
- More whole plans can be placed later: `room.plan` and `room.unplan` carry optional `dx` and `dy` (tiles), used by map v3
  houses only. `planOffset` (protocol) finds a place where the new plan lies edge to edge with the land the house has, clear of
  its rooms, corridors and land. The client uses it when a plan is picked and sends `dx` `dy`; the server runs the same
  `checkPlan` on the moved plan (`shiftPlan`). The plots are added from the one that touches the old land outwards
  (`joinOrder`). Older clients send neither field and see no plans to place in a v3 house anyway; v1 and v2 houses ignore them.
- Client: `MAPS.v3` in `art.js` is empty (no floor, walls, zones, solids, labels or trees, and the static picture is a
  transparent 16 px square). The engine draws the plan's land and rooms like any bought land. People arrive at the plan's
  entrance (`entranceOf`). The room list has no under-house or whisper room.
- Compatibility: `PROTOCOL_VERSION` stays. The `map` field is the same field with one more value, `'v3'`. An older client
  reads a value it does not know as v1 (`mapOf`) and does not break, but it shows the old map under the plan. This only
  concerns a house made after the release and opened by a client older than that, which is rare (a PWA loads the new code
  when reopened), so it is accepted. A new client opens v1 and v2 houses as before.
- The test server (`E2E_OLD_MAP`) can still ask for a v2 house with the under-house and a given plan (`map: 'v2'` in the
  body, or the `x-e2e-plan` header), because most e2e specs were written to use the under-house. It has no effect in
  production.

## Consequences

What a new house does not have (older houses keep all of it):

- The under-house (floor and back wall, the entrance), grass anywhere, front yard, fence, trees and the stairs with their "go
  upstairs" zone, so the upper floors cannot be reached by the stairs.
- The whisper room (lock and knock), the TV corner (sharing a screen to the TV by zone), the under-house kitchen and the
  notice board on the map (the board and draw-and-guess can still be opened from the Work menu).
- The 26 pieces and the seven ready-made game tables (xo, pok deng, dummy, spy, hos, Thai chess, chess). Game sets can
  still be placed from the catalogue.
- The under-house and yard rows in the room list; one "walkway" row stands for the space outside rooms.
- Furniture cannot be put outside a room (open ground is not a room floor); trees can be planted on land as before.

The code can be rolled back, and a v3 house made meanwhile keeps its layout and furniture as the same kind of data, but the
earlier code reads `map = 'v3'` as v1 and shows the wrong map.

`apps/web/test/plan-walk.test.ts` walks from the arrival of every plan with the engine's own feet box (with the plan's desks and chairs, every door open). Every room and corridor must be reachable, and every corridor without crossing a room. Away from a doorway there must be room to really walk (22 wide, 12 tall px), not only a lane the feet just fit.
