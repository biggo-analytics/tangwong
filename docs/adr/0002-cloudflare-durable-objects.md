# ADR 0002: SpaceDO / TableDO / BankDO บน Durable Objects (SQLite) + WebSocket Hibernation

- สถานะ: ยอมรับ · 2026-11-21
- ตัดสินใจ: ใช้ raw Durable Object API แทน PartyServer เพราะต้องควบคุม hibernation, attachment, alarm และ RPC ข้าม DO เอง และโค้ดก็สั้นอยู่แล้ว
  - **SpaceDO** (1 ต่อบ้าน): presence เก็บใน `serializeAttachment`, relay การเดินเฉพาะคนในรัศมี 640px (interest area), แชทเก็บ 200 ข้อความล่าสุดใน SQLite, จำกัด 50 คนต่อบ้าน
  - **TableDO** (1 ต่อโต๊ะ, id = `space:table`): state เกมเป็น JSON ใน SQLite, ทุก action ผ่าน reducer จาก `@tangwong/games`, ส่ง `playerView` แยกรายคน, ใช้ alarm อย่างเดียวสำหรับ turn timer และบอท (ไม่มี setInterval), token สำหรับ reconnect
  - **BankDO** (1 ต่อก๊วน): ledger แบบ double-entry ใน SQLite ผ่าน `transactionSync`
- ทุก stub ใช้ `locationHint: 'apac'`
- ผลกระทบ: DO hibernate ได้ตอนว่าง ทำให้ใช้ GB-s ฟรีได้นาน ส่วน WebSocket message คิดเป็น request ที่อัตรา 20:1 การเดินจึงต้องจำกัด ≤ 8 Hz (server ตัดที่ 10 Hz)
