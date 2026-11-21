# @tangwong/game-xo · โอเอ็กซ์ (เกมตัวอย่าง)

**แม่แบบสำหรับเขียนเกมใหม่** สั้นที่สุดที่ยังใช้ทุกส่วนของสัญญา: core action ครบ 5 ตัว, action ของเกม 1 ตัว (`mark`),
house rules 2 ช่อง, เวลาต่อตา, บอท 3 ระดับ (มือใหม่สุ่ม · ใจถึงกันแพ้ · เซียน minimax ไม่มีวันแพ้), แมตช์หลายกระดาน

- สองที่นั่ง: X (ที่ 0) กับ O (ที่ 1) · ใครชนะครบ `target` กระดานก่อนได้แมตช์ · คนเริ่มสลับกันทุกกระดาน
- หมดเวลา: ระบบลงช่องว่างแรกให้ · ลุกระหว่างกระดาน: แมตช์เริ่มใหม่
- แต้มเท่านั้น ไม่ใช้ชิป ไม่มีข้อมูลลับ

| ไฟล์               | อ่านเพื่อดู                                               |
| ----------------- | ----------------------------------------------------- |
| `src/rules.ts`    | house rules: schema ที่ทุกช่องมีค่าเริ่ม                      |
| `src/game.ts`     | state, reducer (`applyXo`), view                      |
| `src/bot.ts`      | บอทสามระดับ และการเลี่ยงงานหนักใน Durable Object          |
| `src/module.ts`   | `defineGame` รวมทุกอย่างเป็นโมดูล                         |
| `test/xo.test.ts` | unit test, property test ของบอท และ `checkGameModule` |

หน้าจอ: [apps/web/src/games/xo](../../apps/web/src/games/xo) · ทำตาม [docs/games/creating-a-game.md](../../docs/games/creating-a-game.md)
