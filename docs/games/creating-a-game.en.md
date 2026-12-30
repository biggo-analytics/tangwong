# Creating a new game, step by step

> [ภาษาไทย](creating-a-game.md) · English

This page starts from a copy of **XO** ([`packages/game-xo`](../../packages/game-xo) and [`apps/web/src/games/xo`](../../apps/web/src/games/xo)), which was written to be the template. The code examples on this page use a made-up game called **Gomoku** (`gomoku`, prefix `gmk`). It does not exist in the repository, so its names do not clash with an installed game. Replace `gomoku` with your game's id.

## 0. Before you start

- **Open an issue first.** A new game is a large change. Open an issue with the "เสนอเกมใหม่" (propose a new game) form (`.github/ISSUE_TEMPLATE/game.yml`) to agree on the rules and the scope first ([`CONTRIBUTING.en.md`](../../CONTRIBUTING.en.md)). The project does not accept gambling games, such as Hi-Lo, Tua, Fish-Prawn-Crab, baccarat and slots, and does not use casino vocabulary on screen.
- **Choose the `id` and the `prefix`.** Neither can change once the game is in production. The `id` is 2–16 lowercase letters or digits and starts with a letter. The `prefix` is 2–5 lowercase letters and must not clash with the prefixes in use: `pok`, `dum`, `xo`, `hos`, `chs`, `mkr`, `spy` and `stp`.
- **Chips or points.** A game whose rules have players put down chips every round, such as Pok Deng, uses the house's chips, which have no money value. Skill games and board games use points.
- **Hidden information.** If there are face-down cards or a deck, decide who sees what and when (see `viewPok` in `packages/game-pokdeng/src/game.ts` and `viewDummy` in `packages/game-dummy/src/game.ts`).
- **Randomness.** If you shuffle cards, use `shuffle(freshDeck(), ctx.rng)`, and consider commit–reveal (`commitDeck`, `verifyDeal`) so that players can check fairness.
- **House rules.** Points where houses play differently become house rules fields, with the default that most people play. For a Thai game with several schools of rules, research the rules and record your sources in `docs/design/games/<id>.md`, as was done for [Pok Deng](../design/games/pokdeng.md), [Dummy](../design/games/dummy.md) and [Thai chess](../design/games/makruk.md).

## 1. Create the rules package

```bash
cp -r packages/game-xo packages/game-gomoku
rm -rf packages/game-gomoku/node_modules packages/game-gomoku/coverage
mv packages/game-gomoku/test/xo.test.ts packages/game-gomoku/test/gomoku.test.ts
```

Then edit these files:

- `package.json`: change `"name"` to `"@tangwong/game-gomoku"` and write a new `"description"`.
- `README.md`: write the short rules, the files and how to test the new game.
- Every file in `src/` and `test/`: rename everything exported, for example `xo` to `gomoku`, `XoState` to `GomokuState`, and `XO_DEFAULTS` to `GOMOKU_DEFAULTS`. The reason is that `packages/games/src/index.ts` uses `export *` for every game. If two games export the same name, the typecheck fails.

After editing `package.json`, run `pnpm install` so that pnpm knows the new package.

The package may depend only on `@tangwong/game-sdk` and `valibot`. It must not depend on `apps/*` or `@tangwong/protocol`. The copied `vitest.config.ts` already has the coverage thresholds (see [testing.en.md](testing.en.md)).

## 2. House rules (`src/rules.ts`)

```ts
import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

export const GomokuRulesSchema = v.object({
  /** Games a player must win to take the match. */
  target: v.optional(intIn(1, 5), 2),
  /** Seconds per move before the table moves for you. */
  turnSeconds: v.optional(intIn(10, 120), 30),
  /** Exactly five in a row wins (six or more does not count). */
  exactFive: v.optional(v.boolean(), false),
});
export type GomokuRules = v.InferOutput<typeof GomokuRulesSchema>;
export const parseGomokuRules = (input: unknown): GomokuRules => v.parse(GomokuRulesSchema, input ?? {});
export function safeGomokuRules(input: unknown): GomokuRules | null {
  const r = v.safeParse(GomokuRulesSchema, input);
  return r.success ? r.output : null;
}
export const GOMOKU_DEFAULTS: GomokuRules = parseGomokuRules({});
```

- Every field needs a default and a range that is narrow enough.
- Values must be numbers, booleans or short strings only (see [module-contract.en.md](module-contract.en.md#house-rules)).
- Do not use the name of a host rule (`TABLE_RULE_KEYS`, currently `bots`).

## 3. State, reducer and view (`src/game.ts`)

Start from `createXo`, `restoreXo`, `applyXo` and `viewXo`, and change them to your game's rules.

- The state has `rules`, `next` (rules waiting for the round to end), `phase`, `round`, `seats`, `deadline` and the game's own data.
- The reducer is a `switch (a.t)` that covers the five core actions (`sit`, `leave`, `start`, `rules`, `timeout`), the game's actions, and a `default` case that rejects with `unknown_action`.
- Every player action must check whether the player is seated, whether it is their turn, and whether the data follows the rules. If not, return `reject(code, 'a Thai message')`.
- When a round ends and `next` is set, apply the new rules (see `endGame` in `packages/game-xo/src/game.ts`).
- `timeout` plays for the player whose time ran out. XO marks the first free cell. If the rules offer no time limit, the reducer also needs `resign` (see [module-contract.en.md](module-contract.en.md#when-a-person-has-gone-from-an-untimed-table-resign)).
- `view` includes `you` (the viewer's seat) and `seats`, and leaves out hidden information.

## 4. Bots (`src/bot.ts`)

Bots are optional, but a game should have them.

- `step(state, ctx)` returns the action of the bot whose turn it is, or `null`.
- There are three levels, from `seat.bot`: `easy`, `bold` and `hard`. Players should feel the difference (the XO screen labels them "มือใหม่" (beginner), "ใจถึง" (bold) and "เซียน" (expert)).
- Use only `ctx.rng` for randomness. Whether a bot is due must depend only on the state (hard rule 9 in [module-contract.en.md](module-contract.en.md)).
- Bots must be fast, because a Durable Object has limited CPU time. For example, XO's `hard` bot plays the centre at once on an empty board instead of searching the whole tree.

## 5. Put it together as a module (`src/module.ts`)

```ts
import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { gomokuBotStep } from './bot';
import {
  applyGomoku,
  createGomoku,
  type GomokuAction,
  type GomokuState,
  type GomokuView,
  restoreGomoku,
  viewGomoku,
} from './game';
import { GOMOKU_DEFAULTS, type GomokuRules, GomokuRulesSchema } from './rules';

/** Place a stone on cell 0–224 (a 15 × 15 board, row by row). */
export const GOMOKU_MESSAGES = [v.object({ t: v.literal('place'), cell: intIn(0, 224) })] as const;
export type GomokuMessage = MessageOf<typeof GOMOKU_MESSAGES>;

export const gomokuInfo = {
  id: 'gomoku',
  prefix: 'gmk',
  name: 'โกโมกุ',
  maxTables: 4,
  economy: 'points',
  rules: { defaults: GOMOKU_DEFAULTS },
} as const;

export const gomoku = /* @__PURE__ */ defineGame<GomokuState, GomokuAction, GomokuView, GomokuRules>({
  ...gomokuInfo,
  rules: { ...gomokuInfo.rules, schema: GomokuRulesSchema },
  messages: GOMOKU_MESSAGES,
  setup: createGomoku,
  restore: restoreGomoku,
  apply: applyGomoku,
  view: viewGomoku,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'play',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  position: (s) => s.board.join(''),
  bot: { step: gomokuBotStep },
});
```

`position` is optional. Use it only for a board game that should let the house draw a small live board. A chip game must have `buyIn`, and may have `finished` for round history and the league (see [module-contract.en.md](module-contract.en.md)).

## 6. Tests

Change the copied `test/gomoku.test.ts` to test each rule of the new game. It must contain at least one contract check:

```ts
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, it } from 'vitest';
import { gomoku, parseGomokuRules } from '../src/index';

describe('โกโมกุ as a module', () => {
  it('follows the module contract', () => {
    checkGameModule(gomoku, { rounds: 3, otherRules: parseGomokuRules({ target: 3 }) });
  });
});
```

```bash
pnpm --filter @tangwong/game-gomoku test
```

This command also measures coverage, and fails if coverage is below the thresholds in `vitest.config.ts`. Each test layer is described in [testing.en.md](testing.en.md).

## 7. Register the rules half

Edit three files in `packages/games`:

```jsonc
// packages/games/package.json, in "dependencies"
"@tangwong/game-gomoku": "workspace:*"
```

```ts
// packages/games/src/index.ts
export * from '@tangwong/game-gomoku';
```

```ts
// packages/games/src/registry.ts
import { gomoku, gomokuInfo } from '@tangwong/game-gomoku';

export const GAMES: readonly AnyGameModule[] = [pokdeng, dummy, xo, hos, chess, makruk, spy, stumps, gomoku];
export const GAME_CATALOG: readonly GameInfo[] = [
  pokdengInfo,
  dummyInfo,
  xoInfo,
  hosInfo,
  chessInfo,
  makrukInfo,
  spyInfo,
  stumpsInfo,
  gomokuInfo,
];
```

Keep both lists in the same order. The web reads names, table limits and defaults from `GAME_CATALOG`. The Worker runs the full modules in `GAMES`.

Then run `pnpm install` again so that `@tangwong/games` links to the new package.

The registry test (`packages/games/test/registry.test.ts`) checks the list of every game's id and prefix. Add `['gomoku', 'gmk']` to that list too.

Registration makes `gmk-1` through `gmk-4` available to `POST /api/houses/:id/tables`. All use the existing `TABLE` binding. The prefix identifies the module, so adding this game needs no Durable Object migration.

### Connect the Worker bot

The registry supplies a pure TypeScript reference. [`rustGame`](../../apps/worker/src/games-rust.ts) returns an unknown module unchanged. The [Worker test](../../apps/worker/test/games-rust.test.ts) checks that every installed bot has a distinct server implementation. All current games have bots. For a human-only game, update this Worker test to check that both modules omit the bot. For a bot such as Gomoku, follow the XO path.

1. Add the bounded search to [`apps/worker/rust/src/games.rs`](../../apps/worker/rust/src/games.rs) or a submodule, with native tests for ties, edges, invalid input and the work limit. Give it only the information available to the bot.
2. Add a `gomoku` case to `rustGame`. Return a copy of the module with the bot replaced. Keep `ctx.rng` on the TypeScript side, preserving the number, bounds and order of draws. If computing a move is expensive, include a cheap `due` check. If the same calculation drives legal moves, pass it to both `apply` and `view` as chess does.
3. Compare the server adapter with the reference on identical seeds, including restored states, then pass each action through `apply`. Follow the [Wasm interface](../rust-wasm.en.md) and [test guide](testing.en.md). CI generates the binary and declarations from source.

## 8. The screen half (`apps/web/src/games/gomoku/`)

Create the folder as a copy of `apps/web/src/games/xo`. The details are in [ui-kit.en.md](ui-kit.en.md).

- `rules.tsx`: `lines(rules)`, `summary(rules)` and the settings form (use `Seg`, `Stepper` and `Toggle` from the kit)
- `Table.tsx`: the table screen, using `useTableConnection`, `TableHeader` and `useRulesNotice`
- `index.tsx`: `defineClientGame({ id: 'gomoku', spot: null, emptyText, Table: lazyTable(() => import('./Table').then((m) => m.GomokuTable)), rules })`
- Register it in `SCREENS` in `apps/web/src/games/index.ts`:

```ts
// apps/web/src/games/index.ts
import { gomokuScreen } from './gomoku';

export const SCREENS: readonly ClientGame[] = [
  pokdengScreen,
  dummyScreen,
  xoScreen,
  hosScreen,
  chessScreen,
  makrukScreen,
  spyScreen,
  stumpsScreen,
  gomokuScreen,
];
```

The game gallery lists the new game by itself. Give its card a text in `GAME_INFO` in `apps/web/src/ui/Games.tsx`, a short line in `taglines` in `apps/web/src/ui/GameGallery.tsx` and a cover drawn in code in `apps/web/src/ui/GameCover.tsx`. Without them the card shows only the name and a general picture.

`apps/web/test/game-forms.test.ts` checks the settings form of every installed screen: it must show the defaults, and the schema must accept each choice it offers.

Run `pnpm art --placeholders` to build and test without the private artwork. Use licensed art for visual review and deployment.

## 9. Reaching the table from the map (optional)

Players can always join from the game gallery (**เล่น → วงเกม**). Beyond that, there are three options:

1. **No spot on the map.** Use `spot: null`, as stumps does. This is the recommended choice for a new game.
2. **Share the XO lawn.** For a two-player board game, set `spot: null, shareSpot: 'checkers'` in its screen definition, as Thai checkers, chess and Makruk do. Players then choose the game from a small menu at that spot. Only older houses (map v1 and v2) have this lawn. A house created today has none ([ADR 0048](../adr/0048-houses-without-base.en.md)).
3. **A game set of its own.** Add the item id to `BOARD_SET_GAMES` in `packages/protocol/src/index.ts`, add the picture and the seat positions in `apps/web/src/art/` (for a two-player board game, start from `board-set.ts`), and add a catalog entry in `apps/web/src/art/decor.ts`. Set pictures use licensed art, so agree on this with a maintainer in the issue before you start.

A `spot` that is not null needs an `act` that matches a game area in `GAME_AREAS` in `apps/web/src/art/art.js`. Today there are only `sit-pok`, `sit-dummy` and `checkers`, which belong to existing games and to the maps of older houses.

## 10. Pull request checklist

- [ ] GitHub Actions passes `check` and `Rust, Wasm and real-time parity`, including the new bot and its reference tests.
- [ ] `pnpm --filter @tangwong/game-gomoku test` and `pnpm --filter @tangwong/games test` pass, including the coverage thresholds.
- [ ] `checkGameModule` passes, with `secrets` if the game has hidden information, and with `otherRules`.
- [ ] A worker test plays one round over the WebSocket (copy `apps/worker/test/xo.test.ts`), and `pnpm --filter @tangwong/worker test` passes.
- [ ] At least one e2e test opens a table from "จัดวง" (Manage tables), joins it and plays to the end (copy `apps/web/e2e/xo.spec.ts`), on both Chrome and WebKit. This step needs the art. If you do not have access to the art, say so in the pull request.
- [ ] The table screen has no horizontal scrolling on a 390 px wide screen, and works in both day and night mode.
- [ ] `packages/game-gomoku/README.md` describes the short rules, the files and how to test.
- [ ] A row is added to the "Installed games" table in [README.md](README.md) and [README.en.md](README.en.md).
- [ ] `apps/web/public/updates.json` has a new entry in Thai and English ([how to write one](../updates.en.md)). CI requires it for `feat/` and `fix/` branches.
- [ ] The pull request describes the change (`DEVLOG.md` is written by maintainers).
- [ ] Every text that players see is in Thai, never refers to real money, and does not use casino vocabulary.

## Removing a game

Once a game is removed from `GAMES`, `GAME_CATALOG` and `SCREENS`, its tables disappear from the house's table list, but their data stays in the Durable Objects (`tableConfs` in `apps/worker/src/space-do.ts`). For a chip game with players still seated, close the tables from "จัดวง" (Manage tables) before removing the game, so that the chips are refunded. If the game has a set on the map, remove its item from `BOARD_SET_GAMES` too.
