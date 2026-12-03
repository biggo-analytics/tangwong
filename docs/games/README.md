# ระบบเกมแบบโมดูล (game modules)

English: [`README.en.md`](README.en.md)

> อัปเดต 2026-11-21 · ADR 0015 · ใช้กับเกมบนโต๊ะทุกเกม (ป๊อกเด้ง ดัมมี่ โอเอ็กซ์ และเกมที่จะเพิ่มต่อไป)

ตั้งวงแยกแต่ละเกมออกเป็นโมดูล คนที่อยากเพิ่มเกมไพ่หรือบอร์ดเกมเขียนแค่ 2 ส่วนของเกมตัวเอง แล้วลงทะเบียน 2 บรรทัด ไม่ต้องแตะเซิร์ฟเวอร์ ระบบบ้าน การจัดวง หรือ WebSocket

| เอกสาร                                   | อ่านเมื่อ                                                    |
| ---------------------------------------- | --------------------------------------------------------- |
| หน้านี้                                     | อยากเข้าใจภาพรวมว่าเกมหนึ่งเกมประกอบด้วยอะไร และวิ่งผ่านส่วนไหนบ้าง |
| [creating-a-game.md](creating-a-game.md) | จะเขียนเกมใหม่ (ทำตามทีละขั้นจากเกมตัวอย่างโอเอ็กซ์)               |
| [module-contract.md](module-contract.md) | ต้องการรายละเอียดของ `GameModule` ทุกช่อง และกฎที่ห้ามผิด         |
| [ui-kit.md](ui-kit.md)                   | เขียนหน้าจอโต๊ะและฟอร์มตั้งค่าวง                                 |
| [testing.md](testing.md)                 | เขียนเทส และอยากรู้ว่าแต่ละชั้นทดสอบอะไร                         |
| [../design/games/](../design/games/)     | ผลค้นกติกาป๊อกเด้งและดัมมี่ (ที่มาของค่าเริ่มต้น)                      |

## เกมหนึ่งเกมมี 2 ส่วน

```
packages/game-<id>/          ส่วนกติกา (rules half) · TypeScript ล้วน ไม่มี DOM ไม่มี I/O
  src/rules.ts               house rules: Valibot schema + ค่าเริ่มต้น
  src/game.ts                state, reducer, view
  src/bot.ts                 บอท (ไม่บังคับ)
  src/module.ts              defineGame({...}) รวมทุกอย่างเป็นโมดูล
  test/                      unit test + ชุดตรวจสัญญา (checkGameModule)
  README.md                  กติกาโดยย่อ ไฟล์ และวิธีทดสอบ

apps/web/src/games/<id>/     ส่วนหน้าจอ (screen half) · Preact
  Table.tsx                  หน้าจอโต๊ะ
  rules.tsx                  ฟอร์มตั้งค่าวง + ข้อความสรุปกติกา
  index.tsx                  defineClientGame({...})
```

ลงทะเบียน:

- `packages/games/src/registry.ts` → `GAMES` (ส่วนกติกา ใช้ทั้งเซิร์ฟเวอร์และหน้าเว็บ)
- `apps/web/src/games/index.ts` → `SCREENS` (ส่วนหน้าจอ)

เกมจะขึ้นในบ้านเมื่อมีครบทั้ง 2 ส่วน

## ใครทำอะไร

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

- **โมดูลเกม** รู้แค่กติกา: รับ state กับ action แล้วคืน state ใหม่หรือคำปฏิเสธ คืน view ที่แต่ละคนเห็นได้ บอกว่าบอทจะเล่นอะไร
- **Table host** (`apps/worker/src/table-do.ts`) ทำทุกอย่างที่มีผลข้างเคียงให้ทุกเกม:
  - ตัวตนผู้เล่นจาก session และตรวจข้อความด้วย schema ของเกม
  - rate limit, alarm สำหรับเวลาและบอท, ส่ง view รายคน
  - ชิป: buy-in เข้า escrow, คืนตอนลุก, บันทึกผลตาเข้าลีก (เฉพาะเกมชิป)
  - เก็บประวัติตาไว้ดูย้อนหลัง, รายงานวงเข้าบ้าน, เปลี่ยนกติกาจากเจ้าของบ้าน, ปิดวง
- **บ้าน** (SpaceDO + หน้าเว็บ) ดูแลรายชื่อวง ชื่อวง สิทธิ์ และเลือกหน้าจอเกมตาม id ของวง (`pok-1` → ป๊อกเด้ง)

## ข้อความหนึ่งข้อความวิ่งอย่างไร

1. ผู้เล่นกดลงช่องในโอเอ็กซ์ หน้าจอส่ง `{ v: 1, t: 'mark', cell: 4 }`
2. Worker ตรวจ session และการเป็นสมาชิก แล้วส่ง WebSocket ไปที่ TableDO ชื่อ `<house>:xo-1`
3. TableDO ตรวจข้อความด้วย `tableMessageSchema(xo.messages)` (ข้อความกลาง + ข้อความของเกม)
4. TableDO เรียก `xo.apply(state, { t: 'mark', cell: 4, id: <uid จาก session> }, { rng, now })`
5. ถ้าถูก: เก็บ state, ส่ง `xo.view(state, uid)` ให้ทุกคน, รายงานวงเข้าบ้าน, ตั้ง alarm ให้บอทหรือเวลาหมด
6. ถ้าผิด: ส่ง `{ t: 'error', code, message }` กลับไปคนเดียว

## เกมที่ติดตั้งอยู่

| id        | prefix | ชื่อ         | เศรษฐกิจ | วงต่อบ้าน | เปิดให้บ้านใหม่ | แพ็กเกจ                                                                      |
| --------- | ------ | ---------- | ------- | ------- | ----------- | --------------------------------------------------------------------------- |
| `pokdeng` | `pok`  | ป๊อกเด้ง     | ชิป      | 4       | ✓           | [`packages/game-pokdeng`](../../packages/game-pokdeng)                      |
| `dummy`   | `dum`  | ดัมมี่        | แต้ม     | 2       | ✓           | [`packages/game-dummy`](../../packages/game-dummy)                          |
| `xo`      | `xo`   | โอเอ็กซ์     | แต้ม     | 8       |             | [`packages/game-xo`](../../packages/game-xo) (เกมตัวอย่าง)                    |
| `hos`     | `hos`  | หมากฮอส    | แต้ม     | 8       |             | [`packages/game-hos`](../../packages/game-hos) · ใช้ลานโอเอ็กซ์ร่วมกัน           |
| `chess`   | `chs`  | หมากรุกสากล | แต้ม     | 8       |             | [`packages/game-chess`](../../packages/game-chess) · ใช้ลานโอเอ็กซ์ร่วมกัน       |
| `makruk`  | `mkr`  | หมากรุกไทย  | แต้ม     | 8       |             | [`packages/game-makruk`](../../packages/game-makruk) · ใช้ลานโอเอ็กซ์ร่วมกัน     |
| `spy`     | `spy`  | หาสายลับ    | แต้ม     | 4       |             | [`packages/game-spy`](../../packages/game-spy) · เกมปาร์ตี้ 3–8 คน ไม่มีจุดบนแผนที่ |

แพ็กเกจที่เกี่ยวข้อง:

- [`packages/game-sdk`](../../packages/game-sdk) สัญญา `GameModule`, ข้อความกลางของโต๊ะ, ไพ่, RNG, commit–reveal, ชุดตรวจสัญญา
- [`packages/games`](../../packages/games) ทะเบียนเกม + export ทุกเกมรวมไว้ที่เดียว + วาดทายคำ (เกมของบ้าน ไม่ใช่เกมบนโต๊ะ)

## สิ่งที่ยังไม่รองรับ

- เกมที่ไม่ได้นั่งเป็นที่นั่ง (เช่นวาดทายคำที่ทั้งบ้านเล่น) ยังอยู่ใน SpaceDO ไม่ได้ใช้ระบบนี้
- โหลดปลั๊กอินตอนรันจากภายนอก: เกมต้องอยู่ใน repo (หรือเป็นแพ็กเกจ npm) แล้ว build ใหม่ เพราะโค้ดเกมรันบนเซิร์ฟเวอร์และต้องผ่าน review
- จุดบนแผนที่: ชุดโต๊ะเกม (ของแต่งบ้านชิ้นเดียวที่มีกระดานและที่นั่ง วางด้วย "แต่งบ้าน") มีแค่โอเอ็กซ์ หมากฮอส หมากรุกสากล หมากรุกไทย (`apps/web/src/art/board-set.ts`) และหาสายลับ (`spy-set.ts`) เกมใหม่ต้องใช้ zone ที่มีอยู่ใน `art.js` หรือเพิ่มชุดโต๊ะของตัวเอง (รูปบนโต๊ะและตำแหน่งที่นั่ง) ถ้าไม่มีทั้งสองอย่าง คนจะเข้าได้จากรายการวงด้านข้างอย่างเดียว
- ประวัติตาย้อนหลังและลีกเปิดเฉพาะเกมที่ส่ง `finished()` (ตอนนี้คือป๊อกเด้ง)
