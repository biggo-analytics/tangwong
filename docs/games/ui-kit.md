# หน้าจอเกมและ kit

> ภาษาไทย · [English](ui-kit.en.md)

โค้ดของ kit อยู่ที่ [`apps/web/src/games/kit`](../../apps/web/src/games/kit) ตัวอย่างหน้าจอที่ควรอ่านก่อนคือ [`apps/web/src/games/xo`](../../apps/web/src/games/xo)

หน้าจอเกมใช้สิ่งที่เกี่ยวกับแอปผ่าน `../kit` ที่เดียว ห้าม import ส่วนอื่นของแอปโดยตรง เช่น `ui/House` หรือ `lib/house` เพื่อให้บ้านเปลี่ยนโครงสร้างภายในได้โดยเกมไม่เสีย แหล่ง import อื่นที่หน้าจอเกมใช้ได้มีดังนี้

- `@tangwong/games` สำหรับ type และ helper ของกติกา (เช่น `XoView`, `botsAllowed`)
- `@tangwong/protocol` สำหรับ type และค่าคงที่ที่ใช้ร่วมกับเซิร์ฟเวอร์ (เช่น `TableSummary`)
- `../board` สำหรับเกมกระดานสองคน: `BoardStage` (เวทีของโต๊ะ), `Seat` (ที่นั่ง) และ `pixel` (วาดกระดานและหมากแบบ pixel art ด้วยโค้ด)
- ตัววาดใน `../../art/` ที่เกมใช้อยู่แล้ว เช่น ไพ่ (`cards.js`) ชิป (`chips.js`) และการ์ดของหาสายลับ บางส่วนของตัววาดเหล่านี้ใช้ภาพที่มีสัญญาอนุญาตซึ่งไม่อยู่ใน repository (ดู [`docs/art.md`](../art.md))

อ่านชื่อและค่าเริ่มต้นจาก `GAME_CATALOG` แสดงตาเดินและกำหนดหมดเวลาจาก view ที่เซิร์ฟเวอร์ส่งมา ถ้ากำหนดเวลาเป็น `null` ให้ซ่อนตัวนับถอยหลัง บอทยังเล่นได้ เก็บ[ตัวเชื่อม Wasm](../../apps/worker/src/games-rust.ts) ไว้ฝั่ง Worker เท่านั้น `GameConnection` จัดการการส่งไบนารีและรองรับ JSON ให้แล้ว

## `ClientGame`

```ts
export const xoScreen = defineClientGame({
  id: 'xo', // ตรงกับ id ของโมดูลฝั่งกติกา
  // จุดบนแผนที่และตำแหน่งที่ตัวละครนั่ง หรือ null เมื่อเข้าได้จากแผงด้านข้างเท่านั้น
  spot: { act: 'checkers', x: 342, y: 304, dir: 'up' },
  emptyText: 'ลานโอเอ็กซ์ใต้ถุน · สองคน เติมบอทได้', // ข้อความในรายการวงเมื่อไม่มีใครนั่ง
  Table: lazyTable(() => import('./Table').then((m) => m.XoTable)), // หน้าจอโต๊ะ (props: GameTableProps)
  rules: { Form: XoForm, lines: xoLines, summary: xoSummary }, // error เป็นช่องที่ไม่บังคับ
});
```

| ช่อง             | ใช้ที่ใด                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `spot`          | `act` ต้องตรงกับพื้นที่เกมใน `GAME_AREAS` ของ `apps/web/src/art/art.js` เกมใหม่ควรใช้ `null` (ดู [creating-a-game.md](creating-a-game.md)) |
| `rules.Form`    | ฟอร์มในหน้าต่าง "จัดวง" และปุ่มเฟืองในวง (สำหรับเจ้าของบ้านและผู้มีสิทธิ์จัดวงเกม) ได้รับ `{ r, set }` (`RulesFormProps`) และ `set` รับเฉพาะช่องที่เปลี่ยน |
| `rules.lines`   | หน้ากติกาแบบอ่านอย่างเดียว (สำหรับสมาชิก) และข้อความแจ้งเตือนเมื่อกติกาเปลี่ยน คืน `[label, value][]`                                             |
| `rules.summary` | บรรทัดสั้นใต้ชื่อวงในรายการ เช่น `ชนะก่อน 2 กระดาน · ไม่ใช้ชิป`                                                                              |
| `rules.error`   | ไม่บังคับ ตรวจก่อนส่ง แสดงใต้ฟอร์ม และปิดปุ่มบันทึก (เซิร์ฟเวอร์ตรวจซ้ำเสมอ)                                                                      |

## `GameTableProps` ที่หน้าจอได้รับ

| prop               | ความหมาย                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `houseId`, `table` | id ของบ้านและของวง เช่น `xo-2`                                                                                     |
| `house`            | `HouseSession` ของบ้าน                                                                                            |
| `summary`          | วงตามรายการของบ้าน (ชื่อ กติกา ผู้นั่ง) อาจเป็น `undefined` จนกว่าบ้านจะส่งมา                                                |
| `onClose()`        | ออกจากหน้าจอโต๊ะ                                                                                                   |
| `onChips()`        | ให้บ้านดึงยอดชิปใหม่ (เกมชิป)                                                                                          |
| `openRules()`      | เปิดหน้ากติกาของวง                                                                                                  |
| `voice`            | ไม่บังคับ สถานะเสียงจากการโทรของบ้าน (`TableVoice`: ใครกำลังพูด และไมค์ของตนเอง)                                         |
| `spectate`         | ไม่บังคับ ดูอย่างเดียว ไม่มีที่นั่งให้นั่งและไม่มีปุ่มเติมบอท (เกมกระดาน)                                                            |
| `autoSit`          | ไม่บังคับ ที่นั่งที่จะนั่งทันทีเมื่อเชื่อมต่อ เช่น เก้าอี้ของชุดโต๊ะที่ผู้เล่นเดินไปนั่ง ถ้ามีคนนั่งแล้วจะนั่งที่ว่างแรก view ของเกมต้องมี `you` และ `seats` |

## สิ่งที่ kit มีให้

| สิ่งที่ export                                                                                         | ใช้ทำอะไร                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useTableConnection<View, Out>(props, setup?)`                                                     | สร้าง `GameConnection` ของวง เชื่อมต่อใหม่เองเมื่อหลุด แสดง error เป็น toast และเมื่อวงถูกปิดจะแจ้งผู้เล่น ดึงยอดชิปใหม่ และปิดหน้าจอ `setup` ใช้ผูก handler เพิ่ม เช่น `onSay` และ `onThrow`                                            |
| `GameConnection`                                                                                   | ผลของ `useTableConnection`: `view.value` (view ล่าสุด), `online.value`, `chat.value` (แชตของวง), `you.value` (uid ของตนเอง) และ `send(msg)` ซึ่งเติม `v: 1` ให้                                                     |
| `TableHeader`                                                                                      | แถบบน: ปุ่มกลับ ชื่อวง บรรทัดสถานะ (`sub`) ป้าย "กติกาใหม่เริ่มตาหน้า" "เล่นกับคนเท่านั้น" และ "กำลังต่อใหม่…" ปุ่มไมค์ (เมื่อส่ง `voice`) ปุ่มของเกม (`children`) และปุ่มกติกา                                                              |
| `TableChatPanel`                                                                                   | แผงแชตของวง                                                                                                                                                                                                   |
| `useRulesNotice(rules, next, lines)`                                                               | toast แจ้งทุกคนในวงเมื่อกติกาจะเปลี่ยนในตาหน้า และอีกครั้งเมื่อเปลี่ยนจริง                                                                                                                                                    |
| `useCountdown(deadline)`, `secondsLeft(deadline, now)`, `TurnRing`                                 | นาฬิกานับถอยหลังของตา: `useCountdown` ให้เวลาที่เปลี่ยนวินาทีละครั้งตรงจังหวะวินาทีจนถึงเส้นตาย (และไม่เปลี่ยนเลยเมื่อไม่มีเส้นตาย) `TurnRing` คือวงรอบที่นั่งของคนที่ถึงตา ซึ่งค่อย ๆ หมดด้วย timer ตลอดทั้งตา                                      |
| `Seg`, `Stepper`, `NumField`, `Mult`, `Toggle`                                                     | ช่องในฟอร์มกติกา: ปุ่มเลือก ปุ่ม − และ + ช่องตัวเลข ตัวคูณ และสวิตช์                                                                                                                                                        |
| `Card`, `Portrait`, `Icon`, `Modal`, `ConfirmButton`                                               | ไพ่ รูปตัวละคร ไอคอน กล่องโต้ตอบ และปุ่มยืนยันสองจังหวะ                                                                                                                                                                 |
| `seatPortrait(seat)`, `people`, `BOT_PIDS`, `ensurePerson`, `pidOf`                                | รูปตัวละครของคนหรือบอทที่นั่งอยู่                                                                                                                                                                                      |
| `sfx`                                                                                              | เสียงเอฟเฟกต์ที่สังเคราะห์ด้วย Web Audio เช่น `card`, `flip`, `chip`, `chips`, `cut`, `riffle`, `tap`, `win`, `lose`, `splat`, `bonk`, `pop`, `knock` และ `chime` (รายการเต็มอยู่ใน `SFX` ของ `apps/web/src/art/art.js`) |
| `api`, `errorText`, `toast`, `me`, `clamp`, `fmt`, `signed`, `storeGet`, `storeSet`, `ITEMS`       | helper ทั่วไป                                                                                                                                                                                                   |
| `defineClientGame`, `ClientGame`, `GameTableProps`, `RulesFormProps`, `TableVoice`, `HouseSession` | ตัวช่วยสร้างหน้าจอและ type                                                                                                                                                                                        |

## โครงหน้าจอที่แนะนำ

```tsx
export function XoTable(props: GameTableProps) {
  const conn = useTableConnection<XoView, CoreMessage | XoMessage>(props);
  const view = conn.view.value;
  useRulesNotice(view?.rules, view?.next, xoLines);
  const close = () => {
    if (view && view.you !== null && view.phase !== 'play') conn.send({ t: 'leave' });
    setTimeout(props.onClose, 150);
  };
  return (
    <section class="tview bk-view xview" aria-label="วงโอเอ็กซ์">
      <TableHeader voice={props.voice} title="วงโอเอ็กซ์" summary={props.summary} sub={…} pending={!!view?.next}
        offline={!conn.online.value && !!view} backLabel={…} onBack={close} openRules={props.openRules} />
      <BoardStage top={…} bottom={…} board={(fit) => <OxBoard … />} />
    </section>
  );
}
```

- ตั้ง `aria-label` ของ `<section>` เป็น `วง<ชื่อเกม>` เพราะ e2e ใช้ค่านี้หาหน้าจอ
- ก่อนปิดหน้าจอ ถ้านั่งอยู่และไม่ได้อยู่กลางตา ให้ส่ง `{ t: 'leave' }` เพื่อคืนที่นั่ง (และชิป)
- ปุ่มที่กดไม่ได้ให้ใช้ `disabled` แทนการซ่อน เมื่อผู้เล่นควรรู้ว่ามีปุ่มนั้นอยู่
- วงที่ตั้งให้เล่นกับคนเท่านั้น (`botsAllowed(props.summary?.rules)` เป็น false) ให้ซ่อนปุ่มเติมบอท `TableHeader` แสดงเหตุผล "เล่นกับคนเท่านั้น" ให้แล้ว และเซิร์ฟเวอร์ปฏิเสธด้วย `bots_off` อยู่ดี
- เสียงและการเคลื่อนไหวใช้ `sfx` และ CSS transition สั้น ๆ ถ้ามีแอนิเมชันยาว ให้เคารพ `prefers-reduced-motion`

## สไตล์

- CSS ของเกมอยู่ใน `apps/web/src/styles/` เกมที่มี CSS มากใช้ไฟล์ของตนเองและ import จากหน้าจอ เช่น `dummy.css` จาก `dummy/Table.tsx` และ `spy.css` จาก `spy/Table.tsx` เกมกระดานใช้ `board.css` ร่วมกัน ซึ่ง `BoardStage` import ให้ CSS ที่ใช้ร่วมกันทั้งแอปอยู่ใน `app.css` และ `extra.css`
- ขึ้นต้น class ด้วยตัวย่อของเกมเพื่อไม่ให้ชนกัน เช่น `x-` สำหรับโอเอ็กซ์ `d-` สำหรับดัมมี่ และ `spy-` สำหรับหาสายลับ
- สีให้ใช้ token เช่น `--card`, `--ink`, `--accent` และ `--line` ซึ่งมีค่าทั้งโหมดกลางวันและกลางคืน พื้นโต๊ะ (ไม้ เสื่อ ผ้าเขียว) ใช้สีคงที่ได้ เพราะเป็นของในฉาก
- หน้าจอต้องใช้ได้บนจอกว้าง 390 px โดยไม่มี scroll แนวนอน เกมกระดานใช้ `BoardStage` ซึ่งวัดขนาดของตนเองแล้วส่ง `Fit` ให้กระดานวาดเต็มโต๊ะด้วยขนาด pixel เต็มหน่วย กระดานที่ต้องการขนาดขั้นต่ำส่ง `want` ได้
- บางเบราว์เซอร์จัด `fieldset` เป็น grid ไม่ได้ ให้วาง grid ใน `<div>` ข้างใน ตัวอย่างคือ `fieldset.x-frame` ที่มี `div.x-board` อยู่ข้างใน ใน `apps/web/src/games/xo/OxBoard.tsx`
