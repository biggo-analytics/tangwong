# ADR 0003: ความยุติธรรมของสำรับ = commit–reveal + การตัดไพ่ของผู้เล่น

- สถานะ: ยอมรับ · 2026-11-21
- ตัดสินใจ:
  1. server สับด้วย `crypto.getRandomValues` แบบ rejection sampling + Fisher–Yates
  2. ประกาศ `commit = SHA-256(preDeck | salt)` ก่อนตัด
  3. คนตัด (หมุนเวียนทุกตา) เลือกจุดตัด 0–51 (0 = เคาะ) หรือขอสับใหม่ได้ตามกติกาบ้าน ไพ่ที่แจกจริงคือ `preDeck` หลังยก n ใบบนไปไว้ล่าง
  4. จบตาเปิด `preDeck`, `salt`, `cut`, `dealt` ให้ทุกคนตรวจด้วย `verifyDeal`
- SHA-256 เขียนเป็นแบบ synchronous ใน `packages/games` เพื่อให้ reducer ยังเป็น pure function (มี property test เทียบกับ WebCrypto)
- ผลที่ได้: server กำหนดไพ่ที่ใครจะได้ล่วงหน้าไม่ได้ทั้งหมด เพราะจุดตัดมาจากผู้เล่นหลังประกาศ commit แล้ว
