# สัญญาของโมดูลเกม (`GameModule`)

English: [`module-contract.en.md`](module-contract.en.md)

> นิยามจริงอยู่ที่ [`packages/game-sdk/src/module.ts`](../../packages/game-sdk/src/module.ts) · ตัวอย่างสั้นที่สุดคือ [`packages/game-xo/src/module.ts`](../../packages/game-xo/src/module.ts)

```ts
defineGame<State, Action, View, Rules>({ id, prefix, name, maxTables, economy, starter?, anySeat?,
  rules: { schema, defaults, check? }, messages,
  setup, restore, apply, view, seats, status, buyIn?, bot?, finished? })
```

## กฎเหล็ก

1. **Pure**: `apply`, `view`, `seats`, `status`, `bot.step` ห้ามมี I/O ห้ามเรียก `Date.now()` หรือ `Math.random()` ใช้ `ctx.now` และ `ctx.rng` เท่านั้น
   (ชุดตรวจสัญญาเล่นซ้ำด้วย seed เดิมสองรอบ ถ้าผลต่างกันจะ fail)
2. **ไม่แก้ state เดิม**: คืน state ใหม่เสมอ (spread หรือ `structuredClone`) host เก็บ state เก่าไว้เทียบใน `finished()`
3. **State เป็น JSON**: ไม่มี `Map`, `Set`, `Date`, class หรือ function · `restore(JSON.parse(JSON.stringify(s)))` ต้องได้ของเดิม
4. **ห้ามโยน error**: action ที่ผิดคืน `reject(code, ข้อความภาษาไทย)` รวมถึง action ที่ไม่รู้จัก (`default:` ใน switch)
5. **ความลับอยู่ใน state เท่านั้น**: `view(state, viewer)` เป็นสิ่งเดียวที่ส่งถึงผู้เล่น ห้ามมีไพ่คนอื่น สำรับ หรือ salt
6. **id ของผู้เล่นมาจาก host**: action ทุกตัวมี `id` ที่ host ใส่จาก session ห้ามเชื่อ id จากข้อความ (schema ของข้อความไม่มี `id`)
7. **ชิปไม่เกิดไม่หาย** (เกมชิป): ระหว่างนั่ง ผลรวมชิปทุกที่นั่งคงที่ ชิปย้ายกันเองเท่านั้น
8. **ห้ามเปลี่ยน `id` และ `prefix`** หลังขึ้น production เพราะเป็นชื่อของ Durable Object ที่เก็บวงไว้แล้ว

## ช่องข้อมูลของโมดูล

| ช่อง         | ความหมาย                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`        | ชื่อถาวร ตัวเล็ก 2–16 ตัว เช่น `pokdeng` เก็บอยู่ในรายชื่อวงของบ้าน                                                             |
| `prefix`    | ตัวเล็ก 2–5 ตัว ใช้ตั้งชื่อวง `<prefix>-<n>` เช่น `pok-1` ต้องไม่ซ้ำกับเกมอื่น                                                     |
| `name`      | ชื่อภาษาไทยที่ผู้เล่นเห็น (`วง` + name คือชื่อวงเริ่มต้น)                                                                         |
| `maxTables` | บ้านหนึ่งเปิดเกมนี้ได้กี่วง (1–8)                                                                                            |
| `economy`   | `'chips'` ใช้ชิปของบ้าน (ต้องมี `buyIn`) · `'points'` แต้มสนุก host ไม่แตะธนาคาร                                            |
| `starter`   | บ้านใหม่เปิดวงแรกของเกมนี้ให้อัตโนมัติ                                                                                       |
| `anySeat`   | ที่นั่งเป็นแค่ลำดับ (วงมีปุ่ม "นั่ง" กับ "เติมบอท" ไม่ให้เลือกที่นั่ง) ขอที่นั่งที่เพิ่งมีคนนั่ง เช่นสองคนกดพร้อมกัน จะได้ที่ว่างถัดไปแทนการปฏิเสธ (หาสายลับ) |
| `rules`     | `schema` (Valibot ทุกช่องมี default), `defaults`, `check` ตรวจข้ามช่อง คืน `Reject` หรือ null                              |
| `messages`  | schema ของข้อความที่ client ส่ง (เฉพาะของเกมนี้) แต่ละตัวเป็น `v.object({ t: v.literal(...) })`                              |

### House rules

- เป็น object แบนชั้นเดียว ค่าเป็น number, boolean หรือ string สั้น (`RulesShape`) เพื่อให้บ้านเก็บ ส่งแค่ช่องที่เปลี่ยน และแสดงได้โดยไม่ต้องรู้จักเกม
- ทุกช่องต้องมีค่า default (`v.optional(schema, ค่า)`) วงที่บันทึกก่อนเพิ่มช่องใหม่จะได้ค่า default ตอนโหลด
- host ตรวจ `schema` แล้ว `check` ก่อนส่ง `{ t: 'rules' }` เข้า `apply`
- กติกาของ host (`TABLE_RULE_KEYS`: ตอนนี้มี `bots`) มาใน object เดียวกันแต่ host แยกออกก่อนถึงเกม ห้ามตั้งกติกาของเกมชื่อซ้ำ (ชุดตรวจสัญญาเช็ก) · `bots: false` = วงนี้เล่นกับคนเท่านั้น host ปฏิเสธ `addBot` ด้วย `bots_off` (ADR 0014)

### ข้อความ (messages)

- ข้อความกลางที่ host จัดการให้ทุกเกม (ห้ามตั้งชื่อซ้ำ): `sit`, `leave`, `start`, `addBot`, `kickBot`, `say`, `throw`
- ข้อความของเกมรับ field อะไรก็ได้ที่ Valibot ตรวจได้ ช่วงตัวเลขให้แคบที่สุด (`intIn(0, 8)`) และรายการต้องมี `maxLength`
- host ตรวจขนาด (4 KB), JSON, `v: 1`, schema และ rate limit ก่อนถึงโมดูลเสมอ แต่โมดูลต้องตรวจความถูกต้องตามกติกาเอง (เช่น ถึงตาหรือยัง ไพ่อยู่ในมือจริงไหม)

## ฟังก์ชัน

| ฟังก์ชัน                         | สัญญา                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `setup(rules)`                | โต๊ะว่าง round 0 ไม่มีใครนั่ง `status().live === false`                                                                              |
| `restore(saved)`              | โหลด state จากเวอร์ชันเก่า: เติมช่องที่เพิ่มทีหลัง (เช่น `next ?? null`, `parseRules(saved.rules)`)                                        |
| `apply(state, action, ctx)`   | รับทั้ง action ของเกมและ core action ด้านล่าง คืน `accept(state)` หรือ `reject(code, message)`                                        |
| `view(state, viewer)`         | สิ่งที่ `viewer` เห็นได้ (`null` = คนดู) ควรมี `you` (ที่นั่งของคนดู), `rules` และ `next` ให้หน้าจอใช้                                         |
| `seats(state)`                | อาร์เรย์ที่นั่ง `{ id, name, bot, chips } \| null` ความยาว = จำนวนที่นั่ง (เกมแต้มให้ `chips: 0`)                                          |
| `status(state)`               | `{ phase, round, live, deadline, rules, next }`: `live` = กำลังเล่นตา (ลุกไม่ได้ ปิดวงไม่ได้) · `deadline` = เวลาที่ host จะส่ง `timeout` |
| `buyIn(rules)`                | ชิปที่ใช้นั่ง (เกมชิปเท่านั้น)                                                                                                           |
| `bot.step(state, ctx)`        | action ถัดไปของบอทที่ถึงตา หรือ null · host รอ 0.8 วินาทีแล้ว apply แล้วถามใหม่                                                          |
| `bot.beforeStart(state, ctx)` | action ของบอทก่อนเริ่มตา (ป๊อกเด้ง: บอทลงชิป) host ทิ้งทั้งหมดถ้า `start` ไม่ผ่าน                                                           |
| `finished(prev, next, table)` | ตาที่เพิ่งจบ: `{ key, round, record, results }` host เก็บ `record` ไว้ให้ดูย้อนหลัง และ (เกมชิป) ส่ง `results` เข้าลีก                       |

## Core actions ที่ทุกเกมต้องรับ

| action                                     | ส่งเมื่อ                                          | ต้องทำ                                                                                            |
| ------------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `{ t: 'sit', seat, id, name, chips, bot }` | คนกดนั่ง หรือเติมบอท (`id` = `bot:<style>-<seat>`) | ปฏิเสธถ้ากำลังเล่น ที่นั่งไม่มี มีคนนั่งแล้ว หรือคนนี้นั่งอยู่แล้ว · เกมชิป: `chips` คือ buy-in ที่ host ย้ายเข้า escrow แล้ว |
| `{ t: 'leave', id }`                       | คนลุก ไล่บอท คนที่ปิดหน้าจอไปก่อนเริ่มตาใหม่ ปิดวง        | ปฏิเสธถ้ากำลังเล่น · host คืนชิปเท่ากับ `seats()[i].chips` ก่อน leave                                     |
| `{ t: 'start', id }`                       | คนในวงกดเริ่ม                                    | เริ่มตาใหม่ (`live` เป็น true หรือ `round` เพิ่ม) หรือปฏิเสธพร้อมเหตุผล เช่นคนไม่ครบ                          |
| `{ t: 'rules', rules }`                    | เจ้าของบ้านหรือผู้ช่วยดูแลบันทึกกติกา                    | ระหว่างตา (`live === false`) ใช้ทันที · กลางตาเก็บไว้ใน `next` แล้วใช้ตอนตาจบ · ถ้าลดที่นั่งให้คนเลื่อนมานั่งชิดกัน  |
| `{ t: 'timeout' }`                         | ถึง `status().deadline`                         | เล่นแทนคนที่ช้า (เช่น ไม่จั่ว ลงช่องแรก) · ปฏิเสธ `not_due` ถ้ายังไม่ถึงเวลา                                   |

## สิ่งที่ host ทำให้ (โมดูลไม่ต้องเขียน)

- WebSocket ตัวตน และการเป็นสมาชิกบ้าน · คนเข้าดูวงได้สูงสุด 24 การเชื่อมต่อ · 20 ข้อความต่อวินาที
- buy-in, cash-out, escrow และบันทึกผลเข้าลีก (เกมชิป)
- บอท: ชื่อ (ไอ้ด่าง พี่หมู ป้าแจ่ม) id และ alarm · ปิดการเติมบอทรายวง (`bots`)
- คนที่ปิดหน้าจอไปแล้ว ถูกให้ลุกก่อนเริ่มตาใหม่ (`leave` + คืนชิป)
- เก็บ state ใน SQLite ของ Durable Object · ประวัติตา 200 ตาล่าสุด (`/api/houses/:id/tables/:table/rounds`)
- รายงานวงให้บ้าน (`TableReport`: ใครนั่ง ตาที่เท่าไร กำลังเล่นไหม กติกา) ส่งเมื่อมีอะไรเปลี่ยน
- เปลี่ยนกติกา: รวมช่องที่ส่งมากับกติกาปัจจุบัน ตรวจ `schema` + `check` แล้ว apply
- ปิดวง: ปฏิเสธถ้า `live` · คืนชิปทุกที่นั่ง · บอกคนดู (`closed`) · ล้างข้อมูล

## Error codes

ใช้ snake_case ภาษาอังกฤษ และข้อความภาษาไทยสั้น ๆ ที่ผู้เล่นเข้าใจได้ทันที code ที่หน้าเว็บแปลเองอยู่ใน `apps/web/src/lib/table.ts` (`ERRORS`) code ที่ใช้ร่วมกันแล้ว:
`in_round`, `bad_seat`, `seat_taken`, `already_seated`, `not_seated`, `not_your_turn`, `not_due`, `bad_rules`, `too_many_seated`, `unknown_action`, `bots_off` (host)
