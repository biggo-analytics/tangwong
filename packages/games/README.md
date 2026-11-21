# @tangwong/games

ทะเบียนเกมที่ติดตั้ง และทางเข้าเดียวที่แอปใช้ import เรื่องเกม

- `src/registry.ts`: `GAMES` (ลำดับที่บ้านแสดง), `gameById`, `gameOfTable('pok-2')`, `tableIdsOf`, `defaultTableName`, `STARTER_TABLES` · ตรวจว่า id และ prefix ไม่ซ้ำตอนโหลด
- `src/index.ts`: re-export `@tangwong/game-sdk` และทุกเกม
- `src/drawguess`: วาดทายคำ ซึ่งเป็นเกมของบ้าน (รันใน SpaceDO) ไม่ใช่เกมบนโต๊ะ

ติดตั้งเกม: เพิ่มโมดูลใน `GAMES` และหน้าจอใน `apps/web/src/games/index.ts` · ดู [docs/games](../../docs/games/README.md)
