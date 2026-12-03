# หน้าจอเกมและ kit

English: [`ui-kit.en.md`](ui-kit.en.md)

> โค้ด: [`apps/web/src/games/kit`](../../apps/web/src/games/kit) · ตัวอย่าง: [`apps/web/src/games/xo`](../../apps/web/src/games/xo)

หน้าจอเกม import จาก `../kit` ที่เดียว ห้าม import ส่วนอื่นของแอปตรง ๆ (`ui/House`, `lib/house` ฯลฯ) เพื่อให้บ้านเปลี่ยนข้างในได้โดยเกมไม่พัง

## `ClientGame`

```ts
export const xoScreen = defineClientGame({
  id: 'xo',                                          // ตรงกับโมดูลฝั่งกติกา
  spot: { act: 'checkers', x: 342, y: 304, dir: 'up' }, // zone บนแผนที่ และจุดที่ตัวละครนั่ง (null = ไม่มี)
  emptyText: 'ลานหมากฮอสใต้ถุน · สองคน เติมบอทได้',    // ข้อความในรายการวงตอนไม่มีใครนั่ง
  Table: XoTable,                                    // หน้าจอโต๊ะ (props: GameTableProps)
  rules: { Form: XoForm, lines: xoLines, summary: xoSummary, error?: … },
});
```

| ช่อง             | ใช้ที่                                                                             |
| --------------- | ------------------------------------------------------------------------------- |
| `rules.Form`    | ฟอร์มใน "จัดวง" และปุ่มเฟืองในวง (ผู้ดูแล) · ได้ `{ r, set }` · `set` รับเฉพาะช่องที่เปลี่ยน   |
| `rules.lines`   | หน้ากติกาแบบอ่านอย่างเดียว (สมาชิก) และข้อความแจ้งเตือนตอนกติกาเปลี่ยน · `[label, value][]` |
| `rules.summary` | บรรทัดสั้นใต้ชื่อวงในรายการ เช่น `ลง 10–500 · นั่ง 1,000 ชิป`                             |
| `rules.error`   | ตรวจก่อนส่ง แสดงใต้ฟอร์มและปิดปุ่มบันทึก (เซิร์ฟเวอร์ตรวจซ้ำเสมอ)                            |

## `GameTableProps` ที่หน้าจอได้รับ

`houseId`, `table`, `house` (HouseSession), `summary` (วงตามรายการบ้าน: ชื่อ กติกา), `onClose()`, `onChips()` (ให้บ้านดึงยอดชิปใหม่), `openRules()` (เปิดหน้ากติกาวง)

## สิ่งที่ kit มีให้

| ของ                                                                    | ใช้ทำอะไร                                                                                                                          |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `useTableConnection<View, Out>(props)`                                 | ต่อ WebSocket ของวง ต่อใหม่เอง แจ้ง error เป็น toast ปิดหน้าจอเมื่อวงถูกปิด · คืน `conn` (`conn.view.value`, `conn.send(msg)`, `conn.online`) |
| `TableHeader`                                                          | แถบบน: ปุ่มกลับ ชื่อวง บรรทัดสถานะ ป้าย "กติกาใหม่เริ่มตาหน้า" "เล่นกับคนเท่านั้น" "กำลังต่อใหม่" ปุ่มของเกม (children) และปุ่มเฟืองกติกา                   |
| `useRulesNotice(rules, next, lines)`                                   | toast บอกทุกคนในวงเมื่อกติกาจะเปลี่ยนตาหน้า และเมื่อเปลี่ยนจริง                                                                               |
| `useNow(ms)`, `secondsLeft(deadline, now)`                             | นาฬิกานับถอยหลังของตา                                                                                                                |
| `Seg`, `Stepper`, `NumField`, `Mult`, `Toggle`                         | ช่องในฟอร์มกติกา (ปุ่มเลือก, − +, ตัวเลข, ×ตัวคูณ, สวิตช์)                                                                                   |
| `Card`, `Portrait`, `Icon`, `Modal`, `ConfirmButton`                   | ไพ่ รูปตัวละคร ไอคอน กล่องโต้ตอบ ปุ่มยืนยันสองจังหวะ                                                                                        |
| `seatPortrait(seat)`                                                   | รูปของคนหรือบอทที่นั่งอยู่                                                                                                                |
| `sfx`                                                                  | เสียง 8 บิต: `card`, `chip`, `flip`, `win`, `lose`, `splat`, `bonk`, `pop`                                                          |
| `toast`, `me`, `api`, `fmt`, `signed`, `storeGet`, `storeSet`, `ITEMS` | ทั่วไป                                                                                                                              |

## โครงหน้าจอที่แนะนำ

```tsx
export function XoTable(props: GameTableProps) {
  const conn = useTableConnection<XoView, CoreMessage | XoMessage>(props);
  const view = conn.view.value;
  useRulesNotice(view?.rules, view?.next, xoLines);
  return (
    <section class="tview xview" aria-label="วงโอเอ็กซ์">
      <TableHeader title="วงโอเอ็กซ์" summary={props.summary} sub={…} pending={!!view?.next}
        offline={!conn.online.value && !!view} backLabel={…} onBack={close} openRules={props.openRules} />
      …กระดาน ที่นั่ง ปุ่ม…
    </section>
  );
}
```

- ตั้ง `aria-label` ของ `<section>` เป็น `วง<ชื่อเกม>` (e2e ใช้หาหน้าจอ)
- ก่อนปิดหน้าจอ ถ้านั่งอยู่และไม่ได้กำลังเล่น ให้ส่ง `{ t: 'leave' }` เพื่อคืนที่นั่ง (และชิป)
- ปุ่มที่กดไม่ได้ให้ `disabled` แทนการซ่อน เมื่อผู้เล่นควรรู้ว่ามีปุ่มนั้น
- วงที่ตั้งให้เล่นกับคนเท่านั้น (`botsAllowed(props.summary?.rules)` เป็น false): ซ่อนปุ่มเติมบอท `TableHeader` บอกเหตุผล "เล่นกับคนเท่านั้น" ให้แล้ว (server ปฏิเสธ `bots_off` อยู่ดี)
- เสียงและการเคลื่อนไหวใช้ `sfx` และ CSS transition สั้น ๆ เคารพ `prefers-reduced-motion` ถ้ามีแอนิเมชันยาว

## สไตล์

- เขียน CSS ใน `apps/web/src/styles/extra.css` ขึ้นต้น class ด้วยตัวย่อของเกม (`x-` สำหรับโอเอ็กซ์ `d-` ดัมมี่) เพื่อไม่ชนกัน
- สีใช้ token (`--card`, `--ink`, `--accent`, `--line` …) ที่มีทั้งกลางวันกลางคืน · พื้นโต๊ะ (ไม้ เสื่อ ผ้าเขียว) ใช้สีคงที่ได้ เพราะเป็นของในฉาก
- ใช้ได้บนจอ 390 px: กระดาน `width: min(360px, 100%)` และ `aspect-ratio`, ที่นั่งเรียงลงแนวตั้งใน `@media (max-width: 640px)`
- `fieldset` ใช้เป็น grid ไม่ได้ในบางเบราว์เซอร์ ให้วาง grid ใน `<div>` ข้างใน (บทเรียนจาก `.x-board`)
