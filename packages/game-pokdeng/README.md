# @tangwong/game-pokdeng: ป๊อกเด้ง

โมดูลเกมป๊อกเด้ง เป็นเกมชิป 2–10 ที่นั่งที่มีเจ้ามือหมุนเวียน สับไพ่ด้วย RNG เชิงรหัสลับ (`cryptoRng`) และล็อกสำรับด้วย SHA-256 ก่อนให้ผู้เล่นตัด (commit–reveal) ชิปของบ้านไม่มีมูลค่าเป็นเงิน กติกาและแหล่งที่มา 13 แหล่งอยู่ใน [`docs/design/games/pokdeng.md`](../../docs/design/games/pokdeng.md)

## กติกาโดยย่อ

- ลำดับชั้นของไพ่จากสูงไปต่ำ: ป๊อก (8 หรือ 9 จากสองใบแรก) ตอง สเตรทฟลัช เรียง สามเหลือง และแต้ม ไพ่ที่ชนะได้ตามตัวคูณของชั้นนั้น หรือตามเด้ง (`evaluate` และ `payout` ใน `src/rules.ts`)
- เจ้ามือจับได้ก่อนจั่วใบที่สาม (`dealerCatch`) โดยเลือกจ่ายหรือเก็บกับทุกคนที่ถือสามใบ หรือทุกคนที่ถือสองใบ (`{ t: 'catch', group }`)
- เรียงที่มี A นับตามที่บ้านตั้ง (`aceStraight`) และ J-Q-K นับเป็นสามเหลือง ไม่นับเป็นเรียง
- ผู้เล่นที่ได้รับสิทธิ์ตัดไพ่ตัดหรือขอสับใหม่ได้ก่อนแจก (`cut`, `reshuffle`)
- ผู้เล่นเปิดโหมดสอนได้ (`peek`) ให้ผู้ชมเห็นไพ่ของตน
- ข้อความของเกม: `bet`, `cut`, `reshuffle`, `draw`, `stand`, `catch` และ `peek` (`POK_MESSAGES`)
- บอทสามระดับ (`botStep`, `botBets`) และโค้ชช่วยคิด (`coachAdvice`)
- `finished()` คืนผลของแต่ละตาเพื่อเก็บประวัติและบันทึกเข้าลีก โดยตัดบอทออก ป๊อกเด้งเป็นเกมเดียวในปัจจุบันที่มี `finished()`
- แจกไพ่แล้วต้องเล่นตานั้นให้จบก่อน (`mustFinish`) จึงจะเริ่มใหม่ทั้งหมดได้

## House rules

ทุกช่องอยู่ใน `HouseRulesSchema` ของ [`src/rules.ts`](src/rules.ts)

| ช่อง                 | ช่วง                   | ค่าเริ่มต้น | ความหมาย                                                              |
| ------------------- | --------------------- | ------- | --------------------------------------------------------------------- |
| `dengTwo`           | 1–5                   | 2       | ตัวคูณของไพ่สองใบดอกเดียวกันหรือคู่ (สองเด้ง)                                  |
| `dengThree`         | 1–5                   | 3       | ตัวคูณของไพ่สามใบดอกเดียวกัน (สามเด้ง)                                      |
| `tong`              | 1–10                  | 5       | ตัวคูณของตอง                                                            |
| `straight`          | 1–10                  | 3       | ตัวคูณของเรียง                                                           |
| `straightFlush`     | 1–10                  | 5       | ตัวคูณของสเตรทฟลัช                                                       |
| `sian`              | 1–10                  | 3       | ตัวคูณของสามเหลือง (ไพ่ภาพสามใบ รวม J-Q-K)                                |
| `aceStraight`       | `both`, `high`, `low` | `both`  | เรียงที่มี A ที่นับ: Q-K-A (`high`) A-2-3 (`low`) หรือทั้งสองแบบ K-A-2 ไม่นับเสมอ |
| `dealerCatch`       | true/false            | true    | เจ้ามือจับได้ก่อนจั่ว                                                        |
| `cut`               | true/false            | true    | ให้ผู้เล่นตัดไพ่ก่อนแจก โดยหมุนเวียนผู้ตัด                                        |
| `reshufflePerRound` | 0–3                   | 1       | จำนวนครั้งที่ผู้ตัดขอสับใหม่ได้ต่อตา                                             |
| `rotateDealerEvery` | 0–50                  | 5       | เปลี่ยนเจ้ามือทุกกี่ตา (0 คือไม่เปลี่ยน)                                         |
| `turnSeconds`       | 5–60                  | 12      | วินาทีต่อตาของผู้เล่น                                                       |
| `cutSeconds`        | 5–60                  | 15      | วินาทีสำหรับการตัดไพ่                                                      |
| `minBet`            | 1–10,000              | 10      | ลงต่ำสุดต่อตา                                                            |
| `maxBet`            | 1–100,000             | 500     | ลงสูงสุดต่อตา                                                            |
| `buyIn`             | 10–1,000,000          | 1,000   | ชิปที่ใช้นั่ง                                                               |
| `maxSeats`          | 2–10                  | 6       | จำนวนที่นั่ง                                                              |

`checkRules` และ `rulesProblem` ตรวจข้ามช่อง: `minBet` ต้องไม่มากกว่า `maxBet` (`bet_order`) และ `maxBet` ต้องไม่เกิน `buyIn` (`bet_over_buyin`) `parseRules` แปลงค่า `allowQKA: false` ของวงที่บันทึกไว้ก่อนมี `aceStraight` ให้เป็น `aceStraight: 'low'`

## ไฟล์

| ไฟล์             | สิ่งที่มี                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/rules.ts`  | `HouseRulesSchema`, `parseRules`, `safeRules`, `DEFAULT_RULES`, `checkRules`, `rulesProblem`, `evaluate`, `compare`, `payout` |
| `src/game.ts`   | `createTable`, `restoreTable`, `applyPok`, `viewPok`, การใช้กติกาใหม่เมื่อจบตา และการจัดที่นั่งใหม่เมื่อลดจำนวนที่นั่ง                         |
| `src/bot.ts`    | `botStep`, `botBets`, `coachAdvice`                                                                                           |
| `src/module.ts` | `pokdeng` (GameModule) และ `POK_MESSAGES`                                                                                     |

หน้าจอ: [`apps/web/src/games/pokdeng`](../../apps/web/src/games/pokdeng)

## ฝั่ง Worker

[Rust](../../apps/worker/rust/src/games.rs) คำนวณจำนวนชิปของบอทก่อนเริ่มตา เกณฑ์ตัดไพ่ และการตัดสินใจจั่ว อยู่ หรือจับผู้เล่นสามใบ TypeScript เลือกกลุ่มที่จับได้และจัดลำดับการสุ่ม ดู[ตัวเชื่อมของบอท](../../apps/worker/src/games-rust.ts)

Rust ยังประเมินไพ่และตัวคูณ คำนวณจำนวนชิปที่จ่าย และเตรียมชื่อไพ่ของทั้งโต๊ะในครั้งเดียวก่อนส่ง view ให้ผู้เล่นแต่ละคน ผ่าน [`pok-rust.ts`](../../apps/worker/src/pok-rust.ts) (`apps/worker/rust/src/games/pok.rs`) TypeScript ยังจัดขั้นตอนของตา จำกัดการจ่ายตามชิปที่แต่ละฝ่ายมี และกำหนดว่าใครเห็นไพ่ใบใด โค้ชช่วยคิด (`coachAdvice`) ก็ยังเป็น TypeScript ชุดเทียบผลใน workerd แยกเป็น[บอท](../../apps/worker/test/games-rust.test.ts) และ[การประเมินไพ่กับการจ่าย](../../apps/worker/test/gameplay-rust.test.ts) GitHub Actions รันทั้งหมดควบคู่กับเทสแพ็กเกจ

## เทส

```bash
pnpm --filter @tangwong/game-pokdeng test
```

| ไฟล์เทส                  | ทดสอบอะไร                                                                 |
| ----------------------- | ------------------------------------------------------------------------- |
| `test/rules.test.ts`    | การประเมินไพ่ ตัวคูณ และการจ่าย                                                |
| `test/game.test.ts`     | ขั้นตอนของตา การตัด การจับ การหมดเวลา การซ่อนข้อมูลลับใน view บอท และการเปลี่ยนกติกา |
| `test/property.test.ts` | property test: ชิปคงที่และไม่ติดลบ view ไม่รั่วข้อมูลลับ และการแจกตรวจสอบได้          |
| `test/module.test.ts`   | `checkGameModule`                                                         |

คำสั่งนี้วัด coverage ด้วย v8 และจะไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน [`vitest.config.ts`](vitest.config.ts) (ปัจจุบัน lines, functions และ statements 90% และ branches 85%)
