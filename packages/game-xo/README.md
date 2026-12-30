# @tangwong/game-xo: โอเอ็กซ์ (เกมตัวอย่าง)

**แม่แบบสำหรับเขียนเกมใหม่** เป็นเกมที่สั้นที่สุดที่ยังใช้ทุกส่วนของสัญญา ได้แก่ core action ครบห้าตัว action ของเกมหนึ่งตัว (`mark`) house rules สองช่อง เวลาต่อตา `position` สำหรับกระดานย่อ บอทสามระดับ และแมตช์หลายกระดาน วิธีใช้เป็นแม่แบบอยู่ใน [`docs/games/creating-a-game.md`](../../docs/games/creating-a-game.md)

## กติกาโดยย่อ

- สองที่นั่ง X (ที่นั่ง 0) และ O (ที่นั่ง 1) ผู้ที่ชนะครบ `target` กระดานก่อนได้แมตช์ และผู้เริ่มสลับกันทุกกระดาน
- เมื่อหมดเวลา ระบบลงช่องว่างแรกให้
- ลุกได้เมื่อจบกระดานแล้วเท่านั้น เมื่อมีผู้ลุก จำนวนกระดานที่ชนะจะเริ่มนับใหม่
- ใช้แต้มเท่านั้น ไม่ใช้ชิป และไม่มีข้อมูลลับ
- ข้อความของเกม: `{ t: 'mark', cell }` โดย `cell` คือ 0–8 นับทีละแถว
- บอท: `easy` (มือใหม่) ลงช่องสุ่ม `bold` (ใจถึง) ลงช่องที่ชนะหรือกันแพ้ มิฉะนั้นสุ่ม `hard` (เซียน) ใช้ minimax จึงไม่มีวันแพ้ และลงกลางกระดานทันทีเมื่อกระดานว่าง

## House rules

| ช่อง           | ช่วง  | ค่าเริ่มต้น | ความหมาย                    |
| ------------- | ---- | ------- | --------------------------- |
| `target`      | 1–5  | 2       | จำนวนกระดานที่ต้องชนะเพื่อได้แมตช์ |
| `turnSeconds` | 5–60 | 15      | วินาทีต่อการลงหนึ่งครั้ง           |

## ไฟล์

| ไฟล์               | อ่านเพื่อดู                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `src/rules.ts`    | house rules: `XoRulesSchema` ที่ทุกช่องมีค่าเริ่มต้น `parseXoRules`, `safeXoRules`, `XO_DEFAULTS` |
| `src/game.ts`     | state, reducer (`applyXo`) และ view (`viewXo`)                                           |
| `src/bot.ts`      | บอทสามระดับ (`xoBotStep`) และการเลี่ยงงานหนักใน Durable Object                               |
| `src/module.ts`   | `defineGame` รวมทุกส่วนเป็นโมดูล และ `XO_MESSAGES`                                           |
| `test/xo.test.ts` | unit test, property test ของบอท และ `checkGameModule`                                    |

หน้าจอ: [`apps/web/src/games/xo`](../../apps/web/src/games/xo)

## ฝั่ง Worker

[Rust](../../apps/worker/rust/src/games.rs) เลือกช่องด้วย `game_xo` ส่วน TypeScript ระบุผู้เล่นและสุ่มหนึ่งครั้งจากจำนวนช่องว่าง แม้บอทจะเลือกช่องกลางหรือปิดเกมได้แน่นอน วิธีนี้รักษาลำดับการสุ่มให้ตรงกับ `xoBotStep` ดู[ตัวเชื่อม TypeScript](../../apps/worker/src/games-rust.ts) และ[ชุดเทียบผลใน workerd](../../apps/worker/test/games-rust.test.ts) ที่ GitHub Actions รันควบคู่กับเทสแพ็กเกจ

## เทส

```bash
pnpm --filter @tangwong/game-xo test
```

คำสั่งนี้วัด coverage ด้วย v8 และจะไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน [`vitest.config.ts`](vitest.config.ts) (ปัจจุบัน lines, functions และ statements 90% และ branches 85%) เทสผ่าน table host จริงอยู่ที่ `apps/worker/test/xo.test.ts` และ e2e อยู่ที่ `apps/web/e2e/xo.spec.ts`
