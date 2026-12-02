# Create a new game, step by step

ภาษาไทย: [`creating-a-game.md`](creating-a-game.md)

> The example used throughout this page is **XO** ([`packages/game-xo`](../../packages/game-xo) + [`apps/web/src/games/xo`](../../apps/web/src/games/xo)), which was written to serve as a template. Reading all of it takes 15 minutes at most.

## 0. Decide before you write

- **Name**: the `id` (e.g. `checkers`) and the table `prefix` (e.g. `chk`) cannot change after the game reaches production.
- **Chips or points**: games of luck and wagering (such as betting card games) use chips, which have no money value. Games of skill and board games use points.
- **Hidden information**: are there face-down cards or a deck? If so, think through who sees what, and when (see `viewPok`, `viewDummy`).
- **Randomness**: if you shuffle cards, use `shuffle(freshDeck(), ctx.rng)`, and consider commit–reveal (`commitDeck`, `verifyDeal`) so people can check that the deal is fair.
- **House rules**: where houses play differently, make it a field in the house rules, with the default that most people play. If it is a Thai game with several schools of rules, research the rules and record your sources in `docs/design/games/<id>.md`, as was done for Pok Deng and Dummy.

## 1. Create the rules package

```bash
cp -r packages/game-xo packages/game-checkers
# edit package.json: "name": "@tangwong/game-checkers", description
pnpm install
```

The package depends only on `@tangwong/game-sdk` and `valibot`. It must not depend on `apps/*` or `@tangwong/protocol`.

## 2. House rules (`src/rules.ts`)

```ts
export const CheckersRulesSchema = v.object({
  turnSeconds: v.optional(intIn(10, 120), 30),
  /** Capturing is compulsory */
  mustCapture: v.optional(v.boolean(), true),
});
```

- Every field must have a default and a range that is narrow enough.
- Values must be numbers, booleans or short strings only (see [module-contract.en.md](module-contract.en.md#house-rules)).

## 3. State, reducer and view (`src/game.ts`)

Start from `createXo`, `applyXo` and `viewXo`, then change them to the rules of your game:

- `state` has `rules`, `next` (rules waiting for the round to end), `phase`, `round`, `seats`, `deadline` and the game's own data.
- `applyXo` is a `switch (a.t)` that covers all 5 core actions (`sit`, `leave`, `start`, `rules`, `timeout`) + the game's own actions + a `default` that rejects.
- Every player action checks: is the player seated, is it their turn, and does the data follow the rules? If not, it returns `reject(code, 'ข้อความไทย')` with a message in Thai.
- When a round ends, if there is a `next`, switch to the new rules (`endGame` in XO).
- `view` adds `you` (the viewer's seat) and removes hidden information.

## 4. Bots (`src/bot.ts`): optional, but recommended

- `step(state, ctx)` returns the action of the bot whose turn it is, or `null`.
- There are 3 levels, set by `seat.bot`: `easy`, `bold` and `hard`. Make them different enough that people can feel it.
- Use only `ctx.rng` for randomness · bots must be fast (a DO has limited CPU time): XO skips minimax when the board is empty.

## 5. Put it together as a module (`src/module.ts`)

```ts
export const CHECKERS_MESSAGES = [v.object({ t: v.literal('move'), from: intIn(0, 63), to: intIn(0, 63) })] as const;
export type CheckersMessage = MessageOf<typeof CHECKERS_MESSAGES>;

export const checkers = defineGame<CheckersState, CheckersAction, CheckersView, CheckersRules>({
  id: 'checkers',
  prefix: 'chk',
  name: 'หมากฮอส',
  maxTables: 2,
  economy: 'points',
  rules: { schema: CheckersRulesSchema, defaults: CHECKERS_DEFAULTS },
  messages: CHECKERS_MESSAGES,
  setup: createCheckers,
  restore: restoreCheckers,
  apply: applyCheckers,
  view: viewCheckers,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'play',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  bot: { step: checkersBotStep },
});
```

## 6. Tests (see [testing.en.md](testing.en.md))

At a minimum:

```ts
it('follows the module contract', () => {
  checkGameModule(checkers, { rounds: 3, otherRules: parseCheckersRules({ turnSeconds: 60 }) });
});
```

Add unit tests for each rule. Then `pnpm --filter @tangwong/game-checkers test` must pass with 90% coverage.

## 7. Register the game on the server side

```ts
// packages/games/src/registry.ts
export const GAMES = [pokdeng, dummy, xo, checkers];
```

```ts
// packages/games/src/index.ts
export * from '@tangwong/game-checkers';
```

Also add `"@tangwong/game-checkers": "workspace:*"` to `packages/games/package.json`. That is all: the server now accepts the tables `chk-1`, `chk-2`. You do not need to add a Durable Object or a migration (new games use the `TABLE` binding).

## 8. The screen half (`apps/web/src/games/<id>/`)

See [ui-kit.en.md](ui-kit.en.md) for the details.

- `rules.tsx`: `lines(rules)`, `summary(rules)` and the settings form (use `Seg`, `Stepper` and `Toggle` from the kit)
- `Table.tsx`: the table screen; it uses `useTableConnection`, `TableHeader` and `useRulesNotice`
- `index.tsx`: `defineClientGame({ id, spot, emptyText, Table, rules })`
- Register the screen in `apps/web/src/games/index.ts` (`SCREENS`)

## 9. A spot on the map (optional)

`spot.act` is a zone in `apps/web/src/art/art.js` (`ZONES`) where players can walk up and tap to sit. XO uses `checkers` (the checkers yard). If no zone fits, set `spot: null`, and players join from the table list in the side panel.

## 10. Checklist before you open a PR

- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass (coverage of the game package ≥ 90%)
- [ ] `checkGameModule` passes, with `secrets` if the game has hidden information, and with `otherRules`
- [ ] A worker test plays one full round over WebSocket (copy `apps/worker/test/xo.test.ts`)
- [ ] At least 1 e2e test: open a table from "จัดวง" (Manage tables), join it and play to the end (copy `apps/web/e2e/xo.spec.ts`). It passes on both Chrome and WebKit.
- [ ] The table screen has no horizontal scroll on a phone (390 px) and works in both day and night mode
- [ ] `packages/game-<id>/README.md` gives the short rules, the files and how to test
- [ ] Add a row to the "Installed games" table in [README.en.md](README.en.md) (and in the Thai [README.md](README.md)), and write an entry in `DEVLOG.md`
- [ ] All text that players see is in Thai. Nothing mentions real money, and chips have no value.

## Removing a game

You can remove a game from `GAMES` and `SCREENS` at any time. The tables of that game that houses have open disappear from the list (the data stays in the Durable Object) · if it is a chip game and players are still seated, close the tables from "จัดวง" first, so their chips are refunded.
