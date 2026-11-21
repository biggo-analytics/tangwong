# @tangwong/game-sdk

สัญญาและเครื่องมือสำหรับเขียนโมดูลเกมของตั้งวง · อ่านภาพรวมที่ [docs/games](../../docs/games/README.md)

| ไฟล์               | มีอะไร                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `src/module.ts`   | `GameModule`, `defineGame`, `CoreAction`, `GameCtx`, `Result`, `reject`/`accept`, `RulesShape` |
| `src/messages.ts` | ข้อความกลางของโต๊ะ (`CORE_MESSAGES`), `tableMessageSchema`, `intIn`, `shortText`, schema ไพ่      |
| `src/cards.ts`    | ไพ่ 52 ใบ สับ ตัด commit–reveal (`commitDeck`, `verifyDeal`)                                      |
| `src/rng.ts`      | `cryptoRng` (เซิร์ฟเวอร์) และ `seededRng` (เทส บอท)                                               |
| `src/sha256.ts`   | SHA-256 แบบ sync ใช้ได้ทั้งเซิร์ฟเวอร์และเบราว์เซอร์                                                    |
| `src/testing.ts`  | `checkGameModule` ชุดตรวจสัญญา (import จาก `@tangwong/game-sdk/testing`)                         |

แพ็กเกจนี้ไม่มี DOM ไม่มี I/O และพึ่งแค่ `valibot` · ทดสอบ: `pnpm --filter @tangwong/game-sdk test`
