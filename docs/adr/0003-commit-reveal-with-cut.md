# ADR 0003: ความยุติธรรมของสำรับ = commit–reveal + การตัดไพ่ของผู้เล่น

- สถานะ: ยอมรับ · 2026-11-21 · ปรับ 2026-12-10
- ตัดสินใจ:
  1. server สับด้วย `crypto.getRandomValues` แบบ rejection sampling + Fisher–Yates
  2. ประกาศ `commit = SHA-256(preDeck | salt)` ก่อนตัด
  3. คนตัด (หมุนเวียนทุกตา) เลือกจุดตัด 0–51 (0 = เคาะ) หรือขอสับใหม่ได้ตามกติกาบ้าน ไพ่ที่แจกจริงคือ `preDeck` หลังยก n ใบบนไปไว้ล่าง
  4. จบตาเปิด `preDeck`, `salt`, `cut`, `dealt` ให้ทุกคนตรวจด้วย `verifyDeal`
- SHA-256 เขียนเป็นแบบ synchronous ใน `packages/games` เพื่อให้ reducer ยังเป็น pure function (มี property test เทียบกับ WebCrypto)
- ผลที่ได้: server กำหนดไพ่ที่ใครจะได้ล่วงหน้าไม่ได้ทั้งหมด เพราะจุดตัดมาจากผู้เล่นหลังประกาศ commit แล้ว

## ปรับ 2026-12-10

- หลักการ commit–reveal ยังใช้เหมือนเดิม แต่โค้ดย้ายจาก `packages/games` ไปอยู่ใน `packages/game-sdk` ตั้งแต่แยกเกมเป็นโมดูล (ADR 0015): การสับและการตัดอยู่ใน `src/cards.ts` (`shuffle`, `cutDeck`, `commitDeck`, `verifyDeal`), ตัวสุ่มอยู่ใน `src/rng.ts`, SHA-256 แบบ synchronous อยู่ใน `src/sha256.ts` และ test ที่เทียบกับ WebCrypto อยู่ใน `test/sha256.test.ts`
- การให้ผู้เล่นตัดไพ่เป็นกติกาบ้านของป๊อกเด้ง (`cut` และ `reshufflePerRound` ใน `packages/game-pokdeng/src/rules.ts`) เปิดไว้เป็นค่าเริ่มต้น ดัมมี่ใช้ commit–reveal เช่นกันแต่ไม่มีขั้นตัดไพ่ (`packages/game-dummy/src/game.ts`)
