# แนวทางทดสอบเกม

English: [`testing.en.md`](testing.en.md)

เกมหนึ่งเกมทดสอบ 4 ชั้น จากเร็วและละเอียดที่สุด ไปช้าและครอบคลุมที่สุด ทุกชั้นรันใน CI (`.github/workflows`) ทุก push

| ชั้น              | อยู่ที่                                      | ทดสอบอะไร                                                        | รัน                                           |
| --------------- | ---------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| 1. กติกา (unit)  | `packages/game-<id>/test/*.test.ts`      | กติกาทุกข้อ ทุกคำปฏิเสธ บอท property test                             | `pnpm --filter @tangwong/game-<id> test`     |
| 2. สัญญาโมดูล     | `packages/game-<id>/test/module.test.ts` | `checkGameModule`: เล่นจริงหลายตาด้วยบอท ตรวจกฎเหล็กทุกก้าว            | (รันพร้อมชั้น 1)                                 |
| 3. เซิร์ฟเวอร์     | `apps/worker/test/<id>.test.ts`          | เปิดวงผ่าน API เล่นผ่าน WebSocket ใน `workerd` จริง alarm ชิป รายงานวง | `pnpm --filter @tangwong/worker test`        |
| 4. ทั้งระบบ (e2e) | `apps/web/e2e/<id>.spec.ts`              | คนจริงในเบราว์เซอร์: จัดวง เข้าวง เล่นจนจบ บน Chrome และ WebKit        | `pnpm e2e` (หรือ `pnpm e2e --project=chrome`) |

ก่อน push: `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e`

## 1. Unit test ของกติกา

- เขียนเป็นภาษาของกติกา: `it('a full board with no line is a draw')` ไม่ใช่ `it('test 3')`
- สร้าง state ที่ต้องการตรง ๆ แทนการเล่นสุ่มไปถึง (`rig()` ใน dummy.test, `craft()` ใน game.test ของป๊อกเด้ง)
- สุ่มด้วย `seededRng(n)` ผลจะเหมือนเดิมทุกครั้ง · เวลาใช้ตัวแปร `now` ที่เลื่อนเอง
- ทุกคำปฏิเสธต้องมีเทสอย่างน้อยหนึ่งครั้ง และตรวจ `code` ไม่ใช่ข้อความ
- ใช้ property test (`fast-check`) กับสิ่งที่ต้องจริงเสมอ: ไพ่ 52 ใบไม่หาย ชิปรวมคงที่ บอทเซียนโอเอ็กซ์ไม่แพ้
- coverage ของแพ็กเกจเกม ≥ 90% lines/functions/statements และ ≥ 85% branches (`vitest.config.ts`)

## 2. ชุดตรวจสัญญา `checkGameModule`

```ts
import { checkGameModule } from '@tangwong/game-sdk/testing';

it('follows the module contract', () => {
  const report = checkGameModule(pokdeng, {
    players: 4, // บอทกี่ตัว (ค่าเริ่ม: ทุกที่นั่ง สูงสุด 4)
    rounds: 4, // เล่นจนจบกี่ตา
    seed: 3,
    secrets, // ข้อความที่ viewer ห้ามเห็น ณ ตอนนั้น
    otherRules: parseRules({ minBet: 5, maxBet: 100 }), // เปลี่ยนกลางตา ต้องรอตาจบ
  });
  expect(report.finished).toBeGreaterThanOrEqual(4);
});
```

ชุดตรวจเล่นผ่าน core action แบบเดียวกับ host แล้วตรวจทุกก้าวว่า:

- ชื่อ `id` `prefix` `maxTables` ถูกรูปแบบ ข้อความของเกมไม่ซ้ำและไม่ทับข้อความกลาง · เกมชิปมี `buyIn`
- กติกาเริ่มต้นผ่าน schema และ `check` ของตัวเอง
- โต๊ะใหม่ว่างและไม่ live · การกระทำผิด (ลุกทั้งที่ไม่ได้นั่ง นั่งที่นั่งที่ไม่มี action ที่ไม่รู้จัก) ถูกปฏิเสธ ไม่โยน error · นั่งซ้ำไม่ได้
- state บันทึกแล้วโหลดคืน (`restore`) ได้เหมือนเดิม
- view ไม่มีความลับ (`secrets`) · เกมชิป: ชิปรวมบนโต๊ะคงที่ · เกมแต้ม: ทุกที่นั่ง chips = 0
- ตาไม่ถอยหลัง · `finished()` ไม่ให้ key ซ้ำ และผลเป็นจำนวนเต็ม · deadline เป็นตัวเลขหรือ null
- ระหว่างเล่นมีบอทเล่นหรือมี deadline เสมอ (ไม่ค้าง)
- กติกาที่เปลี่ยนกลางตา: ยังไม่ใช้ แสดงใน `next` และใช้เมื่อจบตา
- ทุกคนลุกได้ระหว่างตา
- เล่นสองรอบด้วย seed เดิมได้ผลเหมือนกัน (จับ `Math.random`/`Date.now` ที่หลุดเข้ามา)

ตัวชุดตรวจเองมีเทสที่สร้างโมดูลพังทีละแบบ ใน [`packages/game-sdk/test/testing.test.ts`](../../packages/game-sdk/test/testing.test.ts)

## 3. Worker test (ผ่าน table host จริง)

คัดลอก [`apps/worker/test/xo.test.ts`](../../apps/worker/test/xo.test.ts) แล้วเปลี่ยนเกม เทสรันใน `workerd` ผ่าน `@cloudflare/vitest-pool-workers` จึงได้ Durable Objects, SQLite และ alarm จริง

- เปิดวงด้วย `POST /api/houses/:id/tables { game, name, rules }` แล้วต่อ `connect<TableServerMsg<View>>(…/tables/<prefix>-1/ws)`
- ดู state เต็มด้วย `stub().debugState()` (เฉพาะเทส) · ปลุก alarm (บอท เวลาหมด) ด้วย `runDurableObjectAlarm(stub())`
- ตรวจ: ข้อความผิด schema ได้ `bad_message`, ชิป (หรือไม่แตะชิป) ใน `/bank`, รายงานวงใน `tables` ของบ้าน, `/rounds` (มีเฉพาะเกมที่มี `finished`)
- เกมชิป: ตรวจ `bank().audit()` ได้ `{ sum: 0, negatives: 0 }` หลังเล่นและหลังลุก

## 4. End-to-end (Playwright)

คัดลอก [`apps/web/e2e/xo.spec.ts`](../../apps/web/e2e/xo.spec.ts):

- หาด้วยสิ่งที่ผู้เล่นเห็น: `getByRole('button', { name: 'เพิ่มวงโอเอ็กซ์' })`, region `วงโอเอ็กซ์` ไม่ใช้ CSS selector ถ้าเลี่ยงได้
- เก็บ error ของหน้าเว็บแล้วตรวจว่าว่าง (`person(ctx, errors)`)
- เล่นกับบอทให้จบอย่างน้อยหนึ่งตา และตรวจผลที่ผู้เล่นเห็น
- WebKit บน CI ช้ามาก: อย่าใช้เวลาที่เป๊ะ ใช้ `expect(...).toContainText(..)` ที่รอเอง และเลี่ยงปุ่มที่หมดเวลาเร็ว
- ทุกเทสเรียก `closePeople` หลังจบ (`test.afterEach(closePeople)`) ไม่งั้นหน้าเก่าค้างจน WebKit ช้า
- เกมที่มีหน้าจอเยอะ ให้มีเทสบนมือถือด้วย (ดู `tables.spec.ts` "fits a phone screen"): ไม่มี scroll แนวนอน

## Production smoke test

หลัง deploy ที่มีเกมใหม่ ให้ตรวจบน production ด้วยสคริปต์ที่สร้างบ้านทดสอบชื่อ "…(ลบได้)" แล้ว **ลบบ้านใน `finally` เสมอ** และเก็บคุกกี้ไว้ในไฟล์เผื่อต้องลบทีหลัง (บทเรียนจากบ้านกำพร้าใน DEVLOG)
