# 0049: Land is painted with a brush

- Status: Proposed
- Date: 2026-12-29

[ภาษาไทย](0049-land-brush.md)

## Context

"Build room > Add land" drew a green rectangle to drag (ADR 0047 and 0048 keep land as a list of rectangles: `layout.land`,
the `land` table, `land.add` with `x y w h`). People want to paint land of any shape, tile by tile, and take it away again.

## Decision

- The client has a brush of 1, 2 or 3 tiles (16 px each), with a paint mode and an erase mode. The preview is the real
  floor drawn see-through (amber for erasing, red when the house would refuse). One confirm sends the whole stroke set.
- A new message `land.paint { add?: [x, y][], del?: [x, y][] }` (at most `MAX_PAINT_CELLS` = 2048 tiles each). `land.add`
  and `land.del` stay as they are, so old clients keep working and old servers simply do not know the new message.
- Storage does not change: land stays a list of rectangles. `checkLandPaint` (protocol, run by the client for the preview and
  by `SpaceDO` for the real check) cuts the new tiles into rectangles (`cellsToRects`), joins a rectangle to a plot it continues
  exactly, and cuts a plot that loses tiles again from what is left. The old plot rows are deleted and the new ones inserted in
  one transaction.
- Every tile is checked: inside the move-frame range, not on the first house of an older map, not already land; the land left
  must hang together; erased tiles hold no room (or its south face), corridor or piece of furniture; the area and plot budgets
  hold.
- Land hangs together with one shared tile of edge (`LAND_TOUCH_MIN` 1, was 2), because a one-tile brush makes a neck one
  tile wide and a person (10 px of feet) walks through 16 px. The same rule runs in `checkLand`, `checkLandDel` and
  `plotsJoined`. Plans keep their stricter 2 (`PLAN_TOUCH_MIN` in `prefab.ts`).

## Consequences

- Houses can have land of any shape, cut into many small rectangles. A house at the plot limit (64) cannot paint more
  separate pieces; merging rectangles keeps this rare.
- `land.add` now also accepts a plot that touches by one tile.
