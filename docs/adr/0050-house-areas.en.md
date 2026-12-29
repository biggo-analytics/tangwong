# 0050: A house has areas

- Status: Proposed
- Date: 2026-12-29

[ภาษาไทย](0050-house-areas.md)

## Context

Map v3 (ADR 0047) has no front yard or garden. Owners want places apart from the house, such as a vegetable garden or a
driving ground, with their own size and furniture, reached by walking through a door.

## Decision

- An area is a map of its own, not more land on the house's map. A device loads only the area it is in. The house is
  area 0; one more may be added (`AREA_MAX`), 32×24, 48×36 or 64×48 tiles.
- `SpaceDO` stores them in the tables `areas` and `area_decor` (appended to `MIGRATIONS`), apart from `decor`, so that
  rooms, desks, game tables and undo never meet a piece that stands on another map. Ids of area pieces start above
  1,000,000,000.
- New messages: `area.add` (owner only) and `area.go`; the server sends `areas`, `area.in` and `welcome.areas`.
  `PROTOCOL_VERSION` is unchanged. The existing `decor.*` messages act on the area their sender is in.
- Being in an area is told by the zone `rm<500,000,000 + id>`, which the server sets. An older page reads it as a
  private room, so it does not hear people elsewhere. Movement is relayed only within one area. Within an area people
  hear by distance, as in the open.
- People always arrive in the house. An area's door is on the side opposite the house's door to it.

## Consequences

- Overlap and walkability of area furniture are checked by the page, as in the house; the server checks the right to
  place, the edge of the map and the number of pieces (400).
- Desks, desk pieces and board-game sets go in the house only.
- Six floors can be picked (grass is the lawn of the first map, the rest are room floors). Six starting layouts place
  catalog pieces; some have a paved path or a pond as part of the ground (the pond cannot be walked on).
- A deleted area is kept whole for seven days, and whoever is in it is brought home.
- Across areas nothing is thrown or hit, health goes with the person, and nobody can be hit for three seconds after
  crossing. Group talk, calls and the music queue reach every area.
- The area label on chat is made by the page and not stored, so only messages that arrive while it is open have one.
- A door goes only on ground that can be walked to with its way through free, never over a room or wall. Room doors
  that open by themselves do not count as obstacles. A label with no free spot is left out.
- Every crossing gives the safe moment, and it ends at once if its holder punches someone first.
- At most ten deleted areas wait at once.
- The owner furnishes an area with the house's decorate panel (rooms are built in the house only).
- The first six soil pieces in an area are plots of the house's garden (plant, water and pick with E). They are the same
  six plots as soil in the house, so both show one state. Growing crops are drawn on the soil in an area only; the other
  crops of the starting layout are decoration.
- Cars stay in the house: going to an area leaves the car, a car cannot be driven through a door, and a car placed in an
  area cannot be sat in yet.
- Not yet built: cars inside an area (after the car code is merged in). The zone `rm<500,000,000 + id>` stays below the
  cars' range (1,000,000,000 and up).
- An older page still draws a person who left for an area at their last position until it is reloaded.
- A rollback is safe: older code does not read the new tables.
