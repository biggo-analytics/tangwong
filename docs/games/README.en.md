# Game modules

> [ภาษาไทย](README.md) · English

Updated 2026-12-31. [ADR 0015](../adr/0015-game-modules.md) covers table modules, [ADR 0014](../adr/0014-table-settings.md) covers host rules and [ADR 0034](../adr/0034-rust-wasm.en.md) covers Rust in the Worker.

Each game has shared TypeScript rules and a Preact screen. The Worker adds a Rust/Wasm implementation for selected calculations. All tables use the same host, WebSocket and storage contract.

| Document                                       | Read it when you                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| This page                                      | want the overview: what a game is made of and which parts of the system it passes through         |
| [creating-a-game.en.md](creating-a-game.en.md) | are writing a new game (step by step, starting from a copy of the XO game)                        |
| [module-contract.en.md](module-contract.en.md) | need the details of every `GameModule` field and the rules you must not break                     |
| [ui-kit.en.md](ui-kit.en.md)                   | are writing the table screen and the table settings form                                          |
| [testing.en.md](testing.en.md)                 | are writing tests and want to know what each layer tests                                          |
| [../design/games/](../design/games/)           | want the research on Pok Deng, Dummy and Thai chess rules, where the defaults come from (in Thai) |

## A game has two halves

```
packages/game-<id>/          rules half: plain TypeScript, no DOM, no I/O
  package.json               name @tangwong/game-<id>, scripts test and typecheck
  vitest.config.ts           test files and coverage thresholds
  src/index.ts               exports everything of the game
  src/rules.ts               house rules: Valibot schema and defaults
  src/game.ts                state, reducer and view
  src/bot.ts                 bots (optional)
  src/module.ts              defineGame({...}) puts everything together as a module
  test/                      unit tests and the contract check (checkGameModule)
  README.md                  short rules, files and how to test

apps/web/src/games/<id>/     screen half: Preact
  index.tsx                  defineClientGame({...})
  Table.tsx                  the table screen
  rules.tsx                  the table settings form and the rules summary text
```

Some games split their files a little differently. Dummy keeps its rules schema in `src/game.ts` and its meld logic in `src/meld.ts`. Chess and Thai chess have `src/engine.ts` for move generation. Find the spy has `src/locations.ts` for its list of places.

There are four registration points:

1. `packages/games/package.json`: add the dependency `"@tangwong/game-<id>": "workspace:*"`
2. `packages/games/src/index.ts`: add `export * from '@tangwong/game-<id>'`
3. In `packages/games/src/registry.ts`, add the full module to `GAMES` and its metadata to `GAME_CATALOG` in matching order. The web app uses the catalog.
4. `apps/web/src/games/index.ts`: add the screen to `SCREENS` (the screen half)

A game shows up in the house once both halves are in place (`INSTALLED` in `apps/web/src/games/index.ts`). The full steps are in [creating-a-game.en.md](creating-a-game.en.md).

## Who does what

```mermaid
flowchart LR
  subgraph Browser
    S[Game screen<br/>apps/web/src/games/id]
    K[kit<br/>TableHeader, hooks, forms]
    H[House<br/>House, table setup, table rules]
  end
  subgraph Worker["Cloudflare Worker"]
    R[routes<br/>/tables/:table/ws]
    T[TableDO<br/>one table host for every game]
    SP[SpaceDO<br/>table list, table names]
    A[rustGame adapter]
    W[Rust / Wasm<br/>bot decisions and parts of the rules]
    B[BankDO<br/>chips, escrow, league]
  end
  M[Game module<br/>packages/game-id]
  S --> K
  H -- picks the screen from SCREENS --> S
  S -- WebSocket v1 --> R --> T
  T -- apply / view --> M
  T --> A --> W
  T -- table report --> SP
  T -- buy-in / cash-out / round results --> B
  S -. uses types and helpers .-> M
```

- **The shared module** checks actions, produces the next state and limits each view to what the viewer may see. Its TypeScript bot is the reference for tests.
- **The Worker adapter** [`rustGame`](../../apps/worker/src/games-rust.ts) selects the server bot for all eight games. Rust/Wasm also works out parts of the rules: it finds and makes the moves of chess, Makruk and Thai checkers, checks melds, lay-offs and knocks in Dummy, scores the hands and chooses the timeout discard, evaluates hands and payouts in Pok Deng, and resolves the rounds of stumps. TypeScript supplies the random draws, and the shared reducer still accepts or rejects every action. The browser never loads this module. Only the Dummy table loads a small separate one, for its knock hint ([ADR 0042](../adr/0042-dummy-hints.en.md)).
- **The table host** (`TableDO` in `apps/worker/src/table-do.ts`) is one Durable Object per table. It does everything that has side effects, for every game:
  - It identifies the player from the session and checks messages against the game's schema.
  - It limits the message rate, sets alarms for timers and bots, and sends each person their own view.
  - For chip games, it moves the buy-in into escrow, refunds chips when a player stands up, and records round results in the league.
  - It keeps round history for replay, reports the table and the people who watch it to the house, takes new rules from the house owner or a member with the `tables` permission, and closes the table.
  - It starts the game over (**เริ่มใหม่**) when every seated person agrees and the game does not ask for the round to be finished first (`mustFinish`), and handles a person who has gone for more than 5 minutes at a table without a time limit.
- **The house** (SpaceDO and the web app) looks after the table list, table names and permissions. It finds the game from the prefix of the table id (`pok-1` is Pok Deng, through `gameOfTable`).

## How one message travels

1. The Worker checks the session and house membership on `GET /api/houses/:id/tables/:table/ws` and connects the player to the TableDO named `<house>:xo-1`.
2. A player taps cell 4 in XO. The client sends `mark` as a binary table frame if `welcome.bin` is true. Otherwise it sends `{ v: 1, t: 'mark', cell: 4 }`.
3. TableDO decodes a binary frame with [`decodeTable`](../../apps/worker/src/wire.ts) and calls `parseValue` with `v: 1`. Text goes through `parseMessage`. Both paths check `tableMessageSchema(xo.messages)` and share a rate limit.
4. The TableDO calls `xo.apply(state, { t: 'mark', cell: 4, id: <uid from the session> }, { rng, now })`.
5. If the action is valid, the TableDO stores the state, sends `xo.view(state, uid)` to each connection, reports the table to the house, and sets an alarm for a bot or for the timer.
6. If the action is not valid, the TableDO sends `{ v: 1, t: 'error', code, message }` back to the sender only.

## Installed games

| id        | prefix | Name                              | Economy | Tables per house | `starter` | Package                                                                                                                                         |
| --------- | ------ | --------------------------------- | ------- | ---------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `pokdeng` | `pok`  | ป๊อกเด้ง (Pok Deng)                 | chips   | 4                | yes       | [`packages/game-pokdeng`](../../packages/game-pokdeng)                                                                                          |
| `dummy`   | `dum`  | ดัมมี่ (Dummy)                       | points  | 2                | yes       | [`packages/game-dummy`](../../packages/game-dummy)                                                                                              |
| `xo`      | `xo`   | โอเอ็กซ์ (XO)                       | points  | 8                |           | [`packages/game-xo`](../../packages/game-xo) (the example game)                                                                                 |
| `hos`     | `hos`  | หมากฮอส (Thai checkers)           | points  | 8                |           | [`packages/game-hos`](../../packages/game-hos)                                                                                                  |
| `chess`   | `chs`  | หมากรุกสากล (chess)                | points  | 8                |           | [`packages/game-chess`](../../packages/game-chess)                                                                                              |
| `makruk`  | `mkr`  | หมากรุกไทย (Thai chess)            | points  | 8                |           | [`packages/game-makruk`](../../packages/game-makruk)                                                                                            |
| `spy`     | `spy`  | หาสายลับ (find the spy)            | points  | 4                |           | [`packages/game-spy`](../../packages/game-spy) (party game for 3–8 players)                                                                     |
| `stumps`  | `stp`  | ตอไม้กลางป่า (stumps in the forest) | points  | 4                |           | [`packages/game-stumps`](../../packages/game-stumps) (3–6 players, simultaneous secret choices; no set on the map, opens from the game gallery) |

`starter` means that a new house opens its first table of this game (`STARTER_TABLES` in `packages/games/src/registry.ts`). A house that people create today starts with only these tables and has no game set on its map ([ADR 0048](../adr/0048-houses-without-base.en.md)). Older houses also got game sets from their starting map, and each of them has a table of its game, for example `xo-1` (see `packages/protocol/src/legacy.ts`).

Players reach a table in three ways:

- **The game gallery** works for every game. It is the section **วงเกม** (game tables) under **เล่น** (play), in `apps/web/src/ui/GameGallery.tsx`. The house owner and members with the `tables` permission can also open a table there.
- **A friend who is already playing.** A tag over the head of a seated person opens their table, and people at a table can call others with **ชวนเพื่อน** (invite, `apps/web/src/ui/GameInvite.tsx`).
- **A game set on the map** is one piece of furniture with a table and seats. Anyone who may place furniture there can place it, and the house then opens a table for that set. Every game except stumps has a set today: the Pok Deng mat, the Dummy cot, the XO easel, the board sets for XO, Thai checkers, chess and Thai chess (`apps/web/src/art/board-set.ts`), and the find the spy sofa set (`apps/web/src/art/spy-set.ts`). The pieces that open a table are listed in `BOARD_SET_GAMES` in `packages/protocol/src/index.ts`.

Related packages:

- [`packages/game-sdk`](../../packages/game-sdk): the `GameModule` contract, the table's shared messages, cards, RNG, commit–reveal, the table rules the host owns, and the contract check
- [`packages/games`](../../packages/games): the game registry, every game's exports in one place, and draw & guess (a house game, not a table game)
- [`packages/meeting`](../../packages/meeting): the meeting room logic (not a game, but written as pure functions in the same way)

## Not supported yet

- Games without seats, such as draw & guess, which the whole house plays together, still run in SpaceDO and do not use this system.
- Loading plugins from outside at runtime. A game must live in the repository (or be an npm package), and the app must be rebuilt, because game code runs on the server and must be reviewed.
- A game set for a new game does not come with the module. You must add the picture, the seat positions and an entry in `BOARD_SET_GAMES` yourself. Set pictures use licensed art that is not in this repository (see [`docs/art.en.md`](../art.en.md)). A game without a set can still be played from the game gallery.
- Round history (replay) is available only for games that provide `finished()`, and the house league records only chip games that provide `finished()`. Today that is only Pok Deng.
