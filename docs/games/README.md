# ระบบเกมแบบโมดูล (game modules)

> ภาษาไทย · [English](README.en.md)

ปรับปรุง 2026-12-31 ดูแนวทางแบ่งโมดูลใน [ADR 0015](../adr/0015-game-modules.md) กติกาที่ host ดูแลใน [ADR 0014](../adr/0014-table-settings.md) และการใช้ Rust ใน Worker ใน [ADR 0034](../adr/0034-rust-wasm.md)

แต่ละเกมมีส่วนกติกา TypeScript ที่ใช้ร่วมกันและหน้าจอ Preact ฝั่ง Worker ใช้ Rust/Wasm ช่วยคำนวณบางส่วน ทุกเกมใช้ host, WebSocket และรูปแบบการเก็บข้อมูลของวงร่วมกัน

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
3. ใน `packages/games/src/registry.ts` เพิ่มโมดูลเต็มใน `GAMES` และข้อมูลเกมใน `GAME_CATALOG` ตามลำดับเดียวกัน หน้าเว็บใช้ข้อมูลจาก `GAME_CATALOG`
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
    A[ตัวเชื่อม rustGame]
    W[Rust / Wasm<br/>การตัดสินใจของบอทและกติกาบางส่วน]
    B[BankDO<br/>ชิป escrow ลีก]
  end
  M[โมดูลเกม<br/>packages/game-id]
  S --> K
  H -- เลือกหน้าจอจาก SCREENS --> S
  S -- WebSocket v1 --> R --> T
  T -- apply / view --> M
  T --> A --> W
  T -- รายงานวง --> SP
  T -- buy-in / cash-out / ผลตา --> B
  S -. ใช้ type และ helper .-> M
```

- **โมดูลกติกา** ตรวจ action สร้าง state ถัดไป และกรอง view ตามสิทธิ์ของผู้ดู ใช้บอท TypeScript เป็นตัวอ้างอิงในการทดสอบ
- **ตัวเชื่อมฝั่ง Worker** [`rustGame`](../../apps/worker/src/games-rust.ts) เลือกบอทฝั่งเซิร์ฟเวอร์ให้ทั้งแปดเกม Rust/Wasm ยังคำนวณกติกาบางส่วนด้วย คือหาตาเดินและเดินหมากให้หมากรุกสากล หมากรุกไทย และหมากฮอส ตรวจการลงชุด การฝาก และการน็อค คิดแต้ม และเลือกไพ่ทิ้งเมื่อหมดเวลาให้ดัมมี่ ประเมินไพ่และจำนวนชิปที่จ่ายให้ป๊อกเด้ง และคิดผลแต่ละรอบให้ตอไม้กลางป่า TypeScript ส่งค่าสุ่ม และ reducer กลางยังเป็นผู้รับหรือปฏิเสธทุก action เว็บไม่โหลดโมดูลนี้ มีเพียงโต๊ะดัมมี่ที่โหลดโมดูลเล็กแยกต่างหากสำหรับคำใบ้น็อค ([ADR 0042](../adr/0042-dummy-hints.md))
- **Table host** (`TableDO` ใน `apps/worker/src/table-do.ts`) เป็น Durable Object หนึ่งตัวต่อหนึ่งวง และทำงานที่มีผลข้างเคียงทั้งหมดให้ทุกเกม ได้แก่
  - ระบุตัวผู้เล่นจาก session และตรวจข้อความด้วย schema ของเกม
  - จำกัดอัตราข้อความ ตั้ง alarm สำหรับเวลาและบอท และส่ง view ให้แต่ละคน
  - ชิปของเกมชิป: ย้าย buy-in เข้า escrow คืนชิปเมื่อลุก และบันทึกผลตาเข้าลีก
  - เก็บประวัติตาไว้ดูย้อนหลัง รายงานวงและผู้ที่กำลังดูอยู่ให้บ้าน รับกติกาใหม่จากเจ้าของบ้านหรือผู้มีสิทธิ์จัดวงเกม (`tables`) และปิดวง
  - เริ่มเกมใหม่ (**เริ่มใหม่**) เมื่อทุกคนที่นั่งอยู่ตกลงและเกมไม่ได้ขอให้เล่นตานี้ให้จบก่อน (`mustFinish`) และจัดการกรณีที่มีคนหายไปเกิน 5 นาทีในวงที่ไม่จับเวลา
- **บ้าน** (SpaceDO และหน้าเว็บ) ดูแลรายชื่อวง ชื่อวง และสิทธิ์ แล้วเลือกเกมจาก prefix ของ id วง (`pok-1` คือป๊อกเด้ง ผ่าน `gameOfTable`)

## เส้นทางของข้อความหนึ่งข้อความ

1. Worker ตรวจ session และสมาชิกบ้านเมื่อเปิด `GET /api/houses/:id/tables/:table/ws` แล้วเชื่อมผู้เล่นกับ TableDO ชื่อ `<house>:xo-1`
2. ผู้เล่นกดช่อง 4 ในโอเอ็กซ์ เว็บส่ง `mark` เป็นเฟรมไบนารีของโต๊ะเมื่อ `welcome.bin` เป็นจริง กรณีอื่นส่ง `{ v: 1, t: 'mark', cell: 4 }`
3. TableDO ถอดเฟรมไบนารีด้วย [`decodeTable`](../../apps/worker/src/wire.ts) แล้วเติม `v: 1` ก่อนเรียก `parseValue` ข้อความ JSON ผ่าน `parseMessage` ทั้งสองแบบใช้ `tableMessageSchema(xo.messages)` และนับอัตราข้อความรวมกัน
4. TableDO เรียก `xo.apply(state, { t: 'mark', cell: 4, id: <uid จาก session> }, { rng, now })`
5. ถ้า action ถูกต้อง TableDO เก็บ state ส่ง `xo.view(state, uid)` ให้แต่ละการเชื่อมต่อ รายงานวงให้บ้าน และตั้ง alarm ให้บอทหรือเวลาหมด
6. ถ้า action ไม่ถูกต้อง TableDO ส่ง `{ v: 1, t: 'error', code, message }` กลับไปยังผู้ส่งคนเดียว

## เกมที่ติดตั้งอยู่

| id        | prefix | ชื่อ         | เศรษฐกิจ | วงต่อบ้าน | `starter` | แพ็กเกจ                                                                                                       |
| --------- | ------ | ---------- | ------- | ------- | --------- | ------------------------------------------------------------------------------------------------------------ |
| `pokdeng` | `pok`  | ป๊อกเด้ง     | ชิป      | 4       | ใช่        | [`packages/game-pokdeng`](../../packages/game-pokdeng)                                                       |
| `dummy`   | `dum`  | ดัมมี่        | แต้ม     | 2       | ใช่        | [`packages/game-dummy`](../../packages/game-dummy)                                                           |
| `xo`      | `xo`   | โอเอ็กซ์     | แต้ม     | 8       |           | [`packages/game-xo`](../../packages/game-xo) (เกมตัวอย่าง)                                                     |
| `hos`     | `hos`  | หมากฮอส    | แต้ม     | 8       |           | [`packages/game-hos`](../../packages/game-hos)                                                               |
| `chess`   | `chs`  | หมากรุกสากล | แต้ม     | 8       |           | [`packages/game-chess`](../../packages/game-chess)                                                           |
| `makruk`  | `mkr`  | หมากรุกไทย  | แต้ม     | 8       |           | [`packages/game-makruk`](../../packages/game-makruk)                                                         |
| `spy`     | `spy`  | หาสายลับ    | แต้ม     | 4       |           | [`packages/game-spy`](../../packages/game-spy) (เกมปาร์ตี้ 3–8 คน)                                              |
| `stumps`  | `stp`  | ตอไม้กลางป่า | แต้ม     | 4       |           | [`packages/game-stumps`](../../packages/game-stumps) (เกม 3–6 คน เลือกลับพร้อมกัน ไม่มีชุดบนแผนที่ เปิดจากหน้ารวมวงเกม) |

`starter` หมายความว่าบ้านใหม่เปิดวงแรกของเกมนี้ให้ (`STARTER_TABLES` ใน `packages/games/src/registry.ts`) บ้านที่สร้างตอนนี้เริ่มด้วยวงเหล่านี้เท่านั้น และยังไม่มีชุดโต๊ะเกมบนแผนที่ ([ADR 0048](../adr/0048-houses-without-base.md)) ส่วนบ้านรุ่นก่อนได้ชุดโต๊ะเกมจากแผนที่เริ่มต้นด้วย และแต่ละชุดมีวงของเกมนั้น เช่น `xo-1` (ดู `packages/protocol/src/legacy.ts`)

ผู้เล่นเข้าวงได้สามทาง

- **หน้ารวมวงเกม** ใช้ได้กับทุกเกม อยู่ในส่วน **วงเกม** ของเมนู **เล่น** (`apps/web/src/ui/GameGallery.tsx`) เจ้าของบ้านและผู้มีสิทธิ์จัดวงเกม (`tables`) เปิดวงใหม่จากที่นี่ได้ด้วย
- **เพื่อนที่กำลังเล่นอยู่** ป้ายเหนือหัวของคนที่นั่งเล่นเปิดวงของเขาได้ และคนที่อยู่ในวงเรียกเพื่อนได้ด้วยปุ่ม **ชวนเพื่อน** (`apps/web/src/ui/GameInvite.tsx`)
- **ชุดโต๊ะเกมบนแผนที่** คือของแต่งบ้านหนึ่งชิ้นที่มีโต๊ะและที่นั่ง คนที่มีสิทธิ์วางของตรงนั้นวางได้ เมื่อวางแล้วบ้านจะเปิดวงให้ชุดนั้น ปัจจุบันมีชุดของทุกเกมยกเว้นตอไม้กลางป่า ได้แก่ เสื่อป๊อกเด้ง แคร่ดัมมี่ ขาตั้งโอเอ็กซ์ ชุดโต๊ะกระดานของโอเอ็กซ์ หมากฮอส หมากรุกสากล และหมากรุกไทย (`apps/web/src/art/board-set.ts`) และชุดโซฟาของหาสายลับ (`apps/web/src/art/spy-set.ts`) รายการชิ้นที่เปิดวงได้อยู่ใน `BOARD_SET_GAMES` ของ `packages/protocol/src/index.ts`

แพ็กเกจที่เกี่ยวข้อง

- [`packages/game-sdk`](../../packages/game-sdk): สัญญา `GameModule` ข้อความกลางของโต๊ะ ไพ่ RNG commit–reveal กติกาของวงที่ host ดูแล และชุดตรวจสัญญา
- [`packages/games`](../../packages/games): ทะเบียนเกม export ของทุกเกมรวมไว้ที่เดียว และวาดทายคำ (เกมของบ้าน ไม่ใช่เกมบนโต๊ะ)
- [`packages/meeting`](../../packages/meeting): ตรรกะของห้องประชุม (ไม่ใช่เกม แต่เขียนเป็น pure function แบบเดียวกัน)

## สิ่งที่ยังไม่รองรับ

- เกมที่ไม่มีที่นั่ง เช่น วาดทายคำซึ่งทั้งบ้านเล่นร่วมกัน ยังทำงานใน SpaceDO และไม่ใช้ระบบนี้
- การโหลดปลั๊กอินจากภายนอกขณะรัน เกมต้องอยู่ใน repository (หรือเป็นแพ็กเกจ npm) แล้ว build ใหม่ เพราะโค้ดเกมรันบนเซิร์ฟเวอร์และต้องผ่านการรีวิว
- ชุดโต๊ะเกมสำหรับเกมใหม่ไม่ได้มาพร้อมโมดูล ต้องเพิ่มภาพ ตำแหน่งที่นั่ง และรายการใน `BOARD_SET_GAMES` เอง ภาพของชุดโต๊ะใช้ภาพที่มีสัญญาอนุญาตซึ่งไม่อยู่ใน repository นี้ (ดู [`docs/art.md`](../art.md)) เกมที่ไม่มีชุดโต๊ะยังเล่นได้จากหน้ารวมวงเกม
- ประวัติตาย้อนหลังเปิดเฉพาะเกมที่มี `finished()` และลีกของบ้านบันทึกเฉพาะเกมชิปที่มี `finished()` ปัจจุบันมีเพียงป๊อกเด้ง
