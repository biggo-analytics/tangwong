# Testing a game

ภาษาไทย: [`testing.md`](testing.md)

A game is tested in 4 layers, from the fastest and most detailed to the slowest and broadest. CI (`.github/workflows`) runs every layer on every push.

| Layer                 | Where                                    | What it tests                                                                                          | Run                                         |
| --------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| 1. Rules (unit)       | `packages/game-<id>/test/*.test.ts`      | Every rule, every rejection, bots, property tests                                                      | `pnpm --filter @tangwong/game-<id> test`    |
| 2. Module contract    | `packages/game-<id>/test/module.test.ts` | `checkGameModule`: plays many real rounds with bots and checks the hard rules at every step            | (runs with layer 1)                         |
| 3. Server             | `apps/worker/test/<id>.test.ts`          | Opens a table through the API and plays over WebSocket in real `workerd`: alarms, chips, table reports | `pnpm --filter @tangwong/worker test`       |
| 4. Whole system (e2e) | `apps/web/e2e/<id>.spec.ts`              | Real people in a browser: set up a table, join it and play to the end, on Chrome and WebKit            | `pnpm e2e` (or `pnpm e2e --project=chrome`) |

Before you push: `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e`

## 1. Unit tests for the rules

- Write them in the language of the rules: `it('a full board with no line is a draw')`, not `it('test 3')`.
- Build the state you need directly, instead of playing at random until you reach it (`rig()` in dummy.test, `craft()` in Pok Deng's game.test).
- Use `seededRng(n)` for randomness, so the result is the same every time · for time, use a `now` variable that you move forward yourself.
- Every rejection must have at least one test, and the test checks the `code`, not the message.
- Use property tests (`fast-check`) for things that must always be true: none of the 52 cards go missing, the total of the chips stays the same, the expert XO bot never loses.
- Coverage of a game package: ≥ 90% lines/functions/statements and ≥ 85% branches (`vitest.config.ts`).

## 2. The contract checks, `checkGameModule`

```ts
import { checkGameModule } from '@tangwong/game-sdk/testing';

it('follows the module contract', () => {
  const report = checkGameModule(pokdeng, {
    players: 4, // how many bots (default: every seat, at most 4)
    rounds: 4, // how many rounds to play to the end
    seed: 3,
    secrets, // text that the viewer must not see at that moment
    otherRules: parseRules({ minBet: 5, maxBet: 100 }), // changed mid-round; must wait for the round to end
  });
  expect(report.finished).toBeGreaterThanOrEqual(4);
});
```

The checks play through the core actions in the same way as the host, and check at every step that:

- the `id`, `prefix` and `maxTables` have the right format, and the game's messages are unique and do not override the shared messages · chip games have `buyIn`
- the default rules pass the game's own schema and `check`
- a new table is empty and not live · invalid moves (standing up without being seated, sitting in a seat that does not exist, an unknown action) are rejected and do not throw an error · nobody can sit down twice
- the state can be saved and loaded back (`restore`) unchanged
- views contain no secrets (`secrets`) · chip games: the total of the chips on the table stays the same · points games: every seat has chips = 0
- rounds never go backwards · `finished()` never repeats a key, and its results are integers · the deadline is a number or null
- during play there is always a bot to play or a deadline (the game never gets stuck)
- rules changed mid-round are not used yet, are shown in `next`, and are applied when the round ends
- everyone can stand up between rounds
- two runs with the same seed give the same result (this catches a stray `Math.random`/`Date.now`)

The checks have their own tests, which build a module that is broken in one way at a time, in [`packages/game-sdk/test/testing.test.ts`](../../packages/game-sdk/test/testing.test.ts).

## 3. Worker test (through the real table host)

Copy [`apps/worker/test/xo.test.ts`](../../apps/worker/test/xo.test.ts) and change the game. The tests run in `workerd` through `@cloudflare/vitest-pool-workers`, so you get real Durable Objects, SQLite and alarms.

- Open a table with `POST /api/houses/:id/tables { game, name, rules }`, then connect with `connect<TableServerMsg<View>>(…/tables/<prefix>-1/ws)`.
- See the full state with `stub().debugState()` (tests only) · wake the alarm (bots, timeouts) with `runDurableObjectAlarm(stub())`.
- Check: a message that fails the schema gets `bad_message`; the chips (or that chips are not touched) in `/bank`; the table report in the house's `tables`; `/rounds` (only for games that have `finished`).
- Chip games: check that `bank().audit()` returns `{ sum: 0, negatives: 0 }` after playing and after standing up.

## 4. End-to-end (Playwright)

Copy [`apps/web/e2e/xo.spec.ts`](../../apps/web/e2e/xo.spec.ts):

- Find elements by what the player sees: `getByRole('button', { name: 'เพิ่มวงโอเอ็กซ์' })` ("Add XO table"), the region `วงโอเอ็กซ์` ("XO table"). Avoid CSS selectors where you can.
- Collect the page's errors and check that there are none (`person(ctx, errors)`).
- Play against bots until at least one round ends, and check the result that the player sees.
- WebKit on CI is very slow. Do not rely on exact timing. Use `expect(...).toContainText(..)`, which waits on its own, and avoid buttons that time out quickly.
- Every test calls `closePeople` when it ends (`test.afterEach(closePeople)`). Otherwise old pages stay open and slow WebKit down.
- Games with a busy screen should also have a phone test (see "fits a phone screen" in `tables.spec.ts`): no horizontal scroll.

## Production smoke test

After a deploy that adds a new game, check it on production with a script that creates a test house named "…(ลบได้)" ("…(OK to delete)"). **Always delete the house in `finally`**, and save the cookie to a file in case you need to delete the house later (a lesson from the orphaned house in DEVLOG).
