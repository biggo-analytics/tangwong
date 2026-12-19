# Game modules

> [ภาษาไทย](README.md) · English

Last updated 2026-12-10 against the current code. This applies to every table game. The decision behind it is [ADR 0015](../adr/0015-game-modules.md); the table rules that the host owns are in [ADR 0014](../adr/0014-table-settings.md).

TangWong splits each game into a module. To add a card game or a board game, you write only the two halves of your game and register them in four places. You do not change the server, the house system, table setup or the WebSocket.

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
3. `packages/games/src/registry.ts`: add the module to `GAMES` (the rules half, used by both the server and the web app)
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
    B[BankDO<br/>chips, escrow, league]
  end
  M[Game module<br/>packages/game-id]
  S --> K
  H -- picks the screen from SCREENS --> S
  S -- WebSocket JSON --> R --> T
  T -- apply / view / bot --> M
  T -- table report --> SP
  T -- buy-in / cash-out / round results --> B
  S -. uses types and helpers .-> M
```

- **The game module** knows only the rules. It takes a state and an action, and returns a new state or a rejection. It returns the view each person may see, and it says what a bot will play.
- **The table host** (`TableDO` in `apps/worker/src/table-do.ts`) is one Durable Object per table. It does everything that has side effects, for every game:
  - It identifies the player from the session and checks messages against the game's schema.
  - It limits the message rate, sets alarms for timers and bots, and sends each person their own view.
  - For chip games, it moves the buy-in into escrow, refunds chips when a player stands up, and records round results in the league.
  - It keeps round history for replay, reports the table to the house, takes new rules from the house owner or a member with the `tables` permission, and closes the table.
- **The house** (SpaceDO and the web app) looks after the table list, table names and permissions. It finds the game from the prefix of the table id (`pok-1` is Pok Deng, through `gameOfTable`).

## How one message travels

1. A player taps a cell in XO. The screen sends `{ v: 1, t: 'mark', cell: 4 }`.
2. The Worker (`GET /api/houses/:id/tables/:table/ws` in `apps/worker/src/index.ts`) checks the session and house membership, then passes the WebSocket on to the TableDO named `<house>:xo-1`.
3. The TableDO checks the size and the JSON with `parseMessage`, then the shape with `tableMessageSchema(xo.messages)`, which joins the shared messages and the game's own messages.
4. The TableDO calls `xo.apply(state, { t: 'mark', cell: 4, id: <uid from the session> }, { rng, now })`.
5. If the action is valid, the TableDO stores the state, sends `xo.view(state, uid)` to each connection, reports the table to the house, and sets an alarm for a bot or for the timer.
6. If the action is not valid, the TableDO sends `{ v: 1, t: 'error', code, message }` back to the sender only.

## Installed games

| id        | prefix | Name                              | Economy | Tables per house | `starter` | Package                                                                                                                                        |
| --------- | ------ | --------------------------------- | ------- | ---------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `pokdeng` | `pok`  | ป๊อกเด้ง (Pok Deng)                 | chips   | 4                | yes       | [`packages/game-pokdeng`](../../packages/game-pokdeng)                                                                                         |
| `dummy`   | `dum`  | ดัมมี่ (Dummy)                       | points  | 2                | yes       | [`packages/game-dummy`](../../packages/game-dummy)                                                                                             |
| `xo`      | `xo`   | โอเอ็กซ์ (XO)                       | points  | 8                |           | [`packages/game-xo`](../../packages/game-xo) (the example game)                                                                                |
| `hos`     | `hos`  | หมากฮอส (Thai checkers)           | points  | 8                |           | [`packages/game-hos`](../../packages/game-hos)                                                                                                 |
| `chess`   | `chs`  | หมากรุกสากล (chess)                | points  | 8                |           | [`packages/game-chess`](../../packages/game-chess)                                                                                             |
| `makruk`  | `mkr`  | หมากรุกไทย (Thai chess)            | points  | 8                |           | [`packages/game-makruk`](../../packages/game-makruk)                                                                                           |
| `spy`     | `spy`  | หาสายลับ (find the spy)            | points  | 4                |           | [`packages/game-spy`](../../packages/game-spy) (party game for 3–8 players)                                                                    |
| `stumps`  | `stp`  | ตอไม้กลางป่า (stumps in the forest) | points  | 4                |           | [`packages/game-stumps`](../../packages/game-stumps) (3–6 players, simultaneous secret choices; no set on the map, opens from the games panel) |

`starter` means that a new house opens its first table of this game (`STARTER_TABLES` in `packages/games/src/registry.ts`). The game sets that the starting map places in a new house also open a table of their game, for example `xo-1` (see `packages/protocol/src/legacy.ts`).

Players reach a table in two ways:

- **The table list in the side panel** works for every game.
- **A game set on the map** is one piece of furniture with a table and seats. The house owner places it with the decorating tools, and the house then opens a table for that set. Every game except stumps has a set today: the Pok Deng mat, the Dummy cot, the XO easel, the board sets for XO, Thai checkers, chess and Thai chess (`apps/web/src/art/board-set.ts`), and the find the spy sofa set (`apps/web/src/art/spy-set.ts`). The pieces that open a table are listed in `BOARD_SET_GAMES` in `packages/protocol/src/index.ts`.

Related packages:

- [`packages/game-sdk`](../../packages/game-sdk): the `GameModule` contract, the table's shared messages, cards, RNG, commit–reveal, the table rules the host owns, and the contract check
- [`packages/games`](../../packages/games): the game registry, every game's exports in one place, and draw & guess (a house game, not a table game)
- [`packages/meeting`](../../packages/meeting): the meeting room logic (not a game, but written as pure functions in the same way)

## Not supported yet

- Games without seats, such as draw & guess, which the whole house plays together, still run in SpaceDO and do not use this system.
- Loading plugins from outside at runtime. A game must live in the repository (or be an npm package), and the app must be rebuilt, because game code runs on the server and must be reviewed.
- A game set for a new game does not come with the module. You must add the picture, the seat positions and an entry in `BOARD_SET_GAMES` yourself. Set pictures use licensed art that is not in this repository (see [`docs/art.en.md`](../art.en.md)). A game without a set can still be played from the table list in the side panel.
- Round history (replay) is available only for games that provide `finished()`, and the house league records only chip games that provide `finished()`. Today that is only Pok Deng.
