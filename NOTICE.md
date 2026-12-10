# Notice

TangWong (ตั้งวง) is released under the [MIT License](LICENSE). The license covers the source code in this repository
and the art, sounds and text that this code draws or synthesises itself.

## Not covered by the MIT license

These are used by the deployed game but are **not** in this repository and are **not** licensed to you by it:

| What                                                                                                               | Where it lives                                                                           | Terms                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| LimeZu pixel art: house, rooms, floors and walls, decor, doors, character parts, and the app icons built from them | private repository `biggo-analytics/tangwong-art`, copied in at build time by `pnpm art` | Bought from [LimeZu](https://limezu.itch.io). May be used and modified in the game; may not be sold or redistributed as files. Credit: LimeZu |
| Chess pieces (`apps/web/src/art/chess/`)                                                                           | private repository                                                                       | Used with the artist's permission; not MIT                                                                                                    |
| Trees (`apps/web/src/art/trees/`)                                                                                  | private repository                                                                       | The owner's own art; not MIT                                                                                                                  |
| Fonts Anuphan, Kanit, Pixelify Sans                                                                                | loaded from Google Fonts                                                                 | SIL Open Font License 1.1                                                                                                                     |

Every asset and its source is listed in [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md). If you run your own copy,
you need your own art for these paths (or a licence for LimeZu's packs).

## Third-party software

The JavaScript dependencies keep their own licenses, listed in each package under `node_modules` (`pnpm licenses list`).
The code shipped to browsers and to the Worker uses Preact, @preact/signals, Hono and Valibot, all MIT.
