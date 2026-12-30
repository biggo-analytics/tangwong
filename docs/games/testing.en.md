# Testing a game

> [ภาษาไทย](testing.md) · English

[GitHub Actions](../../.github/workflows/ci.yml) runs the game checks on pull requests, in the merge queue and on `main`. The 16 Playwright shards run alongside `check` and `Rust, Wasm and real-time parity`. All must pass for `e2e` to succeed. See [project testing](../testing.en.md) for the release gates.

| Layer               | Where                                                                              | What it tests                                                                                                           | Command                                   |
| ------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1. Rules (unit)     | `packages/game-<id>/test/*.test.ts`                                                | every rule, every rejection, the bots, and property tests                                                               | `pnpm --filter @tangwong/game-<id> test`  |
| 2. Module contract  | the game package's test file (Pok Deng and Dummy keep it in `test/module.test.ts`) | `checkGameModule`: plays several rounds with bots and checks the hard rules at every step                               | runs with layer 1                         |
| 3. Server           | `apps/worker/test/<id>.test.ts`                                                    | opens a table through the API, plays over the WebSocket in a real `workerd`, and checks alarms, chips and table reports | `pnpm --filter @tangwong/worker test`     |
| 4. End to end (e2e) | `apps/web/e2e/<id>.spec.ts`                                                        | a real user in a browser: sets up a table, joins it and plays to the end, on Chrome and WebKit                          | `pnpm e2e` or `pnpm e2e --project=chrome` |

## Rust and Wasm checks

The `kernels` job builds the release module with `pnpm run wasm:build`, then runs rustfmt, native tests and Clippy with `pnpm run wasm:test`. The Worker suite runs the compiled module inside `workerd`. The commands above help reproduce individual failures. The Worker test script and the root `pnpm e2e` command build Wasm automatically. Direct Vitest runs in the Worker need a fresh Wasm build.

- [Bot parity](../../apps/worker/test/games-rust.test.ts) compares actions and the exact sequence of random draw bounds against the shared module. Cover first and last moves, ties, timeouts, hidden information and restored states. Check that `apply` accepts the bot's action even when both implementations agree. Dummy's four-player regression distinguishes a permitted first meld from a prohibited early layoff.
- [Rules parity](../../apps/worker/test/gameplay-rust.test.ts) plays both the shared module and the server version and compares the results: every legal move from a set of chess and Makruk positions, Dummy melds, lay-offs, knocks and scores, every two- and three-card Pok Deng hand, and whole games of stumps. [End rules](../../apps/worker/test/rules-rust.test.ts) does the same for the end of a chess or Makruk board and for Dummy discard penalties.
- [Thai checkers](../../apps/worker/test/hos.test.ts) also compares ordered capture paths, promotions, views and seeded games. [Makruk](../../apps/worker/test/makruk.test.ts) checks alarms on restored positions without legal moves in the full Worker suite.
- [The Dummy hint](../../apps/web/test/dummy-hint.test.ts) compares the browser module with the shared `findKnock`.
- Timing runs separately in Node. [One file](../../apps/worker/scripts/benchmark.test.ts) measures a hard checkers turn and movement decoding plus relay encoding, and [another](../../apps/worker/scripts/gameplay.benchmark.test.ts) the rules of the other games. Both include adapter work. Correctness comes from the parity tests. A runner's timing does not predict production latency.

Worker and game tests do not require the licensed images. Fork pull requests use [placeholders](../art.en.md) for web and browser tests.

## 1. Unit tests of the rules

- Name tests in the language of the rules, for example `it('a full board with no line is a draw')`, not `it('test 3')`.
- Build the state or the deck you need directly, instead of playing at random until you get there. Examples are `rig()` in `packages/game-dummy/test/dummy.test.ts` and `craft()` in `packages/game-pokdeng/test/game.test.ts`, which stacks the deck.
- Use `seededRng(n)` for randomness so that the result is the same every time, and a `now` variable that you move yourself instead of the real time.
- Every rejection needs at least one test. Check the `code`, not the message.
- Use property tests (`fast-check`) for things that must always be true, for example that chips are conserved and views never leak secrets in Pok Deng (`packages/game-pokdeng/test/property.test.ts`), and that XO's `hard` bot never loses (`packages/game-xo/test/xo.test.ts`).
- `pnpm --filter @tangwong/game-<id> test` also measures coverage with v8, and fails if coverage is below the thresholds in the package's `vitest.config.ts`. Every game package currently sets lines, functions and statements to 90% and branches to 85%.

## 2. The contract check `checkGameModule`

```ts
import { checkGameModule } from '@tangwong/game-sdk/testing';

it('follows the module contract with bots', () => {
  const r = checkGameModule(pokdeng, {
    players: 4, // bots to seat (default: every seat, at most 4)
    rounds: 4, // rounds to play to the end (default 3)
    seed: 3, // default 7
    secrets, // text the viewer must not see at that moment
  });
  expect(r.finished).toBeGreaterThanOrEqual(4);
});

it('waits for the round to end before new rules apply', () => {
  checkGameModule(pokdeng, { players: 3, rounds: 2, seed: 11, otherRules: parseRules({ minBet: 5, maxBet: 100 }) });
});
```

The other options are `rules` (the rules to play under, by default the module's `defaults`) and `maxSteps` (give up after this many actions, default 3000). The real example is in `packages/game-pokdeng/test/module.test.ts`.

The check plays through the same core actions as the host, and checks that:

- `id`, `prefix`, `name` and `maxTables` have the right format, the game's own messages are unique and do not reuse a shared message name, chip games define `buyIn`, and no rule uses a name from `TABLE_RULE_KEYS`.
- The rules it plays under pass the module's own `schema` and `check`.
- A new table is at round 0, not live, with nobody seated.
- Wrong actions are rejected without throwing: leaving or starting without a seat, sitting on seat -1 or past the last seat, `timeout` with no deadline, and an unknown action. The same player cannot sit twice.
- After every step, the state survives save and load through `restore`, and no one's view contains text from `secrets`.
- In chip games, the total of the chips at the table stays the same. Points games report `chips: 0` on every seat.
- The round never goes back, `finished()` never returns the same key twice and its results are whole numbers, and the deadline is a number or null.
- While a round is live, a bot is due or there is a deadline. Otherwise the game is stuck.
- Rules changed in the middle of a round (`otherRules`) are not used yet, are shown in `next`, are applied when the round ends, and `next` goes back to null.
- Everyone can leave their seat between rounds.
- Two runs with the same seed give the same result. This catches `Math.random` or `Date.now` inside the module.

The check has its own tests, which build broken modules one fault at a time, in [`packages/game-sdk/test/testing.test.ts`](../../packages/game-sdk/test/testing.test.ts).

## 3. Worker tests (through the real table host)

Copy [`apps/worker/test/xo.test.ts`](../../apps/worker/test/xo.test.ts) and change the game. The tests run in `workerd` through `@cloudflare/vitest-plugin`, so they get real Durable Objects, SQLite and alarms. The helpers are in `apps/worker/test/helpers.ts`.

- Open a table with `POST /api/houses/:id/tables` and the body `{ game, name, rules }`, then connect with `connect<TableServerMsg<View>>('/api/houses/<id>/tables/<prefix>-1/ws', cookie)`.
- `newHouse(cookie)` makes a house with the oldest map (v1). Its game sets have already opened some tables, such as `xo-1`. Use `clearLegacy(house)` and close that table first if the test needs to start from no table (see `xo.test.ts`). `newHouse(cookie, name, 'v3')` makes a house like the ones people create today, without game sets.
- Read the full state with `stub().debugState()` (tests only), and fire the alarm for a bot or a timeout with `runDurableObjectAlarm(stub())`.
- Check that a message that fails the schema gets `bad_message`, that the chips at `/api/houses/:id/bank` change as they should (points games must not change them), the table report in the house's `tables` message, and `/rounds` (404 for a game without `finished`).
- In chip games, check that `bank().audit()` gives `{ sum: 0, negatives: 0 }` after playing and after standing up (see `apps/worker/test/table.test.ts`).

What the host does for every game is already tested, so a new game does not need to repeat it: starting over (`table-reset.test.ts`, `table-reset-vote.test.ts`), bots per table and people who watch (`table-bots.test.ts`), the table chat (`table-chat.test.ts`) and claiming a win (`hos.test.ts`, `stumps.test.ts`). `packages/games/test/restart.test.ts` runs starting over on every installed module.

Worker coverage is measured with istanbul, with thresholds in `apps/worker/vitest.config.ts`.

## 4. End to end (Playwright)

Copy [`apps/web/e2e/xo.spec.ts`](../../apps/web/e2e/xo.spec.ts). This layer needs the art, because Playwright builds the web app before it starts.

- Find elements by what the player sees, such as `getByRole('button', { name: 'เพิ่มวงโอเอ็กซ์' })` and the region `วงโอเอ็กซ์`. Avoid CSS selectors when you can.
- Collect the page's errors and check that there are none (`person(ctx, errors)` in `apps/web/e2e/helpers.ts`).
- Play at least one round to the end against a bot, and check the result that the player sees.
- WebKit on CI is very slow. Do not rely on exact timings. Use `expect(...).toContainText(...)`, which waits on its own, and avoid buttons that time out quickly.
- Every file calls `test.afterEach(closePeople)` to close old pages. Otherwise old pages pile up until WebKit slows down.
- A game with a complex screen should have a phone-size test that checks there is no horizontal scrolling. Examples are "the table editor fits a phone screen" in `tables.spec.ts`, "card tables fit a phone" in `mobile.spec.ts`, and the `scrollWidth` checks in `makruk.spec.ts` and `spy.spec.ts`. `table-responsive.spec.ts` turns a small phone in the middle of a game.

## After a deploy

After every deploy of `main`, CI runs [`scripts/smoke.mjs`](../../scripts/smoke.mjs) against production. The script sends only GET requests and does not play games, so it does not check a new game directly.

If a maintainer wants to try a new game on production by hand, create a test house whose name says it can be deleted, such as "…(ลบได้)", and delete it as soon as you are done. In a script, always delete it in `finally`, and keep the cookie in a file in case you need to delete the house later. A leftover house can be deleted with `pnpm admin delete <id> --yes`.
