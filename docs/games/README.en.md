# Game modules

ภาษาไทย: [`README.md`](README.md)

> Updated 2026-11-21 · ADR 0015 · Applies to every table game (Pok Deng, Dummy, XO and the games we add later)

TangWong splits each game into a module. To add a card game or a board game, you write only the two halves of your own game and register them in two lines. You do not touch the server, the house system, table setup or the WebSocket.

| Document                                       | Read it when you                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| This page                                      | want the overview: what a game is made of and which parts it passes through           |
| [creating-a-game.en.md](creating-a-game.en.md) | are writing a new game (step by step, following the XO example game)                  |
| [module-contract.en.md](module-contract.en.md) | need the details of every `GameModule` field and the rules you must not break         |
| [ui-kit.en.md](ui-kit.en.md)                   | are writing the table screen and the table settings form                              |
| [testing.en.md](testing.en.md)                 | are writing tests and want to know what each layer tests                              |
| [../design/games/](../design/games/)           | want the research on Pok Deng and Dummy rules, where the defaults come from (in Thai) |

## A game has two halves

```
packages/game-<id>/          rules half · plain TypeScript, no DOM, no I/O
  src/rules.ts               house rules: Valibot schema + defaults
  src/game.ts                state, reducer, view
  src/bot.ts                 bots (optional)
  src/module.ts              defineGame({...}) puts everything together as a module
  test/                      unit tests + contract checks (checkGameModule)
  README.md                  short rules, files and how to test

apps/web/src/games/<id>/     screen half · Preact
  Table.tsx                  table screen
  rules.tsx                  table settings form + rules summary text
  index.tsx                  defineClientGame({...})
```

Register the game:

- `packages/games/src/registry.ts` → `GAMES` (the rules half, used by both the server and the web app)
- `apps/web/src/games/index.ts` → `SCREENS` (the screen half)

A game shows up in the house once both halves are in place.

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

- **The game module** knows only the rules. It takes a state and an action, and returns a new state or a rejection. It returns the view each person is allowed to see. It says what a bot will play.
- **The table host** (`apps/worker/src/table-do.ts`) does everything that has side effects, for every game:
  - player identity from the session, and checking messages against the game's schema
  - rate limits, alarms for timers and bots, and sending each person their own view
  - chips: buy-in into escrow, refunds when a player stands up, and recording round results in the league (chip games only)
  - keeping round history for replay, reporting the table to the house, applying rule changes from the house owner, and closing the table
- **The house** (SpaceDO + the web app) looks after the table list, table names and permissions. It picks the game screen from the table id (`pok-1` → Pok Deng).

## How one message travels

1. A player marks a cell in XO. The screen sends `{ v: 1, t: 'mark', cell: 4 }`.
2. The Worker checks the session and house membership, then passes the WebSocket on to the TableDO named `<house>:xo-1`.
3. The TableDO checks the message with `tableMessageSchema(xo.messages)` (the shared messages + the game's own messages).
4. The TableDO calls `xo.apply(state, { t: 'mark', cell: 4, id: <uid from the session> }, { rng, now })`.
5. If the action is valid, the TableDO stores the state, sends `xo.view(state, uid)` to everyone, reports the table to the house, and sets an alarm for a bot or for the timer.
6. If the action is not valid, the TableDO sends `{ t: 'error', code, message }` back to that one player only.

## Installed games

| id        | prefix | Name                    | Economy | Tables per house | Opened in new houses | Package                                                                                         |
| --------- | ------ | ----------------------- | ------- | ---------------- | -------------------- | ----------------------------------------------------------------------------------------------- |
| `pokdeng` | `pok`  | ป๊อกเด้ง (Pok Deng)       | chips   | 4                | ✓                    | [`packages/game-pokdeng`](../../packages/game-pokdeng)                                          |
| `dummy`   | `dum`  | ดัมมี่ (Dummy)             | points  | 2                | ✓                    | [`packages/game-dummy`](../../packages/game-dummy)                                              |
| `xo`      | `xo`   | โอเอ็กซ์ (XO)             | points  | 8                |                      | [`packages/game-xo`](../../packages/game-xo) (the example game)                                 |
| `hos`     | `hos`  | หมากฮอส (Thai checkers) | points  | 8                |                      | [`packages/game-hos`](../../packages/game-hos) · shares the XO yard                             |
| `chess`   | `chs`  | หมากรุกสากล (chess)      | points  | 8                |                      | [`packages/game-chess`](../../packages/game-chess) · shares the XO yard                         |
| `makruk`  | `mkr`  | หมากรุกไทย (Thai chess)  | points  | 8                |                      | [`packages/game-makruk`](../../packages/game-makruk) · shares the XO yard                       |
| `spy`     | `spy`  | หาสายลับ (find the spy)  | points  | 4                |                      | [`packages/game-spy`](../../packages/game-spy) · party game for 3–8 players, no spot on the map |

Related packages:

- [`packages/game-sdk`](../../packages/game-sdk): the `GameModule` contract, the table's shared messages, cards, RNG, commit–reveal, and the contract checks
- [`packages/games`](../../packages/games): the game registry + every game's exports in one place + draw & guess (a house game, not a table game)

## Not supported yet

- Games where players do not sit in seats (such as draw & guess, which the whole house plays) still live in SpaceDO and do not use this system.
- Loading plugins from outside at runtime. A game must live in the repo (or be an npm package), and the app must be rebuilt, because game code runs on the server and must go through review.
- Spots on the map. Table sets (one piece of furniture with the board and the seats, placed with "แต่งบ้าน" (Decorate)) exist only for XO, Thai checkers, chess, Thai chess (`apps/web/src/art/board-set.ts`) and find the spy (`spy-set.ts`). A new game must use a zone that already exists in `art.js`, or add its own set (the picture on the table and where the seats are). Without either, players join it only from the table list in the side panel.
- Round history (replay) and the league are only available for games that provide `finished()` (currently Pok Deng).
