# ADR 0008: Client = Vite + Preact + signals, โลกวาดด้วย Canvas 2D

- สถานะ: ยอมรับ · 2026-11-21 (แทนแผนเดิม React + Phaser) · ปรับ 2026-12-10 และ 2026-12-31
- เหตุผล: Phaser ใหญ่เกินไปสำหรับแผนที่เดียวที่วาดด้วยโค้ดอยู่แล้ว (ต้นแบบ v3) · Preact เขียนแบบ React แต่ bundle เล็กกว่ามาก · signals ทำให้ state ที่เปลี่ยนถี่ (roster, แชท, มุมมองโต๊ะ) re-render เฉพาะจุด ส่วนตำแหน่งคนที่เปลี่ยนทุกเฟรมเก็บใน object ธรรมดา ไม่ผ่าน state
- รูปแบบ: `lib/` เป็น class ที่ไม่ผูก UI (HouseSession, TableConnection, LocalMedia, Mesh) ทดสอบด้วย fake WebSocket ได้ · `ui/` เป็น component · `art/` เป็นข้อมูลภาพที่เขียนเป็นคำสั่งวาด (JS ธรรมดา + `.d.ts`)
- CSS: design token จากต้นแบบ v3 ใน `styles/app.css` + ส่วนของแอปจริงใน `styles/extra.css` รองรับกลางวัน/กลางคืน

## ปรับ 2026-12-10

- Vite, Preact, signals และการวาดโลกด้วย Canvas 2D ยังเป็นไปตามที่ตัดสินใจไว้
- ภาพในโลกเปลี่ยนจากคำสั่งวาดในโค้ดเป็น pixel art ของ LimeZu ตั้งแต่ 2026-12-02 ปัจจุบัน `apps/web/src/art/` เก็บข้อมูลตำแหน่งภาพใน atlas (`decor.json`, `rooms.json`, `chars.json`) และโค้ดที่วาดจากภาพเหล่านั้น ส่วนไพ่และชิปยังวาดด้วยโค้ด (`cards.js`, `chips.js`) ไฟล์ภาพไม่ได้อยู่ใน repository แต่คัดลอกมาจาก repository ภาพส่วนตัวด้วย `pnpm art` คนนอกที่ไม่มีสิทธิ์เข้าถึงภาพจึง build web client ให้ครบไม่ได้ (ดู [`docs/art.md`](../art.md) และ [`NOTICE.md`](../../NOTICE.md))
- class ใน `lib/` เปลี่ยนไปบ้าง: `TableConnection` เปลี่ยนเป็น `GameConnection` (`lib/table.ts`) ที่ใช้กับทุกเกม และมี `MusicPlayer` (`lib/music.ts`) เพิ่มเข้ามา ส่วน `HouseSession`, `LocalMedia` และ `Mesh` ยังอยู่
- CSS แยกเป็นหลายไฟล์ใน `apps/web/src/styles/` ตามส่วนของแอป โดย `app.css` และ `extra.css` ยังเป็นไฟล์หลัก

## ปรับ 2026-12-31

- เลือกมุมมองบ้านได้สามแบบตั้งแต่ 2026-12-17 (`apps/web/src/ui/ViewPicker.tsx`): **แผนที่ 2D** ที่วาดด้วย Canvas 2D เป็นค่าเริ่มต้น, **แบบง่าย** (`SimpleView.tsx`) และ **ออฟฟิศ 3D** (`OfficeView.tsx`) ซึ่งวาดด้วย WebGL ใน `apps/web/src/world/office-gl.ts`
- การตรวจผังบ้าน การหาจุดว่าง และตัวกรองเสียงใช้ Rust ที่คอมไพล์เป็น WebAssembly โดยโหลดเมื่อเริ่มใช้ ถ้าโหลดไม่ได้ก็ใช้โค้ด TypeScript เดิม ([ADR 0039](0039-browser-wasm.md))
