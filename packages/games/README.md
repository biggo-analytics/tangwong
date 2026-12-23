# @tangwong/games

ทะเบียนของเกมที่ติดตั้ง และทางเข้าเดียวที่แอป (`apps/worker` และ `apps/web`) ใช้ import ทุกอย่างเกี่ยวกับเกม ภาพรวมของระบบเกมอยู่ที่ [`docs/games`](../../docs/games/README.md)

| ไฟล์                                               | สิ่งที่มี                                                                                                                                                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/registry.ts`                                 | `GAMES` (เกมที่ติดตั้ง เรียงตามลำดับที่บ้านแสดง), `gameById`, `gameOfTable` (เช่น `gameOfTable('pok-2')`), `isTableId`, `tableIdsOf`, `defaultTableName`, `STARTER_TABLES` และ `registryProblems` ซึ่งตรวจว่า id และ prefix ไม่ซ้ำกัน และโยน error ตั้งแต่ตอนโหลดถ้าซ้ำ |
| `src/index.ts`                                    | re-export `@tangwong/game-sdk` ทุกแพ็กเกจเกม (`@tangwong/game-*`) วาดทายคำ และทะเบียน                                                                                                                                                                |
| `src/drawguess/game.ts`, `src/drawguess/words.ts` | วาดทายคำ (`dgInitial`, `dgJoin`, `dgStart`, `dgGuess`, `dgView`, `DG_WORDS` และอื่น ๆ) ซึ่งเป็นเกมของบ้านที่รันใน SpaceDO ไม่ใช่เกมบนโต๊ะ                                                                                                                     |

## ติดตั้งเกม

เกมหนึ่งเกมต้องลงทะเบียนสามจุดในแพ็กเกจนี้ และอีกหนึ่งจุดในหน้าเว็บ

1. เพิ่ม `"@tangwong/game-<id>": "workspace:*"` ใน `dependencies` ของ `package.json`
2. เพิ่ม `export * from '@tangwong/game-<id>'` ใน `src/index.ts`
3. ใน `src/registry.ts` เพิ่มโมดูลใน `GAMES` และข้อมูลเกมใน `GAME_CATALOG` ตามลำดับเดียวกัน แล้วเพิ่ม id กับ prefix ในรายการที่ `test/registry.test.ts` ตรวจ
4. เพิ่มหน้าจอใน `SCREENS` ของ `apps/web/src/games/index.ts`

ขั้นตอนเต็มอยู่ใน [`docs/games/creating-a-game.md`](../../docs/games/creating-a-game.md) ห้ามถอดหรือเปลี่ยนชื่อเกมที่มีวงอยู่ใน production โดยไม่มี migration เพราะ id และ prefix เป็นชื่อของข้อมูลที่เก็บไว้

เว็บเลือกหน้าจอจาก `GAME_CATALOG` กับ `SCREENS` ส่วน `TableDO` อ่านโมดูลเต็มจาก `gameOfTable` แล้วเรียก [`rustGame`](../../apps/worker/src/games-rust.ts) โดยไม่แก้ทะเบียนกลาง ถ้าเพิ่มบอท ให้เชื่อมการคำนวณฝั่ง Worker และเพิ่ม[เทสเทียบผล](../../apps/worker/test/games-rust.test.ts) กับ TypeScript การลงทะเบียนอย่างเดียวไม่เพิ่มโค้ด Rust ให้อัตโนมัติ

## เทส

```bash
pnpm --filter @tangwong/games test
```

| ไฟล์เทส                   | ทดสอบอะไร                                                                    |
| ------------------------ | ---------------------------------------------------------------------------- |
| `test/registry.test.ts`  | รายการเกมที่ติดตั้ง ความไม่ซ้ำของ id และ prefix การแปลง id ของวงเป็นเกม และชื่อวงเริ่มต้น |
| `test/drawguess.test.ts` | กติกาของวาดทายคำ                                                              |

คำสั่ง test วัด coverage ด้วย v8 และจะไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน [`vitest.config.ts`](vitest.config.ts) (ปัจจุบัน lines, functions และ statements 90% และ branches 85%)
