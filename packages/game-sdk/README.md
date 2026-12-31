# @tangwong/game-sdk

> ภาษาไทย · [English](README.en.md)

สัญญาและเครื่องมือสำหรับเขียนโมดูลเกมของตั้งวง ภาพรวมของระบบเกมอยู่ที่ [`docs/games`](../../docs/games/README.md) และรายละเอียดของสัญญาอยู่ที่ [`docs/games/module-contract.md`](../../docs/games/module-contract.md)

แพ็กเกจนี้ไม่มี DOM ไม่มี I/O และพึ่งเพียง `valibot` จึงใช้ได้ทั้งบน Worker และในเบราว์เซอร์ แพ็กเกจมี entry point สองจุด

- `@tangwong/game-sdk` (`src/index.ts`): ทุกอย่างในตารางด้านล่าง ยกเว้น `src/testing.ts`
- `@tangwong/game-sdk/testing` (`src/testing.ts`): ชุดตรวจสัญญา ใช้ในเทสเท่านั้น

| ไฟล์                  | สิ่งที่ export                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/module.ts`      | `GameModule`, `defineGame`, `AnyGameModule`, `CoreAction`, `GameCtx`, `Result`, `Reject`, `reject`, `accept`, `RulesShape`, `BotStyle`, `SeatSummary`, `TableStatus`, `FinishedRound`, `MessageSchema`                                                                                                                                                            |
| `src/messages.ts`    | ข้อความกลางของโต๊ะ (`CORE_MESSAGES`, `CORE_TYPES`, `CoreMessage`), `tableMessageSchema`, `TABLE_PROTOCOL`, `MessageOf`, `intIn`, `shortText`, `SeatSchema`, `CardCodeSchema`, `cardList`, `BOT_STYLES`, `BotStyleSchema`, `THROW_ITEMS`, `ThrowItemSchema`, `TABLE_CHAT_MAX` และ `CLAIM_AFTER_MS` (5 นาที ระยะเวลาที่คนอื่นในวงต้องขาดการเชื่อมต่อก่อนที่ host จะรับ `claimWin`) |
| `src/table-rules.ts` | กติกาของวงที่ host ดูแลให้ทุกเกม: `TableRulesSchema`, `TABLE_RULE_DEFAULTS`, `TABLE_RULE_KEYS` (ปัจจุบันมีเพียง `bots`), `splitRules`, `botsAllowed`                                                                                                                                                                                                                         |
| `src/cards.ts`       | ไพ่ 52 ใบ (`Card`, `freshDeck`, `code`, `parseCode`, `isRed`, `RANK_LABELS`, `SUIT_CODES`, `SUIT_NAMES_TH`) การสับและตัด (`shuffle`, `cutDeck`, `deckString`) และ commit–reveal (`commitDeck`, `verifyDeal`, `DealProof`)                                                                                                                                            |
| `src/rng.ts`         | `Rng`, `cryptoRng` (สำหรับเซิร์ฟเวอร์), `seededRng` (mulberry32 สำหรับเทส) และ `randomHex`                                                                                                                                                                                                                                                                             |
| `src/sha256.ts`      | `sha256Hex`: SHA-256 แบบ synchronous ใช้ได้ทั้งบนเซิร์ฟเวอร์และในเบราว์เซอร์                                                                                                                                                                                                                                                                                               |
| `src/restart.ts`     | `restartState(game, state, ctx)`: เกมใหม่ภายใต้กติกาที่จะใช้ในรอบถัดไป โดยทุกคนรวมทั้งบอทกลับไปนั่งที่เดิมพร้อมชิปที่ถืออยู่ `TableDO` ใช้เมื่อทั้งวงตกลง **เริ่มใหม่** เว้นแต่ `mustFinish` ของเกมขอให้เล่นตานี้ให้จบก่อน                                                                                                                                                                               |
| `src/testing.ts`     | `checkGameModule`, `CheckOptions`, `CheckReport` และ `stableJson` (import จาก `@tangwong/game-sdk/testing`)                                                                                                                                                                                                                                                       |

## บอทฝั่ง Worker

`bot.step(state, ctx)` คืน action อ้างอิง ส่วน `bot.due(state)` เป็นฟังก์ชันเสริมเพื่อให้ host ตรวจว่าถึงตาบอทก่อนเริ่มค้นหา สำหรับสถานะที่เล่นได้ ผลต้องตรงกับ `step(state, ctx) !== null` ทุก seed [ตัวเชื่อม Worker](../../apps/worker/src/games-rust.ts) เรียก Wasm แยกจากแพ็กเกจนี้ `checkGameModule` ตรวจโมดูลกลาง ส่วน[เทส Worker](../../docs/games/testing.md) เทียบ action การสุ่ม และการตั้งเวลา

## เทส

```bash
pnpm --filter @tangwong/game-sdk test
```

| ไฟล์เทส                     | ทดสอบอะไร                                            |
| -------------------------- | ---------------------------------------------------- |
| `test/cards.test.ts`       | สำรับ การสับ การตัด commit–reveal และ RNG               |
| `test/sha256.test.ts`      | ค่า SHA-256 เทียบกับ test vector ที่เผยแพร่และกับ WebCrypto |
| `test/table-rules.test.ts` | ค่าเริ่มต้นของกติกาของ host และการแยกออกจากกติกาของเกม     |
| `test/testing.test.ts`     | ชุดตรวจสัญญา โดยสร้างโมดูลที่เสียทีละแบบ                     |

`restartState` ต้องใช้โมดูลเกมจริง เทสจึงอยู่ที่ [`packages/games/test/restart.test.ts`](../games/test/restart.test.ts) ซึ่งรันกับทุกเกมที่ติดตั้ง

คำสั่ง test วัด coverage ด้วย v8 และจะไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน [`vitest.config.ts`](vitest.config.ts) (ปัจจุบัน lines, functions และ statements 90% และ branches 85%)
