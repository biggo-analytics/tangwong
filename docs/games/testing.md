# แนวทางทดสอบเกม

> ภาษาไทย · [English](testing.en.md)

เกมหนึ่งเกมทดสอบสี่ชั้น เริ่มจากชั้นที่เร็วและละเอียดที่สุด ไปจนถึงชั้นที่ช้าและครอบคลุมที่สุด CI (`.github/workflows/ci.yml`) รันทุกชั้นกับทุก pull request ทุกรายการใน merge queue และทุก push เข้า `main` ภาพรวมการทดสอบของทั้งโครงการ (coverage, e2e, smoke test และงานของ CI) อยู่ใน [`docs/testing.md`](../testing.md)

| ชั้น              | อยู่ที่                                                            | ทดสอบอะไร                                                                | คำสั่ง                                       |
| --------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------ |
| 1. กติกา (unit)  | `packages/game-<id>/test/*.test.ts`                            | กติกาทุกข้อ ทุกคำปฏิเสธ บอท และ property test                                 | `pnpm --filter @tangwong/game-<id> test`   |
| 2. สัญญาโมดูล     | ไฟล์เทสของแพ็กเกจเกม (ป๊อกเด้งและดัมมี่แยกไว้ใน `test/module.test.ts`) | `checkGameModule`: เล่นจริงหลายตาด้วยบอท และตรวจกฎที่ห้ามละเมิดทุกก้าว            | รันพร้อมชั้น 1                                 |
| 3. เซิร์ฟเวอร์     | `apps/worker/test/<id>.test.ts`                                | เปิดวงผ่าน API เล่นผ่าน WebSocket ใน `workerd` จริง ตรวจ alarm ชิป และรายงานวง | `pnpm --filter @tangwong/worker test`      |
| 4. ทั้งระบบ (e2e) | `apps/web/e2e/<id>.spec.ts`                                    | ผู้ใช้จริงในเบราว์เซอร์: จัดวง เข้าวง และเล่นจนจบ บน Chrome และ WebKit            | `pnpm e2e` หรือ `pnpm e2e --project=chrome` |

ก่อน push ให้รัน

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm e2e --project=chrome
```

`pnpm check` รันทั้งสี่คำสั่ง (lint, typecheck, test และ e2e) ตามลำดับ test ของ `apps/web` และ e2e ต้องใช้ภาพ pixel art ที่ไม่อยู่ใน repository นี้ ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพรันชั้น 1–3 ได้ด้วยคำสั่งนี้ (ดู [`docs/art.md`](../art.md))

```bash
pnpm exec turbo run test --filter='!@tangwong/web'
```

## 1. Unit test ของกติกา

- ตั้งชื่อเทสด้วยภาษาของกติกา เช่น `it('a full board with no line is a draw')` ไม่ใช่ `it('test 3')`
- สร้าง state หรือสำรับที่ต้องการโดยตรง แทนการเล่นสุ่มไปจนถึงจุดนั้น ตัวอย่างคือ `rig()` ใน `packages/game-dummy/test/dummy.test.ts` และ `craft()` ใน `packages/game-pokdeng/test/game.test.ts` ซึ่งเรียงไพ่บนสำรับ
- สุ่มด้วย `seededRng(n)` เพื่อให้ได้ผลเดิมทุกครั้ง และใช้ตัวแปร `now` ที่เลื่อนเองแทนเวลาจริง
- ทุกคำปฏิเสธต้องมีเทสอย่างน้อยหนึ่งครั้ง และให้ตรวจ `code` ไม่ใช่ข้อความ
- ใช้ property test (`fast-check`) กับสิ่งที่ต้องเป็นจริงเสมอ เช่น ชิปรวมคงที่และ view ไม่รั่วข้อมูลลับในป๊อกเด้ง (`packages/game-pokdeng/test/property.test.ts`) และบอทระดับ `hard` ของโอเอ็กซ์ไม่เคยแพ้ (`packages/game-xo/test/xo.test.ts`)
- `pnpm --filter @tangwong/game-<id> test` วัด coverage ด้วย v8 และไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน `vitest.config.ts` ของแพ็กเกจ ทุกแพ็กเกจเกมในปัจจุบันตั้งไว้ที่ lines, functions และ statements 90% และ branches 85%

## 2. ชุดตรวจสัญญา `checkGameModule`

```ts
import { checkGameModule } from '@tangwong/game-sdk/testing';

it('follows the module contract with bots dealing and betting', () => {
  const r = checkGameModule(pokdeng, {
    players: 4, // จำนวนบอทที่นั่ง (ค่าเริ่มต้น: ทุกที่นั่ง แต่ไม่เกิน 4)
    rounds: 4, // จำนวนตาที่ต้องเล่นจนจบ (ค่าเริ่มต้น 3)
    seed: 3, // ค่าเริ่มต้น 7
    secrets, // ข้อความที่ viewer ห้ามเห็น ณ ขณะนั้น
  });
  expect(r.finished).toBeGreaterThanOrEqual(4);
});

it('waits for the round to end before new rules apply', () => {
  checkGameModule(pokdeng, { players: 3, rounds: 2, seed: 11, otherRules: parseRules({ minBet: 5, maxBet: 100 }) });
});
```

ตัวเลือกอื่นได้แก่ `rules` (กติกาที่ใช้เล่น ค่าเริ่มต้นคือ `defaults` ของโมดูล) และ `maxSteps` (ยอมแพ้เมื่อเกินจำนวน action นี้ ค่าเริ่มต้น 3000) ตัวอย่างจริงอยู่ใน `packages/game-pokdeng/test/module.test.ts`

ชุดตรวจเล่นผ่าน core action แบบเดียวกับ host แล้วตรวจสิ่งต่อไปนี้

- `id`, `prefix`, `name` และ `maxTables` มีรูปแบบถูกต้อง ข้อความของเกมไม่ซ้ำกันและไม่ทับข้อความกลาง เกมชิปมี `buyIn` และไม่มีกติกาชื่อซ้ำกับ `TABLE_RULE_KEYS`
- กติกาที่ใช้เล่นผ่าน `schema` และ `check` ของโมดูลเอง
- โต๊ะใหม่อยู่ที่ round 0 ไม่ live และไม่มีใครนั่ง
- action ที่ผิดถูกปฏิเสธโดยไม่โยน error ได้แก่ ลุกหรือกดเริ่มทั้งที่ไม่ได้นั่ง นั่งที่นั่ง -1 หรือเกินที่นั่งสุดท้าย `timeout` เมื่อไม่มี deadline และ action ที่ไม่รู้จัก ผู้เล่นคนเดิมนั่งซ้ำไม่ได้
- หลังทุกก้าว state บันทึกแล้วโหลดคืนด้วย `restore` ได้เหมือนเดิม และ view ของทุกคนไม่มีข้อความใน `secrets`
- เกมชิปมีชิปรวมบนโต๊ะคงที่ เกมแต้มรายงาน `chips: 0` ทุกที่นั่ง
- round ไม่ถอยหลัง `finished()` ไม่คืน key ซ้ำและผลเป็นจำนวนเต็ม และ deadline เป็นตัวเลขหรือ null
- ระหว่างที่ตา live ต้องมีบอทที่ถึงตาหรือมี deadline เสมอ มิฉะนั้นถือว่าเกมค้าง
- กติกาที่เปลี่ยนกลางตา (`otherRules`) ยังไม่ถูกใช้ แสดงใน `next` ถูกใช้เมื่อจบตา และ `next` กลับเป็น null
- ทุกคนลุกจากที่นั่งได้เมื่ออยู่ระหว่างตา (ไม่มีตาที่กำลังเล่น)
- เล่นสองรอบด้วย seed เดิมได้ผลเหมือนกัน เพื่อจับ `Math.random` หรือ `Date.now` ที่หลุดเข้ามาในโมดูล

ตัวชุดตรวจมีเทสของตนเองที่สร้างโมดูลเสียทีละแบบ อยู่ใน [`packages/game-sdk/test/testing.test.ts`](../../packages/game-sdk/test/testing.test.ts)

## 3. Worker test (ผ่าน table host จริง)

คัดลอก [`apps/worker/test/xo.test.ts`](../../apps/worker/test/xo.test.ts) แล้วเปลี่ยนเกม เทสรันใน `workerd` ผ่าน `@cloudflare/vitest-pool-workers` จึงได้ Durable Object, SQLite และ alarm จริง helper อยู่ใน `apps/worker/test/helpers.ts`

- เปิดวงด้วย `POST /api/houses/:id/tables` และ body `{ game, name, rules }` แล้วเชื่อมต่อด้วย `connect<TableServerMsg<View>>('/api/houses/<id>/tables/<prefix>-1/ws', cookie)`
- บ้านใหม่มีชุดโต๊ะจากแผนที่เริ่มต้นซึ่งเปิดวงบางวงไว้แล้ว เช่น `xo-1` ใช้ `clearLegacy(house)` แล้วปิดวงนั้นก่อน ถ้าเทสต้องการเริ่มจากวงว่าง (ดูตัวอย่างใน `xo.test.ts`)
- อ่าน state เต็มด้วย `stub().debugState()` (ใช้ในเทสเท่านั้น) และปลุก alarm ของบอทหรือเวลาหมดด้วย `runDurableObjectAlarm(stub())`
- ตรวจว่าข้อความที่ผิด schema ได้ `bad_message` ชิปใน `/api/houses/:id/bank` เปลี่ยนตามที่ควร (เกมแต้มต้องไม่เปลี่ยน) รายงานวงในข้อความ `tables` ของบ้าน และ `/rounds` (ตอบ 404 สำหรับเกมที่ไม่มี `finished`)
- เกมชิปให้ตรวจ `bank().audit()` ว่าได้ `{ sum: 0, negatives: 0 }` ทั้งหลังเล่นและหลังลุก (ดู `apps/worker/test/table.test.ts`)

coverage ของ Worker วัดด้วย istanbul และมีเกณฑ์ใน `apps/worker/vitest.config.ts`

## 4. End-to-end (Playwright)

คัดลอก [`apps/web/e2e/xo.spec.ts`](../../apps/web/e2e/xo.spec.ts) ชั้นนี้ต้องใช้ภาพ เพราะ Playwright build หน้าเว็บก่อนเริ่ม

- หาองค์ประกอบด้วยสิ่งที่ผู้เล่นเห็น เช่น `getByRole('button', { name: 'เพิ่มวงโอเอ็กซ์' })` และ region `วงโอเอ็กซ์` และหลีกเลี่ยง CSS selector เมื่อทำได้
- เก็บ error ของหน้าเว็บแล้วตรวจว่าว่าง (`person(ctx, errors)` ใน `apps/web/e2e/helpers.ts`)
- เล่นกับบอทให้จบอย่างน้อยหนึ่งตา แล้วตรวจผลที่ผู้เล่นเห็น
- WebKit บน CI ช้ามาก อย่าใช้เวลาที่ตายตัว ให้ใช้ `expect(...).toContainText(...)` ซึ่งรอเอง และหลีกเลี่ยงปุ่มที่หมดเวลาเร็ว
- ทุกไฟล์เรียก `test.afterEach(closePeople)` เพื่อปิดหน้าเก่า มิฉะนั้นหน้าเก่าจะค้างจน WebKit ช้า
- เกมที่มีหน้าจอซับซ้อนควรมีเทสบนจอโทรศัพท์ที่ตรวจว่าไม่มี scroll แนวนอน ตัวอย่างคือ "the table editor fits a phone screen" ใน `tables.spec.ts` "card tables fit a phone" ใน `mobile.spec.ts` และการตรวจ `scrollWidth` ใน `makruk.spec.ts` และ `spy.spec.ts`

## หลัง deploy

หลังทุก deploy ของ `main` CI รัน [`scripts/smoke.mjs`](../../scripts/smoke.mjs) กับ production สคริปต์นี้ส่งเฉพาะคำขอ GET และไม่เล่นเกม จึงไม่ได้ตรวจเกมใหม่โดยตรง

ถ้า maintainer ต้องการลองเกมใหม่บน production ด้วยตนเอง ให้สร้างบ้านทดสอบที่ชื่อบอกว่าลบได้ เช่น "…(ลบได้)" และลบบ้านนั้นทันทีเมื่อเสร็จ ถ้าใช้สคริปต์ ให้ลบใน `finally` เสมอ และเก็บคุกกี้ไว้ในไฟล์เผื่อต้องลบภายหลัง บ้านที่ค้างอยู่ลบได้ด้วย `pnpm admin delete <id> --yes`
