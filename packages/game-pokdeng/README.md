# @tangwong/game-pokdeng · ป๊อกเด้ง

โมดูลเกมป๊อกเด้ง: เกมชิป 2–9 ที่นั่ง เจ้ามือหมุนเวียน สับด้วย RNG เข้ารหัส ล็อกสำรับด้วย SHA-256 ก่อนให้ผู้เล่นตัด (commit–reveal)

- กติกาและที่มา: [docs/design/games/pokdeng.md](../../docs/design/games/pokdeng.md) (13 แหล่ง)
- ชั้นไพ่: ป๊อก 9 › ป๊อก 8 › ตอง › สเตรทฟลัช › เรียง › สามเหลือง › แต้ม พร้อมเด้ง
- เจ้ามือจับสองใบ/สามใบก่อนจั่ว, นับเรียงที่มี A ตามบ้าน, บอท 3 ระดับ, โค้ชช่วยคิด

| ไฟล์             | มีอะไร                                                                |
| --------------- | -------------------------------------------------------------------- |
| `src/rules.ts`  | `HouseRulesSchema` (ทุกช่องมีค่าเริ่ม), `evaluate`, `payout`, `checkRules` |
| `src/game.ts`   | `createTable`, `applyPok`, `viewPok`, การย้ายกติกาเมื่อจบตา, จัดที่นั่งใหม่    |
| `src/bot.ts`    | `botStep`, `botBets`, `coachAdvice`                                  |
| `src/module.ts` | `pokdeng` (GameModule) และ `POK_MESSAGES`                            |

หน้าจอ: [apps/web/src/games/pokdeng](../../apps/web/src/games/pokdeng) · ทดสอบ: `pnpm --filter @tangwong/game-pokdeng test` (รวม property test และ `checkGameModule`)
