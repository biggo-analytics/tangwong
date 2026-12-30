# สร้างเกมใหม่ทีละขั้น

> ภาษาไทย · [English](creating-a-game.en.md)

หน้านี้เริ่มจากสำเนาของ **โอเอ็กซ์** ([`packages/game-xo`](../../packages/game-xo) และ [`apps/web/src/games/xo`](../../apps/web/src/games/xo)) ซึ่งเขียนขึ้นเพื่อเป็นแม่แบบโดยเฉพาะ ตัวอย่างโค้ดในหน้านี้ใช้เกมสมมติชื่อ **โกโมกุ** (`gomoku`, prefix `gmk`) เกมนี้ยังไม่มีอยู่ใน repository จึงตั้งชื่อตามได้โดยไม่ชนกับเกมที่ติดตั้งอยู่ ให้แทน `gomoku` ด้วย id ของเกมของคุณ

## 0. ก่อนเริ่มเขียน

- **เปิด issue ก่อน** เกมใหม่เป็นงานใหญ่ ให้เปิด issue ด้วยแบบฟอร์ม "เสนอเกมใหม่" (`.github/ISSUE_TEMPLATE/game.yml`) เพื่อคุยเรื่องกติกาและขอบเขตก่อน ([`CONTRIBUTING.md`](../../CONTRIBUTING.md)) โครงการไม่รับเกมการพนัน เช่น ไฮโล ถั่ว น้ำเต้าปูปลา บาคาร่า และสล็อต และไม่ใช้คำศัพท์บ่อนในหน้าจอ
- **ตั้ง `id` และ `prefix`** ทั้งสองค่าเปลี่ยนไม่ได้หลังขึ้น production `id` ยาว 2–16 ตัว (ตัวอักษรอังกฤษตัวเล็กหรือตัวเลข ขึ้นต้นด้วยตัวอักษร) `prefix` เป็นตัวอักษรอังกฤษตัวเล็ก 2–5 ตัว และต้องไม่ซ้ำกับ prefix ที่ใช้แล้ว ได้แก่ `pok`, `dum`, `xo`, `hos`, `chs`, `mkr`, `spy` และ `stp`
- **เลือกชิปหรือแต้ม** เกมที่กติกาให้ผู้เล่นลงชิปทุกตา เช่น ป๊อกเด้ง ใช้ชิปของบ้าน ซึ่งไม่มีมูลค่าเป็นเงิน เกมฝีมือและเกมกระดานใช้แต้ม
- **ข้อมูลลับ** ถ้ามีไพ่คว่ำหรือสำรับ ให้กำหนดว่าใครเห็นอะไรเมื่อใด (ดู `viewPok` ใน `packages/game-pokdeng/src/game.ts` และ `viewDummy` ใน `packages/game-dummy/src/game.ts`)
- **การสุ่ม** ถ้าสับไพ่ ให้ใช้ `shuffle(freshDeck(), ctx.rng)` และพิจารณาใช้ commit–reveal (`commitDeck`, `verifyDeal`) เพื่อให้ผู้เล่นตรวจความยุติธรรมได้
- **กติกาบ้าน** จุดที่แต่ละบ้านเล่นไม่เหมือนกันให้เป็นช่องใน house rules โดยใช้ค่าเริ่มต้นที่คนส่วนใหญ่เล่น ถ้าเป็นเกมไทยที่มีหลายสำนัก ให้ค้นกติกาและบันทึกแหล่งที่มาไว้ใน `docs/design/games/<id>.md` แบบเดียวกับ [ป๊อกเด้ง](../design/games/pokdeng.md) [ดัมมี่](../design/games/dummy.md) และ [หมากรุกไทย](../design/games/makruk.md)

## 1. สร้างแพ็กเกจส่วนกติกา

```bash
cp -r packages/game-xo packages/game-gomoku
rm -rf packages/game-gomoku/node_modules packages/game-gomoku/coverage
mv packages/game-gomoku/test/xo.test.ts packages/game-gomoku/test/gomoku.test.ts
```

จากนั้นแก้ไฟล์ต่อไปนี้

- `package.json`: เปลี่ยน `"name"` เป็น `"@tangwong/game-gomoku"` และเขียน `"description"` ใหม่
- `README.md`: เขียนกติกาโดยย่อ ไฟล์ และวิธีทดสอบของเกมใหม่
- ทุกไฟล์ใน `src/` และ `test/`: เปลี่ยนชื่อที่ export ทั้งหมด เช่น `xo` เป็น `gomoku`, `XoState` เป็น `GomokuState` และ `XO_DEFAULTS` เป็น `GOMOKU_DEFAULTS` เหตุผลคือ `packages/games/src/index.ts` ใช้ `export *` กับทุกเกม ถ้าสองเกม export ชื่อเดียวกัน typecheck จะไม่ผ่าน

เมื่อแก้ `package.json` แล้ว ให้รัน `pnpm install` เพื่อให้ pnpm รู้จักแพ็กเกจใหม่

แพ็กเกจพึ่งได้เฉพาะ `@tangwong/game-sdk` และ `valibot` ห้ามพึ่ง `apps/*` หรือ `@tangwong/protocol` ไฟล์ `vitest.config.ts` ที่คัดลอกมามีเกณฑ์ coverage อยู่แล้ว (ดู [testing.md](testing.md))

## 2. House rules (`src/rules.ts`)

```ts
import { intIn } from '@tangwong/game-sdk';
import * as v from 'valibot';

export const GomokuRulesSchema = v.object({
  /** จำนวนกระดานที่ต้องชนะเพื่อได้แมตช์ */
  target: v.optional(intIn(1, 5), 2),
  /** วินาทีต่อการเดินหนึ่งครั้ง ก่อนที่โต๊ะจะเดินแทน */
  turnSeconds: v.optional(intIn(10, 120), 30),
  /** ต้องเรียงห้าพอดี (หกตัวขึ้นไปไม่นับ) */
  exactFive: v.optional(v.boolean(), false),
});
export type GomokuRules = v.InferOutput<typeof GomokuRulesSchema>;
export const parseGomokuRules = (input: unknown): GomokuRules => v.parse(GomokuRulesSchema, input ?? {});
export function safeGomokuRules(input: unknown): GomokuRules | null {
  const r = v.safeParse(GomokuRulesSchema, input);
  return r.success ? r.output : null;
}
export const GOMOKU_DEFAULTS: GomokuRules = parseGomokuRules({});
```

- ทุกช่องต้องมีค่า default และช่วงค่าที่แคบพอ
- ค่าต้องเป็น number, boolean หรือ string สั้นเท่านั้น (ดู [module-contract.md](module-contract.md#house-rules))
- ห้ามตั้งชื่อช่องซ้ำกับกติกาของ host (`TABLE_RULE_KEYS` ปัจจุบันคือ `bots`)

## 3. State, reducer และ view (`src/game.ts`)

เริ่มจาก `createXo`, `restoreXo`, `applyXo` และ `viewXo` แล้วเปลี่ยนเป็นกติกาของเกมของคุณ

- state มี `rules`, `next` (กติกาที่รอตาจบ), `phase`, `round`, `seats`, `deadline` และข้อมูลของเกม
- reducer เป็น `switch (a.t)` ที่ครอบ core action ทั้งห้า (`sit`, `leave`, `start`, `rules`, `timeout`) action ของเกม และกรณี `default` ที่ปฏิเสธด้วย `unknown_action`
- ทุก action ของผู้เล่นต้องตรวจว่านั่งอยู่หรือไม่ ถึงตาหรือไม่ และข้อมูลถูกต้องตามกติกาหรือไม่ แล้วคืน `reject(code, 'ข้อความภาษาไทย')` เมื่อไม่ถูกต้อง
- เมื่อจบตา ถ้ามี `next` ให้ใช้กติกาใหม่ (ดู `endGame` ใน `packages/game-xo/src/game.ts`)
- `timeout` เล่นแทนผู้ที่หมดเวลา โอเอ็กซ์ลงช่องว่างแรกให้ ถ้ากติกาให้เลือกไม่จำกัดเวลาได้ reducer ต้องรับ `resign` ด้วย (ดู [module-contract.md](module-contract.md#เมื่อมีคนหายไปจากวงที่ไม่จับเวลา-resign))
- `view` ใส่ `you` (ที่นั่งของผู้ชม) และ `seats` และตัดข้อมูลลับออก

## 4. บอท (`src/bot.ts`)

บอทไม่บังคับ แต่ควรมี

- `step(state, ctx)` คืน action ของบอทที่ถึงตา หรือ `null`
- มีสามระดับตาม `seat.bot` คือ `easy`, `bold` และ `hard` ควรต่างกันจนผู้เล่นรู้สึกได้ (หน้าจอโอเอ็กซ์แสดงเป็น "มือใหม่" "ใจถึง" และ "เซียน")
- สุ่มด้วย `ctx.rng` เท่านั้น การตัดสินว่าบอทถึงตาหรือไม่ต้องขึ้นกับ state เท่านั้น (กฎข้อ 9 ใน [module-contract.md](module-contract.md))
- ต้องทำงานเร็ว เพราะ Durable Object มีเวลา CPU จำกัด ตัวอย่างเช่น บอทระดับ `hard` ของโอเอ็กซ์ลงกลางกระดานทันทีเมื่อกระดานว่าง แทนการค้นทั้งต้นไม้

## 5. รวมเป็นโมดูล (`src/module.ts`)

```ts
import { defineGame, intIn, type MessageOf } from '@tangwong/game-sdk';
import * as v from 'valibot';
import { gomokuBotStep } from './bot';
import {
  applyGomoku,
  createGomoku,
  type GomokuAction,
  type GomokuState,
  type GomokuView,
  restoreGomoku,
  viewGomoku,
} from './game';
import { GOMOKU_DEFAULTS, type GomokuRules, GomokuRulesSchema } from './rules';

/** วางหมากในช่อง 0–224 (กระดาน 15 × 15 เรียงทีละแถว) */
export const GOMOKU_MESSAGES = [v.object({ t: v.literal('place'), cell: intIn(0, 224) })] as const;
export type GomokuMessage = MessageOf<typeof GOMOKU_MESSAGES>;

export const gomokuInfo = {
  id: 'gomoku',
  prefix: 'gmk',
  name: 'โกโมกุ',
  maxTables: 4,
  economy: 'points',
  rules: { defaults: GOMOKU_DEFAULTS },
} as const;

export const gomoku = /* @__PURE__ */ defineGame<GomokuState, GomokuAction, GomokuView, GomokuRules>({
  ...gomokuInfo,
  rules: { ...gomokuInfo.rules, schema: GomokuRulesSchema },
  messages: GOMOKU_MESSAGES,
  setup: createGomoku,
  restore: restoreGomoku,
  apply: applyGomoku,
  view: viewGomoku,
  seats: (s) => s.seats.map((x) => x && { id: x.id, name: x.name, bot: x.bot, chips: 0 }),
  status: (s) => ({
    phase: s.phase,
    round: s.round,
    live: s.phase === 'play',
    deadline: s.deadline,
    rules: s.rules,
    next: s.next,
  }),
  position: (s) => s.board.join(''),
  bot: { step: gomokuBotStep },
});
```

`position` ไม่บังคับ ใช้เฉพาะเกมกระดานที่ต้องการให้บ้านวาดกระดานย่อได้ เกมชิปต้องมี `buyIn` และอาจมี `finished` สำหรับประวัติตาและลีก (ดู [module-contract.md](module-contract.md))

## 6. เทส

ปรับ `test/gomoku.test.ts` ที่คัดลอกมาให้ทดสอบกติกาของเกมใหม่ทีละข้อ และต้องมีชุดตรวจสัญญาอย่างน้อยหนึ่งชุด

```ts
import { checkGameModule } from '@tangwong/game-sdk/testing';
import { describe, it } from 'vitest';
import { gomoku, parseGomokuRules } from '../src/index';

describe('โกโมกุ as a module', () => {
  it('follows the module contract', () => {
    checkGameModule(gomoku, { rounds: 3, otherRules: parseGomokuRules({ target: 3 }) });
  });
});
```

```bash
pnpm --filter @tangwong/game-gomoku test
```

คำสั่งนี้วัด coverage ด้วย และจะไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน `vitest.config.ts` รายละเอียดของแต่ละชั้นอยู่ใน [testing.md](testing.md)

## 7. ลงทะเบียนส่วนกติกา

แก้สามไฟล์ใน `packages/games`

```jsonc
// packages/games/package.json ใน "dependencies"
"@tangwong/game-gomoku": "workspace:*"
```

```ts
// packages/games/src/index.ts
export * from '@tangwong/game-gomoku';
```

```ts
// packages/games/src/registry.ts
import { gomoku, gomokuInfo } from '@tangwong/game-gomoku';

export const GAMES: readonly AnyGameModule[] = [pokdeng, dummy, xo, hos, chess, makruk, spy, stumps, gomoku];
export const GAME_CATALOG: readonly GameInfo[] = [
  pokdengInfo,
  dummyInfo,
  xoInfo,
  hosInfo,
  chessInfo,
  makrukInfo,
  spyInfo,
  stumpsInfo,
  gomokuInfo,
];
```

เรียงเกมทั้งสองรายการให้ตรงกัน เว็บอ่านชื่อเกม จำนวนโต๊ะ และค่าเริ่มต้นจาก `GAME_CATALOG` ส่วน Worker เรียกใช้โมดูลเกมใน `GAMES`

แล้วรัน `pnpm install` อีกครั้ง เพื่อให้ `@tangwong/games` เชื่อมกับแพ็กเกจใหม่

เทสของทะเบียน (`packages/games/test/registry.test.ts`) ตรวจรายการ id และ prefix ของทุกเกม ให้เพิ่ม `['gomoku', 'gmk']` ในรายการนั้นด้วย

เมื่อลงทะเบียนแล้ว `POST /api/houses/:id/tables` จะรับวง `gmk-1` ถึง `gmk-4` ทุกวงใช้ binding `TABLE` เดิมและเลือกโมดูลจาก prefix จึงไม่ต้องทำ migration ของ Durable Object เมื่อเพิ่มเกมนี้

### เชื่อมบอทฝั่ง Worker

ทะเบียนเกมเก็บโค้ด TypeScript ที่ใช้เป็นตัวอ้างอิง [`rustGame`](../../apps/worker/src/games-rust.ts) จะคืนโมดูลเดิมเมื่อไม่รู้จักเกม [การทดสอบ Worker](../../apps/worker/test/games-rust.test.ts) ตรวจว่าบอททุกเกมที่ติดตั้งมีโค้ดฝั่งเซิร์ฟเวอร์แยกจากตัวอ้างอิง ปัจจุบันทุกเกมมีบอท ถ้าเกมใหม่เล่นได้เฉพาะคน ให้ปรับเทสใน Worker ให้ตรวจว่าทั้งสองโมดูลไม่มีบอท สำหรับบอทโกโมกุให้ทำตามตัวอย่างโอเอ็กซ์

1. เพิ่มการค้นหาที่จำกัดปริมาณงานไว้ใน [`apps/worker/rust/src/games.rs`](../../apps/worker/rust/src/games.rs) หรือโมดูลย่อย พร้อมเทส Rust แบบ native ครอบคลุมกรณีคะแนนเท่ากัน ขอบกระดาน ข้อมูลผิดรูป และขีดจำกัดงาน ส่งเฉพาะข้อมูลที่บอทมีสิทธิ์รู้
2. เพิ่มกรณี `gomoku` ใน `rustGame` แล้วคืนสำเนาโมดูลที่เปลี่ยนเฉพาะบอท เก็บ `ctx.rng` ไว้ฝั่ง TypeScript โดยรักษาจำนวนครั้ง ขอบเขต และลำดับการสุ่ม ถ้าหาตาเดินใช้เวลามาก ให้เพิ่ม `due` ที่ตรวจได้เร็ว ถ้าต้องใช้การคำนวณเดียวกันหาตาเดินที่ถูกกติกา ให้ส่งฟังก์ชันเข้าไปทั้ง `apply` และ `view` เหมือนหมากรุกสากล
3. เทียบตัวเชื่อมฝั่งเซิร์ฟเวอร์กับตัวอ้างอิงด้วย seed เดียวกัน รวมถึงสถานะที่โหลดกลับมา แล้วส่งทุก action ผ่าน `apply` ดู[การเชื่อมต่อ Wasm](../rust-wasm.md) และ[คู่มือทดสอบ](testing.md) โดย CI สร้างไบนารีและไฟล์ประกาศชนิดจากซอร์ส

## 8. ส่วนหน้าจอ (`apps/web/src/games/gomoku/`)

สร้างโฟลเดอร์ใหม่โดยคัดลอกจาก `apps/web/src/games/xo` รายละเอียดอยู่ใน [ui-kit.md](ui-kit.md)

- `rules.tsx`: `lines(rules)`, `summary(rules)` และฟอร์มตั้งค่า (ใช้ `Seg`, `Stepper` และ `Toggle` จาก kit)
- `Table.tsx`: หน้าจอโต๊ะ ใช้ `useTableConnection`, `TableHeader` และ `useRulesNotice`
- `index.tsx`: `defineClientGame({ id: 'gomoku', spot: null, emptyText, Table: lazyTable(() => import('./Table').then((m) => m.GomokuTable)), rules })`
- ลงทะเบียนใน `SCREENS` ของ `apps/web/src/games/index.ts`

```ts
// apps/web/src/games/index.ts
import { gomokuScreen } from './gomoku';

export const SCREENS: readonly ClientGame[] = [
  pokdengScreen,
  dummyScreen,
  xoScreen,
  hosScreen,
  chessScreen,
  makrukScreen,
  spyScreen,
  stumpsScreen,
  gomokuScreen,
];
```

หน้ารวมวงเกมแสดงเกมใหม่ให้เอง ให้เพิ่มคำอธิบายของการ์ดใน `GAME_INFO` ของ `apps/web/src/ui/Games.tsx` บรรทัดสั้นใน `taglines` ของ `apps/web/src/ui/GameGallery.tsx` และภาพปกที่วาดด้วยโค้ดใน `apps/web/src/ui/GameCover.tsx` ถ้าไม่เพิ่ม การ์ดจะมีเพียงชื่อเกมกับภาพกลาง ๆ

`apps/web/test/game-forms.test.ts` ตรวจฟอร์มตั้งค่าของทุกเกมที่ติดตั้ง ฟอร์มต้องแสดงค่าเริ่มต้นได้ และ schema ต้องรับทุกตัวเลือกที่ฟอร์มมีให้

ใช้ `pnpm art --placeholders` เพื่อ build และทดสอบได้โดยไม่ต้องเข้าถึงคลังภาพส่วนตัว ใช้ภาพที่มีสิทธิ์เมื่อจะตรวจหน้าตาจริงหรือ deploy

## 9. ทางเข้าวงบนแผนที่ (ไม่บังคับ)

ผู้เล่นเข้าวงจากหน้ารวมวงเกม (**เล่น → วงเกม**) ได้เสมอ นอกจากนั้นมีทางเลือกสามแบบ

1. **ไม่มีจุดบนแผนที่** ใช้ `spot: null` แบบเดียวกับตอไม้กลางป่า นี่เป็นค่าที่แนะนำสำหรับเกมใหม่
2. **ใช้ลานโอเอ็กซ์ร่วมกัน** สำหรับเกมกระดานสองคน ให้กำหนด `spot: null, shareSpot: 'checkers'` ในหน้าจอของเกม เหมือนหมากฮอส หมากรุกสากล และหมากรุกไทย แล้วผู้เล่นจะเลือกเกมจากเมนูเล็กที่ลานนั้น ลานนี้มีเฉพาะในบ้านรุ่นก่อน (แผนที่ v1 และ v2) บ้านที่สร้างตอนนี้ไม่มี ([ADR 0048](../adr/0048-houses-without-base.md))
3. **ชุดโต๊ะเกมของตนเอง** ต้องเพิ่ม item id ใน `BOARD_SET_GAMES` ของ `packages/protocol/src/index.ts` เพิ่มภาพและตำแหน่งที่นั่งใน `apps/web/src/art/` (เกมกระดานสองคนเริ่มจาก `board-set.ts`) และเพิ่มรายการใน catalog ของ `apps/web/src/art/decor.ts` ภาพของชุดโต๊ะใช้ภาพที่มีสัญญาอนุญาต จึงควรตกลงกับ maintainer ใน issue ก่อนเริ่ม

`spot` ที่ไม่ใช่ null ต้องมี `act` ที่ตรงกับพื้นที่เกมใน `GAME_AREAS` ของ `apps/web/src/art/art.js` ปัจจุบันมีเพียง `sit-pok`, `sit-dummy` และ `checkers` ซึ่งเป็นของเกมเดิมและมีเฉพาะในแผนที่ของบ้านรุ่นก่อน

## 10. เช็กลิสต์สำหรับ pull request

- [ ] งาน `check` และ `Rust, Wasm and real-time parity` ใน GitHub Actions ผ่าน รวมถึงบอทใหม่และการทดสอบเทียบตัวอ้างอิง
- [ ] `pnpm --filter @tangwong/game-gomoku test` และ `pnpm --filter @tangwong/games test` ผ่าน รวมถึงเกณฑ์ coverage
- [ ] `checkGameModule` ผ่าน พร้อม `secrets` ถ้าเกมมีข้อมูลลับ และ `otherRules`
- [ ] มี worker test ที่เล่นจบหนึ่งตาผ่าน WebSocket (คัดลอก `apps/worker/test/xo.test.ts`) และ `pnpm --filter @tangwong/worker test` ผ่าน
- [ ] มี e2e อย่างน้อยหนึ่งชุด: เปิดวงจาก "จัดวง" เข้าวง และเล่นจนจบ (คัดลอก `apps/web/e2e/xo.spec.ts`) ผ่านทั้ง Chrome และ WebKit ขั้นนี้ต้องใช้ภาพ ถ้าไม่มีสิทธิ์เข้าถึงภาพ ให้ระบุใน pull request
- [ ] หน้าจอโต๊ะไม่มี scroll แนวนอนบนจอกว้าง 390 px และใช้ได้ทั้งโหมดกลางวันและกลางคืน
- [ ] `packages/game-gomoku/README.md` อธิบายกติกาโดยย่อ ไฟล์ และวิธีทดสอบ
- [ ] เพิ่มแถวในตาราง "เกมที่ติดตั้งอยู่" ของ [README.md](README.md) และ [README.en.md](README.en.md)
- [ ] เพิ่มรายการใหม่ภาษาไทยและอังกฤษใน `apps/web/public/updates.json` ([วิธีเขียน](../updates.md)) CI บังคับสำหรับ branch `feat/` และ `fix/`
- [ ] อธิบายการเปลี่ยนแปลงใน pull request (`DEVLOG.md` เป็นหน้าที่ของ maintainer)
- [ ] ข้อความทุกข้อความที่ผู้เล่นเห็นเป็นภาษาไทย ไม่อ้างถึงเงินจริง และไม่ใช้คำศัพท์บ่อน

## การถอดเกมออก

นำเกมออกจาก `GAMES`, `GAME_CATALOG` และ `SCREENS` แล้ว วงของเกมนั้นที่บ้านเปิดไว้จะหายจากรายการวง แต่ข้อมูลยังอยู่ใน Durable Object (`tableConfs` ใน `apps/worker/src/space-do.ts`) ถ้าเป็นเกมชิปและยังมีผู้เล่นนั่งอยู่ ให้ปิดวงจาก "จัดวง" ก่อนถอด เพื่อคืนชิป ถ้าเกมมีชุดโต๊ะบนแผนที่ ให้นำ item ออกจาก `BOARD_SET_GAMES` ด้วย
