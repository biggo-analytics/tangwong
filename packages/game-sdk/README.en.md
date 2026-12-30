# @tangwong/game-sdk

> [ภาษาไทย](README.md) · English

The contract and tools for writing TangWong game modules. The overview of the game system is in [`docs/games`](../../docs/games/README.en.md), and the details of the contract are in [`docs/games/module-contract.en.md`](../../docs/games/module-contract.en.md).

This package has no DOM and no I/O, and depends only on `valibot`, so it works both on the Worker and in the browser. It has two entry points:

- `@tangwong/game-sdk` (`src/index.ts`): everything in the table below except `src/testing.ts`
- `@tangwong/game-sdk/testing` (`src/testing.ts`): the contract check, for tests only

| File                 | Exports                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/module.ts`      | `GameModule`, `defineGame`, `AnyGameModule`, `CoreAction`, `GameCtx`, `Result`, `Reject`, `reject`, `accept`, `RulesShape`, `BotStyle`, `SeatSummary`, `TableStatus`, `FinishedRound`, `MessageSchema`                                                                                                                                                                                                                |
| `src/messages.ts`    | The table's shared messages (`CORE_MESSAGES`, `CORE_TYPES`, `CoreMessage`), `tableMessageSchema`, `TABLE_PROTOCOL`, `MessageOf`, `intIn`, `shortText`, `SeatSchema`, `CardCodeSchema`, `cardList`, `BOT_STYLES`, `BotStyleSchema`, `THROW_ITEMS`, `ThrowItemSchema`, `TABLE_CHAT_MAX` and `CLAIM_AFTER_MS` (5 minutes: how long another seated person must have had no connection before the host accepts `claimWin`) |
| `src/table-rules.ts` | The table rules the host keeps for every game: `TableRulesSchema`, `TABLE_RULE_DEFAULTS`, `TABLE_RULE_KEYS` (currently only `bots`), `splitRules`, `botsAllowed`                                                                                                                                                                                                                                                      |
| `src/cards.ts`       | The 52-card deck (`Card`, `freshDeck`, `code`, `parseCode`, `isRed`, `RANK_LABELS`, `SUIT_CODES`, `SUIT_NAMES_TH`), shuffling and cutting (`shuffle`, `cutDeck`, `deckString`), and commit–reveal (`commitDeck`, `verifyDeal`, `DealProof`)                                                                                                                                                                           |
| `src/rng.ts`         | `Rng`, `cryptoRng` (for the server), `seededRng` (mulberry32, for tests) and `randomHex`                                                                                                                                                                                                                                                                                                                              |
| `src/sha256.ts`      | `sha256Hex`: synchronous SHA-256 that works on the server and in the browser                                                                                                                                                                                                                                                                                                                                          |
| `src/restart.ts`     | `restartState(game, state, ctx)`: a new game under the rules that apply next, with everyone, bots too, back in the same seat with the chips they hold. `TableDO` uses it when the whole table agrees to **เริ่มใหม่** (start over)                                                                                                                                                                                       |
| `src/testing.ts`     | `checkGameModule`, `CheckOptions`, `CheckReport` and `stableJson` (import from `@tangwong/game-sdk/testing`)                                                                                                                                                                                                                                                                                                          |

## Worker bots

`bot.step(state, ctx)` supplies the reference action. The optional `bot.due(state)` lets the host check whether an action is possible before running a search. For playable states it must agree with `step(state, ctx) !== null` for every seed. The [Worker adapter](../../apps/worker/src/games-rust.ts) supplies the Wasm implementation separately. `checkGameModule` exercises the shared module. [Worker tests](../../docs/games/testing.en.md) compare actions, random draws and scheduling.

## Tests

```bash
pnpm --filter @tangwong/game-sdk test
```

| Test file                  | What it tests                                                      |
| -------------------------- | ------------------------------------------------------------------ |
| `test/cards.test.ts`       | The deck, shuffling, cutting, commit–reveal and the RNG            |
| `test/sha256.test.ts`      | SHA-256 against published test vectors and against WebCrypto       |
| `test/table-rules.test.ts` | The host's rule defaults, and splitting them from the game's rules |
| `test/testing.test.ts`     | The contract check, by building broken modules one fault at a time |

`restartState` needs real game modules, so its test is [`packages/games/test/restart.test.ts`](../games/test/restart.test.ts), which runs against every installed game.

The test command measures coverage with v8 and fails if coverage is below the thresholds in [`vitest.config.ts`](vitest.config.ts) (currently 90% for lines, functions and statements, and 85% for branches).
