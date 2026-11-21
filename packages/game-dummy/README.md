# @tangwong/game-dummy · ดัมมี่

โมดูลเกมดัมมี่ (รัมมี่ไทย) 2–4 คน เล่นเอาแต้มแมตช์ ไม่ใช้ชิป: หัว, สเปโต, กฎเกิด, ฝาก, น็อค (มืด สี มืดสี), ค่าปรับที่นิยม

- กติกาและที่มา: [docs/design/games/dummy.md](../../docs/design/games/dummy.md) (11 แหล่ง)

| ไฟล์             | มีอะไร                                                               |
| --------------- | ------------------------------------------------------------------- |
| `src/game.ts`   | `DummyRulesSchema`, `createDummy`, `applyDummy`, `viewDummy`, คะแนน |
| `src/meld.ts`   | ตรวจกอง (ตอง เรียง), แต้มไพ่, หาวิธีลงไพ่ทั้งมือ (`cover`)                   |
| `src/bot.ts`    | `dummyBotStep` 3 ระดับ                                               |
| `src/module.ts` | `dummy` (GameModule) และ `DUMMY_MESSAGES`                           |

วงดัมมี่เก็บใน Durable Object binding `DUMMY` (ที่เดิมก่อนมีระบบโมดูล) เกมอื่นใช้ `TABLE`
หน้าจอ: [apps/web/src/games/dummy](../../apps/web/src/games/dummy) · ทดสอบ: `pnpm --filter @tangwong/game-dummy test`
