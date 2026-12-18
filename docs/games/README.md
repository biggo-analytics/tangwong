# ระบบเกมแบบโมดูล (game modules)

> ภาษาไทย · [English](README.en.md)

ปรับปรุงล่าสุด 2026-12-10 ตามโค้ดปัจจุบัน ใช้กับเกมบนโต๊ะทุกเกม การตัดสินใจเบื้องหลังอยู่ใน [ADR 0015](../adr/0015-game-modules.md) และกติกาของวงที่ host ดูแลอยู่ใน [ADR 0014](../adr/0014-table-settings.md)

ตั้งวงแยกแต่ละเกมออกเป็นโมดูล ผู้ที่ต้องการเพิ่มเกมไพ่หรือเกมกระดานเขียนเพียงสองส่วนของเกมนั้น แล้วลงทะเบียนในสี่จุด ไม่ต้องแก้เซิร์ฟเวอร์ ระบบบ้าน การจัดวง หรือ WebSocket

| เอกสาร                                   | อ่านเมื่อ                                                      |
| ---------------------------------------- | ----------------------------------------------------------- |
| หน้านี้                                     | ต้องการภาพรวมว่าเกมหนึ่งเกมประกอบด้วยอะไร และผ่านส่วนใดของระบบบ้าง  |
| [creating-a-game.md](creating-a-game.md) | จะเขียนเกมใหม่ (ทำตามทีละขั้น โดยเริ่มจากสำเนาของเกมโอเอ็กซ์)        |
| [module-contract.md](module-contract.md) | ต้องการรายละเอียดของ `GameModule` ทุกช่อง และกฎที่ห้ามละเมิด        |
| [ui-kit.md](ui-kit.md)                   | จะเขียนหน้าจอโต๊ะและฟอร์มตั้งค่าวง                                 |
| [testing.md](testing.md)                 | จะเขียนเทส และต้องการทราบว่าแต่ละชั้นทดสอบอะไร                    |
| [../design/games/](../design/games/)     | ต้องการผลค้นคว้ากติกาป๊อกเด้ง ดัมมี่ และหมากรุกไทย ซึ่งเป็นที่มาของค่าเริ่มต้น |

## เกมหนึ่งเกมมีสองส่วน

```
packages/game-<id>/          ส่วนกติกา (rules half): TypeScript ล้วน ไม่มี DOM และไม่มี I/O
  package.json               ชื่อ @tangwong/game-<id> และสคริปต์ test, typecheck
  vitest.config.ts           ไฟล์ test และเกณฑ์ coverage
  src/index.ts               export ทุกอย่างของเกม
  src/rules.ts               house rules: Valibot schema และค่าเริ่มต้น
  src/game.ts                state, reducer และ view
  src/bot.ts                 บอท (ไม่บังคับ)
  src/module.ts              defineGame({...}) รวมทุกส่วนเป็นโมดูล
  test/                      unit test และชุดตรวจสัญญา (checkGameModule)
  README.md                  กติกาโดยย่อ ไฟล์ และวิธีทดสอบ

apps/web/src/games/<id>/     ส่วนหน้าจอ (screen half): Preact
  index.tsx                  defineClientGame({...})
  Table.tsx                  หน้าจอโต๊ะ
  rules.tsx                  ฟอร์มตั้งค่าวงและข้อความสรุปกติกา
```

บางเกมแบ่งไฟล์ต่างออกไปเล็กน้อย ดัมมี่เก็บ schema ของกติกาไว้ใน `src/game.ts` และตรรกะของการเกิดไว้ใน `src/meld.ts` หมากรุกสากลและหมากรุกไทยมี `src/engine.ts` สำหรับการเดินหมาก หาสายลับมี `src/locations.ts` สำหรับรายการสถานที่

จุดลงทะเบียนมีสี่จุด

1. `packages/games/package.json`: เพิ่ม dependency `"@tangwong/game-<id>": "workspace:*"`
2. `packages/games/src/index.ts`: เพิ่ม `export * from '@tangwong/game-<id>'`
3. `packages/games/src/registry.ts`: เพิ่มโมดูลใน `GAMES` (ส่วนกติกา ใช้ทั้งเซิร์ฟเวอร์และหน้าเว็บ)
4. `apps/web/src/games/index.ts`: เพิ่มหน้าจอใน `SCREENS` (ส่วนหน้าจอ)

เกมจะปรากฏในบ้านเมื่อมีครบทั้งสองส่วน (`INSTALLED` ใน `apps/web/src/games/index.ts`) ขั้นตอนเต็มอยู่ใน [creating-a-game.md](creating-a-game.md)

## ส่วนใดทำหน้าที่อะไร

```mermaid
flowchart LR
  subgraph Browser
    S[หน้าจอเกม<br/>apps/web/src/games/id]
    K[kit<br/>TableHeader, hooks, ฟอร์ม]
    H[บ้าน<br/>House, จัดวง, กติกาวง]
  end
  subgraph Worker["Cloudflare Worker"]
    R[routes<br/>/tables/:table/ws]
    T[TableDO<br/>table host ตัวเดียวทุกเกม]
    SP[SpaceDO<br/>รายชื่อวง ชื่อวง]
    B[BankDO<br/>ชิป escrow ลีก]
  end
  M[โมดูลเกม<br/>packages/game-id]
  S --> K
  H -- เลือกหน้าจอจาก SCREENS --> S
  S -- WebSocket JSON --> R --> T
  T -- apply / view / bot --> M
  T -- รายงานวง --> SP
  T -- buy-in / cash-out / ผลตา --> B
  S -. ใช้ type และ helper .-> M
```

- **โมดูลเกม** รู้เฉพาะกติกา รับ state กับ action แล้วคืน state ใหม่หรือคำปฏิเสธ คืน view ที่แต่ละคนมีสิทธิ์เห็น และบอกว่าบอทจะเล่นอะไร
- **Table host** (`TableDO` ใน `apps/worker/src/table-do.ts`) เป็น Durable Object หนึ่งตัวต่อหนึ่งวง และทำงานที่มีผลข้างเคียงทั้งหมดให้ทุกเกม ได้แก่
  - ระบุตัวผู้เล่นจาก session และตรวจข้อความด้วย schema ของเกม
  - จำกัดอัตราข้อความ ตั้ง alarm สำหรับเวลาและบอท และส่ง view ให้แต่ละคน
  - ชิปของเกมชิป: ย้าย buy-in เข้า escrow คืนชิปเมื่อลุก และบันทึกผลตาเข้าลีก
  - เก็บประวัติตาไว้ดูย้อนหลัง รายงานวงให้บ้าน รับกติกาใหม่จากเจ้าของบ้านหรือผู้มีสิทธิ์จัดวงเกม (`tables`) และปิดวง
- **บ้าน** (SpaceDO และหน้าเว็บ) ดูแลรายชื่อวง ชื่อวง และสิทธิ์ แล้วเลือกเกมจาก prefix ของ id วง (`pok-1` คือป๊อกเด้ง ผ่าน `gameOfTable`)

## เส้นทางของข้อความหนึ่งข้อความ

1. ผู้เล่นกดช่องหนึ่งในโอเอ็กซ์ หน้าจอส่ง `{ v: 1, t: 'mark', cell: 4 }`
2. Worker (`GET /api/houses/:id/tables/:table/ws` ใน `apps/worker/src/index.ts`) ตรวจ session และการเป็นสมาชิกบ้าน แล้วส่ง WebSocket ต่อไปยัง TableDO ชื่อ `<house>:xo-1`
3. TableDO ตรวจขนาดและ JSON ด้วย `parseMessage` แล้วตรวจรูปแบบด้วย `tableMessageSchema(xo.messages)` ซึ่งรวมข้อความกลางกับข้อความของเกม
4. TableDO เรียก `xo.apply(state, { t: 'mark', cell: 4, id: <uid จาก session> }, { rng, now })`
5. ถ้า action ถูกต้อง TableDO เก็บ state ส่ง `xo.view(state, uid)` ให้แต่ละการเชื่อมต่อ รายงานวงให้บ้าน และตั้ง alarm ให้บอทหรือเวลาหมด
6. ถ้า action ไม่ถูกต้อง TableDO ส่ง `{ v: 1, t: 'error', code, message }` กลับไปยังผู้ส่งคนเดียว

## เกมที่ติดตั้งอยู่

| id        | prefix | ชื่อ         | เศรษฐกิจ | วงต่อบ้าน | `starter` | แพ็กเกจ                                                                                                  |
| --------- | ------ | ---------- | ------- | ------- | --------- | ------------------------------------------------------------------------------------------------------- |
| `pokdeng` | `pok`  | ป๊อกเด้ง     | ชิป      | 4       | ใช่        | [`packages/game-pokdeng`](../../packages/game-pokdeng)                                                  |
| `dummy`   | `dum`  | ดัมมี่        | แต้ม     | 2       | ใช่        | [`packages/game-dummy`](../../packages/game-dummy)                                                      |
| `xo`      | `xo`   | โอเอ็กซ์     | แต้ม     | 8       |           | [`packages/game-xo`](../../packages/game-xo) (เกมตัวอย่าง)                                                |
| `hos`     | `hos`  | หมากฮอส    | แต้ม     | 8       |           | [`packages/game-hos`](../../packages/game-hos)                                                          |
| `chess`   | `chs`  | หมากรุกสากล | แต้ม     | 8       |           | [`packages/game-chess`](../../packages/game-chess)                                                      |
| `makruk`  | `mkr`  | หมากรุกไทย  | แต้ม     | 8       |           | [`packages/game-makruk`](../../packages/game-makruk)                                                    |
| `spy`     | `spy`  | หาสายลับ    | แต้ม     | 4       |           | [`packages/game-spy`](../../packages/game-spy) (เกมปาร์ตี้ 3–8 คน)                                         |
| `stumps`  | `stp`  | ตอไม้กลางป่า | แต้ม     | 4       |           | [`packages/game-stumps`](../../packages/game-stumps) (เกม 3–6 คน เลือกลับพร้อมกัน ไม่มีชุดบนแผนที่ เปิดจากแผงเกม) |

`starter` หมายความว่าบ้านใหม่เปิดวงแรกของเกมนี้ให้ (`STARTER_TABLES` ใน `packages/games/src/registry.ts`) นอกจากนี้ ชุดโต๊ะเกมที่แผนที่เริ่มต้นวางไว้ให้ก็เปิดวงของเกมนั้นด้วย เช่น `xo-1` (ดู `packages/protocol/src/legacy.ts`)

ผู้เล่นเข้าวงได้สองทาง

- **รายการวงในแผงด้านข้าง** ใช้ได้กับทุกเกม
- **ชุดโต๊ะเกมบนแผนที่** คือของแต่งบ้านหนึ่งชิ้นที่มีโต๊ะและที่นั่ง เจ้าของบ้านวางได้ด้วยเครื่องมือแต่งบ้าน เมื่อวางแล้วบ้านจะเปิดวงให้ชุดนั้น ปัจจุบันมีชุดของทุกเกมยกเว้นตอไม้กลางป่า ได้แก่ เสื่อป๊อกเด้ง แคร่ดัมมี่ ขาตั้งโอเอ็กซ์ ชุดโต๊ะกระดานของโอเอ็กซ์ หมากฮอส หมากรุกสากล และหมากรุกไทย (`apps/web/src/art/board-set.ts`) และชุดโซฟาของหาสายลับ (`apps/web/src/art/spy-set.ts`) รายการชิ้นที่เปิดวงได้อยู่ใน `BOARD_SET_GAMES` ของ `packages/protocol/src/index.ts`

แพ็กเกจที่เกี่ยวข้อง

- [`packages/game-sdk`](../../packages/game-sdk): สัญญา `GameModule` ข้อความกลางของโต๊ะ ไพ่ RNG commit–reveal กติกาของวงที่ host ดูแล และชุดตรวจสัญญา
- [`packages/games`](../../packages/games): ทะเบียนเกม export ของทุกเกมรวมไว้ที่เดียว และวาดทายคำ (เกมของบ้าน ไม่ใช่เกมบนโต๊ะ)
- [`packages/meeting`](../../packages/meeting): ตรรกะของห้องประชุม (ไม่ใช่เกม แต่เขียนเป็น pure function แบบเดียวกัน)

## สิ่งที่ยังไม่รองรับ

- เกมที่ไม่มีที่นั่ง เช่น วาดทายคำซึ่งทั้งบ้านเล่นร่วมกัน ยังทำงานใน SpaceDO และไม่ใช้ระบบนี้
- การโหลดปลั๊กอินจากภายนอกขณะรัน เกมต้องอยู่ใน repository (หรือเป็นแพ็กเกจ npm) แล้ว build ใหม่ เพราะโค้ดเกมรันบนเซิร์ฟเวอร์และต้องผ่านการรีวิว
- ชุดโต๊ะเกมสำหรับเกมใหม่ไม่ได้มาพร้อมโมดูล ต้องเพิ่มภาพ ตำแหน่งที่นั่ง และรายการใน `BOARD_SET_GAMES` เอง ภาพของชุดโต๊ะใช้ภาพที่มีสัญญาอนุญาตซึ่งไม่อยู่ใน repository นี้ (ดู [`docs/art.md`](../art.md)) เกมที่ไม่มีชุดโต๊ะยังเล่นได้จากรายการวงในแผงด้านข้าง
- ประวัติตาย้อนหลังเปิดเฉพาะเกมที่มี `finished()` และลีกของบ้านบันทึกเฉพาะเกมชิปที่มี `finished()` ปัจจุบันมีเพียงป๊อกเด้ง
