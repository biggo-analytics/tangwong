# สร้างเกมใหม่ทีละขั้น

English: [`creating-a-game.en.md`](creating-a-game.en.md)

> ตัวอย่างตลอดหน้านี้คือ **โอเอ็กซ์** ([`packages/game-xo`](../../packages/game-xo) + [`apps/web/src/games/xo`](../../apps/web/src/games/xo)) ซึ่งเขียนขึ้นเพื่อเป็นแม่แบบโดยเฉพาะ ใช้เวลาอ่านทั้งหมดไม่เกิน 15 นาที

## 0. ตัดสินใจก่อนเขียน

- **ชื่อ** `id` (เช่น `checkers`) และ `prefix` ของวง (เช่น `chk`) เปลี่ยนไม่ได้หลังขึ้น production
- **ชิปหรือแต้ม**: เกมที่มีโชคและการพนัน (เช่น ไพ่เดิมพัน) ใช้ชิป ซึ่งไม่มีมูลค่าเป็นเงิน เกมฝีมือหรือบอร์ดเกมใช้แต้ม
- **ข้อมูลลับ**: มีไพ่คว่ำหรือสำรับไหม ถ้ามี ต้องคิดว่าใครเห็นอะไรเมื่อไร (ดู `viewPok`, `viewDummy`)
- **สุ่ม**: ถ้าสับไพ่ ใช้ `shuffle(freshDeck(), ctx.rng)` และพิจารณา commit–reveal (`commitDeck`, `verifyDeal`) ให้คนตรวจความยุติธรรมได้
- **กติกาบ้าน**: จุดไหนแต่ละบ้านเล่นไม่เหมือนกัน ให้เป็นช่องใน house rules พร้อมค่าเริ่มต้นที่คนส่วนใหญ่เล่น ถ้าเป็นเกมไทยที่มีหลายสำนัก ให้ค้นกติกาและจดที่มาไว้ใน `docs/design/games/<id>.md` เหมือนป๊อกเด้งและดัมมี่

## 1. สร้างแพ็กเกจส่วนกติกา

```bash
cp -r packages/game-xo packages/game-checkers
# แก้ package.json: "name": "@tangwong/game-checkers", description
pnpm install
```

แพ็กเกจพึ่งแค่ `@tangwong/game-sdk` กับ `valibot` ห้ามพึ่ง `apps/*` หรือ `@tangwong/protocol`

## 2. House rules (`src/rules.ts`)

```ts
export const CheckersRulesSchema = v.object({
  turnSeconds: v.optional(intIn(10, 120), 30),
  /** บังคับกิน */
  mustCapture: v.optional(v.boolean(), true),
});
```

- ทุกช่องต้องมี default และช่วงค่าที่แคบพอ
- ค่าต้องเป็น number, boolean หรือ string สั้นเท่านั้น (ดู [module-contract.md](module-contract.md#house-rules))

## 3. State, reducer และ view (`src/game.ts`)

เริ่มจาก `createXo`, `applyXo`, `viewXo` แล้วเปลี่ยนเป็นกติกาของเกมคุณ:

- `state` มี `rules`, `next` (กติกาที่รอตาจบ), `phase`, `round`, `seats`, `deadline` และข้อมูลของเกม
- `applyXo` เป็น `switch (a.t)` ที่ครอบ core action ทั้ง 5 (`sit`, `leave`, `start`, `rules`, `timeout`) + action ของเกม + `default` ที่ปฏิเสธ
- ทุก action ของผู้เล่นตรวจ: นั่งอยู่ไหม ถึงตาไหม ข้อมูลถูกกติกาไหม แล้ว `reject(code, 'ข้อความไทย')`
- ตอนตาจบ ถ้ามี `next` ให้ใช้กติกาใหม่ (`endGame` ใน XO)
- `view` ใส่ `you` (ที่นั่งของคนดู) และตัดข้อมูลลับออก

## 4. บอท (`src/bot.ts`) ไม่บังคับ แต่ควรมี

- `step(state, ctx)` คืน action ของบอทที่ถึงตา หรือ `null`
- มี 3 ระดับตาม `seat.bot`: `easy` `bold` `hard` ให้ต่างกันจนคนรู้สึกได้
- สุ่มด้วย `ctx.rng` เท่านั้น · ต้องเร็ว (DO มีเวลา CPU จำกัด): XO ข้าม minimax ตอนกระดานว่าง

## 5. รวมเป็นโมดูล (`src/module.ts`)

```ts
export const CHECKERS_MESSAGES = [v.object({ t: v.literal('move'), from: intIn(0, 63), to: intIn(0, 63) })] as const;
export type CheckersMessage = MessageOf<typeof CHECKERS_MESSAGES>;

export const checkers = defineGame<CheckersState, CheckersAction, CheckersView, CheckersRules>({
  id: 'checkers',
  prefix: 'chk',
  name: 'หมากฮอส',
  maxTables: 2,
  economy: 'points',
  rules: { schema: CheckersRulesSchema, defaults: CHECKERS_DEFAULTS },
  messages: CHECKERS_MESSAGES,
  setup: createCheckers,
  restore: restoreCheckers,
  apply: applyCheckers,
  view: viewCheckers,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'play',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  bot: { step: checkersBotStep },
});
```

## 6. เทส (ดู [testing.md](testing.md))

อย่างน้อย:

```ts
it('follows the module contract', () => {
  checkGameModule(checkers, { rounds: 3, otherRules: parseCheckersRules({ turnSeconds: 60 }) });
});
```

บวก unit test ของกติกาแต่ละข้อ แล้ว `pnpm --filter @tangwong/game-checkers test` ต้องผ่าน coverage 90%

## 7. ลงทะเบียนฝั่งเซิร์ฟเวอร์

```ts
// packages/games/src/registry.ts
export const GAMES = [pokdeng, dummy, xo, checkers];
```

```ts
// packages/games/src/index.ts
export * from '@tangwong/game-checkers';
```

และเพิ่ม `"@tangwong/game-checkers": "workspace:*"` ใน `packages/games/package.json` แค่นี้เซิร์ฟเวอร์ก็รับวง `chk-1`, `chk-2` แล้ว ไม่ต้องเพิ่ม Durable Object หรือ migration (เกมใหม่ใช้ binding `TABLE`)

## 8. ส่วนหน้าจอ (`apps/web/src/games/<id>/`)

ดูรายละเอียดใน [ui-kit.md](ui-kit.md)

- `rules.tsx`: `lines(rules)`, `summary(rules)`, ฟอร์มตั้งค่า (ใช้ `Seg`, `Stepper`, `Toggle` จาก kit)
- `Table.tsx`: หน้าจอโต๊ะ ใช้ `useTableConnection`, `TableHeader`, `useRulesNotice`
- `index.tsx`: `defineClientGame({ id, spot, emptyText, Table, rules })`
- ลงทะเบียนใน `apps/web/src/games/index.ts` (`SCREENS`)

## 9. จุดบนแผนที่ (ไม่บังคับ)

`spot.act` คือ zone ใน `apps/web/src/art/art.js` (`ZONES`) ที่เดินไปแล้วกดนั่งได้ โอเอ็กซ์ใช้ `checkers` (ลานหมากฮอส) ถ้าไม่มี zone ที่เหมาะ ให้ `spot: null` แล้วผู้เล่นเข้าจากรายการวงด้านข้าง

## 10. เช็กลิสต์ก่อนเปิด PR

- [ ] `pnpm lint && pnpm typecheck && pnpm test` ผ่าน (coverage ของแพ็กเกจเกม ≥ 90%)
- [ ] `checkGameModule` ผ่าน พร้อม `secrets` ถ้าเกมมีข้อมูลลับ และ `otherRules`
- [ ] worker test เล่นจบหนึ่งตาผ่าน WebSocket (คัดลอก `apps/worker/test/xo.test.ts`)
- [ ] e2e อย่างน้อย 1 ชุด: เปิดวงจาก "จัดวง" เข้าวง เล่นจนจบ (คัดลอก `apps/web/e2e/xo.spec.ts`) ผ่านทั้ง Chrome และ WebKit
- [ ] หน้าจอโต๊ะไม่มี scroll แนวนอนบนมือถือ (390 px) และใช้ได้ทั้งโหมดกลางวันกลางคืน
- [ ] `packages/game-<id>/README.md` บอกกติกาโดยย่อ ไฟล์ และวิธีทดสอบ
- [ ] เพิ่มแถวในตาราง "เกมที่ติดตั้งอยู่" ใน [README.md](README.md) (และฉบับอังกฤษ [README.en.md](README.en.md)) และบันทึกใน `DEVLOG.md`
- [ ] ข้อความทุกอย่างที่ผู้เล่นเห็นเป็นภาษาไทย ไม่มีคำว่าเงินจริง ชิปไม่มีมูลค่า

## ถอดเกมออก

เอาออกจาก `GAMES` และ `SCREENS` ได้ทันที วงของเกมนั้นที่บ้านเปิดไว้จะหายจากรายการ (ข้อมูลยังอยู่ใน Durable Object) · ถ้าเป็นเกมชิปและมีคนนั่งค้าง ให้ปิดวงจาก "จัดวง" ก่อนถอด เพื่อคืนชิป
